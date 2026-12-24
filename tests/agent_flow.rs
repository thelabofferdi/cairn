use serde_json::{Value, json};
use std::{io::Write, process::{Command, Stdio}, time::{Duration, Instant}};

fn run(temp: &tempfile::TempDir, args: &[&str]) -> Value {
    let output = Command::new(env!("CARGO_BIN_EXE_cairn"))
        .arg("--data-dir").arg(temp.path().join("data"))
        .arg("--local")
        .args(args)
        .env_remove("CAIRN_URL").env_remove("CAIRN_TOKEN")
        .env("CAIRN_LANG", "fr")
        .output().expect("Le binaire doit se lancer");
    assert!(output.status.success(), "Commande {args:?} : {}", String::from_utf8_lossy(&output.stderr));
    serde_json::from_slice(&output.stdout).expect("Chaque commande agent doit retourner du JSON")
}

#[test]
fn autonomous_cli_flow_updates_notes_tasks_and_productivity() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("repo");
    std::fs::create_dir(&repo).unwrap();
    let project = run(&temp, &["start", "--path", repo.to_str().unwrap(), "--agent", "cli-test"]);
    let id = project["project"]["id"].as_str().unwrap();
    let repeated = run(&temp, &["start", "--path", repo.to_str().unwrap(), "--agent", "cli-test"]);
    assert_eq!(repeated["project"]["id"], id);
    let document = run(&temp, &["doc", "--project", id, "--kind", "prd", "--title", "PRD réel", "--text", "# Objectif\nDocumenter le travail réel.", "--agent", "cli-test"]);
    assert_eq!(document["revision"], 2);
    let task = run(&temp, &["task", "new", "--project", id, "--title", "Valider le socle", "--details", "Tests automatisés", "--agent", "cli-test"]);
    let task_id = task["id"].as_str().unwrap();
    run(&temp, &["task", "set", task_id, "--status", "in_progress", "--agent", "cli-test"]);
    let done = run(&temp, &["task", "set", task_id, "--status", "done", "--reason", "Tests verts", "--evidence", "cargo test : 12 verts", "--agent", "cli-test"]);
    assert_eq!(done["status"], "done");
    assert_eq!(done["evidence"], "cargo test : 12 verts");
    let event = run(&temp, &["log", "--project", id, "--kind", "problem", "--summary", "Problème fictif", "--details", "Scénario de validation", "--task", task_id, "--agent", "cli-test"]);
    assert_eq!(event["kind"], "problem");
    let workspace = run(&temp, &["show", id]);
    assert_eq!(workspace["summary"]["tasks"]["completion"], 100);
    assert_eq!(workspace["summary"]["problem_count"], 1);
    assert!(workspace["events"].as_array().unwrap().iter().any(|entry| entry["id"] == event["id"] && entry["summary"] == "Problème fictif"));
    let mirror = temp.path().join("data").join("projects").join(id);
    assert!(std::fs::read_to_string(mirror.join("prd.md")).unwrap().contains("Objectif"));
    assert!(std::fs::read_to_string(mirror.join("journal.md")).unwrap().contains("Problème fictif"));
}

fn mcp_session(temp: &tempfile::TempDir, messages: &[Value]) -> Vec<Value> {
    let mut process = Command::new(env!("CARGO_BIN_EXE_cairn"))
        .arg("--data-dir").arg(temp.path().join("data"))
        .args(["--local", "mcp"])
        .env_remove("CAIRN_URL").env_remove("CAIRN_TOKEN")
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped())
        .spawn().unwrap();
    let input = messages.iter().map(|message| message.to_string()).collect::<Vec<_>>().join("\n");
    process.stdin.as_mut().unwrap().write_all(input.as_bytes()).unwrap();
    process.stdin.as_mut().unwrap().write_all(b"\n").unwrap();
    drop(process.stdin.take());
    let output = process.wait_with_output().unwrap();
    assert!(output.status.success(), "MCP : {}", String::from_utf8_lossy(&output.stderr));
    String::from_utf8(output.stdout).unwrap().lines().map(|line| serde_json::from_str(line).unwrap()).collect()
}

fn mcp_tool(id: u64, name: &str, arguments: Value) -> Value {
    json!({"jsonrpc":"2.0","id":id,"method":"tools/call","params":{"name":name,"arguments":arguments}})
}

fn tool_result(response: &Value) -> Value {
    assert_eq!(response["result"]["isError"], false, "Erreur MCP : {response}");
    serde_json::from_str(response["result"]["content"][0]["text"].as_str().unwrap()).unwrap()
}

