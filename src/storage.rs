use crate::model::*;
use anyhow::{Context, Result, bail};
use chrono::{DateTime, TimeZone, Utc};
use rusqlite::{Connection, OptionalExtension, Row, params};
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::Duration,
};
use uuid::Uuid;

/// Serialized local SQLite access, safe to share between the GUI and agent server.
#[derive(Clone)]
pub struct Store {
    root: Arc<PathBuf>,
    connection: Arc<Mutex<Connection>>,
    mutations: Arc<Mutex<()>>,
}

/// Held from before a database write until after every mirror is regenerated.
/// The process-local mutex is cheap; the file lock extends the same guarantee
/// to separate CLI, MCP, and GUI processes sharing one data directory.
struct MutationGuard<'a> {
    _local: std::sync::MutexGuard<'a, ()>,
    _file: fs::File,
}

impl Store {
    pub fn default_root() -> Result<PathBuf> {
        if let Some(path) = std::env::var_os("CAIRN_DATA_DIR").or_else(|| std::env::var_os("FOLIOWRITE_DATA_DIR")) {
            return Ok(PathBuf::from(path));
        }
        Ok(directories::ProjectDirs::from("org", "Cairn", "Cairn")
            .context("Impossible de localiser le dossier de données utilisateur")?
            .data_local_dir()
            .to_path_buf())
    }

    pub fn open_default() -> Result<Self> { Self::open(Self::default_root()?) }

