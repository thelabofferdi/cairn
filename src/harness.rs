//! Connexion des harnais de codage à Cairn : détection des binaires installés,
//! écriture des configurations MCP et hooks qui obligent l'agent à consigner
//! son travail avant de rendre la main.
use crate::{Store, model::*};
use anyhow::{Context, Result, bail};
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use std::{
    fs,
    io::{self, IsTerminal, Read},
    path::{Path, PathBuf},
};

pub const HARNESS_IDS: [&str; 6] = ["claude", "opencode", "codex", "cursor", "windsurf", "gemini"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lang {
    Fr,
    En,
}

/// Langue des consignes et des messages de hook : `CAIRN_LANG` d'abord, puis
/// la locale du système (`LC_ALL`, `LC_MESSAGES`, `LANG`). Français par défaut.
pub fn lang() -> Lang {
    if let Ok(value) = std::env::var("CAIRN_LANG") {
        let value = value.to_ascii_lowercase();
        if value.starts_with("en") {
            return Lang::En;
        }
        if value.starts_with("fr") {
            return Lang::Fr;
        }
    }
    for key in ["LC_ALL", "LC_MESSAGES", "LANG"] {
        if let Ok(value) = std::env::var(key) {
            let value = value.to_ascii_lowercase();
            if value.starts_with("en") {
                return Lang::En;
            }
            if !value.is_empty() {
                return Lang::Fr;
            }
        }
    }
    Lang::Fr
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HarnessStatus {
    pub id: String,
    pub name: String,
    pub installed: bool,
    pub binary: Option<String>,
    pub config_path: String,
    pub config_exists: bool,
    /// `hook` : un hook bloquant vérifie le travail ; `instructions` : consignes
    /// injectées dans le contexte du harnais.
    pub enforcement: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstallAction {
    pub harness: String,
    pub path: String,
    /// `created`, `updated`, `unchanged`.
    pub status: String,
    pub content: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckReport {
    pub ok: bool,
    pub project: Option<String>,
    pub project_id: Option<ProjectId>,
    pub agent: String,
    pub since: DateTime<Utc>,
    pub events: u64,
    pub tasks: u64,
    pub documents: u64,
    pub message: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct HookPayload {
    pub cwd: Option<String>,
    pub session_id: Option<String>,
    pub hook_event_name: Option<String>,
}

pub struct HookOutcome {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
}

pub fn harness_name(id: &str) -> &'static str {
    match id {
        "claude" => "Claude Code",
        "opencode" => "OpenCode",
        "codex" => "Codex CLI",
        "cursor" => "Cursor",
        "windsurf" => "Windsurf",
        "gemini" => "Gemini CLI",
        _ => "Harnais",
    }
}

fn binary_name(id: &str) -> &str {
    match id {
        "claude" => "claude",
        "opencode" => "opencode",
        "codex" => "codex",
        "cursor" => "cursor",
        "windsurf" => "windsurf",
        "gemini" => "gemini",
        _ => id,
    }
}

pub fn which(binary: &str) -> Option<PathBuf> {
    if binary.contains('/') {
        let path = PathBuf::from(binary);
        return path.is_file().then_some(path);
    }
    let paths = std::env::var_os("PATH")?;
    std::env::split_paths(&paths)
        .map(|dir| dir.join(binary))
        .find(|candidate| candidate.is_file())
}

fn home_dir() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .or_else(|| directories::BaseDirs::new().map(|dirs| dirs.home_dir().to_path_buf()))
}

fn config_path(id: &str, project_dir: &Path) -> PathBuf {
    let home = home_dir().unwrap_or_else(|| project_dir.to_path_buf());
    match id {
        "claude" => project_dir.join(".mcp.json"),
        "opencode" => project_dir.join("opencode.json"),
        "codex" => home.join(".codex").join("config.toml"),
        "cursor" => project_dir.join(".cursor").join("mcp.json"),
        "windsurf" => home.join(".codeium").join("windsurf").join("mcp_config.json"),
        "gemini" => home.join(".gemini").join("settings.json"),
        _ => project_dir.join("cairn.json"),
    }
}

pub fn detect(project_dir: &Path) -> Vec<HarnessStatus> {
    HARNESS_IDS
        .iter()
        .map(|id| {
            let binary = which(binary_name(id)).map(|path| path.display().to_string());
            let config = config_path(id, project_dir);
            HarnessStatus {
                id: id.to_string(),
                name: harness_name(id).to_string(),
                installed: binary.is_some(),
                binary,
                config_path: config.display().to_string(),
                config_exists: config.exists(),
                enforcement: if *id == "claude" { "hook".into() } else { "instructions".into() },
            }
        })
        .collect()
}

/// Nom court utilisable dans les consignes : `cairn` s'il est sur le PATH,
/// sinon le chemin absolu du binaire courant.
fn command_name(binary: &str) -> String {
    match which("cairn") {
        Some(found) if found == Path::new(binary) => "cairn".into(),
        Some(_) => "cairn".into(),
        None => binary.to_string(),
    }
}

pub fn instructions(project: &ProjectSummary, agent: &str, binary: &str) -> String {
    let command = command_name(binary);
    let id = project.project.id;
    let name = &project.project.name;
    let repo = &project.project.repo_path;
    match lang() {
        Lang::Fr => format!(
            "# Cairn — mémoire obligatoire du projet « {name} »\n\n\
Cairn conserve la mémoire de ce dépôt : documents (PRD, design, architecture, notes), tâches et journal.\n\
Projet : `{id}` · Dépôt : `{repo}` · Agent : `{agent}`\n\n\
## Ce qui est attendu de vous, à chaque session\n\n\
1. Au début : appeler `project_start` (MCP) ou `{command} start --path \"$PWD\" --agent {agent}`.\n\
2. Pendant le travail :\n\
   - planifier les tâches vérifiables : `{command} task new --project {id} --title \"…\" --agent {agent}` ;\n\
   - mettre à jour leur statut : `{command} task set <tâche> --status in_progress|done|blocked|declined --reason \"…\" --agent {agent}` (motif obligatoire si bloquée ou refusée) ;\n\
   - consigner décisions, progrès et problèmes : `{command} log --project {id} --kind decision|progress|problem|note --summary \"…\" --agent {agent}` ;\n\
   - tenir PRD, design et architecture à jour : `{command} doc --project {id} --kind prd --title \"PRD\" --text \"…\" --agent {agent}`.\n\
3. Avant de terminer : vérifier avec `{command} check --path \"$PWD\" --agent {agent}`.\n\
   Le hook Stop de Claude Code bloque l'arrêt tant qu'aucune trace (tâche, document ou entrée de journal) n'a été enregistrée pendant la session.\n\n\
## Règles\n\n\
- Ne jamais inventer un statut : une tâche n'est `done` que si le résultat est vérifié.\n\
- Toute tâche `blocked` ou `declined` porte un motif écrit.\n\
- Les outils MCP Cairn (`project_start`, `project_status`, `document_write`, `task_create`, `task_update`, `journal_append`) font exactement la même chose que la CLI.\n"
        ),
        Lang::En => format!(
            "# Cairn — required project memory for « {name} »\n\n\
Cairn keeps this repository's memory: documents (PRD, design, architecture, notes), tasks and journal.\n\
Project: `{id}` · Repository: `{repo}` · Agent: `{agent}`\n\n\
## What is expected from you, every session\n\n\
1. Start: call `project_start` (MCP) or `{command} start --path \"$PWD\" --agent {agent}`.\n\
2. While working:\n\
   - plan verifiable tasks: `{command} task new --project {id} --title \"…\" --agent {agent}`;\n\
   - update their status: `{command} task set <task> --status in_progress|done|blocked|declined --reason \"…\" --agent {agent}` (a reason is required for blocked or declined);\n\
   - record decisions, progress and problems: `{command} log --project {id} --kind decision|progress|problem|note --summary \"…\" --agent {agent}`;\n\
   - keep PRD, design and architecture up to date: `{command} doc --project {id} --kind prd --title \"PRD\" --text \"…\" --agent {agent}`.\n\
3. Before finishing: check with `{command} check --path \"$PWD\" --agent {agent}`.\n\
   Claude Code's Stop hook blocks the stop until at least one trace (task, document or journal entry) has been recorded during the session.\n\n\
## Rules\n\n\
- Never invent a status: a task is `done` only when the result is verified.\n\
- Every `blocked` or `declined` task carries a written reason.\n\
- Cairn MCP tools (`project_start`, `project_status`, `document_write`, `task_create`, `task_update`, `journal_append`) do exactly the same as the CLI.\n"
        ),
    }
}

fn generic_instructions(binary: &str) -> String {
    let command = command_name(binary);
    match lang() {
        Lang::Fr => format!(
            "# Cairn — mémoire du projet\n\n\
Cairn est la mémoire locale de ce dépôt : documents (PRD, design, architecture, notes), tâches et journal. \
Le serveur MCP `cairn` expose `project_start`, `project_status`, `document_write`, `task_create`, `task_update` et `journal_append`.\n\n\
## Obligations de l'agent\n\n\
- Au début de chaque session : appeler `project_start` avec le chemin du dépôt et votre identité d'agent (par exemple `claude`, `opencode` ou `codex`).\n\
- Pendant le travail : créer et mettre à jour les tâches (motif obligatoire si bloquée ou refusée), consigner décisions, progrès et problèmes, tenir PRD, design et architecture à jour.\n\
- Avant de terminer : `{command} check --path \"$PWD\" --agent <votre-agent>` doit répondre `ok`. Ne jamais marquer `done` sans vérification réelle.\n"
        ),
        Lang::En => format!(
            "# Cairn — project memory\n\n\
Cairn is the local memory of this repository: documents (PRD, design, architecture, notes), tasks and journal. \
The `cairn` MCP server exposes `project_start`, `project_status`, `document_write`, `task_create`, `task_update` and `journal_append`.\n\n\
## Agent obligations\n\n\
- At the start of every session: call `project_start` with the repository path and your agent identity (for example `claude`, `opencode` or `codex`).\n\
- While working: create and update tasks (a reason is required for blocked or declined), record decisions, progress and problems, keep PRD, design and architecture up to date.\n\
- Before finishing: `{command} check --path \"$PWD\" --agent <your-agent>` must answer `ok`. Never mark a task `done` without real verification.\n"
        ),
    }
}

pub fn read_hook_payload() -> HookPayload {
    if io::stdin().is_terminal() {
        return HookPayload::default();
    }
    let mut input = String::new();
    if io::stdin().read_to_string(&mut input).is_err() {
        return HookPayload::default();
    }
    serde_json::from_str(input.trim()).unwrap_or_default()
}

pub fn hook_session_start(store: &Store, agent: &str, path: &Path, binary: &str) -> Result<HookOutcome> {
    let summary = store.start_project(StartProject {
        name: None,
        repo_path: path.display().to_string(),
        agent: agent.to_string(),
    })?;
    Ok(HookOutcome {
        exit_code: 0,
        stdout: format!("{}\n", instructions(&summary, agent, binary)),
        stderr: String::new(),
    })
}

pub fn hook_stop(store: &Store, agent: &str, path: &Path, binary: &str) -> Result<HookOutcome> {
    let Some(summary) = store.project_by_path(&path.display().to_string())? else {
        return Ok(HookOutcome { exit_code: 0, stdout: String::new(), stderr: String::new() });
    };
    // Sans session ouverte pour cet agent, il n'y a rien à exiger : le hook
    // Stop ne bloque que les agents passés par `session-start` ou `project_start`.
    let Some(since) = store.last_session_at(summary.project.id, agent)? else {
        return Ok(HookOutcome { exit_code: 0, stdout: String::new(), stderr: String::new() });
    };
    let activity = store.activity_since(summary.project.id, agent, since)?;
    if !activity.is_empty() {
        return Ok(HookOutcome { exit_code: 0, stdout: String::new(), stderr: String::new() });
    }
    let command = command_name(binary);
    let id = summary.project.id;
    let name = &summary.project.name;
    let message = match lang() {
        Lang::Fr => format!(
            "Cairn : aucune trace de votre travail dans « {name} » depuis le début de la session.\n\
Avant de terminer, enregistrez au moins un élément :\n  \
• {command} task new --project {id} --title \"…\" --agent {agent}\n  \
• {command} task set <tâche> --status done --reason \"…\" --agent {agent}\n  \
• {command} doc --project {id} --kind note --title \"…\" --text \"…\" --agent {agent}\n  \
• {command} log --project {id} --kind decision --summary \"…\" --agent {agent}\n\
Puis vérifiez avec : {command} check --path \"$PWD\" --agent {agent}\n"
        ),
        Lang::En => format!(
            "Cairn: no trace of your work in \"{name}\" since the session started.\n\
Before finishing, record at least one item:\n  \
• {command} task new --project {id} --title \"…\" --agent {agent}\n  \
• {command} task set <task> --status done --reason \"…\" --agent {agent}\n  \
• {command} doc --project {id} --kind note --title \"…\" --text \"…\" --agent {agent}\n  \
• {command} log --project {id} --kind decision --summary \"…\" --agent {agent}\n\
Then check with: {command} check --path \"$PWD\" --agent {agent}\n"
        ),
    };
    Ok(HookOutcome { exit_code: 2, stdout: String::new(), stderr: message })
}

pub fn check(store: &Store, agent: &str, path: &Path, since_minutes: Option<i64>) -> Result<CheckReport> {
    let Some(summary) = store.project_by_path(&path.display().to_string())? else {
        return Ok(CheckReport {
            ok: false,
            project: None,
            project_id: None,
            agent: agent.to_string(),
            since: Utc::now(),
            events: 0,
            tasks: 0,
            documents: 0,
            message: match lang() {
                Lang::Fr => "Aucun espace Cairn pour ce dossier. Lancer `cairn start --path …`.".into(),
                Lang::En => "No Cairn workspace for this folder. Run `cairn start --path …`.".into(),
            },
        });
    };
    let since = match since_minutes {
        Some(minutes) => Utc::now() - ChronoDuration::minutes(minutes),
        None => store
            .last_session_at(summary.project.id, agent)?
            .unwrap_or_else(|| Utc::now() - ChronoDuration::minutes(60)),
    };
    let activity = store.activity_since(summary.project.id, agent, since)?;
    let ok = !activity.is_empty();
    Ok(CheckReport {
        ok,
        project: Some(summary.project.name),
        project_id: Some(summary.project.id),
        agent: agent.to_string(),
        since,
        events: activity.events,
        tasks: activity.tasks,
        documents: activity.documents,
        message: match (ok, lang()) {
            (true, Lang::Fr) => "Activité consignée dans Cairn.".into(),
            (true, Lang::En) => "Activity recorded in Cairn.".into(),
            (false, Lang::Fr) => "Aucune activité consignée depuis le début de la session.".into(),
            (false, Lang::En) => "No activity recorded since the session started.".into(),
        },
    })
}

pub fn install(harness: &str, project_dir: &Path, binary: &str, print_only: bool) -> Result<Vec<InstallAction>> {
    let targets: Vec<&str> = if harness == "all" {
        HARNESS_IDS.to_vec()
    } else if HARNESS_IDS.contains(&harness) {
        vec![harness]
    } else {
        bail!("Harnais inconnu : {harness}. Valeurs : {}, all", HARNESS_IDS.join(", "))
    };
    let mut actions = Vec::new();
    for target in targets {
        match target {
            "claude" => install_claude(project_dir, binary, print_only, &mut actions)?,
            "opencode" => install_opencode(project_dir, binary, print_only, &mut actions)?,
            "codex" => install_codex(project_dir, binary, print_only, &mut actions)?,
            "cursor" => install_cursor(project_dir, binary, print_only, &mut actions)?,
            "windsurf" => install_windsurf(project_dir, binary, print_only, &mut actions)?,
            "gemini" => install_gemini(project_dir, binary, print_only, &mut actions)?,
            _ => unreachable!(),
        }
    }
    Ok(actions)
}

fn read_json(path: &Path) -> Result<Value> {
    if !path.exists() {
        return Ok(json!({}));
    }
    let text = fs::read_to_string(path).with_context(|| format!("Lecture de {}", path.display()))?;
    if text.trim().is_empty() {
        return Ok(json!({}));
    }
    serde_json::from_str(&text).with_context(|| format!("{} n’est pas un JSON valide ; fichier laissé intact", path.display()))
}

fn write_if_changed(path: &Path, content: &str, harness: &str, print_only: bool, actions: &mut Vec<InstallAction>) -> Result<()> {
    let existing = fs::read_to_string(path).ok();
    let status = if existing.as_deref() == Some(content) {
        "unchanged"
    } else if existing.is_some() {
        "updated"
    } else {
        "created"
    };
    if !print_only && status != "unchanged" {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).with_context(|| format!("Création de {}", parent.display()))?;
        }
        fs::write(path, content).with_context(|| format!("Écriture de {}", path.display()))?;
    }
    actions.push(InstallAction {
        harness: harness.to_string(),
        path: path.display().to_string(),
        status: status.to_string(),
        content: (print_only || status != "unchanged").then(|| content.to_string()),
    });
    Ok(())
}

fn ensure_object<'a>(value: &'a mut Value, key: &str) -> &'a mut Map<String, Value> {
    if !value.is_object() {
        *value = json!({});
    }
    let map = value.as_object_mut().expect("objet JSON");
    if !map.get(key).map(Value::is_object).unwrap_or(false) {
        map.insert(key.to_string(), json!({}));
    }
    map.get_mut(key).and_then(Value::as_object_mut).expect("objet JSON")
}