#[test]
fn mcp_initializes_discovers_tools_and_writes_project_memory() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("mcp-repo");
    std::fs::create_dir(&repo).unwrap();
    let responses = mcp_session(&temp, &[
        json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}),
        json!({"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}),
        mcp_tool(3, "project_start", json!({"repo_path":repo.display().to_string(),"agent":"mcp-test"})),
    ]);
    assert_eq!(responses.len(), 3);
    assert_eq!(responses[0]["result"]["serverInfo"]["name"], "cairn");
    assert_eq!(responses[1]["result"]["tools"].as_array().unwrap().len(), 8);
    let started = tool_result(&responses[2]);
    assert_eq!(started["project"]["name"], "mcp-repo");
    let project_id = started["project"]["id"].as_str().unwrap();

    // A fresh MCP process resumes the same project and writes through tools.
    let responses = mcp_session(&temp, &[
        json!({"jsonrpc":"2.0","id":10,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}),
        mcp_tool(11, "document_write", json!({"project_id":project_id,"kind":"note","title":"Recherche MCP","markdown":"# Recherche\n\nContenu écrit via le protocole.","agent":"mcp-test"})),
        mcp_tool(12, "task_create", json!({"project_id":project_id,"title":"Tâche via MCP","details":"Créée par le client.","agent":"mcp-test"})),
        mcp_tool(13, "journal_append", json!({"project_id":project_id,"kind":"decision","summary":"Choix validé via MCP","agent":"mcp-test"})),
    ]);
    let document = tool_result(&responses[1]);
    assert_eq!(document["revision"], 1);
    let task = tool_result(&responses[2]);
    assert_eq!(task["status"], "todo");
    let event = tool_result(&responses[3]);
    assert_eq!(event["kind"], "decision");
    let workspace = run(&temp, &["show", project_id]);
    assert!(workspace["documents"].as_array().unwrap().iter().any(|doc| doc["title"] == "Recherche MCP"));
    assert_eq!(workspace["summary"]["tasks"]["todo"], 1);
    assert!(workspace["events"].as_array().unwrap().iter().any(|entry| entry["summary"] == "Choix validé via MCP"));
}

#[test]
fn mcp_structured_content_is_always_an_object() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("strict-repo");
    std::fs::create_dir(&repo).unwrap();
    let responses = mcp_session(&temp, &[
        json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}),
        json!({"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}),
        mcp_tool(3, "project_start", json!({"repo_path":repo.display().to_string(),"agent":"strict-test"})),
        mcp_tool(4, "project_list", json!({})),
    ]);
    let tools = responses[1]["result"]["tools"].as_array().unwrap();
    for tool in tools {
        assert_eq!(tool["outputSchema"]["type"], "object", "outputSchema manquant pour {}", tool["name"]);
    }
    let project_list = tools.iter().find(|tool| tool["name"] == "project_list").unwrap();
    assert_eq!(project_list["outputSchema"]["properties"]["projects"]["type"], "array");
    let started = tool_result(&responses[2]);
    let project_id = started["project"]["id"].as_str().unwrap().to_string();

    // structuredContent doit être un objet JSON, même pour les listes.
    let list_result = &responses[3]["result"];
    assert_eq!(list_result["isError"], false);
    assert!(list_result["structuredContent"].is_object(), "structuredContent doit être un objet : {}", list_result["structuredContent"]);
    assert!(list_result["structuredContent"]["projects"].is_array());
    assert_eq!(list_result["structuredContent"]["projects"][0]["project"]["id"], project_id.as_str());
    let text: Value = serde_json::from_str(list_result["content"][0]["text"].as_str().unwrap()).unwrap();
    assert_eq!(text, list_result["structuredContent"]);

    let responses = mcp_session(&temp, &[
        json!({"jsonrpc":"2.0","id":10,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}),
        mcp_tool(11, "project_status", json!({"project_id": project_id})),
        mcp_tool(12, "document_write", json!({"project_id":project_id,"kind":"note","title":"Note stricte","markdown":"# Note","agent":"strict-test"})),
        mcp_tool(13, "task_create", json!({"project_id":project_id,"title":"Tâche stricte","agent":"strict-test"})),
    ]);
    for response in &responses[1..] {
        assert_eq!(response["result"]["isError"], false, "{response}");
        assert!(response["result"]["structuredContent"].is_object(), "structuredContent non objet : {response}");
    }
    let task_id = tool_result(&responses[3])["id"].as_str().unwrap().to_string();
    let responses = mcp_session(&temp, &[
        json!({"jsonrpc":"2.0","id":20,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}),
        mcp_tool(21, "task_update", json!({"task_id": task_id, "status":"in_progress", "agent":"strict-test"})),
        mcp_tool(22, "journal_append", json!({"project_id":project_id,"kind":"progress","summary":"Avancement strict","agent":"strict-test"})),
    ]);
    for response in &responses[1..] {
        assert_eq!(response["result"]["isError"], false, "{response}");
        assert!(response["result"]["structuredContent"].is_object(), "structuredContent non objet : {response}");
    }
}

