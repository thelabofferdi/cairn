use anyhow::{Context, Result};
use clap::{Args, Parser, Subcommand};
use cairn::{
    AgentClient, Store, api, client,
    model::{BackupReport, DocumentKind, EventKind, NewEvent, NewTask, RestoreReport, StartProject, TaskStatus, UpdateTask, WriteDocument},
};
use std::{fs, io::{self, Read}, net::{IpAddr, Ipv4Addr, SocketAddr}, path::PathBuf};
use tokio::net::TcpListener;
use uuid::Uuid;

#[derive(Parser)]
#[command(name = "cairn", version, about = "Journal local et autonome pour agents de codage")]
struct Cli {
    /// Dossier local des données (sinon CAIRN_DATA_DIR ou le dossier utilisateur).
    #[arg(long, global = true)]
    data_dir: Option<PathBuf>,
    /// Utiliser SQLite directement même si l'app est ouverte.
    #[arg(long, global = true)]
    local: bool,
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Subcommand)]
enum Command {
    /// Ouvrir l'application de bureau Rust et son API locale.
    App { #[arg(long, default_value_t = 0)] port: u16 },
    /// Démarrer uniquement l'API locale pour les agents.
    Serve { #[arg(long, default_value_t = 0, help = "0 choisit automatiquement un port libre")] port: u16 },
    /// Créer ou reprendre l'espace associé à un dépôt Git.
    Start(ProjectArgs),
    /// Lister les projets et leurs indicateurs.
    Projects,
    /// Créer/mettre à jour un PRD, le design, l'architecture ou une note ; restaurer une révision.
    Doc(DocArgs),
    /// Créer, suivre, vérifier ou consulter les tâches.
    #[command(subcommand)]
    Task(TaskCommand),
    /// Ajouter au journal un avancement, une note, une décision ou un problème.
    Log(LogArgs),
    /// Consulter tout le journal d'un projet, tâches et documents inclus.
    Show { project: Uuid },
    /// Reprendre le contexte d'un projet en Markdown (décisions, tâches, documents, activité).
    Resume {
        project: Option<Uuid>,
        #[arg(long, help = "Dossier du dépôt (sinon le dossier courant)")]
        path: Option<PathBuf>,
    },
    /// Rechercher dans les documents, tâches et le journal.
    Search {
        query: String,
        #[arg(long)]
        project: Option<Uuid>,
    },
    /// Contexte Git du dépôt d'un projet (branche, dernier commit, fichiers modifiés).
    Git { project: Uuid },
    /// Diagnostic local : dossier de données, base, permissions, git, API, harnais.
    Doctor,
    /// Sauvegarder la base locale dans un fichier SQLite cohérent.
    Backup {
        #[arg(long, help = "Fichier de sortie (sinon <données>/backups/cairn-<horodatage>.sqlite3)")]
        output: Option<PathBuf>,
    },
    /// Restaurer une sauvegarde (application fermée).
    Restore { file: PathBuf },
    /// Démarrer un serveur MCP stdio pour Claude, OpenCode, Capy et les autres agents.
    Mcp,
    /// Hook d'obligation pour les harnais : session-start ou stop.
    #[command(subcommand)]
    Hook(HookCommand),
    /// Installer la configuration Cairn (MCP + hooks) pour un ou tous les harnais.
    Install(InstallArgs),
    /// Vérifier qu'une activité avec preuve a été consignée dans Cairn pour ce dossier.
    Check(CheckArgs),
}

#[derive(Subcommand)]
enum HookCommand {
    /// Au démarrage d'une session : crée l'espace du dépôt et imprime les consignes et la reprise de contexte.
    SessionStart {
        #[arg(long, env = "CAIRN_AGENT", default_value = "claude")]
        agent: String,
        #[arg(long)]
        path: Option<PathBuf>,
    },
    /// Avant la fin d'une session : bloque (code 2) si rien n'a été consigné ou sans preuve.
    Stop {
        #[arg(long, env = "CAIRN_AGENT", default_value = "claude")]
        agent: String,
        #[arg(long)]
        path: Option<PathBuf>,
    },
}

#[derive(Args)]
struct InstallArgs {
    /// claude, opencode, codex, cursor, windsurf, gemini, capy ou all.
    #[arg(long, default_value = "all")]
    harness: String,
    #[arg(long, default_value = ".")]
    path: PathBuf,
    /// Afficher les fichiers qui seraient écrits sans toucher au disque.
    #[arg(long)]
    print: bool,
}

#[derive(Args)]
struct CheckArgs {
    #[arg(long, default_value = ".")]
    path: PathBuf,
    #[arg(long, env = "CAIRN_AGENT", default_value = "claude")]
    agent: String,
    /// Fenêtre d'analyse en minutes (sinon depuis le dernier démarrage de session).
    #[arg(long)]
    since_minutes: Option<i64>,
}

#[derive(Args)]
struct ProjectArgs {
    #[arg(long)] name: Option<String>,
    #[arg(long, default_value = ".")] path: PathBuf,
    #[arg(long, env = "CAIRN_AGENT", default_value = "coding-agent")] agent: String,
}

#[derive(Args)]
struct DocArgs {
    #[command(subcommand)]
    action: Option<DocAction>,
    #[command(flatten)]
    write: DocWriteArgs,
}

#[derive(Subcommand)]
enum DocAction {
    /// Restaurer une révision précédente : une nouvelle révision est créée, l'historique reste intact.
    Restore {
        id: Uuid,
        #[arg(long)]
        revision: u64,
        #[arg(long, env = "CAIRN_AGENT", default_value = "coding-agent")]
        agent: String,
    },
}

#[derive(Args)]
struct DocWriteArgs {
    #[arg(long)] project: Option<Uuid>,
    #[arg(long)] kind: Option<DocumentKind>,
    #[arg(long)] title: Option<String>,
    #[arg(long)] text: Option<String>,
    #[arg(long, help = "Fichier Markdown, ou - pour stdin")] file: Option<PathBuf>,
    #[arg(long, help = "Ajouter à la fin au lieu de remplacer le document")] append: bool,
    #[arg(long, help = "ID de la note à modifier")] id: Option<Uuid>,
    #[arg(long, env = "CAIRN_AGENT", default_value = "coding-agent")] agent: String,
}

#[derive(Subcommand)]
enum TaskCommand {
    New { #[arg(long)] project: Uuid, #[arg(long)] title: String, #[arg(long, default_value = "")] details: String, #[arg(long, env = "CAIRN_AGENT", default_value = "coding-agent")] agent: String },
    Set {
        id: Uuid,
        #[arg(long)] status: TaskStatus,
        #[arg(long, default_value = "")] reason: String,
        #[arg(long, default_value = "", help = "Preuve vérifiable : commit, test, fichier (obligatoire pour done)")] evidence: String,
        #[arg(long, env = "CAIRN_AGENT", default_value = "coding-agent")] agent: String,
    },
    /// Marquer une tâche terminée avec sa preuve vérifiable.
    Verify {
        id: Uuid,
        #[arg(long, help = "Preuve vérifiable : commit, test, fichier")] evidence: String,
        #[arg(long, default_value = "")] reason: String,
        #[arg(long, env = "CAIRN_AGENT", default_value = "coding-agent")] agent: String,
    },
    List {
        #[arg(long)]
        project: Uuid,
    },
}

#[derive(Args)]
struct LogArgs {
    #[arg(long)] project: Uuid,
    #[arg(long)] kind: EventKind,
    #[arg(long)] summary: String,
    #[arg(long, default_value = "")] details: String,
    #[arg(long, default_value = "", help = "Preuve vérifiable : commit, test, fichier")] evidence: String,
    #[arg(long)] task: Option<Uuid>,
    #[arg(long, env = "CAIRN_AGENT", default_value = "coding-agent")] agent: String,
}

fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "warn".into()))
        .with_writer(std::io::stderr)
        .with_ansi(false)
        .init();
    let cli = Cli::parse();
    if let Some(Command::Restore { file }) = &cli.command {
        let root = match &cli.data_dir { Some(root) => root.clone(), None => Store::default_root()? };
        if root.join("agent.json").exists() {
            if let Ok(probe) = Store::open(&root) {
                if matches!(AgentClient::discover(probe, false), Ok(AgentClient::Http { .. })) {
                    anyhow::bail!("Fermer l’application Cairn avant de restaurer une sauvegarde");
                }
            }
        }
        let projects = cairn::storage::restore_backup(&root, file)?;
        return print_json(RestoreReport { restored: true, projects });
    }
    let store = match cli.data_dir { Some(root) => Store::open(root)?, None => Store::open_default()? };
    match cli.command {
        None => cairn::desktop::run(store, 0),
        Some(Command::App { port }) => cairn::desktop::run(store, port),
        Some(Command::Serve { port }) => serve(store, port),
        Some(Command::Mcp) => {
            // A long-running MCP process must survive restarts of the GUI and
            // changes of its ephemeral token. It uses the local database
            // directly (shared safely via WAL), unless an explicit URL is set.
            let client = if std::env::var_os("CAIRN_URL").is_some() || std::env::var_os("FOLIOWRITE_URL").is_some() {
                AgentClient::discover(store, cli.local)?
            } else {
                AgentClient::local(store)
            };
            cairn::mcp::run(client)
        }
        Some(Command::Hook(hook)) => run_hook(store, hook),
        Some(Command::Install(args)) => {
            let binary = current_binary();
            let project_dir = args.path.canonicalize().with_context(|| format!("Dossier introuvable : {}", args.path.display()))?;
            print_json(cairn::harness::install(&args.harness, &project_dir, &binary, args.print)?)
        }
        Some(Command::Check(args)) => {
            let report = cairn::harness::check(&store, &args.agent, &args.path, args.since_minutes)?;
            print_json(&report)?;
            if !report.ok {
                std::process::exit(1);
            }
            Ok(())
        }
        Some(Command::Doctor) => {
            let report = cairn::harness::doctor(&store)?;
            print_json(&report)?;
            if !report.ok {
                std::process::exit(1);
            }
            Ok(())
        }
        Some(Command::Backup { output }) => {
            let output = output.unwrap_or_else(|| {
                let stamp = chrono::Utc::now().format("%Y%m%d-%H%M%S");
                store.root().join("backups").join(format!("cairn-{stamp}.sqlite3"))
            });
            let path = store.backup(&output)?;
            let bytes = fs::metadata(&path).map(|meta| meta.len()).unwrap_or(0);
            print_json(BackupReport { path: path.display().to_string(), bytes })
        }
        Some(Command::Resume { project, path }) => {
            let id = match project {
                Some(id) => id,
                None => {
                    let dir = path.unwrap_or(std::env::current_dir()?);
                    let summary = store.project_by_path(&dir.display().to_string())?
                        .with_context(|| format!("Aucun espace Cairn pour ce dossier : {}. Lancer `cairn start --path …`.", dir.display()))?;
                    summary.project.id
                }
            };
            let agent_client = AgentClient::discover(store, cli.local)?;
            let resume = agent_client.resume(id)?;
            print!("{}", resume.markdown);
            if !resume.markdown.ends_with('\n') {
                println!();
            }
            Ok(())
        }
        Some(command) => {
            let agent_client = AgentClient::discover(store, cli.local)?;
            match command {
                Command::Start(args) => print_json(agent_client.start(StartProject { name: args.name, repo_path: args.path.display().to_string(), agent: args.agent })?),
                Command::Projects => print_json(agent_client.projects()?),
                Command::Doc(args) => match args.action {
                    Some(DocAction::Restore { id, revision, agent }) => print_json(agent_client.restore_revision(id, revision, &agent)?),
                    None => {
                        let write = args.write;
                        let project_id = write.project.context("--project est obligatoire")?;
                        let kind = write.kind.context("--kind est obligatoire")?;
                        let title = write.title.context("--title est obligatoire")?;
                        print_json(agent_client.write_document(WriteDocument {
                            project_id, kind, title, markdown: read_markdown(write.text, write.file)?,
                            agent: write.agent, document_id: write.id, append: write.append,
                        })?)
                    }
                },
                Command::Task(TaskCommand::New { project, title, details, agent }) => print_json(agent_client.create_task(NewTask { project_id: project, title, details, agent })?),
                Command::Task(TaskCommand::Set { id, status, reason, evidence, agent }) => print_json(agent_client.update_task(id, UpdateTask { status, reason, evidence, agent })?),
                Command::Task(TaskCommand::Verify { id, evidence, reason, agent }) => print_json(agent_client.update_task(id, UpdateTask { status: TaskStatus::Done, reason, evidence, agent })?),
                Command::Task(TaskCommand::List { project }) => print_json(agent_client.workspace(project)?.tasks),
                Command::Log(args) => print_json(agent_client.append_event(NewEvent { project_id: args.project, task_id: args.task, kind: args.kind, summary: args.summary, details: args.details, evidence: args.evidence, agent: args.agent })?),
                Command::Show { project } => print_json(agent_client.workspace(project)?),
                Command::Search { query, project } => print_json(agent_client.search(&query, project)?),
                Command::Git { project } => print_json(agent_client.git_info(project)?),
                _ => unreachable!(),
            }
        }
    }
}

