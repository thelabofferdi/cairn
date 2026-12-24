import type {
  AppInfo,
  Document,
  DocumentKind,
  EventKind,
  ProjectSummary,
  Revision,
  Task,
  TaskStatus,
  WorkEvent,
  Workspace,
} from "./bridge";

const now = Date.now();
const iso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();

const projectId = "6f1c2a9e-3b7d-4c1e-9a52-0d8f4b6e2c11";

let documents: Document[] = [
  {
    id: "a1",
    project_id: projectId,
    kind: "prd",
    title: "PRD",
    markdown: `# PRD — cairn\n\n## Problème\n\nLes agents de codage produisent beaucoup de contexte utile qui se perd entre deux sessions : décisions, tâches, architecture, problèmes rencontrés.\n\n## Utilisateurs\n\n- Développeurs qui travaillent avec Claude Code ou OpenCode.\n- Agents autonomes qui doivent consigner leur travail.\n\n## Objectifs\n\n1. Un espace local par dépôt, sans compte ni cloud.\n2. Des documents Markdown versionnés : PRD, design, architecture, notes.\n3. Un journal append-only relié aux tâches.\n\n## Critères de validation\n\n- [x] Base SQLite locale et miroirs Markdown\n- [x] Serveur MCP stdio\n- [ ] Refonte de l’interface (en cours)\n`,
    agent: "claude",
    revision: 4,
    created_at: iso(60 * 26),
    updated_at: iso(48),
  },
  {
    id: "a2",
    project_id: projectId,
    kind: "design",
    title: "Design",
    markdown: `# Design — cairn\n\n## Expérience\n\nL’application est un carnet de bord : l’agent écrit, l’humain relit et arbitre.\n\n## Interface\n\n- Coquille avec barre latérale, barre supérieure et palette de commandes (⌘K).\n- Palette claire et sombre, bordures filaires, ombres discrètes.\n- Typographie Inter + Geist Mono.\n\n## Composants\n\n- Cartes de statistiques, listes de documents, tableau des tâches, journal chronologique.\n- Panneaux latéraux pour les détails de tâche et l’historique des révisions.\n\n## Décisions visuelles\n\nLes tokens sont repris de Capy : oklch, rayons 6–8 px, ombres en couches.\n`,
    agent: "opencode",
    revision: 2,
    created_at: iso(60 * 25),
    updated_at: iso(180),
  },
  {
    id: "a3",
    project_id: projectId,
    kind: "architecture",
    title: "Architecture",
    markdown: `# Architecture — cairn\n\n## Vue d’ensemble\n\nUn crate Rust unique : interface Tauri, stockage SQLite, API locale Axum, serveur MCP stdio et CLI.\n\n## Choix techniques\n\n- \`rusqlite\` avec WAL et verrou de fichier \`write.lock\`.\n- Miroirs Markdown régénérés après chaque écriture.\n- Interface web embarquée (React + Tailwind) servie par Tauri.\n\n## Données\n\n- \`projects\`, \`documents\`, \`document_revisions\`, \`tasks\`, \`events\`.\n\n## Sécurité\n\n- Le serveur n’écoute que sur 127.0.0.1, jeton bearer dans \`agent.json\` (0600).\n`,
    agent: "claude",
    revision: 3,
    created_at: iso(60 * 24),
    updated_at: iso(320),
  },
  {
    id: "a4",
    project_id: projectId,
    kind: "note",
    title: "Refonte de l’interface",
    markdown: `# Refonte de l’interface\n\n## Constat\n\nL’interface egui actuelle ressemble à une application de 2010 : peu de hiérarchie, formulaires à plat, aucun retour visuel.\n\n## Direction\n\nReprendre le langage visuel de Capy : barre latérale calme, cartes blanches à bordure filaire, accent bleu unique, typographie serrée.\n\n## À faire\n\n- Vue d’ensemble avec indicateurs et activité récente.\n- Éditeur de documents avec aperçu Markdown et historique.\n- Tableau des tâches avec panneau de détail.\n- Journal filtrable par type et par agent.\n`,
    agent: "opencode",
    revision: 1,
    created_at: iso(60 * 5),
    updated_at: iso(95),
  },
];