struct ServerGuard(std::process::Child);
impl Drop for ServerGuard {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

#[test]
fn cli_discovers_the_running_service_and_uses_its_authenticated_api() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    let repo = temp.path().join("api-repo");
    std::fs::create_dir(&repo).unwrap();
    let server = Command::new(env!("CARGO_BIN_EXE_cairn"))
        .arg("--data-dir").arg(&data)
        .args(["serve", "--port", "0"])
        .env_remove("CAIRN_URL").env_remove("CAIRN_TOKEN")
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
        .spawn().unwrap();
    let _guard = ServerGuard(server);
    let runtime = data.join("agent.json");
    let deadline = Instant::now() + Duration::from_secs(10);
    while !runtime.exists() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(40));
    }
    let info: Value = serde_json::from_str(&std::fs::read_to_string(&runtime).expect("Le service doit publier son point de découverte")).unwrap();
    assert!(info["url"].as_str().unwrap().starts_with("http://127.0.0.1:"));
    assert!(info["token"].as_str().unwrap().len() >= 32);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(std::fs::metadata(&runtime).unwrap().permissions().mode() & 0o777, 0o600);
    }

    let call = |args: &[&str]| -> Value {
        let output = Command::new(env!("CARGO_BIN_EXE_cairn"))
            .arg("--data-dir").arg(&data)
            .args(args)
            .env_remove("CAIRN_URL").env_remove("CAIRN_TOKEN")
            .output().unwrap();
        assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
        serde_json::from_slice(&output.stdout).unwrap()
    };
    let project = call(&["start", "--path", repo.to_str().unwrap(), "--agent", "http-agent"]);
    let id = project["project"]["id"].as_str().unwrap();
    let document = call(&["doc", "--project", id, "--kind", "architecture", "--title", "Architecture", "--text", "Contrat HTTP validé.", "--agent", "http-agent"]);
    assert_eq!(document["revision"], 2);
    let workspace = call(&["show", id]);
    assert!(workspace["events"].as_array().unwrap().iter().any(|entry| entry["kind"] == "note" && entry["summary"].as_str().unwrap().contains("Architecture")));
    assert_eq!(workspace["summary"]["tasks"]["completion"], 0);
}

#[test]
fn stale_runtime_file_falls_back_to_local_sqlite() {
    let temp = tempfile::tempdir().unwrap();
    let data = temp.path().join("data");
    std::fs::create_dir_all(&data).unwrap();
    let repo = temp.path().join("stale-repo");
    std::fs::create_dir(&repo).unwrap();
    let closed_port = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    std::fs::write(data.join("agent.json"), serde_json::to_vec(&json!({
        "url": format!("http://127.0.0.1:{closed_port}"),
        "token": "jeton-obsolete-mais-non-vide",
        "version": "0.1.0"
    })).unwrap()).unwrap();
    let output = Command::new(env!("CARGO_BIN_EXE_cairn"))
        .arg("--data-dir").arg(&data)
        .args(["start", "--path", repo.to_str().unwrap(), "--agent", "fallback-agent"])
        .env_remove("CAIRN_URL").env_remove("CAIRN_TOKEN")
        .output().unwrap();
    assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
    let value: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(value["project"]["name"], "stale-repo");
}