fn mcp_entry(binary: &str) -> Value {
    json!({ "command": binary, "args": ["mcp"] })
}

fn merge_mcp_servers(path: &Path, binary: &str, harness: &str, print_only: bool, actions: &mut Vec<InstallAction>) -> Result<()> {
    let mut config = read_json(path)?;
    let servers = ensure_object(&mut config, "mcpServers");
    servers.insert("cairn".into(), mcp_entry(binary));
    write_if_changed(path, &format!("{}\n", serde_json::to_string_pretty(&config)?), harness, print_only, actions)
}

fn add_hook(hooks: &mut Map<String, Value>, event: &str, command: &str) {
    let entries = hooks.entry(event.to_string()).or_insert_with(|| json!([]));
    let Some(list) = entries.as_array_mut() else { return; };
    let exists = list.iter().any(|group| {
        group
            .get("hooks")
            .and_then(Value::as_array)
            .map(|items| items.iter().any(|item| item.get("command").and_then(Value::as_str) == Some(command)))
            .unwrap_or(false)
    });
    if !exists {
        list.push(json!({ "hooks": [{ "type": "command", "command": command }] }));
    }
}

fn install_claude(project_dir: &Path, binary: &str, print_only: bool, actions: &mut Vec<InstallAction>) -> Result<()> {
    merge_mcp_servers(&project_dir.join(".mcp.json"), binary, "claude", print_only, actions)?;
    let settings_path = project_dir.join(".claude").join("settings.json");
    let mut settings = read_json(&settings_path)?;
    let hooks = ensure_object(&mut settings, "hooks");
    add_hook(hooks, "SessionStart", &format!("{binary} hook session-start --agent claude"));
    add_hook(hooks, "Stop", &format!("{binary} hook stop --agent claude"));
    write_if_changed(&settings_path, &format!("{}\n", serde_json::to_string_pretty(&settings)?), "claude", print_only, actions)
}

