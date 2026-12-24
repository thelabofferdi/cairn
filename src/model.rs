use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::{fmt, str::FromStr};
use uuid::Uuid;

pub type ProjectId = Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Project {
    pub id: ProjectId,
    pub name: String,
    /// Canonical absolute path. It is the stable identity of a local repository.
    pub repo_path: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StartProject {
    /// Optional display name; defaults to the repository directory name.
    pub name: Option<String>,
    /// An existing local directory. Repeated starts are idempotent.
    pub repo_path: String,
    pub agent: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DocumentKind {
    Prd,
    Design,
    Architecture,
    Note,
}

impl DocumentKind {
    pub const ALL: [Self; 4] = [Self::Prd, Self::Design, Self::Architecture, Self::Note];
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Prd => "prd",
            Self::Design => "design",
            Self::Architecture => "architecture",
            Self::Note => "note",
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            Self::Prd => "PRD",
            Self::Design => "Design",
            Self::Architecture => "Architecture",
            Self::Note => "Notes",
        }
    }
    pub fn initial_content(self, project: &str) -> String {
        match self {
            Self::Prd => format!("# PRD — {project}\n\n## Problème\n\n## Utilisateurs\n\n## Objectifs\n\n## Périmètre\n\n## Critères de validation\n"),
            Self::Design => format!("# Design — {project}\n\n## Expérience\n\n## Interface\n\n## Composants\n\n## Décisions visuelles\n"),
            Self::Architecture => format!("# Architecture — {project}\n\n## Vue d’ensemble\n\n## Choix techniques\n\n## Données\n\n## Sécurité\n\n## Limites connues\n"),
            Self::Note => "# Notes\n\n".to_string(),
        }
    }
}

impl FromStr for DocumentKind {
    type Err = anyhow::Error;
    fn from_str(value: &str) -> anyhow::Result<Self> {
        match value {
            "prd" => Ok(Self::Prd),
            "design" => Ok(Self::Design),
            "architecture" => Ok(Self::Architecture),
            "note" | "notes" => Ok(Self::Note),
            _ => anyhow::bail!("Type de document inconnu : {value}"),
        }
    }
}