fn run_raw(temp: &tempfile::TempDir, args: &[&str], stdin: Option<&str>, envs: &[(&str, &str)]) -> std::process::Output {
    let mut command = Command::new(env!("CARGO_BIN_EXE_cairn"));
    command
        .arg("--data-dir").arg(temp.path().join("data"))
        .arg("--local")
        .args(args)
        .env_remove("CAIRN_URL").env_remove("CAIRN_TOKEN").env_remove("CAIRN_AGENT")
        .env("CAIRN_LANG", "fr");
    for (key, value) in envs {
        command.env(key, value);
    }
    command
        .stdin(if stdin.is_some() { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = command.spawn().expect("Le binaire doit se lancer");
    if let Some(input) = stdin {
        child.stdin.as_mut().unwrap().write_all(input.as_bytes()).unwrap();
    }
    child.wait_with_output().unwrap()
}

#[test]
fn hooks_enforce_activity_before_a_session_can_end() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("hook-repo");
    std::fs::create_dir(&repo).unwrap();
    let repo_arg = repo.to_str().unwrap();

    let start = run_raw(&temp, &["hook", "session-start", "--path", repo_arg, "--agent", "claude"], None, &[]);
    assert!(start.status.success(), "{}", String::from_utf8_lossy(&start.stderr));
    let text = String::from_utf8_lossy(&start.stdout);
    assert!(text.contains("Cairn"), "{text}");
    assert!(text.contains("hook Stop"), "{text}");

    // Le hook Stop lit le JSON de Claude Code sur stdin (cwd) et bloque sans trace.
    let payload = json!({"cwd": repo_arg, "session_id": "s1", "hook_event_name": "Stop"}).to_string();
    let blocked = run_raw(&temp, &["hook", "stop", "--agent", "claude"], Some(&payload), &[]);
    assert_eq!(blocked.status.code(), Some(2), "stderr: {}", String::from_utf8_lossy(&blocked.stderr));
    assert!(String::from_utf8_lossy(&blocked.stderr).contains("aucune trace"));

    // Un autre agent n'est pas concerné par la session de claude.
    let other = run_raw(&temp, &["hook", "stop", "--path", repo_arg, "--agent", "opencode"], None, &[]);
    assert!(other.status.success());

    // Une trace sans preuve ne suffit pas : le hook Stop réclame une preuve.
    let project = run(&temp, &["start", "--path", repo_arg, "--agent", "claude"]);
    let id = project["project"]["id"].as_str().unwrap();
    run(&temp, &["log", "--project", id, "--kind", "decision", "--summary", "Choix consigné", "--agent", "claude"]);
    let unproven = run_raw(&temp, &["hook", "stop", "--agent", "claude"], Some(&payload), &[]);
    assert_eq!(unproven.status.code(), Some(2), "stderr: {}", String::from_utf8_lossy(&unproven.stderr));
    assert!(String::from_utf8_lossy(&unproven.stderr).contains("preuve"));
    let unproven_check = run_raw(&temp, &["check", "--path", repo_arg, "--agent", "claude"], None, &[]);
    assert_eq!(unproven_check.status.code(), Some(1));
    let report: Value = serde_json::from_slice(&unproven_check.stdout).unwrap();
    assert_eq!(report["ok"], false);
    assert_eq!(report["evidence"], 0);

    // Une entrée de journal avec preuve débloque l'arrêt.
    run(&temp, &["log", "--project", id, "--kind", "decision", "--summary", "Choix prouvé", "--evidence", "commit abc1234", "--agent", "claude"]);
    let allowed = run_raw(&temp, &["hook", "stop", "--agent", "claude"], Some(&payload), &[]);
    assert!(allowed.status.success(), "stderr: {}", String::from_utf8_lossy(&allowed.stderr));

    // `check` reflète le même état.
    let check = run_raw(&temp, &["check", "--path", repo_arg, "--agent", "claude"], None, &[]);
    assert!(check.status.success());
    let report: Value = serde_json::from_slice(&check.stdout).unwrap();
    assert_eq!(report["ok"], true);
    assert!(report["events"].as_u64().unwrap() >= 1);
    assert!(report["evidence"].as_u64().unwrap() >= 1);

    // Sans activité, `check` sort en erreur.
    let empty = run_raw(&temp, &["check", "--path", repo_arg, "--agent", "codex"], None, &[]);
    assert_eq!(empty.status.code(), Some(1));
    let report: Value = serde_json::from_slice(&empty.stdout).unwrap();
    assert_eq!(report["ok"], false);
}

#[test]
fn install_merges_harness_configs_and_preserves_existing_entries() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("install-repo");
    std::fs::create_dir(&repo).unwrap();
    let home = temp.path().join("home");
    std::fs::create_dir(&home).unwrap();
    let home_arg = home.to_str().unwrap();
    let repo_arg = repo.to_str().unwrap();

    // Configs existantes à préserver.
    std::fs::write(repo.join(".mcp.json"), r#"{"mcpServers":{"autre":{"command":"autre","args":[]}}}"#).unwrap();
    std::fs::create_dir_all(repo.join(".claude")).unwrap();
    std::fs::write(repo.join(".claude/settings.json"), r#"{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"echo garde"}]}]}}"#).unwrap();
    std::fs::write(repo.join("opencode.json"), r#"{"instructions":["/existant.md"],"mcp":{"servers":{"browse":{"type":"local","command":["browse","mcp"]}}}}"#).unwrap();

    let output = run_raw(&temp, &["install", "--harness", "all", "--path", repo_arg], None, &[("HOME", home_arg)]);
    assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
    let actions: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert!(actions.as_array().unwrap().iter().any(|action| action["harness"] == "claude" && action["path"].as_str().unwrap().ends_with(".mcp.json")));

    let mcp: Value = serde_json::from_str(&std::fs::read_to_string(repo.join(".mcp.json")).unwrap()).unwrap();
    assert_eq!(mcp["mcpServers"]["autre"]["command"], "autre");
    assert_eq!(mcp["mcpServers"]["cairn"]["args"][0], "mcp");
    let settings: Value = serde_json::from_str(&std::fs::read_to_string(repo.join(".claude/settings.json")).unwrap()).unwrap();
    let stop = settings["hooks"]["Stop"].as_array().unwrap();
    assert_eq!(stop.len(), 2);
    assert_eq!(stop[0]["hooks"][0]["command"], "echo garde");
    assert!(stop[1]["hooks"][0]["command"].as_str().unwrap().contains("hook stop --agent claude"));
    assert_eq!(settings["hooks"]["SessionStart"].as_array().unwrap().len(), 1);

    let opencode: Value = serde_json::from_str(&std::fs::read_to_string(repo.join("opencode.json")).unwrap()).unwrap();
    assert_eq!(opencode["mcp"]["servers"]["browse"]["command"][0], "browse");
    assert_eq!(opencode["mcp"]["servers"]["cairn"]["type"], "local");
    assert_eq!(opencode["instructions"].as_array().unwrap().len(), 2);
    assert!(repo.join(".cairn/instructions.md").exists());

    let codex = std::fs::read_to_string(home.join(".codex/config.toml")).unwrap();
    assert!(codex.contains("[mcp_servers.cairn]"));
    let agents = std::fs::read_to_string(repo.join("AGENTS.md")).unwrap();
    assert!(agents.contains("<!-- cairn:start -->"));
    assert!(std::fs::read_to_string(repo.join(".cursor/mcp.json")).unwrap().contains("cairn"));
    assert!(std::fs::read_to_string(home.join(".codeium/windsurf/mcp_config.json")).unwrap().contains("cairn"));
    assert!(std::fs::read_to_string(home.join(".gemini/settings.json")).unwrap().contains("cairn"));
    assert!(repo.join(".windsurf/rules/cairn.md").exists());
    assert!(repo.join("GEMINI.md").exists());

    // Capy : plugin Agent Plugins 1.1.0 (manifeste, MCP stdio, hooks natifs) + import MCP.
    let plugin: Value = serde_json::from_str(&std::fs::read_to_string(repo.join(".cairn/capy-plugin/plugin.json")).unwrap()).unwrap();
    assert_eq!(plugin["$schema"], "https://agent-plugins.org/schemas/1.1.0/plugin.schema.json");
    assert_eq!(plugin["name"], "cairn");
    assert_eq!(plugin["extensions"]["ai.capy"]["hooks"], "./hooks.ts");
    let capy_mcp: Value = serde_json::from_str(&std::fs::read_to_string(repo.join(".cairn/capy-plugin/mcp.json")).unwrap()).unwrap();
    assert_eq!(capy_mcp["$schema"], "https://agent-plugins.org/schemas/1.1.0/mcp.schema.json");
    assert_eq!(capy_mcp["mcpServers"]["cairn"]["type"], "stdio");
    assert_eq!(capy_mcp["mcpServers"]["cairn"]["command"], "cairn");
    assert_eq!(capy_mcp["mcpServers"]["cairn"]["args"][0], "mcp");
    let hooks = std::fs::read_to_string(repo.join(".cairn/capy-plugin/hooks.ts")).unwrap();
    assert!(hooks.contains("definePlugin"));
    assert!(hooks.contains("sessionStart"));
    assert!(hooks.contains("\"hook\", \"stop\""));
    let import: Value = serde_json::from_str(&std::fs::read_to_string(repo.join(".cairn/capy-mcp.json")).unwrap()).unwrap();
    assert_eq!(import["mcpServers"]["cairn"]["args"][0], "mcp");
    assert!(actions.as_array().unwrap().iter().any(|action| action["harness"] == "capy" && action["path"].as_str().unwrap().ends_with("plugin.json")));

    // Deuxième passage : rien ne change.
    let again = run_raw(&temp, &["install", "--harness", "all", "--path", repo_arg], None, &[("HOME", home_arg)]);
    assert!(again.status.success());
    let actions: Value = serde_json::from_slice(&again.stdout).unwrap();
    assert!(actions.as_array().unwrap().iter().all(|action| action["status"] == "unchanged"), "{actions}");

    // --print n'écrit rien.
    let preview_repo = temp.path().join("preview-repo");
    std::fs::create_dir(&preview_repo).unwrap();
    let preview = run_raw(&temp, &["install", "--harness", "cursor", "--path", preview_repo.to_str().unwrap(), "--print"], None, &[("HOME", home_arg)]);
    assert!(preview.status.success());
    assert!(!preview_repo.join(".cursor").exists());
    let actions: Value = serde_json::from_slice(&preview.stdout).unwrap();
    assert!(actions[0]["content"].as_str().unwrap().contains("cairn"));
}

#[test]
fn setup_messages_follow_the_selected_language() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("english-repo");
    std::fs::create_dir(&repo).unwrap();
    let repo_arg = repo.to_str().unwrap();
    let home = temp.path().join("home");
    std::fs::create_dir(&home).unwrap();

    let start = run_raw(&temp, &["hook", "session-start", "--path", repo_arg, "--agent", "claude"], None, &[("CAIRN_LANG", "en")]);
    assert!(start.status.success(), "{}", String::from_utf8_lossy(&start.stderr));
    let text = String::from_utf8_lossy(&start.stdout);
    assert!(text.contains("required project memory"), "{text}");
    assert!(text.contains("Stop hook blocks"), "{text}");

    let blocked = run_raw(&temp, &["hook", "stop", "--path", repo_arg, "--agent", "claude"], None, &[("CAIRN_LANG", "en")]);
    assert_eq!(blocked.status.code(), Some(2));
    assert!(String::from_utf8_lossy(&blocked.stderr).contains("no trace of your work"));

    let check = run_raw(&temp, &["check", "--path", repo_arg, "--agent", "claude"], None, &[("CAIRN_LANG", "en")]);
    assert_eq!(check.status.code(), Some(1));
    let report: Value = serde_json::from_slice(&check.stdout).unwrap();
    assert_eq!(report["message"], "No activity recorded since the session started.");

    let install = run_raw(&temp, &["install", "--harness", "codex", "--path", repo_arg], None, &[("CAIRN_LANG", "en"), ("HOME", home.to_str().unwrap())]);
    assert!(install.status.success(), "{}", String::from_utf8_lossy(&install.stderr));
    let agents = std::fs::read_to_string(repo.join("AGENTS.md")).unwrap();
    assert!(agents.contains("Agent obligations"), "{agents}");

    // La locale du système est utilisée quand CAIRN_LANG n'est pas défini.
    let system = run_raw(
        &temp,
        &["hook", "session-start", "--path", repo_arg, "--agent", "claude"],
        None,
        &[("CAIRN_LANG", ""), ("LC_ALL", ""), ("LC_MESSAGES", ""), ("LANG", "en_US.UTF-8")],
    );
    assert!(system.status.success());
    assert!(String::from_utf8_lossy(&system.stdout).contains("required project memory"));
}

#[test]
fn evidence_is_required_for_done_and_task_verify_records_it() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("evidence-repo");
    std::fs::create_dir(&repo).unwrap();
    let project = run(&temp, &["start", "--path", repo.to_str().unwrap(), "--agent", "ev-test"]);
    let id = project["project"]["id"].as_str().unwrap();
    let task = run(&temp, &["task", "new", "--project", id, "--title", "Prouver le correctif", "--agent", "ev-test"]);
    let task_id = task["id"].as_str().unwrap();
    let refused = run_raw(&temp, &["task", "set", task_id, "--status", "done", "--reason", "Fini", "--agent", "ev-test"], None, &[]);
    assert!(!refused.status.success());
    assert!(String::from_utf8_lossy(&refused.stderr).contains("preuve"));
    let review = run(&temp, &["task", "set", task_id, "--status", "review", "--agent", "ev-test"]);
    assert_eq!(review["status"], "review");
    let workspace = run(&temp, &["show", id]);
    assert_eq!(workspace["summary"]["tasks"]["review"], 1);
    let verified = run(&temp, &["task", "verify", task_id, "--evidence", "commit abc1234 · cargo test", "--agent", "ev-test"]);
    assert_eq!(verified["status"], "done");
    assert_eq!(verified["evidence"], "commit abc1234 · cargo test");
    let workspace = run(&temp, &["show", id]);
    assert_eq!(workspace["summary"]["tasks"]["done"], 1);
    assert_eq!(workspace["summary"]["tasks"]["review"], 0);
    let journal = std::fs::read_to_string(temp.path().join("data").join("projects").join(id).join("journal.md")).unwrap();
    assert!(journal.contains("commit abc1234"));
}

#[test]
fn search_resume_git_and_document_restore_work() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("git-repo");
    std::fs::create_dir(&repo).unwrap();
    let git = |args: &[&str]| {
        let output = Command::new("git").arg("-C").arg(&repo).args(args).output().unwrap();
        assert!(output.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&output.stderr));
        output
    };
    git(&["init", "-q"]);
    git(&["-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-q", "-m", "Premier commit"]);
    std::fs::write(repo.join("notes.txt"), "brouillon").unwrap();
    let project = run(&temp, &["start", "--path", repo.to_str().unwrap(), "--agent", "git-test"]);
    let id = project["project"]["id"].as_str().unwrap();
    let git_info = run(&temp, &["git", id]);
    assert_eq!(git_info["repo"], true);
    assert_eq!(git_info["subject"], "Premier commit");
    assert_eq!(git_info["dirty"], true);
    assert!(git_info["changed_files"].as_array().unwrap().iter().any(|file| file.as_str().unwrap().contains("notes.txt")));
    assert!(git_info["branch"].as_str().is_some());

    let first = run(&temp, &["doc", "--project", id, "--kind", "prd", "--title", "PRD", "--text", "Version initiale du besoin", "--agent", "git-test"]);
    assert_eq!(first["revision"], 2);
    let second = run(&temp, &["doc", "--project", id, "--kind", "prd", "--title", "PRD", "--text", "Version réécrite du besoin", "--agent", "git-test"]);
    assert_eq!(second["revision"], 3);
    let restored = run(&temp, &["doc", "restore", second["id"].as_str().unwrap(), "--revision", "2", "--agent", "git-test"]);
    assert_eq!(restored["revision"], 4);
    assert!(restored["markdown"].as_str().unwrap().contains("Version initiale du besoin"));
    let workspace = run(&temp, &["show", id]);
    assert!(workspace["documents"].as_array().unwrap().iter().any(|doc| doc["kind"] == "prd" && doc["revision"] == 4));

    let task = run(&temp, &["task", "new", "--project", id, "--title", "Chercher aiguille", "--details", "mot-clé unique zébulon", "--agent", "git-test"]);
    run(&temp, &["log", "--project", id, "--kind", "decision", "--summary", "Décision zébulon", "--evidence", "commit abc1234", "--agent", "git-test"]);
    let results = run(&temp, &["search", "zébulon", "--project", id]);
    assert_eq!(results["tasks"].as_array().unwrap().len(), 1);
    assert_eq!(results["tasks"][0]["id"], task["id"]);
    assert!(results["events"].as_array().unwrap().iter().any(|event| event["summary"] == "Décision zébulon"));
    assert!(results["documents"].as_array().unwrap().is_empty());

    let resume = run_raw(&temp, &["resume", id], None, &[]);
    assert!(resume.status.success(), "{}", String::from_utf8_lossy(&resume.stderr));
    let text = String::from_utf8_lossy(&resume.stdout);
    assert!(text.contains("Reprise de contexte"), "{text}");
    assert!(text.contains("Décision zébulon"), "{text}");
    assert!(text.contains("Chercher aiguille"), "{text}");
    let by_path = run_raw(&temp, &["resume", "--path", repo.to_str().unwrap()], None, &[]);
    assert!(by_path.status.success(), "{}", String::from_utf8_lossy(&by_path.stderr));
    assert!(String::from_utf8_lossy(&by_path.stdout).contains("Reprise de contexte"));
}

