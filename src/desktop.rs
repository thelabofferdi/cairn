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
async fn update_task(state: State<'_, AppState>, id: Uuid, status: TaskStatus, reason: String, evidence: Option<String>) -> Result<Task, String> {
    state
        .store
        .update_task(id, UpdateTask { status, reason, evidence: evidence.unwrap_or_default(), agent: "moi".into() })
        .map_err(message)
}

#[tauri::command]
async fn verify_task(state: State<'_, AppState>, id: Uuid, evidence: String, reason: Option<String>) -> Result<Task, String> {
    state
        .store
        .update_task(id, UpdateTask { status: TaskStatus::Done, reason: reason.unwrap_or_default(), evidence, agent: "moi".into() })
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
    evidence: Option<String>,
) -> Result<WorkEvent, String> {
    state
        .store
        .add_event(NewEvent { project_id, task_id, kind, summary, details, evidence: evidence.unwrap_or_default(), agent: "moi".into() })
        .map_err(message)
}

#[tauri::command]
async fn resume(state: State<'_, AppState>, project_id: Uuid) -> Result<String, String> {
    state.store.resume_markdown(project_id).map_err(message)
}

#[tauri::command]
async fn search(state: State<'_, AppState>, query: String, project_id: Option<Uuid>) -> Result<SearchResults, String> {
    state.store.search(&query, project_id).map_err(message)
}

#[tauri::command]
async fn git_info(state: State<'_, AppState>, project_id: Uuid) -> Result<GitInfo, String> {
    let workspace = state.store.workspace(project_id).map_err(message)?;
    Ok(crate::storage::git_info(std::path::Path::new(&workspace.summary.project.repo_path)))
}

#[tauri::command]
async fn restore_revision(state: State<'_, AppState>, document_id: Uuid, revision: u64) -> Result<Document, String> {
    state.store.restore_revision(document_id, revision, "moi").map_err(message)
}

#[tauri::command]
async fn doctor(state: State<'_, AppState>) -> Result<DoctorReport, String> {
    crate::harness::doctor(&state.store).map_err(message)
}

fn project_dir(state: &AppState, project_id: Option<Uuid>) -> Result<std::path::PathBuf, String> {
    if let Some(id) = project_id {
        let projects = state.store.list_projects().map_err(message)?;
        if let Some(summary) = projects.into_iter().find(|summary| summary.project.id == id) {
            return Ok(std::path::PathBuf::from(summary.project.repo_path));
        }
        return Err("Projet introuvable".into());
    }
    let cwd = std::env::current_dir().map_err(|error| error.to_string())?;
    if cwd.parent().is_none() {
        if let Some(home) = std::env::var_os("HOME").map(std::path::PathBuf::from) {
            if home.is_dir() {
                return Ok(home);
            }
        }
    }
    Ok(cwd)
}

fn current_binary() -> String {
    std::env::current_exe().map(|path| path.display().to_string()).unwrap_or_else(|_| "cairn".into())
}

#[tauri::command]
fn pick_folder(initial: Option<String>) -> Option<String> {
    let title = match crate::harness::lang() {
        crate::harness::Lang::Fr => "Choisir un dossier de travail",
        crate::harness::Lang::En => "Choose a working folder",
    };
    let mut dialog = rfd::FileDialog::new().set_title(title);
    if let Some(path) = initial.filter(|value| !value.trim().is_empty()) {
        let path = std::path::PathBuf::from(path);
        let start = if path.is_dir() { path } else { path.parent().map(|parent| parent.to_path_buf()).unwrap_or_default() };
        if start.is_dir() {
            dialog = dialog.set_directory(start);
        }
    }
    dialog.pick_folder().map(|path| path.display().to_string())
}

#[tauri::command]
async fn install_harness(state: State<'_, AppState>, harness: String, project_id: Option<Uuid>) -> Result<Vec<crate::harness::InstallAction>, String> {
    let dir = project_dir(&state, project_id)?;
    let binary = current_binary();
    crate::harness::install(&harness, &dir, &binary, false).map_err(message)
}

#[tauri::command]
async fn app_info(state: State<'_, AppState>, project_id: Option<Uuid>) -> Result<AppInfo, String> {
    let root = state.store.root();
    let mut api_url = None;
    let mut api_connected = false;
    if let Ok(contents) = std::fs::read_to_string(root.join("agent.json")) {
        if let Ok(info) = serde_json::from_str::<RuntimeInfo>(&contents) {
            api_url = Some(info.url);
            api_connected = matches!(crate::AgentClient::discover(state.store.clone(), false), Ok(crate::AgentClient::Http { .. }));
        }
    }
    let binary_path = current_binary();
    let mcp_command = format!("{binary_path} mcp");
    let cwd = project_dir(&state, project_id).map(|path| path.display().to_string()).unwrap_or_else(|_| std::env::current_dir().map(|path| path.display().to_string()).unwrap_or_default());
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
            app_info,
            install_harness,
            pick_folder,
            verify_task,
            resume,
            search,
            git_info,
            restore_revision,
            doctor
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