let tasks: Task[] = [
  { id: "t1", project_id: projectId, title: "Remplacer egui par Tauri + React", details: "Coquille, barre latérale, navigation, thème clair/sombre.", status: "in_progress", reason: "", agent: "claude", created_at: iso(60 * 6), updated_at: iso(30), completed_at: null },
  { id: "t2", project_id: projectId, title: "Vue d’ensemble avec indicateurs", details: "Anneau d’avancement, rythme d’activité sur 14 jours, prochaines étapes.", status: "done", reason: "Captures validées", agent: "claude", created_at: iso(60 * 7), updated_at: iso(120), completed_at: iso(120) },
  { id: "t3", project_id: projectId, title: "Palette de commandes ⌘K", details: "Navigation, documents, actions rapides.", status: "todo", reason: "", agent: "opencode", created_at: iso(60 * 4), updated_at: iso(60 * 4), completed_at: null },
  { id: "t4", project_id: projectId, title: "Page de connexion des harnais", details: "Config MCP pour Claude Code, OpenCode, Codex, Cursor ; hooks d’obligation.", status: "in_progress", reason: "", agent: "opencode", created_at: iso(60 * 3), updated_at: iso(20), completed_at: null },
  { id: "t5", project_id: projectId, title: "Historique des révisions en panneau latéral", details: "Liste des révisions, aperçu Markdown, restauration.", status: "blocked", reason: "En attente du composant Sheet", agent: "claude", created_at: iso(60 * 8), updated_at: iso(200), completed_at: null },
  { id: "t6", project_id: projectId, title: "Thème sombre", details: "Tokens Capy sombres, bascule persistée.", status: "done", reason: "Vérifié sur les écrans", agent: "claude", created_at: iso(60 * 9), updated_at: iso(240), completed_at: iso(240) },
  { id: "t7", project_id: projectId, title: "Kanban par agent", details: "Colonnes par statut, glisser-déposer, motif obligatoire pour bloquée ou refusée.", status: "done", reason: "Glisser-déposer vérifié", agent: "codex", created_at: iso(60 * 10), updated_at: iso(90), completed_at: iso(90) },
  { id: "t8", project_id: projectId, title: "Vue relationnelle Trace", details: "Graphe Agents → Journal → Tâches → Documents avec panneau de détail.", status: "in_progress", reason: "", agent: "codex", created_at: iso(60 * 5), updated_at: iso(15), completed_at: null },
  { id: "t9", project_id: projectId, title: "Export PDF du journal", details: "Générer un PDF depuis le journal.", status: "declined", reason: "Hors périmètre : le journal Markdown suffit", agent: "claude", created_at: iso(60 * 12), updated_at: iso(60 * 11), completed_at: null },
  { id: "t10", project_id: projectId, title: "Landing page publique", details: "Page statique présentant Cairn et ses écrans.", status: "todo", reason: "", agent: "codex", created_at: iso(60 * 2), updated_at: iso(60 * 2), completed_at: null },
];