#[test]
fn backup_and_restore_roundtrip() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("backup-repo");
    std::fs::create_dir(&repo).unwrap();
    let project = run(&temp, &["start", "--path", repo.to_str().unwrap(), "--agent", "backup-test"]);
    let id = project["project"]["id"].as_str().unwrap();
    run(&temp, &["log", "--project", id, "--kind", "decision", "--summary", "Avant sauvegarde", "--evidence", "commit 111", "--agent", "backup-test"]);
    let backup_path = temp.path().join("sauvegarde.sqlite3");
    let backup = run(&temp, &["backup", "--output", backup_path.to_str().unwrap()]);
    assert_eq!(backup["path"], backup_path.to_str().unwrap());
    assert!(backup["bytes"].as_u64().unwrap() > 0);
    assert!(backup_path.exists());

    run(&temp, &["log", "--project", id, "--kind", "decision", "--summary", "Après sauvegarde", "--evidence", "commit 222", "--agent", "backup-test"]);
    let workspace = run(&temp, &["show", id]);
    assert!(workspace["events"].as_array().unwrap().iter().any(|event| event["summary"] == "Après sauvegarde"));

    let restored = run(&temp, &["restore", backup_path.to_str().unwrap()]);
    assert_eq!(restored["restored"], true);
    assert_eq!(restored["projects"], 1);
    let workspace = run(&temp, &["show", id]);
    assert!(workspace["events"].as_array().unwrap().iter().any(|event| event["summary"] == "Avant sauvegarde"));
    assert!(!workspace["events"].as_array().unwrap().iter().any(|event| event["summary"] == "Après sauvegarde"));
}