fn install_opencode(project_dir: &Path, binary: &str, print_only: bool, actions: &mut Vec<InstallAction>) -> Result<()> {
    let instructions_path = project_dir.join(".cairn").join("instructions.md");
    write_if_changed(&instructions_path, &generic_instructions(binary), "opencode", print_only, actions)?;
    let config_path = project_dir.join("opencode.json");
    let mut config = read_json(&config_path)?;
    let mcp = ensure_object(&mut config, "mcp");
    // OpenCode 2 range les serveurs sous mcp.servers ; les versions antérieures sous mcp.<nom>.
    let has_servers = mcp.get("servers").map(Value::is_object).unwrap_or(false);
    let has_direct_servers = mcp.iter().any(|(key, value)| {
        key != "servers" && value.is_object() && (value.get("type").is_some() || value.get("command").is_some())
    });
    let legacy = !has_servers && (has_direct_servers || mcp.get("cairn").map(Value::is_object).unwrap_or(false));
    let target = if legacy {
        mcp
    } else {
        if !has_servers {
            mcp.insert("servers".into(), json!({}));
        }
        mcp.get_mut("servers").and_then(Value::as_object_mut).expect("objet JSON")
    };
    target.insert("cairn".into(), json!({ "type": "local", "command": [binary, "mcp"] }));
    let instructions_string = instructions_path.display().to_string();
    let root = config.as_object_mut().expect("objet JSON");
    root.entry("$schema").or_insert_with(|| json!("https://opencode.ai/config.json"));
    let list = root.entry("instructions").or_insert_with(|| json!([]));
    if let Some(items) = list.as_array_mut() {
        if !items.iter().any(|item| item.as_str() == Some(instructions_string.as_str())) {
            items.push(Value::String(instructions_string));
        }
    }
    write_if_changed(&config_path, &format!("{}\n", serde_json::to_string_pretty(&config)?), "opencode", print_only, actions)
}