impl fmt::Display for DocumentKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Document {
    pub id: Uuid,
    pub project_id: ProjectId,
    pub kind: DocumentKind,
    pub title: String,
    pub markdown: String,
    pub agent: String,
    pub revision: u64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Revision {
    pub id: i64,
    pub document_id: Uuid,
    pub markdown: String,
    pub agent: String,
    pub revision: u64,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WriteDocument {
    pub project_id: ProjectId,
    pub kind: DocumentKind,
    pub title: String,
    pub markdown: String,
    pub agent: String,
    /// Updating a note requires its id. PRD, design and architecture are singletons.
    pub document_id: Option<Uuid>,
    #[serde(default)]
    pub append: bool,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TaskStatus {
    #[default]
    Todo,
    InProgress,
    Review,
    Blocked,
    Done,
    Declined,
}

impl TaskStatus {
    pub const ALL: [Self; 6] = [Self::Todo, Self::InProgress, Self::Review, Self::Blocked, Self::Done, Self::Declined];
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Todo => "todo",
            Self::InProgress => "in_progress",
            Self::Review => "review",
            Self::Blocked => "blocked",
            Self::Done => "done",
            Self::Declined => "declined",
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            Self::Todo => "À faire",
            Self::InProgress => "En cours",
            Self::Review => "En revue",
            Self::Blocked => "Bloquée",
            Self::Done => "Terminée",
            Self::Declined => "Refusée",
        }
    }
}

impl FromStr for TaskStatus {
    type Err = anyhow::Error;
    fn from_str(value: &str) -> anyhow::Result<Self> {
        match value {
            "todo" => Ok(Self::Todo),
            "in_progress" => Ok(Self::InProgress),
            "review" | "in_review" => Ok(Self::Review),
            "blocked" => Ok(Self::Blocked),
            "done" => Ok(Self::Done),
            "declined" | "refused" => Ok(Self::Declined),
            _ => anyhow::bail!("Statut inconnu : {value}"),
        }
    }
}

impl fmt::Display for TaskStatus {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Task {
    pub id: Uuid,
    pub project_id: ProjectId,
    pub title: String,
    pub details: String,
    pub status: TaskStatus,
    pub reason: String,
    /// Preuve vérifiable du travail (commit, test, fichier) fournie par l'agent.
    #[serde(default)]
    pub evidence: String,
    pub agent: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub completed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewTask {
    pub project_id: ProjectId,
    pub title: String,
    #[serde(default)]
    pub details: String,
    #[serde(default)]
    pub agent: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateTask {
    pub status: TaskStatus,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub evidence: String,
    pub agent: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EventKind {
    Session,
    Progress,
    Note,
    Decision,
    Problem,
}

impl EventKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Session => "session",
            Self::Progress => "progress",
            Self::Note => "note",
            Self::Decision => "decision",
            Self::Problem => "problem",
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            Self::Session => "Session",
            Self::Progress => "Avancement",
            Self::Note => "Note",
            Self::Decision => "Décision",
            Self::Problem => "Problème",
        }
    }
}

impl FromStr for EventKind {
    type Err = anyhow::Error;
    fn from_str(value: &str) -> anyhow::Result<Self> {
        match value {
            "session" => Ok(Self::Session),
            "progress" => Ok(Self::Progress),
            "note" => Ok(Self::Note),
            "decision" => Ok(Self::Decision),
            "problem" => Ok(Self::Problem),
            _ => anyhow::bail!("Type d’événement inconnu : {value}"),
        }
    }
}

impl fmt::Display for EventKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WorkEvent {
    pub id: Uuid,
    pub project_id: ProjectId,
    pub task_id: Option<Uuid>,
    pub kind: EventKind,
    pub summary: String,
    pub details: String,
    /// Preuve vérifiable (commit, test, fichier) rattachée à l'entrée.
    #[serde(default)]
    pub evidence: String,
    pub agent: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewEvent {
    pub project_id: ProjectId,
    pub task_id: Option<Uuid>,
    pub kind: EventKind,
    pub summary: String,
    #[serde(default)]
    pub details: String,
    #[serde(default)]
    pub evidence: String,
    pub agent: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct TaskCounts {
    pub todo: u64,
    pub in_progress: u64,
    pub review: u64,
    pub blocked: u64,
    pub done: u64,
    pub declined: u64,
    /// Pourcentage de tâches terminées, calculé à partir des compteurs.
    pub completion: u64,
}

impl TaskCounts {
    pub fn total(&self) -> u64 { self.todo + self.in_progress + self.review + self.blocked + self.done + self.declined }
    pub fn completion_percent(&self) -> u64 {
        let total = self.total();
        if total == 0 { 0 } else { self.done * 100 / total }
    }
    pub fn refresh_completion(&mut self) {
        self.completion = self.completion_percent();
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ProjectSummary {
    pub project: Project,
    pub tasks: TaskCounts,
    pub event_count: u64,
    pub problem_count: u64,
    pub agents: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Workspace {
    pub summary: ProjectSummary,
    pub documents: Vec<Document>,
    pub tasks: Vec<Task>,
    pub events: Vec<WorkEvent>,
}

/// Travail réellement consigné par un agent depuis un instant donné.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct ActivityReport {
    pub events: u64,
    pub tasks: u64,
    pub documents: u64,
    /// Traces accompagnées d'une preuve vérifiable.
    pub evidence: u64,
}

impl ActivityReport {
    pub fn total(&self) -> u64 { self.events + self.tasks + self.documents }
    pub fn is_empty(&self) -> bool { self.total() == 0 }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SearchResults {
    pub documents: Vec<Document>,
    pub tasks: Vec<Task>,
    pub events: Vec<WorkEvent>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct GitInfo {
    pub repo: bool,
    pub branch: Option<String>,
    pub commit: Option<String>,
    pub subject: Option<String>,
    pub dirty: bool,
    pub changed_files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DoctorCheck {
    pub name: String,
    pub ok: bool,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DoctorReport {
    pub ok: bool,
    pub version: String,
    pub data_dir: String,
    pub checks: Vec<DoctorCheck>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResumeResponse {
    pub markdown: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RestoreRequest {
    pub revision: u64,
    #[serde(default = "default_agent")]
    pub agent: String,
}

fn default_agent() -> String { "moi".into() }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupReport {
    pub path: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RestoreReport {
    pub restored: bool,
    pub projects: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeInfo {
    pub url: String,
    pub token: String,
    pub version: String,
}

pub(crate) fn non_empty(value: &str, field: &str, max: usize) -> anyhow::Result<String> {
    let value = value.trim();
    if value.is_empty() {
        anyhow::bail!("{field} ne peut pas être vide");
    }
    if value.chars().count() > max {
        anyhow::bail!("{field} ne peut pas dépasser {max} caractères");
    }
    Ok(value.to_string())
}

pub(crate) fn bounded(value: &str, field: &str, max: usize) -> anyhow::Result<String> {
    if value.chars().count() > max {
        anyhow::bail!("{field} ne peut pas dépasser {max} caractères");
    }
    Ok(value.to_string())
}