let events: WorkEvent[] = [
  { id: "e1", project_id: projectId, task_id: "t1", kind: "progress", summary: "Coquille et barre latérale en place", details: "Navigation entre les écrans, projet actif persisté.", agent: "claude", created_at: iso(12) },
  { id: "e2", project_id: projectId, task_id: null, kind: "decision", summary: "Reprendre les tokens Capy tels quels", details: "Palette oklch, Inter + Geist Mono, rayons 6–8 px, ombres en couches.", agent: "claude", created_at: iso(55) },
  { id: "e3", project_id: projectId, task_id: "t4", kind: "note", summary: "Config OpenCode à afficher dans l’app", details: "Bloc JSON avec le chemin du binaire et l’argument mcp.", agent: "opencode", created_at: iso(110) },
  { id: "e4", project_id: projectId, task_id: "t5", kind: "problem", summary: "Le panneau d’historique bloque la tâche", details: "Le composant Sheet n’est pas encore branché ; en attendant, l’historique s’ouvre dans une fenêtre.", agent: "claude", created_at: iso(200) },
  { id: "e5", project_id: projectId, task_id: "t2", kind: "progress", summary: "Vue d’ensemble terminée", details: "Anneau d’avancement, rythme d’activité et prochaines étapes.", agent: "claude", created_at: iso(260) },
  { id: "e6", project_id: projectId, task_id: null, kind: "session", summary: "Session de opencode", details: "/home/fernandez-kouagou/Labs/011/cairn", agent: "opencode", created_at: iso(60 * 5) },
  { id: "e7", project_id: projectId, task_id: "t6", kind: "progress", summary: "Thème sombre validé", details: "Contraste vérifié sur les cartes et le journal.", agent: "claude", created_at: iso(60 * 4) },
  { id: "e8", project_id: projectId, task_id: "t7", kind: "progress", summary: "Kanban : glisser-déposer opérationnel", details: "Colonnes par statut, filtre agent, motif obligatoire pour bloquée et refusée.", agent: "codex", created_at: iso(60 * 26) },
  { id: "e9", project_id: projectId, task_id: "t8", kind: "note", summary: "Trace : premier jet du graphe", details: "Quatre colonnes Agents → Journal → Tâches → Documents, arêtes en courbes de Bézier.", agent: "codex", created_at: iso(60 * 49) },
  { id: "e10", project_id: projectId, task_id: null, kind: "decision", summary: "Un hook Stop pour obliger les agents à consigner", details: "Claude Code bloque l’arrêt (exit 2) tant qu’aucune trace n’existe depuis le début de la session.", agent: "claude", created_at: iso(60 * 73) },
  { id: "e11", project_id: projectId, task_id: "t9", kind: "decision", summary: "Export PDF refusé", details: "Hors périmètre : le journal Markdown suffit.", agent: "claude", created_at: iso(60 * 97) },
  { id: "e12", project_id: projectId, task_id: "t10", kind: "progress", summary: "Landing page planifiée", details: "Page statique avec captures de l’app et commandes d’installation.", agent: "codex", created_at: iso(60 * 121) },
  { id: "e13", project_id: projectId, task_id: null, kind: "problem", summary: "Capture d’écran Wayland indisponible", details: "Le compositeur n’expose pas le protocole de capture ; bascule sur X11.", agent: "opencode", created_at: iso(60 * 145) },
  { id: "e14", project_id: projectId, task_id: "t4", kind: "progress", summary: "Harnais détectés sur la machine", details: "Claude Code, OpenCode, Codex CLI et Cursor présents.", agent: "opencode", created_at: iso(60 * 169) },
  { id: "e15", project_id: projectId, task_id: null, kind: "session", summary: "Session de codex", details: "/home/fernandez-kouagou/Labs/011/cairn", agent: "codex", created_at: iso(60 * 193) },
  { id: "e16", project_id: projectId, task_id: "t2", kind: "progress", summary: "Rythme d’activité ajouté", details: "Histogramme empilé par type d’événement sur 14 jours.", agent: "claude", created_at: iso(60 * 217) },
  { id: "e17", project_id: projectId, task_id: null, kind: "note", summary: "README mis à jour", details: "Nom Cairn, nouvelles commandes hook, install et check.", agent: "claude", created_at: iso(60 * 241) },
  { id: "e18", project_id: projectId, task_id: "t3", kind: "progress", summary: "Palette : navigation ajoutée", details: "Kanban, Trace et Harnais accessibles depuis ⌘K.", agent: "opencode", created_at: iso(60 * 265) },
  { id: "e19", project_id: projectId, task_id: null, kind: "decision", summary: "Nom Cairn retenu", details: "Pierre empilée = repère sur un sentier ; mémorisable et disponible.", agent: "claude", created_at: iso(60 * 289) },
  { id: "e20", project_id: projectId, task_id: "t1", kind: "progress", summary: "Build Tauri validé", details: "UI embarquée dans le binaire release.", agent: "claude", created_at: iso(60 * 313) },
];