#[test]
fn doctor_reports_a_healthy_local_setup() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("doctor-repo");
    std::fs::create_dir(&repo).unwrap();
    run(&temp, &["start", "--path", repo.to_str().unwrap(), "--agent", "doctor-test"]);
    let report = run(&temp, &["doctor"]);
    assert_eq!(report["ok"], true, "{report}");
    assert_eq!(report["version"], env!("CARGO_PKG_VERSION"));
    let checks = report["checks"].as_array().unwrap();
    for name in ["data_dir", "database", "git", "api", "harnesses"] {
        assert!(checks.iter().any(|check| check["name"] == name && check["ok"] == true), "check {name} manquant : {report}");
    }
}

#[test]
fn mcp_context_pack_and_evidence_roundtrip() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("mcp-context-repo");
    std::fs::create_dir(&repo).unwrap();
    let responses = mcp_session(&temp, &[
        json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}),
        mcp_tool(2, "project_start", json!({"repo_path":repo.display().to_string(),"agent":"mcp-test"})),
    ]);
    let project_id = tool_result(&responses[1])["project"]["id"].as_str().unwrap().to_string();
    let responses = mcp_session(&temp, &[
        json!({"jsonrpc":"2.0","id":10,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}),
        mcp_tool(11, "task_create", json!({"project_id":project_id,"title":"Tâche MCP à prouver","agent":"mcp-test"})),
        mcp_tool(12, "journal_append", json!({"project_id":project_id,"kind":"decision","summary":"Décision MCP","evidence":"commit deadbee","agent":"mcp-test"})),
        mcp_tool(13, "task_create", json!({"project_id":project_id,"title":"Sans preuve","agent":"mcp-test"})),
    ]);
    let task_id = tool_result(&responses[1])["id"].as_str().unwrap().to_string();
    let unproven_id = tool_result(&responses[3])["id"].as_str().unwrap().to_string();
    let responses = mcp_session(&temp, &[
        json!({"jsonrpc":"2.0","id":20,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}),
        mcp_tool(21, "task_update", json!({"task_id":task_id,"status":"review","agent":"mcp-test"})),
        mcp_tool(22, "task_update", json!({"task_id":task_id,"status":"done","reason":"Vérifié","evidence":"cargo test : 12 verts","agent":"mcp-test"})),
        mcp_tool(23, "context_pack", json!({"project_id":project_id})),
        mcp_tool(24, "task_update", json!({"task_id":unproven_id,"status":"done","agent":"mcp-test"})),
    ]);
    let review = tool_result(&responses[1]);
    assert_eq!(review["status"], "review");
    let done = tool_result(&responses[2]);
    assert_eq!(done["status"], "done");
    assert_eq!(done["evidence"], "cargo test : 12 verts");
    let pack = tool_result(&responses[3]);
    assert!(pack["markdown"].as_str().unwrap().contains("Décision MCP"));
    assert!(pack["markdown"].as_str().unwrap().contains("Tâche MCP à prouver"));
    assert!(responses[3]["result"]["structuredContent"].is_object());
    assert_eq!(responses[4]["result"]["isError"], true, "done sans preuve doit être refusé : {}", responses[4]);
}