    pub fn open(root: impl AsRef<Path>) -> Result<Self> {
        let root = root.as_ref().to_path_buf();
        fs::create_dir_all(&root).with_context(|| format!("Création de {}", root.display()))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            // SQLite must remain private even with an unusually permissive umask.
            fs::set_permissions(&root, fs::Permissions::from_mode(0o700))?;
        }
        let database = root.join("cairn.sqlite3");
        // A cross-process advisory lock serializes writers and mirror updates.
        let lock_path = root.join("write.lock");
        fs::OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .open(&lock_path)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&lock_path, fs::Permissions::from_mode(0o600))?;
        }
        let connection = Connection::open(&database)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&database, fs::Permissions::from_mode(0o600))?;
        }
        connection.busy_timeout(Duration::from_secs(5))?;
        connection.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;")?;
        connection.execute_batch(SCHEMA)?;
        migrate(&connection)?;
        Ok(Self { root: Arc::new(root), connection: Arc::new(Mutex::new(connection)), mutations: Arc::new(Mutex::new(())) })
    }

    pub fn root(&self) -> &Path { self.root.as_ref() }

    fn lock(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.connection.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn mutation_guard(&self) -> Result<MutationGuard<'_>> {
        let local = self.mutations.lock().unwrap_or_else(|e| e.into_inner());
        let lock_path = self.root.join("write.lock");
        let file = fs::OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .open(&lock_path)
            .with_context(|| format!("Ouverture du verrou {}", lock_path.display()))?;
        file.lock()
            .with_context(|| format!("Verrouillage de {}", lock_path.display()))?;
        Ok(MutationGuard {
            _local: local,
            _file: file,
        })
    }

    /// Create a project once, or resume it. Existing documents are never reset.
    pub fn start_project(&self, request: StartProject) -> Result<ProjectSummary> {
        let _guard = self.mutation_guard()?;
        let path = PathBuf::from(request.repo_path.trim());
        let path = path.canonicalize().with_context(|| format!("Dépôt introuvable : {}", path.display()))?;
        if !path.is_dir() { bail!("Le chemin du dépôt doit être un dossier"); }
        let repo_path = path.to_string_lossy().to_string();
        let agent = non_empty(&request.agent, "agent", 120)?;
        let explicit_name = request.name.as_deref().map(str::trim).filter(|n| !n.is_empty());
        let fallback = path.file_name().and_then(|n| n.to_str()).unwrap_or("Projet sans nom");
        let name = non_empty(explicit_name.unwrap_or(fallback), "nom du projet", 160)?;
        let now = Utc::now();
        let project_id;
        {
            let mut connection = self.lock();
            // Bootstrap, initial documents and the opening journal entry share
            // one transaction: a failure cannot leave a half-created project.
            let tx = connection.transaction()?;
            let existing = tx.query_row(
                "SELECT id, name, repo_path, created_at, updated_at FROM projects WHERE repo_path = ?1",
                [&repo_path], project_row,
            ).optional()?;
            if let Some(project) = existing {
                project_id = project.id;
                tx.execute("UPDATE projects SET updated_at = ?2 WHERE id = ?1", params![project.id.to_string(), now.timestamp_millis()])?;
            } else {
                let project = Project { id: Uuid::new_v4(), name, repo_path: repo_path.clone(), created_at: now, updated_at: now };
                project_id = project.id;
                tx.execute(
                    "INSERT INTO projects(id, name, repo_path, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![project.id.to_string(), project.name, project.repo_path, now.timestamp_millis(), now.timestamp_millis()],
                )?;
                for kind in [DocumentKind::Prd, DocumentKind::Design, DocumentKind::Architecture] {
                    let id = Uuid::new_v4();
                    let content = kind.initial_content(&project.name);
                    tx.execute(
                        "INSERT INTO documents(id, project_id, kind, title, markdown, agent, revision, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?7)",
                        params![id.to_string(), project.id.to_string(), kind.as_str(), kind.label(), content, agent, now.timestamp_millis()],
                    )?;
                    tx.execute(
                        "INSERT INTO document_revisions(document_id, markdown, agent, revision, created_at) VALUES (?1, ?2, ?3, 1, ?4)",
                        params![id.to_string(), kind.initial_content(&project.name), agent, now.timestamp_millis()],
                    )?;
                }
            }
            Self::insert_event(&tx, &NewEvent {
                project_id: project_id,
                task_id: None,
                kind: EventKind::Session,
                summary: format!("Session de {agent}"),
                details: repo_path,
                evidence: String::new(),
                agent,
            }, now)?;
            tx.commit()?;
        }
        self.sync_project(project_id)?;
        self.project_summary(project_id)
    }

    pub fn list_projects(&self) -> Result<Vec<ProjectSummary>> {
        let ids = {
            let connection = self.lock();
            let mut stmt = connection.prepare("SELECT id FROM projects ORDER BY updated_at DESC")?;
            let rows = stmt.query_map([], |row| row.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
            rows
        };
        ids.iter().map(|id| self.project_summary(Uuid::parse_str(id).expect("UUID projet stocké invalide"))).collect()
    }

    /// Retrouve l'espace associé à un dossier de dépôt, sans le créer.
    pub fn project_by_path(&self, path: &str) -> Result<Option<ProjectSummary>> {
        let trimmed = path.trim();
        if trimmed.is_empty() { return Ok(None); }
        let canonical = PathBuf::from(trimmed).canonicalize().unwrap_or_else(|_| PathBuf::from(trimmed));
        let repo_path = canonical.to_string_lossy().to_string();
        let id: Option<String> = self.lock().query_row(
            "SELECT id FROM projects WHERE repo_path = ?1",
            [&repo_path], |row| row.get(0),
        ).optional()?;
        match id {
            Some(id) => Ok(Some(self.project_summary(Uuid::parse_str(&id).expect("UUID projet stocké invalide"))?)),
            None => Ok(None),
        }
    }

    /// Date du dernier démarrage de session enregistré pour cet agent.
    pub fn last_session_at(&self, project_id: ProjectId, agent: &str) -> Result<Option<DateTime<Utc>>> {
        let value: Option<i64> = self.lock().query_row(
            "SELECT MAX(created_at) FROM events WHERE project_id = ?1 AND agent = ?2 AND kind = 'session'",
            params![project_id.to_string(), agent], |row| row.get(0),
        )?;
        Ok(value.map(date))
    }

    /// Compte les traces laissées par l'agent depuis `since` : entrées de
    /// journal (hors session), tâches et documents réellement rédigés. Les
    /// documents initiaux (révision 1 des singletons) ne comptent pas.
    pub fn activity_since(&self, project_id: ProjectId, agent: &str, since: DateTime<Utc>) -> Result<ActivityReport> {
        let connection = self.lock();
        let since_ms = since.timestamp_millis();
        let events: u64 = connection.query_row(
            "SELECT COUNT(*) FROM events WHERE project_id = ?1 AND agent = ?2 AND kind != 'session' AND created_at >= ?3",
            params![project_id.to_string(), agent, since_ms], |row| row.get(0),
        )?;
        let tasks: u64 = connection.query_row(
            "SELECT COUNT(*) FROM tasks WHERE project_id = ?1 AND agent = ?2 AND updated_at >= ?3",
            params![project_id.to_string(), agent, since_ms], |row| row.get(0),
        )?;
        let documents: u64 = connection.query_row(
            "SELECT COUNT(*) FROM documents WHERE project_id = ?1 AND agent = ?2 AND updated_at >= ?3 AND (revision > 1 OR kind = 'note')",
            params![project_id.to_string(), agent, since_ms], |row| row.get(0),
        )?;
        let evidence: u64 = connection.query_row(
            "SELECT (SELECT COUNT(*) FROM events WHERE project_id = ?1 AND agent = ?2 AND kind != 'session' AND created_at >= ?3 AND evidence != '') + (SELECT COUNT(*) FROM tasks WHERE project_id = ?1 AND agent = ?2 AND updated_at >= ?3 AND evidence != '')",
            params![project_id.to_string(), agent, since_ms], |row| row.get(0),
        )?;
        Ok(ActivityReport { events, tasks, documents, evidence })
    }

    pub fn project_summary(&self, id: ProjectId) -> Result<ProjectSummary> {
        let connection = self.lock();
        let project = connection.query_row(
            "SELECT id, name, repo_path, created_at, updated_at FROM projects WHERE id = ?1",
            [id.to_string()], project_row,
        ).optional()?.with_context(|| format!("Projet inconnu : {id}"))?;
        let mut stmt = connection.prepare("SELECT status, COUNT(*) FROM tasks WHERE project_id = ?1 GROUP BY status")?;
        let mut counts = TaskCounts::default();
        let grouped = stmt.query_map([id.to_string()], |row| Ok((row.get::<_, String>(0)?, row.get::<_, u64>(1)?)))?;
        for item in grouped {
            let (status, count) = item?;
            match status.as_str() {
                "todo" => counts.todo = count,
                "in_progress" => counts.in_progress = count,
                "review" => counts.review = count,
                "blocked" => counts.blocked = count,
                "done" => counts.done = count,
                "declined" => counts.declined = count,
                _ => bail!("Statut de tâche corrompu : {status}"),
            }
        }
        drop(stmt);
        counts.refresh_completion();
        let event_count = connection.query_row("SELECT COUNT(*) FROM events WHERE project_id = ?1", [id.to_string()], |r| r.get(0))?;
        let problem_count = connection.query_row("SELECT COUNT(*) FROM events WHERE project_id = ?1 AND kind = 'problem'", [id.to_string()], |r| r.get(0))?;
        let mut agents_stmt = connection.prepare("SELECT DISTINCT agent FROM events WHERE project_id = ?1 ORDER BY agent")?;
        let agents = agents_stmt.query_map([id.to_string()], |row| row.get(0))?.collect::<rusqlite::Result<Vec<String>>>()?;
        Ok(ProjectSummary { project, tasks: counts, event_count, problem_count, agents })
    }

    pub fn workspace(&self, id: ProjectId) -> Result<Workspace> {
        Ok(Workspace {
            summary: self.project_summary(id)?,
            documents: self.list_documents(id)?,
            tasks: self.list_tasks(id)?,
            events: self.list_events(id)?,
        })
    }

    pub fn list_documents(&self, project_id: ProjectId) -> Result<Vec<Document>> {
        self.require_project(project_id)?;
        let connection = self.lock();
        let mut stmt = connection.prepare("SELECT id, project_id, kind, title, markdown, agent, revision, created_at, updated_at FROM documents WHERE project_id = ?1 ORDER BY kind, updated_at DESC")?;
        let documents = stmt.query_map([project_id.to_string()], document_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(documents)
    }

    pub fn get_document(&self, id: Uuid) -> Result<Document> {
        let connection = self.lock();
        Ok(connection.query_row(
            "SELECT id, project_id, kind, title, markdown, agent, revision, created_at, updated_at FROM documents WHERE id = ?1",
            [id.to_string()], document_row,
        ).optional()?.with_context(|| format!("Document inconnu : {id}"))?)
    }

    pub fn write_document(&self, request: WriteDocument) -> Result<Document> {
        let _guard = self.mutation_guard()?;
        self.require_project(request.project_id)?;
        let title = non_empty(&request.title, "titre", 240)?;
        let agent = non_empty(&request.agent, "agent", 120)?;
        let markdown = bounded(&request.markdown, "contenu", 2_000_000)?;
        let now = Utc::now();
        let id;
        {
            let mut connection = self.lock();
            let existing = if let Some(id) = request.document_id {
                let document = connection.query_row(
                    "SELECT id, project_id, kind, title, markdown, agent, revision, created_at, updated_at FROM documents WHERE id = ?1",
                    [id.to_string()], document_row,
                ).optional()?.with_context(|| format!("Document inconnu : {id}"))?;
                if document.project_id != request.project_id { bail!("Le document appartient à un autre projet"); }
                if document.kind != request.kind { bail!("Le type du document ne correspond pas à celui demandé"); }
                Some(document)
            } else if request.kind != DocumentKind::Note {
                connection.query_row(
                    "SELECT id, project_id, kind, title, markdown, agent, revision, created_at, updated_at FROM documents WHERE project_id = ?1 AND kind = ?2",
                    params![request.project_id.to_string(), request.kind.as_str()], document_row,
                ).optional()?
            } else { None };
            let content = if request.append {
                existing.as_ref().map(|doc| format!("{}\n\n{}", doc.markdown.trim_end(), markdown.trim_start())).unwrap_or(markdown.clone())
            } else { markdown };
            if let Some(old) = existing {
                id = old.id;
                let tx = connection.transaction()?;
                tx.execute(
                    "UPDATE documents SET title = ?3, markdown = ?4, agent = ?5, revision = revision + 1, updated_at = ?6 WHERE id = ?1 AND project_id = ?2",
                    params![id.to_string(), request.project_id.to_string(), title, content, agent, now.timestamp_millis()],
                )?;
                tx.execute(
                    "INSERT INTO document_revisions(document_id, markdown, agent, revision, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![id.to_string(), content, agent, old.revision + 1, now.timestamp_millis()],
                )?;
                tx.execute("UPDATE projects SET updated_at = ?2 WHERE id = ?1", params![request.project_id.to_string(), now.timestamp_millis()])?;
                Self::insert_event(&tx, &NewEvent {
                    project_id: request.project_id,
                    task_id: None,
                    kind: EventKind::Note,
                    summary: format!("Document {} mis à jour — {}", old.kind.label(), title),
                    details: format!("Révision {} rédigée par {agent}.", old.revision + 1),
                    evidence: String::new(),
                    agent: agent.clone(),
                }, now)?;
                tx.commit()?;
            } else {
                id = Uuid::new_v4();
                let tx = connection.transaction()?;
                tx.execute(
                    "INSERT INTO documents(id, project_id, kind, title, markdown, agent, revision, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?7)",
                    params![id.to_string(), request.project_id.to_string(), request.kind.as_str(), title, content, agent, now.timestamp_millis()],
                )?;
                tx.execute(
                    "INSERT INTO document_revisions(document_id, markdown, agent, revision, created_at) VALUES (?1, ?2, ?3, 1, ?4)",
                    params![id.to_string(), content, agent, now.timestamp_millis()],
                )?;
                Self::insert_event(&tx, &NewEvent {
                    project_id: request.project_id,
                    task_id: None,
                    kind: EventKind::Note,
                    summary: format!("Document {} créé — {}", request.kind.label(), title),
                    details: format!("Nouvelle révision rédigée par {agent}."),
                    evidence: String::new(),
                    agent: agent.clone(),
                }, now)?;
                tx.commit()?;
            }
        }
        self.sync_project(request.project_id)?;
        self.get_document(id)
    }

    pub fn revisions(&self, document_id: Uuid) -> Result<Vec<Revision>> {
        let connection = self.lock();
        let mut stmt = connection.prepare("SELECT id, document_id, markdown, agent, revision, created_at FROM document_revisions WHERE document_id = ?1 ORDER BY revision DESC")?;
        let rows = stmt.query_map([document_id.to_string()], |row| Ok(Revision {
            id: row.get(0)?,
            document_id: uuid(row.get::<_, String>(1)?),
            markdown: row.get(2)?,
            agent: row.get(3)?,
            revision: row.get(4)?,
            created_at: date(row.get(5)?),
        }))?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    pub fn create_task(&self, request: NewTask) -> Result<Task> {
        let _guard = self.mutation_guard()?;
        self.require_project(request.project_id)?;
        let title = non_empty(&request.title, "titre de la tâche", 500)?;
        let details = bounded(&request.details, "détails de la tâche", 100_000)?;
        let agent = non_empty(&request.agent, "agent", 120)?;
        let now = Utc::now();
        let task = Task { id: Uuid::new_v4(), project_id: request.project_id, title, details, status: TaskStatus::Todo, reason: String::new(), evidence: String::new(), agent: agent.clone(), created_at: now, updated_at: now, completed_at: None };
        {
            let mut connection = self.lock();
            let tx = connection.transaction()?;
            tx.execute(
                "INSERT INTO tasks(id, project_id, title, details, status, reason, evidence, agent, created_at, updated_at, completed_at) VALUES (?1, ?2, ?3, ?4, 'todo', '', '', ?5, ?6, ?6, NULL)",
                params![task.id.to_string(), task.project_id.to_string(), task.title, task.details, agent, now.timestamp_millis()],
            )?;
            Self::insert_event(&tx, &NewEvent {
                project_id: request.project_id,
                task_id: Some(task.id),
                kind: EventKind::Progress,
                summary: format!("Nouvelle tâche — {}", task.title),
                details: task.details.clone(),
                evidence: String::new(),
                agent,
            }, now)?;
            tx.commit()?;
        }
        self.sync_project(request.project_id)?;
        Ok(task)
    }

    pub fn update_task(&self, id: Uuid, request: UpdateTask) -> Result<Task> {
        let _guard = self.mutation_guard()?;
        let agent = non_empty(&request.agent, "agent", 120)?;
        let reason = bounded(&request.reason, "motif", 4000)?;
        let requested_evidence = bounded(&request.evidence, "preuve", 4000)?;
        if matches!(request.status, TaskStatus::Declined | TaskStatus::Blocked) && reason.trim().is_empty() {
            bail!("Un motif est obligatoire pour une tâche refusée ou bloquée");
        }
        if request.status == TaskStatus::Done && requested_evidence.trim().is_empty() {
            let existing_evidence: Option<String> = self.lock().query_row(
                "SELECT evidence FROM tasks WHERE id = ?1", [id.to_string()], |row| row.get(0),
            ).optional()?;
            match existing_evidence {
                None => bail!("Tâche inconnue : {id}"),
                Some(evidence) if evidence.trim().is_empty() => bail!("Une preuve est obligatoire pour marquer une tâche terminée (--evidence \"commit, test, fichier\")"),
                Some(_) => {}
            }
        }
        let task;
        let now = Utc::now();
        {
            let mut connection = self.lock();
            let existing = connection.query_row(
                "SELECT id, project_id, title, details, status, reason, evidence, agent, created_at, updated_at, completed_at FROM tasks WHERE id = ?1",
                [id.to_string()], task_row,
            ).optional()?.with_context(|| format!("Tâche inconnue : {id}"))?;
            let evidence = if requested_evidence.trim().is_empty() { existing.evidence.clone() } else { requested_evidence.trim().to_string() };
            let completed_at = if request.status == TaskStatus::Done { existing.completed_at.or(Some(now)) } else { None };
            let tx = connection.transaction()?;
            tx.execute(
                "UPDATE tasks SET status = ?2, reason = ?3, evidence = ?4, agent = ?5, updated_at = ?6, completed_at = ?7 WHERE id = ?1",
                params![id.to_string(), request.status.as_str(), reason, evidence, agent, now.timestamp_millis(), completed_at.map(|d| d.timestamp_millis())],
            )?;
            let summary = format!("{} — {}", existing.title, request.status.as_str());
            let kind = if request.status == TaskStatus::Blocked { EventKind::Problem } else { EventKind::Progress };
            let details = if evidence.is_empty() { reason.clone() } else if reason.is_empty() { format!("Preuve : {evidence}") } else { format!("{reason}\nPreuve : {evidence}") };
            Self::insert_event(&tx, &NewEvent { project_id: existing.project_id, task_id: Some(id), kind, summary, details, evidence: evidence.clone(), agent: agent.clone() }, now)?;
            tx.commit()?;
            task = Task { agent: agent.clone(), status: request.status, reason: request.reason, evidence, updated_at: now, completed_at, ..existing };
        }
        self.sync_project(task.project_id)?;
        Ok(task)
    }

    pub fn list_tasks(&self, project_id: ProjectId) -> Result<Vec<Task>> {
        self.require_project(project_id)?;
        let connection = self.lock();
        let mut stmt = connection.prepare("SELECT id, project_id, title, details, status, reason, evidence, agent, created_at, updated_at, completed_at FROM tasks WHERE project_id = ?1 ORDER BY updated_at DESC")?;
        Ok(stmt.query_map([project_id.to_string()], task_row)?.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn add_event(&self, request: NewEvent) -> Result<WorkEvent> {
        let _guard = self.mutation_guard()?;
        self.require_project(request.project_id)?;
        let summary = non_empty(&request.summary, "résumé", 1000)?;
        let details = bounded(&request.details, "détails", 200_000)?;
        let agent = non_empty(&request.agent, "agent", 120)?;
        if let Some(task_id) = request.task_id {
            let belongs = self.lock().query_row("SELECT EXISTS(SELECT 1 FROM tasks WHERE id = ?1 AND project_id = ?2)", params![task_id.to_string(), request.project_id.to_string()], |row| row.get::<_, bool>(0))?;
            if !belongs { bail!("La tâche associée appartient à un autre projet"); }
        }
        let evidence = bounded(&request.evidence, "preuve", 4000)?;
        let event = Self::insert_event(&self.lock(), &NewEvent { kind: request.kind, summary, details, evidence, agent, task_id: request.task_id, project_id: request.project_id }, Utc::now())?;
        self.sync_project(event.project_id)?;
        Ok(event)
    }

    fn insert_event(connection: &Connection, request: &NewEvent, now: DateTime<Utc>) -> Result<WorkEvent> {
        let event = WorkEvent {
            id: Uuid::new_v4(), project_id: request.project_id, task_id: request.task_id, kind: request.kind,
            summary: request.summary.trim().to_string(), details: request.details.clone(), evidence: request.evidence.trim().to_string(), agent: request.agent.clone(), created_at: now,
        };
        connection.execute(
            "INSERT INTO events(id, project_id, task_id, kind, summary, details, evidence, agent, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![event.id.to_string(), event.project_id.to_string(), event.task_id.map(|id| id.to_string()), event.kind.as_str(), event.summary, event.details, event.evidence, event.agent, now.timestamp_millis()],
        )?;
        connection.execute("UPDATE projects SET updated_at = ?2 WHERE id = ?1", params![event.project_id.to_string(), now.timestamp_millis()])?;
        Ok(event)
    }

    pub fn list_events(&self, project_id: ProjectId) -> Result<Vec<WorkEvent>> {
        self.require_project(project_id)?;
        let connection = self.lock();
        let mut stmt = connection.prepare("SELECT id, project_id, task_id, kind, summary, details, evidence, agent, created_at FROM events WHERE project_id = ?1 ORDER BY created_at DESC")?;
        Ok(stmt.query_map([project_id.to_string()], event_row)?.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    fn require_project(&self, id: ProjectId) -> Result<()> {
        if self.lock().query_row("SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1)", [id.to_string()], |row| row.get::<_, bool>(0))? { Ok(()) } else { bail!("Projet inconnu : {id}") }
    }

    /// Human-readable, append-only markdown journals are regenerated from SQLite.
    /// Their filenames include stable UUIDs, so renames cannot overwrite another note.
    fn sync_project(&self, project_id: ProjectId) -> Result<()> {
        let workspace = self.workspace(project_id)?;
        let dir = self.root.join("projects").join(project_id.to_string());
        let notes_dir = dir.join("notes");
        fs::create_dir_all(&notes_dir)?;
        let project = &workspace.summary.project;
        atomic_write(
            &dir.join("project.json"),
            &serde_json::to_string_pretty(project)?,
        )?;
        let mut current_note_files = HashSet::new();
        for document in &workspace.documents {
            let file = match document.kind {
                DocumentKind::Note => {
                    let file = notes_dir.join(format!(
                        "{}-{}.md",
                        slug(&document.title),
                        document.id
                    ));
                    current_note_files.insert(
                        file.file_name()
                            .expect("nom de note")
                            .to_os_string(),
                    );
                    file
                }
                _ => dir.join(format!("{}.md", document.kind.as_str())),
            };
            let content = format!(
                "---\ntitle: {:?}\nagent: {:?}\nrevision: {}\nupdated: {}\n---\n\n{}\n",
                document.title,
                document.agent,
                document.revision,
                document.updated_at.to_rfc3339(),
                document.markdown
            );
            atomic_write(&file, &content)?;
        }
        // A renamed note gets a new stable filename. Remove stale mirrors only
        // after all current notes were written so no note disappears early.
        for entry in fs::read_dir(&notes_dir)? {
            let entry = entry?;
            if !current_note_files.contains(&entry.file_name())
                && entry.file_type()?.is_file()
            {
                fs::remove_file(entry.path())?;
            }
        }
        let tasks = workspace.tasks.iter().map(|task| format!("## {}\n\n- ID : `{}`\n- Statut : **{}**\n- Agent : {}\n- Motif : {}\n- Preuve : {}\n- Mise à jour : {}\n\n{}\n", task.title, task.id, task.status.as_str(), task.agent, if task.reason.is_empty() { "—" } else { &task.reason }, if task.evidence.is_empty() { "—" } else { &task.evidence }, task.updated_at.to_rfc3339(), task.details)).collect::<Vec<_>>().join("\n");
        atomic_write(&dir.join("tasks.md"), &format!("# Tâches — {}\n\n{}", project.name, tasks))?;
        let mut journal = workspace.events.clone();
        journal.sort_by_key(|event| event.created_at);
        let entries = journal.iter().map(|event| format!("## {} · {} · {}\n\n**{}**\n\n{}{}{}\n", event.created_at.to_rfc3339(), event.kind.as_str(), event.agent, event.summary, event.details, if event.evidence.is_empty() { String::new() } else { format!("\n\nPreuve : {}", event.evidence) }, event.task_id.map(|id| format!("\n\nTâche : `{id}`")).unwrap_or_default())).collect::<Vec<_>>().join("\n");
        atomic_write(&dir.join("journal.md"), &format!("# Journal — {}\n\n> Export généré depuis la base locale. Utiliser l’app ou l’API pour les modifications.\n\n{}", project.name, entries))?;
        Ok(())
    }

    /// Restaure le contenu d'une révision précédente en créant une nouvelle
    /// révision : l'historique reste append-only.
    pub fn restore_revision(&self, document_id: Uuid, revision: u64, agent: &str) -> Result<Document> {
        let document = self.get_document(document_id)?;
        let markdown: String = {
            let connection = self.lock();
            connection.query_row(
                "SELECT markdown FROM document_revisions WHERE document_id = ?1 AND revision = ?2",
                params![document_id.to_string(), revision as i64], |row| row.get(0),
            ).optional()?.with_context(|| format!("Révision {revision} introuvable pour ce document"))?
        };
        self.write_document(WriteDocument {
            project_id: document.project_id,
            kind: document.kind,
            title: document.title,
            markdown,
            agent: agent.to_string(),
            document_id: Some(document.id),
            append: false,
        })
    }

    /// Recherche plein texte simple (LIKE) sur documents, tâches et journal.
    pub fn search(&self, query: &str, project_id: Option<ProjectId>) -> Result<SearchResults> {
        let needle = query.trim();
        if needle.is_empty() {
            return Ok(SearchResults::default());
        }
        let pattern = format!("%{}%", needle.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_"));
        let connection = self.lock();
        let project_filter = project_id.map(|id| id.to_string());
        let mut documents_stmt = connection.prepare(
            "SELECT id, project_id, kind, title, markdown, agent, revision, created_at, updated_at FROM documents
             WHERE (title LIKE ?1 ESCAPE '\\' OR markdown LIKE ?1 ESCAPE '\\') AND (?2 IS NULL OR project_id = ?2)
             ORDER BY updated_at DESC LIMIT 20",
        )?;
        let documents = documents_stmt.query_map(params![pattern, project_filter], document_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
        let mut tasks_stmt = connection.prepare(
            "SELECT id, project_id, title, details, status, reason, evidence, agent, created_at, updated_at, completed_at FROM tasks
             WHERE (title LIKE ?1 ESCAPE '\\' OR details LIKE ?1 ESCAPE '\\' OR reason LIKE ?1 ESCAPE '\\' OR evidence LIKE ?1 ESCAPE '\\') AND (?2 IS NULL OR project_id = ?2)
             ORDER BY updated_at DESC LIMIT 20",
        )?;
        let tasks = tasks_stmt.query_map(params![pattern, project_filter], task_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
        let mut events_stmt = connection.prepare(
            "SELECT id, project_id, task_id, kind, summary, details, evidence, agent, created_at FROM events
             WHERE (summary LIKE ?1 ESCAPE '\\' OR details LIKE ?1 ESCAPE '\\' OR evidence LIKE ?1 ESCAPE '\\') AND (?2 IS NULL OR project_id = ?2)
             ORDER BY created_at DESC LIMIT 20",
        )?;
        let events = events_stmt.query_map(params![pattern, project_filter], event_row)?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(SearchResults { documents, tasks, events })
    }

    /// Résumé Markdown compact de l'état du projet, prêt à être injecté dans
    /// le contexte d'un agent ou collé dans un prompt.
    pub fn resume_markdown(&self, project_id: ProjectId) -> Result<String> {
        let workspace = self.workspace(project_id)?;
        let lang = crate::harness::lang();
        let summary = &workspace.summary;
        let project = &summary.project;
        let mut out = String::new();
        let (title, repo_label, progress_label, decisions_label, in_progress_label, review_label, blocked_label, next_label, docs_label, recent_label, none_label, evidence_label) = match lang {
            crate::harness::Lang::Fr => ("Reprise de contexte", "Dépôt", "Avancement", "Décisions récentes", "Tâches en cours", "En revue", "Tâches bloquées", "Prochaines étapes", "Documents clés", "Activité récente", "Aucune entrée", "Preuve"),
            crate::harness::Lang::En => ("Context handoff", "Repository", "Progress", "Recent decisions", "Tasks in progress", "In review", "Blocked tasks", "Next steps", "Key documents", "Recent activity", "No entry", "Evidence"),
        };
        let (project_label, rev_label) = match lang {
            crate::harness::Lang::Fr => ("Projet", "rév."),
            crate::harness::Lang::En => ("Project", "rev."),
        };
        out.push_str(&format!("# {title} — {}\n\n", project.name));
        out.push_str(&format!("- {repo_label}: `{}`\n- {project_label}: `{}`\n- {progress_label}: {}/{} ({} %)\n\n", project.repo_path, project.id, summary.tasks.done, summary.tasks.total(), summary.tasks.completion));
        out.push_str(&format!("## {decisions_label}\n\n"));
        let decisions = workspace.events.iter().filter(|event| event.kind == EventKind::Decision).take(5).collect::<Vec<_>>();
        if decisions.is_empty() { out.push_str(&format!("- {none_label}\n")); }
        for event in decisions {
            out.push_str(&format!("- {} · {} — {}", event.created_at.format("%Y-%m-%d"), event.agent, event.summary));
            if !event.evidence.is_empty() { out.push_str(&format!(" ({evidence_label} : {})", event.evidence)); }
            out.push('\n');
        }
        out.push('\n');
        for (heading, status) in [(in_progress_label, TaskStatus::InProgress), (review_label, TaskStatus::Review), (blocked_label, TaskStatus::Blocked), (next_label, TaskStatus::Todo)] {
            let items = workspace.tasks.iter().filter(|task| task.status == status).collect::<Vec<_>>();
            if items.is_empty() { continue; }
            out.push_str(&format!("## {heading}\n\n"));
            for task in items {
                out.push_str(&format!("- {} · `{}`", task.title, task.id));
                if !task.reason.is_empty() { out.push_str(&format!(" — {}", task.reason)); }
                if !task.evidence.is_empty() { out.push_str(&format!(" ({evidence_label} : {})", task.evidence)); }
                out.push('\n');
            }
            out.push('\n');
        }
        out.push_str(&format!("## {docs_label}\n\n"));
        for document in workspace.documents.iter().filter(|document| document.kind != DocumentKind::Note) {
            out.push_str(&format!("- {} — {} ({rev_label} {}, {})\n", document.kind.label(), document.title, document.revision, document.updated_at.format("%Y-%m-%d")));
        }
        for note in workspace.documents.iter().filter(|document| document.kind == DocumentKind::Note).take(5) {
            out.push_str(&format!("- Note — {} ({rev_label} {})\n", note.title, note.revision));
        }
        out.push('\n');
        out.push_str(&format!("## {recent_label}\n\n"));
        let recent = workspace.events.iter().filter(|event| event.kind != EventKind::Session).take(8).collect::<Vec<_>>();
        if recent.is_empty() { out.push_str(&format!("- {none_label}\n")); }
        for event in recent {
            out.push_str(&format!("- {} · {} · {} — {}\n", event.created_at.format("%Y-%m-%d %H:%M"), event.kind.as_str(), event.agent, event.summary));
        }
        Ok(out)
    }

    /// Vérification d'intégrité SQLite utilisée par `cairn doctor`.
    pub fn integrity_check(&self) -> Result<String> {
        let value: String = self.lock().query_row("PRAGMA integrity_check", [], |row| row.get(0))?;
        Ok(value)
    }

    pub fn project_count(&self) -> Result<u64> {
        let count: i64 = self.lock().query_row("SELECT COUNT(*) FROM projects", [], |row| row.get(0))?;
        Ok(count as u64)
    }

    /// Copie cohérente de la base SQLite dans un fichier unique.
    pub fn backup(&self, output: &Path) -> Result<PathBuf> {
        let output = if output.is_absolute() { output.to_path_buf() } else { std::env::current_dir()?.join(output) };
        if let Some(parent) = output.parent() { fs::create_dir_all(parent)?; }
        if output.exists() { fs::remove_file(&output)?; }
        let target = output.to_string_lossy().to_string();
        self.lock().execute("VACUUM INTO ?1", [target])?;
        Ok(output)
    }
}

/// Remplace la base locale par une sauvegarde après validation.
pub fn restore_backup(root: &Path, input: &Path) -> Result<u64> {
    let input = input.canonicalize().with_context(|| format!("Sauvegarde introuvable : {}", input.display()))?;
    let check = Connection::open(&input).with_context(|| format!("Sauvegarde illisible : {}", input.display()))?;
    let integrity: String = check.query_row("PRAGMA integrity_check", [], |row| row.get(0)).context("Ce fichier n’est pas une sauvegarde Cairn")?;
    if integrity != "ok" { bail!("Sauvegarde corrompue : {integrity}"); }
    let count: i64 = check.query_row("SELECT COUNT(*) FROM projects", [], |row| row.get(0)).context("Ce fichier n’est pas une sauvegarde Cairn")?;
    drop(check);
    fs::create_dir_all(root)?;
    let database = root.join("cairn.sqlite3");
    for suffix in ["-wal", "-shm"] {
        let sidecar = PathBuf::from(format!("{}{suffix}", database.display()));
        if sidecar.exists() { fs::remove_file(sidecar)?; }
    }
    fs::copy(&input, &database).with_context(|| format!("Restauration de {}", database.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&database, fs::Permissions::from_mode(0o600))?;
    }
    tracing::info!("Sauvegarde restaurée : {count} projet(s)");
    Ok(count as u64)
}

/// Contexte Git du dépôt, sans jamais échouer si git est absent.
pub fn git_info(path: &Path) -> GitInfo {
    let run = |args: &[&str]| -> Option<String> {
        let output = std::process::Command::new("git").arg("-C").arg(path).args(args).output().ok()?;
        if !output.status.success() { return None; }
        Some(String::from_utf8_lossy(&output.stdout).trim().to_string())
    };
    if run(&["rev-parse", "--is-inside-work-tree"]).as_deref() != Some("true") {
        return GitInfo::default();
    }
    let branch = run(&["rev-parse", "--abbrev-ref", "HEAD"]).filter(|value| !value.is_empty());
    let log = run(&["log", "-1", "--format=%h%n%s"]);
    let (commit, subject) = match log {
        Some(text) => {
            let mut lines = text.lines();
            (lines.next().map(str::to_string), lines.next().map(str::to_string))
        }
        None => (None, None),
    };
    let status = run(&["status", "--porcelain"]).unwrap_or_default();
    let changed_files = status.lines().filter(|line| !line.trim().is_empty()).take(50).map(|line| line.trim().to_string()).collect::<Vec<_>>();
    GitInfo { repo: true, branch, commit, subject, dirty: !changed_files.is_empty(), changed_files }
}

fn uuid(value: String) -> Uuid { Uuid::parse_str(&value).expect("UUID stocké invalide") }
fn date(value: i64) -> DateTime<Utc> { Utc.timestamp_millis_opt(value).single().expect("Date stockée invalide") }

fn project_row(row: &Row<'_>) -> rusqlite::Result<Project> {
    Ok(Project { id: uuid(row.get(0)?), name: row.get(1)?, repo_path: row.get(2)?, created_at: date(row.get(3)?), updated_at: date(row.get(4)?) })
}
fn document_row(row: &Row<'_>) -> rusqlite::Result<Document> {
    Ok(Document {
        id: uuid(row.get(0)?), project_id: uuid(row.get(1)?),
        kind: row.get::<_, String>(2)?.parse().expect("Type de document stocké invalide"), title: row.get(3)?,
        markdown: row.get(4)?, agent: row.get(5)?, revision: row.get::<_, i64>(6)? as u64, created_at: date(row.get(7)?), updated_at: date(row.get(8)?),
    })
}
fn task_row(row: &Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: uuid(row.get(0)?), project_id: uuid(row.get(1)?), title: row.get(2)?, details: row.get(3)?,
        status: row.get::<_, String>(4)?.parse().expect("Statut stocké invalide"), reason: row.get(5)?, evidence: row.get(6)?, agent: row.get(7)?,
        created_at: date(row.get(8)?), updated_at: date(row.get(9)?), completed_at: row.get::<_, Option<i64>>(10)?.map(date),
    })
}
fn event_row(row: &Row<'_>) -> rusqlite::Result<WorkEvent> {
    Ok(WorkEvent {
        id: uuid(row.get(0)?), project_id: uuid(row.get(1)?), task_id: row.get::<_, Option<String>>(2)?.map(uuid),
        kind: row.get::<_, String>(3)?.parse().expect("Type d’événement stocké invalide"), summary: row.get(4)?, details: row.get(5)?,
        evidence: row.get(6)?, agent: row.get(7)?, created_at: date(row.get(8)?),
    })
}

fn slug(value: &str) -> String {
    let value: String = value.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' }).collect();
    let result = value.split('-').filter(|part| !part.is_empty()).collect::<Vec<_>>().join("-");
    if result.is_empty() { "note".into() } else { result.chars().take(80).collect() }
}
fn atomic_write(path: &Path, content: &str) -> Result<()> {
    if let Some(parent) = path.parent() { fs::create_dir_all(parent)?; }
    let temp = path.with_extension(format!("tmp-{}", Uuid::new_v4()));
    fs::write(&temp, content).with_context(|| format!("Écriture de {}", temp.display()))?;
    fs::rename(&temp, path).with_context(|| format!("Remplacement de {}", path.display()))?;
    Ok(())
}

const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    repo_path TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    markdown TEXT NOT NULL,
    agent TEXT NOT NULL,
    revision INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS singleton_documents ON documents(project_id, kind) WHERE kind != 'note';
CREATE INDEX IF NOT EXISTS documents_by_project ON documents(project_id);
CREATE TABLE IF NOT EXISTS document_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    markdown TEXT NOT NULL,
    agent TEXT NOT NULL,
    revision INTEGER NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS revisions_by_document ON document_revisions(document_id, revision);
CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    details TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('todo', 'in_progress', 'review', 'blocked', 'done', 'declined')),
    reason TEXT NOT NULL DEFAULT '',
    evidence TEXT NOT NULL DEFAULT '',
    agent TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    completed_at INTEGER
);
CREATE INDEX IF NOT EXISTS tasks_by_project ON tasks(project_id);
CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    task_id TEXT REFERENCES tasks(id),
    kind TEXT NOT NULL CHECK(kind IN ('session', 'progress', 'note', 'decision', 'problem')),
    summary TEXT NOT NULL,
    details TEXT NOT NULL,
    evidence TEXT NOT NULL DEFAULT '',
    agent TEXT NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_by_project ON events(project_id, created_at);
"#;

/// Migrations idempotentes pour les bases créées avant l'ajout des preuves et
/// du statut de revue.
fn migrate(connection: &Connection) -> Result<()> {
    let has_column = |table: &str, column: &str| -> Result<bool> {
        let mut stmt = connection.prepare(&format!("PRAGMA table_info({table})"))?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            if row.get::<_, String>(1)? == column {
                return Ok(true);
            }
        }
        Ok(false)
    };
    if !has_column("tasks", "evidence")? {
        connection.execute_batch("ALTER TABLE tasks ADD COLUMN evidence TEXT NOT NULL DEFAULT ''")?;
    }
    if !has_column("events", "evidence")? {
        connection.execute_batch("ALTER TABLE events ADD COLUMN evidence TEXT NOT NULL DEFAULT ''")?;
    }
    let tasks_sql: String = connection.query_row("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'tasks'", [], |row| row.get(0))?;
    if !tasks_sql.contains("'review'") {
        connection.execute_batch(
            "PRAGMA foreign_keys = OFF;
             PRAGMA legacy_alter_table = ON;
             BEGIN;
             CREATE TABLE tasks_new (
                 id TEXT PRIMARY KEY,
                 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                 title TEXT NOT NULL,
                 details TEXT NOT NULL,
                 status TEXT NOT NULL CHECK(status IN ('todo', 'in_progress', 'review', 'blocked', 'done', 'declined')),
                 reason TEXT NOT NULL DEFAULT '',
                 evidence TEXT NOT NULL DEFAULT '',
                 agent TEXT NOT NULL,
                 created_at INTEGER NOT NULL,
                 updated_at INTEGER NOT NULL,
                 completed_at INTEGER
             );
             INSERT INTO tasks_new(id, project_id, title, details, status, reason, evidence, agent, created_at, updated_at, completed_at)
                 SELECT id, project_id, title, details, status, reason, evidence, agent, created_at, updated_at, completed_at FROM tasks;
             DROP TABLE tasks;
             ALTER TABLE tasks_new RENAME TO tasks;
             CREATE INDEX IF NOT EXISTS tasks_by_project ON tasks(project_id);
             COMMIT;
             PRAGMA legacy_alter_table = OFF;
             PRAGMA foreign_keys = ON;",
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> (tempfile::TempDir, Store, ProjectId) {
        let temp = tempfile::tempdir().unwrap();
        let repo = temp.path().join("my-project");
        fs::create_dir(&repo).unwrap();
        let store = Store::open(temp.path().join("data")).unwrap();
        let project = store.start_project(StartProject { name: None, repo_path: repo.display().to_string(), agent: "test-agent".into() }).unwrap();
        (temp, store, project.project.id)
    }

    #[test]
    fn migrates_a_v0_1_1_database_without_evidence_or_review() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().join("data");
        fs::create_dir_all(&root).unwrap();
        let repo = temp.path().join("legacy-repo");
        fs::create_dir(&repo).unwrap();
        let project_id = Uuid::new_v4();
        let task_id = Uuid::new_v4();
        let now = Utc::now().timestamp_millis();
        {
            let connection = Connection::open(root.join("cairn.sqlite3")).unwrap();
            connection.execute_batch(
                "CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, repo_path TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
                 CREATE TABLE documents (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, kind TEXT NOT NULL, title TEXT NOT NULL, markdown TEXT NOT NULL, agent TEXT NOT NULL, revision INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
                 CREATE TABLE document_revisions (id INTEGER PRIMARY KEY AUTOINCREMENT, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, markdown TEXT NOT NULL, agent TEXT NOT NULL, revision INTEGER NOT NULL, created_at INTEGER NOT NULL);
                 CREATE TABLE tasks (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, title TEXT NOT NULL, details TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('todo', 'in_progress', 'blocked', 'done', 'declined')), reason TEXT NOT NULL DEFAULT '', agent TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, completed_at INTEGER);
                 CREATE TABLE events (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, task_id TEXT REFERENCES tasks(id), kind TEXT NOT NULL CHECK(kind IN ('session', 'progress', 'note', 'decision', 'problem')), summary TEXT NOT NULL, details TEXT NOT NULL, agent TEXT NOT NULL, created_at INTEGER NOT NULL);",
            ).unwrap();
            connection.execute("INSERT INTO projects(id, name, repo_path, created_at, updated_at) VALUES (?1, 'Legacy', ?2, ?3, ?3)", params![project_id.to_string(), repo.display().to_string(), now]).unwrap();
            connection.execute("INSERT INTO tasks(id, project_id, title, details, status, reason, agent, created_at, updated_at, completed_at) VALUES (?1, ?2, 'Tâche héritée', '', 'todo', '', 'legacy-agent', ?3, ?3, NULL)", params![task_id.to_string(), project_id.to_string(), now]).unwrap();
            connection.execute("INSERT INTO events(id, project_id, task_id, kind, summary, details, agent, created_at) VALUES (?1, ?2, NULL, 'decision', 'Décision héritée', '', 'legacy-agent', ?3)", params![Uuid::new_v4().to_string(), project_id.to_string(), now]).unwrap();
        }
        let store = Store::open(&root).unwrap();
        let workspace = store.workspace(project_id).unwrap();
        assert_eq!(workspace.tasks.len(), 1);
        assert_eq!(workspace.tasks[0].evidence, "");
        assert_eq!(workspace.events[0].evidence, "");
        let review = store.update_task(task_id, UpdateTask { status: TaskStatus::Review, reason: String::new(), evidence: String::new(), agent: "test".into() }).unwrap();
        assert_eq!(review.status, TaskStatus::Review);
        let done = store.update_task(task_id, UpdateTask { status: TaskStatus::Done, reason: "Vérifié".into(), evidence: "cargo test".into(), agent: "test".into() }).unwrap();
        assert_eq!(done.status, TaskStatus::Done);
        assert_eq!(done.evidence, "cargo test");
        let event = store.add_event(NewEvent { project_id, task_id: None, kind: EventKind::Progress, summary: "Preuve ajoutée".into(), details: String::new(), evidence: "commit abc1234".into(), agent: "test".into() }).unwrap();
        assert_eq!(event.evidence, "commit abc1234");
        // La migration est idempotente : rouvrir la base ne casse rien.
        drop(store);
        let reopened = Store::open(&root).unwrap();
        assert_eq!(reopened.workspace(project_id).unwrap().tasks[0].status, TaskStatus::Done);
    }

    #[test]
    fn project_bootstrap_is_idempotent_and_preserves_work() {
        let (temp, store, id) = fixture();
        let docs = store.list_documents(id).unwrap();
        let prd = docs.iter().find(|doc| doc.kind == DocumentKind::Prd).unwrap();
        store.write_document(WriteDocument { project_id: id, kind: DocumentKind::Prd, title: "PRD".into(), markdown: "Objectif utilisateur".into(), agent: "agent-b".into(), document_id: Some(prd.id), append: false }).unwrap();
        let again = store.start_project(StartProject { name: Some("ignored rename".into()), repo_path: temp.path().join("my-project").display().to_string(), agent: "agent-a".into() }).unwrap();
        assert_eq!(id, again.project.id);
        assert_eq!(store.list_documents(id).unwrap().len(), 3);
        assert!(store.get_document(prd.id).unwrap().markdown.contains("Objectif"));
        assert_eq!(store.get_document(prd.id).unwrap().agent, "agent-b");
        assert!(store.root().join("projects").join(id.to_string()).join("prd.md").exists());
    }

    #[test]
    fn notes_revisions_refusals_and_problem_journal_are_persisted() {
        let (_temp, store, id) = fixture();
        let note = store.write_document(WriteDocument { project_id: id, kind: DocumentKind::Note, title: "Recherche".into(), markdown: "Première note".into(), agent: "claude".into(), document_id: None, append: false }).unwrap();
        store.write_document(WriteDocument { project_id: id, kind: DocumentKind::Note, title: note.title.clone(), markdown: "Seconde note".into(), agent: "claude".into(), document_id: Some(note.id), append: true }).unwrap();
        assert_eq!(store.revisions(note.id).unwrap().len(), 2);
        assert!(store.get_document(note.id).unwrap().markdown.contains("Première note\n\nSeconde"));
        let task = store.create_task(NewTask { project_id: id, title: "Essayer l’approche A".into(), details: String::new(), agent: "opencode".into() }).unwrap();
        let error = store.update_task(task.id, UpdateTask { status: TaskStatus::Declined, reason: String::new(), evidence: String::new(), agent: "opencode".into() }).unwrap_err();
        assert!(error.to_string().contains("motif"));
        let refused = store.update_task(task.id, UpdateTask { status: TaskStatus::Declined, reason: "Hors périmètre".into(), evidence: String::new(), agent: "opencode".into() }).unwrap();
        assert_eq!(refused.status, TaskStatus::Declined);
        store.add_event(NewEvent { project_id: id, task_id: None, kind: EventKind::Problem, summary: "Compilation impossible".into(), details: "Il manque la librairie X".into(), evidence: String::new(), agent: "opencode".into() }).unwrap();
        let summary = store.project_summary(id).unwrap();
        assert_eq!(summary.tasks.declined, 1);
        assert_eq!(summary.problem_count, 1);
        assert_eq!(summary.tasks.completion, 0);
        let journal = fs::read_to_string(store.root().join("projects").join(id.to_string()).join("journal.md")).unwrap();
        assert!(journal.contains("Compilation impossible"));
        assert!(journal.contains("Hors périmètre"));
    }

    #[test]
    fn separate_store_handles_serialize_writes_with_a_file_lock() {
        let (temp, first_store, _) = fixture();
        let second_store = Store::open(temp.path().join("data")).unwrap();
        let (sender, receiver) = std::sync::mpsc::channel();
        let first_guard = first_store.mutation_guard().unwrap();
        let worker = std::thread::spawn(move || {
            let _guard = second_store.mutation_guard().unwrap();
            let _ = sender.send(());
        });
        assert!(
            receiver.recv_timeout(Duration::from_millis(120)).is_err(),
            "un second processus ne doit pas écrire pendant le premier"
        );
        drop(first_guard);
        receiver
            .recv_timeout(Duration::from_secs(5))
            .expect("le verrou doit être libéré après l’écriture");
        worker.join().unwrap();
    }

    #[test]
    fn concurrent_store_handles_keep_mirrors_consistent() {
        let (temp, store_a, id) = fixture();
        let store_b = Store::open(temp.path().join("data")).unwrap();
        let barrier = Arc::new(std::sync::Barrier::new(2));
        let mut workers = Vec::new();
        for worker in 0..2u32 {
            let store = if worker == 0 {
                store_a.clone()
            } else {
                store_b.clone()
            };
            let barrier = Arc::clone(&barrier);
            workers.push(std::thread::spawn(move || {
                let agent = format!("agent-{worker}");
                let note = store
                    .write_document(WriteDocument {
                        project_id: id,
                        kind: DocumentKind::Note,
                        title: format!("Note {worker}"),
                        markdown: format!("Version initiale {worker}"),
                        agent: agent.clone(),
                        document_id: None,
                        append: false,
                    })
                    .unwrap();
                barrier.wait();
                for step in 0..12u32 {
                    store
                        .write_document(WriteDocument {
                            project_id: id,
                            kind: DocumentKind::Note,
                            title: format!("Note {worker}"),
                            markdown: format!("Version {worker}-{step}"),
                            agent: agent.clone(),
                            document_id: Some(note.id),
                            append: false,
                        })
                        .unwrap();
                    store
                        .create_task(NewTask {
                            project_id: id,
                            title: format!("Tâche {worker}-{step}"),
                            details: String::new(),
                            agent: agent.clone(),
                        })
                        .unwrap();
                }
            }));
        }
        for worker in workers {
            worker.join().unwrap();
        }
        let workspace = store_a.workspace(id).unwrap();
        assert_eq!(workspace.tasks.len(), 24);
        for worker in 0..2u32 {
            let note = workspace
                .documents
                .iter()
                .find(|document| document.title == format!("Note {worker}"))
                .unwrap();
            assert_eq!(note.markdown, format!("Version {worker}-11"));
            assert_eq!(note.revision, 13);
        }
        let mirror = store_a.root().join("projects").join(id.to_string());
        let tasks_markdown = fs::read_to_string(mirror.join("tasks.md")).unwrap();
        for worker in 0..2u32 {
            for step in 0..12u32 {
                assert!(
                    tasks_markdown.contains(&format!("Tâche {worker}-{step}")),
                    "le miroir doit contenir toutes les tâches"
                );
            }
            let note_file = fs::read_dir(mirror.join("notes"))
                .unwrap()
                .filter_map(Result::ok)
                .map(|entry| entry.path())
                .find(|path| {
                    path.file_name()
                        .unwrap()
                        .to_string_lossy()
                        .starts_with(&format!("note-{worker}-"))
                })
                .expect("le miroir de chaque note doit exister");
            assert!(
                fs::read_to_string(note_file)
                    .unwrap()
                    .contains(&format!("Version {worker}-11"))
            );
        }
        let journal = fs::read_to_string(mirror.join("journal.md")).unwrap();
        assert!(journal.contains("Tâche 1-11"));
    }

    #[test]
    fn renaming_a_note_keeps_a_single_markdown_mirror() {
        let (_temp, store, id) = fixture();
        let note = store
            .write_document(WriteDocument {
                project_id: id,
                kind: DocumentKind::Note,
                title: "Premier titre".into(),
                markdown: "Contenu conservé".into(),
                agent: "test".into(),
                document_id: None,
                append: false,
            })
            .unwrap();
        store
            .write_document(WriteDocument {
                project_id: id,
                kind: DocumentKind::Note,
                title: "Titre renommé".into(),
                markdown: "Contenu conservé".into(),
                agent: "test".into(),
                document_id: Some(note.id),
                append: false,
            })
            .unwrap();
        let mirror = store.root().join("projects").join(id.to_string()).join("notes");
        let files = fs::read_dir(&mirror)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect::<Vec<_>>();
        assert_eq!(files.len(), 1);
        assert!(files[0].starts_with("titre-renomm-"));
        assert_eq!(store.revisions(note.id).unwrap().len(), 2);
    }

    #[test]
    fn document_updates_are_journaled_and_cannot_change_kind() {
        let (_temp, store, id) = fixture();
        let prd = store.list_documents(id).unwrap().into_iter().find(|document| document.kind == DocumentKind::Prd).unwrap();
        let updated = store.write_document(WriteDocument {
            project_id: id,
            kind: DocumentKind::Prd,
            title: "PRD validé".into(),
            markdown: "Contenu validé".into(),
            agent: "agent-x".into(),
            document_id: Some(prd.id),
            append: false,
        }).unwrap();
        assert_eq!(updated.revision, 2);
        let events = store.list_events(id).unwrap();
        assert!(events.iter().any(|event| event.kind == EventKind::Note && event.agent == "agent-x" && event.summary.contains("PRD validé")));
        let wrong_kind = store.write_document(WriteDocument {
            project_id: id,
            kind: DocumentKind::Note,
            title: "Pas le bon type".into(),
            markdown: "".into(),
            agent: "agent-x".into(),
            document_id: Some(prd.id),
            append: false,
        });
        assert!(wrong_kind.unwrap_err().to_string().contains("type"));
    }

    #[test]
    fn project_does_not_accept_an_out_of_repository_path() {
        let (temp, store, _) = fixture();
        let error = store.start_project(StartProject { name: None, repo_path: temp.path().join("absent").display().to_string(), agent: "test".into() }).unwrap_err();
        assert!(error.to_string().contains("introuvable"));
    }

    #[test]
    fn completion_rate_is_counted_from_tasks() {
        let (_temp, store, id) = fixture();
        let task = store.create_task(NewTask { project_id: id, title: "Implémenter".into(), details: String::new(), agent: "test".into() }).unwrap();
        store.update_task(task.id, UpdateTask { status: TaskStatus::Done, reason: "Validé par les tests".into(), evidence: "cargo test".into(), agent: "test".into() }).unwrap();
        assert_eq!(store.project_summary(id).unwrap().tasks.completion, 100);
    }
}
