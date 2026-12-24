//! Minimal Model Context Protocol server over stdio. No cloud, no sdk shim.
//! It accepts newline-delimited JSON as well as Content-Length framed messages.
use crate::{AgentClient, harness::{Lang, lang}, model::*};
use anyhow::{Context, Result, bail};
use serde_json::{Value, json};
use std::io::{self, BufRead, Write};
use uuid::Uuid;

pub fn run(client: AgentClient) -> Result<()> {
    let stdin = io::stdin();
    let mut input = stdin.lock();
    let stdout = io::stdout();
    let mut output = stdout.lock();
    loop {
        let Some(message) = read_message(&mut input)? else { break; };
        let message: Value = match serde_json::from_str(message.trim()) {
            Ok(message) => message,
            Err(error) => {
                write_json(&mut output, &error_response(Value::Null, -32700, error.to_string()))?;
                continue;
            }
        };
        let id = message.get("id").cloned();
        if message.get("method").and_then(Value::as_str) == Some("notifications/initialized") { continue; }
        let Some(id) = id else { continue; };
        let response = match dispatch(&client, message.get("method").and_then(Value::as_str).unwrap_or(""), message.get("params").cloned().unwrap_or_else(|| json!({}))) {
            Ok(result) => json!({"jsonrpc":"2.0", "id":id, "result":result}),
            Err(error) => error_response(id, -32602, error.to_string()),
        };
        write_json(&mut output, &response)?;
    }
    Ok(())
}

fn dispatch(client: &AgentClient, method: &str, params: Value) -> Result<Value> {
    match method {
        "ping" => Ok(json!({})),
        "initialize" => Ok(json!({
            "protocolVersion": params.get("protocolVersion").and_then(Value::as_str).unwrap_or("2024-11-05"),
            "capabilities": {"tools":{"listChanged":false}},
            "serverInfo": {"name":"cairn", "version":crate::VERSION},
            "instructions": match lang() {
                Lang::Fr => "Au début du travail, appeler project_start avec le dépôt courant, puis context_pack pour reprendre le contexte (décisions, tâches en cours, documents clés). Maintenir PRD, design et architecture. Créer et mettre à jour les tâches avec leurs motifs; une tâche done exige une preuve vérifiable (commit, test, fichier) via evidence. Journaliser décisions, problèmes et résultats avec leur preuve. Avant de terminer, vérifier avec `cairn check` qu'au moins une trace avec preuve a été enregistrée. Ne pas prétendre à un statut non vérifié.",
                Lang::En => "At the start of every session, call project_start with the current repository, then context_pack to reload context (decisions, tasks in progress, key documents). Keep PRD, design and architecture up to date. Create and update tasks with their reasons; a done task requires verifiable evidence (commit, test, file) through evidence. Journal decisions, problems and results with their evidence. Before finishing, check with `cairn check` that at least one trace with evidence has been recorded. Never claim an unverified status.",
            }
        })),
        "tools/list" => Ok(json!({"tools":tools()})),
        "tools/call" => {
            let name = params.get("name").and_then(Value::as_str).context("Nom d’outil MCP manquant")?;
            let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
            match tool_call(client, name, args) {
                // Le protocole MCP exige un objet JSON dans structuredContent :
                // les clients stricts rejettent les tableaux nus.
                Ok(value) if value.is_object() => Ok(json!({"content":[{"type":"text", "text":serde_json::to_string_pretty(&value)?}], "structuredContent":value, "isError":false})),
                Ok(_) => Ok(json!({"content":[{"type":"text", "text":"Résultat MCP invalide : structuredContent doit être un objet JSON."}], "isError":true})),
                Err(error) => Ok(json!({"content":[{"type":"text", "text":error.to_string()}], "isError":true})),
            }
        }
        _ => bail!("Méthode MCP inconnue : {method}"),
    }
}