fn current_binary() -> String {
    std::env::current_exe().map(|path| path.display().to_string()).unwrap_or_else(|_| "cairn".into())
}

fn run_hook(store: Store, hook: HookCommand) -> Result<()> {
    let payload = cairn::harness::read_hook_payload();
    let binary = current_binary();
    let (agent, path, stop) = match hook {
        HookCommand::SessionStart { agent, path } => (agent, path, false),
        HookCommand::Stop { agent, path } => (agent, path, true),
    };
    let path = match path.or_else(|| payload.cwd.map(PathBuf::from)) {
        Some(path) => path,
        None => std::env::current_dir()?,
    };
    let outcome = if stop {
        cairn::harness::hook_stop(&store, &agent, &path, &binary)?
    } else {
        cairn::harness::hook_session_start(&store, &agent, &path, &binary)?
    };
    if !outcome.stdout.is_empty() {
        print!("{}", outcome.stdout);
    }
    if !outcome.stderr.is_empty() {
        eprint!("{}", outcome.stderr);
    }
    if outcome.exit_code != 0 {
        std::process::exit(outcome.exit_code);
    }
    Ok(())
}

fn print_json(value: impl serde::Serialize) -> Result<()> {
    println!("{}", serde_json::to_string_pretty(&value)?);
    Ok(())
}

fn read_markdown(text: Option<String>, file: Option<PathBuf>) -> Result<String> {
    if let Some(path) = file {
        if path == PathBuf::from("-") {
            let mut input = String::new();
            io::stdin().read_to_string(&mut input)?;
            return Ok(input);
        }
        return fs::read_to_string(&path).with_context(|| format!("Lecture de {}", path.display()));
    }
    text.context("Utiliser --text ou --file")
}

#[tokio::main]
async fn serve(store: Store, port: u16) -> Result<()> {
    let address = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), port);
    let listener = TcpListener::bind(address).await?;
    let url = format!("http://{}", listener.local_addr()?);
    let token = Uuid::new_v4().simple().to_string();
    client::write_runtime_file(store.root(), url.clone(), token.clone())?;
    eprintln!("Cairn API : {url}");
    eprintln!("Les agents locaux utilisent automatiquement {}", store.root().join("agent.json").display());
    let result = axum::serve(listener, api::router(store.clone(), token)).with_graceful_shutdown(async {
        let _ = tokio::signal::ctrl_c().await;
    }).await;
    client::remove_runtime_file(store.root());
    result.context("Arrêt du serveur Cairn")?;
    Ok(())
}