#[test]
fn capy_install_is_idempotent_and_print_writes_nothing() {
    let temp = tempfile::tempdir().unwrap();
    let repo = temp.path().join("capy-repo");
    std::fs::create_dir(&repo).unwrap();
    let repo_arg = repo.to_str().unwrap();
    let preview = run_raw(&temp, &["install", "--harness", "capy", "--path", repo_arg, "--print"], None, &[]);
    assert!(preview.status.success(), "{}", String::from_utf8_lossy(&preview.stderr));
    assert!(!repo.join(".cairn").exists());
    assert!(!repo.join("AGENTS.md").exists());
    let actions: Value = serde_json::from_slice(&preview.stdout).unwrap();
    assert!(actions.as_array().unwrap().iter().all(|action| action["harness"] == "capy"));
    assert!(actions.as_array().unwrap().iter().any(|action| action["path"].as_str().unwrap().ends_with("hooks.ts") && action["content"].as_str().unwrap().contains("sessionStart")));

    let first = run_raw(&temp, &["install", "--harness", "capy", "--path", repo_arg], None, &[]);
    assert!(first.status.success(), "{}", String::from_utf8_lossy(&first.stderr));
    let actions: Value = serde_json::from_slice(&first.stdout).unwrap();
    assert!(actions.as_array().unwrap().iter().all(|action| action["status"] == "created"), "{actions}");
    let hooks = std::fs::read_to_string(repo.join(".cairn/capy-plugin/hooks.ts")).unwrap();
    assert!(hooks.contains("\"hook\", \"session-start\""));
    assert!(hooks.contains("\"hook\", \"stop\""));
    assert!(hooks.contains("\"--agent\", \"capy\""));
    let second = run_raw(&temp, &["install", "--harness", "capy", "--path", repo_arg], None, &[]);
    assert!(second.status.success());
    let actions: Value = serde_json::from_slice(&second.stdout).unwrap();
    assert!(actions.as_array().unwrap().iter().all(|action| action["status"] == "unchanged"), "{actions}");
}