const revisions: Record<string, Revision[]> = {
  a1: [
    { id: 4, document_id: "a1", markdown: documents[0].markdown, agent: "claude", revision: 4, created_at: iso(48) },
    { id: 3, document_id: "a1", markdown: documents[0].markdown.replace("- [ ] Refonte de l’interface (en cours)\n", ""), agent: "claude", revision: 3, created_at: iso(60 * 3) },
    { id: 2, document_id: "a1", markdown: "# PRD — cairn\n\n## Problème\n\nPremière version.\n", agent: "opencode", revision: 2, created_at: iso(60 * 20) },
  ],
};

function summary(): ProjectSummary {
  const counts = { todo: 0, in_progress: 0, blocked: 0, done: 0, declined: 0, completion: 0 };
  for (const task of tasks) counts[task.status] += 1;
  const total = tasks.length;
  counts.completion = total === 0 ? 0 : Math.round((counts.done * 100) / total);
  return {
    project: { id: projectId, name: "cairn", repo_path: "/home/fernandez-kouagou/Labs/011/cairn", created_at: iso(60 * 26), updated_at: iso(12) },
    tasks: counts,
    event_count: events.length,
    problem_count: events.filter((e) => e.kind === "problem").length,
    agents: [...new Set(events.map((e) => e.agent))].sort(),
  };
}