fn toml_string(value: &str) -> String {
    format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\""))
}

fn install_codex(project_dir: &Path, binary: &str, print_only: bool, actions: &mut Vec<InstallAction>) -> Result<()> {
    let config_path = config_path("codex", project_dir);
    let existing = fs::read_to_string(&config_path).unwrap_or_default();
    let block = format!("[mcp_servers.cairn]\ncommand = {}\nargs = [\"mcp\"]\n", toml_string(binary));
    let content = if existing.contains("[mcp_servers.cairn]") {
        existing.clone()
    } else if existing.trim().is_empty() {
        block
    } else {
        format!("{}\n\n{block}", existing.trim_end())
    };
    write_if_changed(&config_path, &content, "codex", print_only, actions)?;
    install_instructions_block(&project_dir.join("AGENTS.md"), binary, "codex", print_only, actions)
}

fn install_cursor(project_dir: &Path, binary: &str, print_only: bool, actions: &mut Vec<InstallAction>) -> Result<()> {
    merge_mcp_servers(&project_dir.join(".cursor").join("mcp.json"), binary, "cursor", print_only, actions)?;
    install_instructions_block(&project_dir.join("AGENTS.md"), binary, "cursor", print_only, actions)
}

fn install_windsurf(project_dir: &Path, binary: &str, print_only: bool, actions: &mut Vec<InstallAction>) -> Result<()> {
    merge_mcp_servers(&config_path("windsurf", project_dir), binary, "windsurf", print_only, actions)?;
    let rules_path = project_dir.join(".windsurf").join("rules").join("cairn.md");
    write_if_changed(&rules_path, &generic_instructions(binary), "windsurf", print_only, actions)
}