fn tool_call(client: &AgentClient, name: &str, args: Value) -> Result<Value> {
    let value = match name {
        "project_list" => json!({ "projects": client.projects()? }),
        "project_start" => serde_json::to_value(client.start(StartProject {
            name: optional_string(&args, "name")?,
            repo_path: required_string(&args, "repo_path")?,
            agent: required_string(&args, "agent")?,
        })?)?,
        "project_status" => serde_json::to_value(client.workspace(required_uuid(&args, "project_id")?)?)?,
        "document_write" => serde_json::to_value(client.write_document(WriteDocument {
            project_id: required_uuid(&args, "project_id")?,
            kind: required_string(&args, "kind")?.parse()?,
            title: required_string(&args, "title")?,
            markdown: required_string(&args, "markdown")?,
            agent: required_string(&args, "agent")?,
            document_id: optional_uuid(&args, "document_id")?,
            append: args.get("append").and_then(Value::as_bool).unwrap_or(false),
        })?)?,
        "task_create" => serde_json::to_value(client.create_task(NewTask {
            project_id: required_uuid(&args, "project_id")?, title: required_string(&args, "title")?,
            details: optional_string(&args, "details")?.unwrap_or_default(), agent: required_string(&args, "agent")?,
        })?)?,
        "task_update" => serde_json::to_value(client.update_task(required_uuid(&args, "task_id")?, UpdateTask {
            status: required_string(&args, "status")?.parse()?, reason: optional_string(&args, "reason")?.unwrap_or_default(),
            evidence: optional_string(&args, "evidence")?.unwrap_or_default(),
            agent: required_string(&args, "agent")?,
        })?)?,
        "journal_append" => serde_json::to_value(client.append_event(NewEvent {
            project_id: required_uuid(&args, "project_id")?, task_id: optional_uuid(&args, "task_id")?,
            kind: required_string(&args, "kind")?.parse()?, summary: required_string(&args, "summary")?,
            details: optional_string(&args, "details")?.unwrap_or_default(),
            evidence: optional_string(&args, "evidence")?.unwrap_or_default(),
            agent: required_string(&args, "agent")?,
        })?)?,
        "context_pack" => {
            let project_id = required_uuid(&args, "project_id")?;
            let resume = client.resume(project_id)?;
            json!({ "markdown": resume.markdown })
        }
        _ => bail!("Outil MCP inconnu : {name}"),
    };
    Ok(value)
}

fn required_string(args: &Value, key: &str) -> Result<String> { args.get(key).and_then(Value::as_str).map(ToOwned::to_owned).with_context(|| format!("Argument requis : {key}")) }
fn optional_string(args: &Value, key: &str) -> Result<Option<String>> {
    match args.get(key).filter(|v| !v.is_null()) { Some(Value::String(value)) => Ok(Some(value.clone())), Some(_) => bail!("{key} doit être une chaîne"), None => Ok(None) }
}
fn required_uuid(args: &Value, key: &str) -> Result<Uuid> { Ok(Uuid::parse_str(&required_string(args, key)?).with_context(|| format!("UUID invalide : {key}"))?) }
fn optional_uuid(args: &Value, key: &str) -> Result<Option<Uuid>> { optional_string(args, key)?.map(|value| Uuid::parse_str(&value).with_context(|| format!("UUID invalide : {key}"))).transpose() }

fn schema(required: &[&str], properties: Value) -> Value { json!({"type":"object", "properties":properties, "required":required, "additionalProperties":false}) }
fn output_schema(required: &[&str], properties: Value) -> Value { json!({"type":"object", "properties":properties, "required":required}) }
fn tools() -> Vec<Value> {
    let agent = json!({"type":"string", "description":"Identité de l’agent, par exemple river-pilot, claude ou opencode"});
    let project_id = json!({"type":"string", "format":"uuid"});
    let title = json!({"type":"string", "minLength":1, "maxLength":500});
    let project_summary = json!({"type":"object", "properties":{"project":{"type":"object"}, "tasks":{"type":"object"}, "event_count":{"type":"integer"}, "problem_count":{"type":"integer"}, "agents":{"type":"array", "items":{"type":"string"}}}, "required":["project","tasks"]});
    let task_output = output_schema(&["id","title","status"], json!({"id":{"type":"string"}, "project_id":{"type":"string"}, "title":{"type":"string"}, "details":{"type":"string"}, "status":{"type":"string"}, "reason":{"type":"string"}, "evidence":{"type":"string"}, "agent":{"type":"string"}}));
    vec![
        json!({"name":"project_list", "description":"Lister les espaces de projets et leur productivité.", "inputSchema":schema(&[], json!({})), "outputSchema":output_schema(&["projects"], json!({"projects":{"type":"array", "items":project_summary}}))}),
        json!({"name":"project_start", "description":"Créer ou reprendre l’espace du dépôt courant. À appeler au début de chaque session.", "inputSchema":schema(&["repo_path","agent"], json!({"repo_path":{"type":"string","description":"Chemin absolu du dépôt de code"}, "name":{"type":"string"}, "agent":agent})), "outputSchema":output_schema(&["project","tasks"], json!({"project":{"type":"object"}, "tasks":{"type":"object"}, "event_count":{"type":"integer"}, "problem_count":{"type":"integer"}, "agents":{"type":"array", "items":{"type":"string"}}}))}),
        json!({"name":"project_status", "description":"Consulter documents, tâches, problèmes et activité.", "inputSchema":schema(&["project_id"], json!({"project_id":project_id})), "outputSchema":output_schema(&["summary","documents","tasks","events"], json!({"summary":{"type":"object"}, "documents":{"type":"array", "items":{"type":"object"}}, "tasks":{"type":"array", "items":{"type":"object"}}, "events":{"type":"array", "items":{"type":"object"}}}))}),
        json!({"name":"document_write", "description":"Mettre à jour PRD, design, architecture, ou créer une note. Les révisions sont conservées.", "inputSchema":schema(&["project_id","kind","title","markdown","agent"], json!({"project_id":project_id,"kind":{"type":"string","enum":["prd","design","architecture","note"]},"title":title,"markdown":{"type":"string"},"agent":agent,"document_id":{"type":"string","description":"Obligatoire pour modifier une note existante"},"append":{"type":"boolean"}})), "outputSchema":output_schema(&["id","kind","title","markdown","revision"], json!({"id":{"type":"string"}, "project_id":{"type":"string"}, "kind":{"type":"string"}, "title":{"type":"string"}, "markdown":{"type":"string"}, "agent":{"type":"string"}, "revision":{"type":"integer"}}))}),
        json!({"name":"task_create", "description":"Planifier une tâche vérifiable.", "inputSchema":schema(&["project_id","title","agent"], json!({"project_id":project_id,"title":title,"details":{"type":"string"},"agent":agent})), "outputSchema":task_output.clone()}),
        json!({"name":"task_update", "description":"Mettre à jour le statut d’une tâche. Un motif est obligatoire si bloquée ou refusée ; une preuve vérifiable (commit, test, fichier) est obligatoire si terminée.", "inputSchema":schema(&["task_id","status","agent"], json!({"task_id":{"type":"string","format":"uuid"},"status":{"type":"string","enum":["todo","in_progress","review","blocked","done","declined"]},"reason":{"type":"string"},"evidence":{"type":"string","description":"Preuve vérifiable : commit, test, fichier"},"agent":agent})), "outputSchema":task_output}),
        json!({"name":"journal_append", "description":"Journaliser un progrès, une note, une décision ou un problème avec sa preuve vérifiable.", "inputSchema":schema(&["project_id","kind","summary","agent"], json!({"project_id":project_id,"kind":{"type":"string","enum":["progress","note","decision","problem"]},"summary":title,"details":{"type":"string"},"evidence":{"type":"string","description":"Preuve vérifiable : commit, test, fichier"},"task_id":{"type":"string","format":"uuid"},"agent":agent})), "outputSchema":output_schema(&["id","kind","summary"], json!({"id":{"type":"string"}, "project_id":{"type":"string"}, "kind":{"type":"string"}, "summary":{"type":"string"}, "details":{"type":"string"}, "evidence":{"type":"string"}, "agent":{"type":"string"}}))}),
        json!({"name":"context_pack", "description":"Reprendre le contexte d’un projet en Markdown : décisions récentes, tâches en cours, documents clés et activité récente.", "inputSchema":schema(&["project_id"], json!({"project_id":project_id})), "outputSchema":output_schema(&["markdown"], json!({"markdown":{"type":"string"}}))}),
    ]
}