export async function demoCall<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  await new Promise((resolve) => setTimeout(resolve, 30));
  switch (cmd) {
    case "list_projects":
      if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("empty") === "1") return [] as T;
      return [summary()] as T;
    case "workspace":
      return { summary: summary(), documents: [...documents], tasks: [...tasks], events: [...events] } as Workspace as T;
    case "start_project":
      return summary() as T;
    case "write_document": {
      const id = (args?.documentId as string | null) ?? `n${documents.length + 1}`;
      const existing = documents.find((d) => d.id === id);
      const doc: Document = {
        id,
        project_id: projectId,
        kind: (args?.kind as DocumentKind) ?? "note",
        title: (args?.title as string) ?? "Sans titre",
        markdown: (args?.markdown as string) ?? "",
        agent: "moi",
        revision: (existing?.revision ?? 0) + 1,
        created_at: existing?.created_at ?? iso(0),
        updated_at: iso(0),
      };
      documents = existing ? documents.map((d) => (d.id === id ? doc : d)) : [...documents, doc];
      revisions[id] = [{ id: Date.now(), document_id: id, markdown: doc.markdown, agent: "moi", revision: doc.revision, created_at: doc.updated_at }, ...(revisions[id] ?? [])];
      events = [{ id: `e${Date.now()}`, project_id: projectId, task_id: null, kind: "note", summary: `Document « ${doc.title} » révisé (rév. ${doc.revision})`, details: "", agent: "moi", created_at: iso(0) }, ...events];
      return doc as T;
    }
    case "revisions":
      return (revisions[args?.documentId as string] ?? []) as T;
    case "create_task": {
      const task: Task = { id: `t${Date.now()}`, project_id: projectId, title: args?.title as string, details: (args?.details as string) ?? "", status: "todo", reason: "", agent: "moi", created_at: iso(0), updated_at: iso(0), completed_at: null };
      tasks = [task, ...tasks];
      events = [{ id: `e${Date.now()}`, project_id: projectId, task_id: task.id, kind: "progress", summary: `Nouvelle tâche — ${task.title}`, details: task.details, agent: "moi", created_at: iso(0) }, ...events];
      return task as T;
    }
    case "update_task": {
      const id = args?.id as string;
      const status = args?.status as TaskStatus;
      const reason = (args?.reason as string) ?? "";
      let updated: Task | undefined;
      tasks = tasks.map((t) => {
        if (t.id !== id) return t;
        updated = { ...t, status, reason, updated_at: iso(0), completed_at: status === "done" ? iso(0) : null };
        return updated;
      });
      if (updated) {
        events = [{ id: `e${Date.now()}`, project_id: projectId, task_id: updated.id, kind: status === "blocked" ? "problem" : "progress", summary: `${updated.title} — ${status}`, details: reason, agent: "moi", created_at: iso(0) }, ...events];
      }
      return updated as T;
    }
    case "add_event": {
      const event: WorkEvent = { id: `e${Date.now()}`, project_id: projectId, task_id: (args?.taskId as string | null) ?? null, kind: (args?.kind as EventKind) ?? "note", summary: args?.summary as string, details: (args?.details as string) ?? "", agent: "moi", created_at: iso(0) };
      events = [event, ...events];
      return event as T;
    }
    case "pick_folder":
      return null as T;
    case "install_harness": {
      const harness = String(args?.harness ?? "all");
      const targets = harness === "all" ? ["claude", "opencode", "codex", "cursor", "windsurf", "gemini"] : [harness];
      return targets.map((id) => ({
        harness: id,
        path: `/home/fernandez-kouagou/Labs/011/cairn/${id === "claude" ? ".mcp.json" : id === "opencode" ? "opencode.json" : id === "cursor" ? ".cursor/mcp.json" : id === "codex" ? ".codex/config.toml" : id === "windsurf" ? ".codeium/windsurf/mcp_config.json" : ".gemini/settings.json"}`,
        status: "created",
        content: null,
      })) as T;
    }
    case "app_info":
      return {
        version: "0.1.1",
        data_dir: "/home/fernandez-kouagou/.local/share/cairn",
        api_url: "http://127.0.0.1:41235",
        api_connected: true,
        binary_path: "/home/fernandez-kouagou/.local/bin/cairn",
        mcp_command: "/home/fernandez-kouagou/.local/bin/cairn mcp",
        cwd: "/home/fernandez-kouagou/Labs/011/cairn",
        harnesses: [
          { id: "claude", name: "Claude Code", installed: true, binary: "/home/fernandez-kouagou/.local/bin/claude", config_path: "/home/fernandez-kouagou/Labs/011/cairn/.mcp.json", config_exists: true, enforcement: "hook" },
          { id: "opencode", name: "OpenCode", installed: true, binary: "/home/fernandez-kouagou/.local/bin/opencode", config_path: "/home/fernandez-kouagou/Labs/011/cairn/opencode.json", config_exists: true, enforcement: "instructions" },
          { id: "codex", name: "Codex CLI", installed: true, binary: "/home/fernandez-kouagou/.local/bin/codex", config_path: "/home/fernandez-kouagou/.codex/config.toml", config_exists: true, enforcement: "instructions" },
          { id: "cursor", name: "Cursor", installed: true, binary: "/usr/bin/cursor", config_path: "/home/fernandez-kouagou/Labs/011/cairn/.cursor/mcp.json", config_exists: false, enforcement: "instructions" },
          { id: "windsurf", name: "Windsurf", installed: false, binary: null, config_path: "/home/fernandez-kouagou/.codeium/windsurf/mcp_config.json", config_exists: false, enforcement: "instructions" },
          { id: "gemini", name: "Gemini CLI", installed: false, binary: null, config_path: "/home/fernandez-kouagou/.gemini/settings.json", config_exists: false, enforcement: "instructions" },
        ],
      } as AppInfo as T;
    default:
      throw new Error(`Commande inconnue : ${cmd}`);
  }
}