fn install_gemini(project_dir: &Path, binary: &str, print_only: bool, actions: &mut Vec<InstallAction>) -> Result<()> {
    merge_mcp_servers(&config_path("gemini", project_dir), binary, "gemini", print_only, actions)?;
    install_instructions_block(&project_dir.join("GEMINI.md"), binary, "gemini", print_only, actions)
}

fn install_instructions_block(path: &Path, binary: &str, harness: &str, print_only: bool, actions: &mut Vec<InstallAction>) -> Result<()> {
    const START: &str = "<!-- cairn:start -->";
    const END: &str = "<!-- cairn:end -->";
    let existing = fs::read_to_string(path).unwrap_or_default();
    let block = format!("{START}\n{}\n{END}", generic_instructions(binary).trim());
    let content = match (existing.find(START), existing.find(END)) {
        (Some(start), Some(end)) if end > start => format!("{}{}{}", &existing[..start], block, &existing[end + END.len()..]),
        _ if existing.trim().is_empty() => format!("{block}\n"),
        _ => format!("{}\n\n{block}\n", existing.trim_end()),
    };
    write_if_changed(path, &content, harness, print_only, actions)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hooks_are_merged_without_duplicates() {
        let mut hooks = Map::new();
        hooks.insert("Stop".into(), json!([{ "hooks": [{ "type": "command", "command": "echo existant" }] }]));
        add_hook(&mut hooks, "Stop", "cairn hook stop --agent claude");
        add_hook(&mut hooks, "Stop", "cairn hook stop --agent claude");
        add_hook(&mut hooks, "SessionStart", "cairn hook session-start --agent claude");
        let stop = hooks["Stop"].as_array().unwrap();
        assert_eq!(stop.len(), 2);
        assert_eq!(stop[0]["hooks"][0]["command"], "echo existant");
        assert_eq!(hooks["SessionStart"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn instruction_blocks_are_idempotent() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("AGENTS.md");
        fs::write(&path, "# Règles du dépôt\n\nNe pas casser la production.\n").unwrap();
        let mut actions = Vec::new();
        install_instructions_block(&path, "/usr/bin/cairn", "codex", false, &mut actions).unwrap();
        let first = fs::read_to_string(&path).unwrap();
        assert!(first.contains("Ne pas casser la production."));
        assert!(first.contains("<!-- cairn:start -->"));
        install_instructions_block(&path, "/usr/bin/cairn", "codex", false, &mut actions).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), first);
        assert_eq!(actions.last().unwrap().status, "unchanged");
    }
}