fn read_message(input: &mut impl BufRead) -> Result<Option<String>> {
    let mut line = String::new();
    if input.read_line(&mut line)? == 0 { return Ok(None); }
    if line.trim().is_empty() { return read_message(input); }
    if line.trim_start().starts_with('{') { return Ok(Some(line)); }
    if line.to_ascii_lowercase().starts_with("content-length:") {
        let length: usize = line.split(':').nth(1).context("Content-Length sans valeur")?.trim().parse()?;
        if length > 3_000_000 { bail!("Message MCP trop volumineux"); }
        let mut separator = String::new();
        loop { separator.clear(); if input.read_line(&mut separator)? == 0 || separator.trim().is_empty() { break; } }
        let mut buffer = vec![0; length];
        io::Read::read_exact(input, &mut buffer)?;
        return Ok(Some(String::from_utf8(buffer)?));
    }
    Ok(Some(line))
}
fn write_json(output: &mut impl Write, value: &Value) -> Result<()> { writeln!(output, "{value}")?; output.flush()?; Ok(()) }
fn error_response(id: Value, code: i64, message: String) -> Value { json!({"jsonrpc":"2.0", "id":id, "error":{"code":code, "message":message}}) }

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn accepts_newline_json() { let mut input = &b"{\"id\":1}\n"[..]; assert_eq!(read_message(&mut input).unwrap().unwrap(), "{\"id\":1}\n"); }
    #[test] fn accepts_content_length_framing() { let body = "{\"id\":2}"; let input = format!("Content-Length: {}\r\n\r\n{}", body.len(), body); let mut input = input.as_bytes(); assert_eq!(read_message(&mut input).unwrap().unwrap(), body); }
    #[test] fn every_tool_has_an_object_schema() {
        for tool in tools() {
            assert_eq!(tool["inputSchema"]["type"], "object", "inputSchema de {}", tool["name"]);
            assert_eq!(tool["outputSchema"]["type"], "object", "outputSchema de {}", tool["name"]);
        }
    }
    #[test] fn project_list_output_schema_requires_a_projects_array() {
        let tool = tools().into_iter().find(|tool| tool["name"] == "project_list").unwrap();
        assert_eq!(tool["outputSchema"]["properties"]["projects"]["type"], "array");
        assert_eq!(tool["outputSchema"]["required"], json!(["projects"]));
    }
}
