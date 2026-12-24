use crate::{Store, model::*};
use anyhow::{Context, Result, anyhow, bail};
use serde::{Serialize, de::DeserializeOwned};
use std::{fs, path::Path, time::Duration};
use uuid::Uuid;

/// A uniform agent transport. Commands work offline through SQLite or use the
/// running desktop application's loopback API when discovery information exists.
pub enum AgentClient {
    Local(Store),
    Http { base_url: String, token: String },
}

impl AgentClient {
    pub fn local(store: Store) -> Self { Self::Local(store) }

    pub fn discover(store: Store, force_local: bool) -> Result<Self> {
        if let Ok(url) = std::env::var("CAIRN_URL").or_else(|_| std::env::var("FOLIOWRITE_URL")) {
            let token = std::env::var("CAIRN_TOKEN").or_else(|_| std::env::var("FOLIOWRITE_TOKEN")).context("CAIRN_TOKEN est obligatoire avec CAIRN_URL")?;
            return Ok(Self::Http { base_url: url.trim_end_matches('/').to_string(), token });
        }
        if force_local { return Ok(Self::Local(store)); }
        let runtime = store.root().join("agent.json");
        if runtime.exists() {
            match fs::read_to_string(&runtime)
                .map_err(anyhow::Error::from)
                .and_then(|contents| serde_json::from_str::<RuntimeInfo>(&contents).map_err(anyhow::Error::from))
            {
                Ok(info) => {
                    let candidate = Self::Http {
                        base_url: info.url.trim_end_matches('/').to_string(),
                        token: info.token,
                    };
                    if candidate.projects().is_ok() {
                        return Ok(candidate);
                    }
                    tracing::warn!("Service local de découverte injoignable ; utilisation directe de SQLite");
                }
                Err(error) => {
                    tracing::warn!("Fichier de découverte illisible ({error}) ; utilisation directe de SQLite");
                }
            }
        }
        Ok(Self::Local(store))
    }

    pub fn projects(&self) -> Result<Vec<ProjectSummary>> {
        match self { Self::Local(store) => store.list_projects(), Self::Http { .. } => self.call("GET", "/projects", None::<ValueStub>) }
    }

    pub fn start(&self, request: StartProject) -> Result<ProjectSummary> {
        match self { Self::Local(store) => store.start_project(request), Self::Http { .. } => self.call("POST", "/projects", Some(request)) }
    }

    pub fn workspace(&self, id: Uuid) -> Result<Workspace> {
        match self { Self::Local(store) => store.workspace(id), Self::Http { .. } => self.call("GET", &format!("/projects/{id}"), None::<ValueStub>) }
    }

    pub fn write_document(&self, request: WriteDocument) -> Result<Document> {
        match self { Self::Local(store) => store.write_document(request), Self::Http { .. } => self.call("POST", "/documents", Some(request)) }
    }

    pub fn create_task(&self, request: NewTask) -> Result<Task> {
        match self { Self::Local(store) => store.create_task(request), Self::Http { .. } => self.call("POST", "/tasks", Some(request)) }
    }

    pub fn update_task(&self, id: Uuid, request: UpdateTask) -> Result<Task> {
        match self { Self::Local(store) => store.update_task(id, request), Self::Http { .. } => self.call("PATCH", &format!("/tasks/{id}"), Some(request)) }
    }

    pub fn append_event(&self, request: NewEvent) -> Result<WorkEvent> {
        match self { Self::Local(store) => store.add_event(request), Self::Http { .. } => self.call("POST", "/events", Some(request)) }
    }

    fn call<T: DeserializeOwned, B: Serialize>(&self, method: &str, route: &str, body: Option<B>) -> Result<T> {
        let Self::Http { base_url, token } = self else { bail!("Transport local inattendu"); };
        let request = ureq::request(method, &format!("{base_url}/api/v1{route}"))
            .set("Authorization", &format!("Bearer {token}"))
            .set("Accept", "application/json")
            .timeout(Duration::from_secs(15));
        let response = match body {
            Some(body) => request.send_json(body),
            None => request.call(),
        };
        match response {
            Ok(response) => response.into_json().context("Réponse JSON invalide du serveur Cairn"),
            Err(ureq::Error::Status(_, response)) => {
                let value: serde_json::Value = response.into_json().unwrap_or_else(|_| serde_json::json!({"error":"Erreur du serveur"}));
                Err(anyhow!(value.get("error").and_then(|e| e.as_str()).unwrap_or("Erreur du serveur").to_string()))
            }
            Err(ureq::Error::Transport(error)) => Err(anyhow!(error)).context("Serveur inaccessible. Réessayer avec --local pour écrire directement dans SQLite"),
        }
    }
}

#[derive(Serialize)] struct ValueStub;

/// Never expose the token in command output or log messages.
pub fn write_runtime_file(root: &Path, url: String, token: String) -> Result<()> {
    let path = root.join("agent.json");
    let temporary = root.join(format!("agent-{}.json.tmp", Uuid::new_v4()));
    let data = serde_json::to_vec_pretty(&RuntimeInfo { url, token, version: crate::VERSION.to_string() })?;
    fs::write(&temporary, data)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&temporary, fs::Permissions::from_mode(0o600))?;
    }
    fs::rename(&temporary, &path)?;
    Ok(())
}

pub fn remove_runtime_file(root: &Path) {
    let _ = fs::remove_file(root.join("agent.json"));
}
