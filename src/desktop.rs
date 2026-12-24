use crate::{Store, api, client, model::*};
use anyhow::{Result, anyhow};
use serde::Serialize;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use tauri::State;
use uuid::Uuid;

struct AppState {
    store: Store,
}

#[derive(Serialize)]
struct AppInfo {
    version: String,
    data_dir: String,
    api_url: Option<String>,
    api_connected: bool,
    binary_path: String,
    mcp_command: String,
    cwd: String,
    harnesses: Vec<crate::harness::HarnessStatus>,
}

fn message(error: anyhow::Error) -> String {
    error.to_string()
}

#[tauri::command]
async fn list_projects(state: State<'_, AppState>) -> Result<Vec<ProjectSummary>, String> {
    state.store.list_projects().map_err(message)
}

#[tauri::command]
async fn workspace(state: State<'_, AppState>, project_id: Uuid) -> Result<Workspace, String> {
    state.store.workspace(project_id).map_err(message)
}

#[tauri::command]
async fn start_project(state: State<'_, AppState>, repo_path: String, name: Option<String>) -> Result<ProjectSummary, String> {
    state
        .store
        .start_project(StartProject { name, repo_path, agent: "moi".into() })
        .map_err(message)
}

#[tauri::command]
async fn write_document(
    state: State<'_, AppState>,
    project_id: Uuid,
    kind: DocumentKind,
    title: String,
    markdown: String,
    document_id: Option<Uuid>,
    append: bool,
) -> Result<Document, String> {
    state
        .store
        .write_document(WriteDocument { project_id, kind, title, markdown, agent: "moi".into(), document_id, append })
        .map_err(message)
}

#[tauri::command]
async fn revisions(state: State<'_, AppState>, document_id: Uuid) -> Result<Vec<Revision>, String> {
    state.store.revisions(document_id).map_err(message)
}

#[tauri::command]
async fn create_task(state: State<'_, AppState>, project_id: Uuid, title: String, details: String) -> Result<Task, String> {
    state
        .store
        .create_task(NewTask { project_id, title, details, agent: "moi".into() })
        .map_err(message)
}

#[tauri::command]
async fn update_task(state: State<'_, AppState>, id: Uuid, status: TaskStatus, reason: String) -> Result<Task, String> {
    state
        .store
        .update_task(id, UpdateTask { status, reason, agent: "moi".into() })
        .map_err(message)
}

#[tauri::command]
async fn add_event(
    state: State<'_, AppState>,
    project_id: Uuid,
    task_id: Option<Uuid>,
    kind: EventKind,
    summary: String,
    details: String,
) -> Result<WorkEvent, String> {
    state
        .store
        .add_event(NewEvent { project_id, task_id, kind, summary, details, agent: "moi".into() })
        .map_err(message)
}

#[tauri::command]
async fn app_info(state: State<'_, AppState>) -> Result<AppInfo, String> {
    let root = state.store.root();
    let mut api_url = None;
    let mut api_connected = false;
    if let Ok(contents) = std::fs::read_to_string(root.join("agent.json")) {
        if let Ok(info) = serde_json::from_str::<RuntimeInfo>(&contents) {
            api_url = Some(info.url);
            api_connected = matches!(crate::AgentClient::discover(state.store.clone(), false), Ok(crate::AgentClient::Http { .. }));
        }
    }
    let binary_path = std::env::current_exe().map(|path| path.display().to_string()).unwrap_or_else(|_| "cairn".into());
    let mcp_command = format!("{binary_path} mcp");
    let cwd = std::env::current_dir().map(|path| path.display().to_string()).unwrap_or_default();
    let harnesses = crate::harness::detect(std::path::Path::new(&cwd));
    Ok(AppInfo {
        version: crate::VERSION.to_string(),
        data_dir: root.display().to_string(),
        api_url,
        api_connected,
        binary_path,
        mcp_command,
        cwd,
        harnesses,
    })
}

pub fn run(store: Store, port: u16) -> Result<()> {
    start_api_if_needed(store.clone(), port);
    tauri::Builder::default()
        .manage(AppState { store })
        .invoke_handler(tauri::generate_handler![
            list_projects,
            workspace,
            start_project,
            write_document,
            revisions,
            create_task,
            update_task,
            add_event,
            app_info
        ])
        .run(tauri::generate_context!())
        .map_err(|error| anyhow!(error.to_string()))
}

fn start_api_if_needed(store: Store, port: u16) {
    // Only an existing HTTP runtime endpoint counts as a running server. A
    // local-only client never means that an API is already listening.
    if store.root().join("agent.json").exists() {
        if let Ok(agent) = crate::AgentClient::discover(store.clone(), false) {
            if matches!(agent, crate::AgentClient::Http { .. }) && agent.projects().is_ok() {
                return;
            }
        }
    }
    std::thread::Builder::new()
        .name("cairn-agent-api".into())
        .spawn(move || {
            let runtime = match tokio::runtime::Builder::new_multi_thread().enable_all().build() {
                Ok(runtime) => runtime,
                Err(error) => {
                    tracing::error!("Impossible de démarrer le runtime local : {error}");
                    return;
                }
            };
            runtime.block_on(async move {
                let address = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), port);
                let listener = match tokio::net::TcpListener::bind(address).await {
                    Ok(listener) => listener,
                    Err(error) => {
                        tracing::error!("API locale indisponible : {error}");
                        return;
                    }
                };
                let url = format!("http://{}", listener.local_addr().expect("Adresse du serveur local"));
                let token = Uuid::new_v4().simple().to_string();
                if let Err(error) = client::write_runtime_file(store.root(), url, token.clone()) {
                    tracing::error!("Impossible d’enregistrer l’API agent : {error}");
                    return;
                }
                tracing::info!("API agent disponible pour les outils locaux");
                if let Err(error) = axum::serve(listener, api::router(store.clone(), token)).await {
                    tracing::error!("API agent arrêtée : {error}");
                }
                client::remove_runtime_file(store.root());
            });
        })
        .expect("Création du thread de l’API agent");
}
