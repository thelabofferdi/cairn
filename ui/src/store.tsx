import * as React from "react";
import { toast } from "sonner";
import { api, type AppInfo, type Document, type DocumentKind, type EventKind, type InstallAction, type ProjectSummary, type Task, type TaskStatus, type WorkEvent, type Workspace } from "@/lib/bridge";
import { detectLang, translate, type Lang, type Translate } from "@/lib/i18n";

export type Page = "overview" | "documents" | "tasks" | "kanban" | "trace" | "journal" | "harnesses";
export const PAGES: Page[] = ["overview", "documents", "tasks", "kanban", "trace", "journal", "harnesses"];
export type Theme = "light" | "dark";

interface AppContextValue {
  projects: ProjectSummary[];
  activeProjectId: string | null;
  workspace: Workspace | null;
  page: Page;
  loading: boolean;
  appInfo: AppInfo | null;
  theme: Theme;
  lang: Lang;
  t: Translate;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
  sidebarCollapsed: boolean;
  paletteOpen: boolean;
  newProjectOpen: boolean;
  requestedDocumentId: string | null;
  requestDocument: (id: string | null) => void;
  setPaletteOpen: (open: boolean) => void;
  setNewProjectOpen: (open: boolean) => void;
  setPage: (page: Page) => void;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  toggleSidebar: () => void;
  selectProject: (id: string) => void;
  refresh: () => Promise<void>;
  refreshAppInfo: (projectId?: string | null) => Promise<void>;
  installHarness: (harness: string, projectId?: string | null) => Promise<InstallAction[]>;
  createProject: (repoPath: string, name?: string) => Promise<ProjectSummary>;
  saveDocument: (input: { projectId: string; kind: DocumentKind; title: string; markdown: string; documentId?: string | null }) => Promise<Document>;
  createNote: () => Promise<Document | null>;
  createTask: (title: string, details: string) => Promise<Task>;
  updateTask: (id: string, status: TaskStatus, reason: string, evidence?: string) => Promise<Task>;
  verifyTask: (id: string, evidence: string, reason?: string) => Promise<Task>;
  addEvent: (input: { kind: EventKind; summary: string; details: string; evidence?: string; taskId?: string | null }) => Promise<WorkEvent>;
  resumeContext: () => Promise<string>;
}

const AppContext = React.createContext<AppContextValue | null>(null);

function readStored(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* stockage local indisponible */
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [projects, setProjects] = React.useState<ProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = React.useState<string | null>(() => readStored("fw.project", "") || null);
  const [workspace, setWorkspace] = React.useState<Workspace | null>(null);
  const [page, setPageState] = React.useState<Page>(() => {
    const param = new URLSearchParams(window.location.search).get("page");
    if (param && PAGES.includes(param as Page)) return param as Page;
    const stored = readStored("fw.page", "overview");
    if (stored === "agents") return "harnesses";
    return PAGES.includes(stored as Page) ? (stored as Page) : "overview";
  });
  const [loading, setLoading] = React.useState(true);
  const [appInfo, setAppInfo] = React.useState<AppInfo | null>(null);
  const [theme, setThemeState] = React.useState<Theme>(() => {
    const param = new URLSearchParams(window.location.search).get("theme");
    if (param === "light" || param === "dark") return param;
    const stored = readStored("fw.theme", "");
    if (stored === "light" || stored === "dark") return stored;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  const [lang, setLangState] = React.useState<Lang>(() => detectLang());
  const t = React.useMemo<Translate>(() => (key, vars) => translate(lang, key, vars), [lang]);
  const tRef = React.useRef(t);
  tRef.current = t;
  const setLang = React.useCallback((next: Lang) => setLangState(next), []);
  const toggleLang = React.useCallback(() => setLangState((current) => (current === "fr" ? "en" : "fr")), []);
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState<boolean>(() => readStored("fw.sidebar", "0") === "1");
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [newProjectOpen, setNewProjectOpen] = React.useState(false);
  const [requestedDocumentId, setRequestedDocumentId] = React.useState<string | null>(null);

  const activeRef = React.useRef(activeProjectId);
  activeRef.current = activeProjectId;

  React.useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    store("fw.theme", theme);
  }, [theme]);

  React.useEffect(() => {
    document.documentElement.lang = lang;
    store("cairn.lang", lang);
  }, [lang]);

  const setPage = React.useCallback((next: Page) => {
    setPageState(next);
    store("fw.page", next);
  }, []);

  const selectProject = React.useCallback((id: string) => {
    setActiveProjectId(id);
    store("fw.project", id);
  }, []);

  const refresh = React.useCallback(async () => {
    try {
      const list = await api.listProjects();
      setProjects(list);
      let id = activeRef.current;
      if (!id || !list.some((p) => p.project.id === id)) {
        id = list[0]?.project.id ?? null;
        if (id) {
          setActiveProjectId(id);
          store("fw.project", id);
          activeRef.current = id;
        }
      }
      if (id) {
        const next = await api.workspace(id);
        setWorkspace(next);
      } else {
        setWorkspace(null);
      }
    } catch (error) {
      toast.error(tRef.current("store.readFailed"), { description: String(error) });
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshAppInfo = React.useCallback(async (projectId?: string | null) => {
    try {
      const info = await api.appInfo(projectId ?? activeRef.current);
      setAppInfo(info);
    } catch {
      /* informations sur l’application indisponibles */
    }
  }, []);

  const installHarness = React.useCallback(
    async (harness: string, projectId?: string | null) => {
      const target = projectId ?? activeRef.current;
      const actions = await api.installHarness(harness, target);
      await refreshAppInfo(target);
      return actions;
    },
    [refreshAppInfo],
  );

  React.useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 1500);
    const onFocus = () => {
      void refresh();
      void refreshAppInfo();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [refresh, refreshAppInfo]);

  React.useEffect(() => {
    void refreshAppInfo(activeProjectId);
  }, [activeProjectId, refreshAppInfo]);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "r") {
        event.preventDefault();
        void refresh();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [refresh]);

  const createProject = React.useCallback(
    async (repoPath: string, name?: string) => {
      const summary = await api.startProject(repoPath, name);
      selectProject(summary.project.id);
      await refresh();
      setPage("overview");
      return summary;
    },
    [refresh, selectProject, setPage],
  );

  const saveDocument = React.useCallback(
    async (input: { projectId: string; kind: DocumentKind; title: string; markdown: string; documentId?: string | null }) => {
      const document = await api.writeDocument(input);
      await refresh();
      return document;
    },
    [refresh],
  );

  const createNote = React.useCallback(async () => {
    const id = activeRef.current;
    if (!id) return null;
    const document = await api.writeDocument({
      projectId: id,
      kind: "note",
      title: "Nouvelle note",
      markdown: "# Nouvelle note\n\n",
      documentId: null,
    });
    await refresh();
    return document;
  }, [refresh]);

  const createTask = React.useCallback(
    async (title: string, details: string) => {
      const id = activeRef.current;
      if (!id) throw new Error("Aucun projet actif");
      const task = await api.createTask(id, title, details);
      await refresh();
      return task;
    },
    [refresh],
  );

  const updateTask = React.useCallback(
    async (taskId: string, status: TaskStatus, reason: string, evidence?: string) => {
      const task = await api.updateTask(taskId, status, reason, evidence);
      await refresh();
      return task;
    },
    [refresh],
  );

  const verifyTask = React.useCallback(
    async (taskId: string, evidence: string, reason?: string) => {
      const task = await api.verifyTask(taskId, evidence, reason);
      await refresh();
      return task;
    },
    [refresh],
  );

  const addEvent = React.useCallback(
    async (input: { kind: EventKind; summary: string; details: string; evidence?: string; taskId?: string | null }) => {
      const id = activeRef.current;
      if (!id) throw new Error("Aucun projet actif");
      const event = await api.addEvent({ projectId: id, taskId: input.taskId ?? null, kind: input.kind, summary: input.summary, details: input.details, evidence: input.evidence });
      await refresh();
      return event;
    },
    [refresh],
  );

  const resumeContext = React.useCallback(async () => {
    const id = activeRef.current;
    if (!id) throw new Error("Aucun projet actif");
    return api.resume(id);
  }, []);

  const value = React.useMemo<AppContextValue>(
    () => ({
      projects,
      activeProjectId,
      workspace,
      page,
      loading,
      appInfo,
      theme,
      lang,
      t,
      setLang,
      toggleLang,
      sidebarCollapsed,
      paletteOpen,
      newProjectOpen,
      requestedDocumentId,
      requestDocument: setRequestedDocumentId,
      setPaletteOpen,
      setNewProjectOpen,
      setPage,
      setTheme: setThemeState,
      toggleTheme: () => setThemeState((current) => (current === "dark" ? "light" : "dark")),
      toggleSidebar: () =>
        setSidebarCollapsed((current) => {
          const next = !current;
          store("fw.sidebar", next ? "1" : "0");
          return next;
        }),
      selectProject,
      refresh,
      refreshAppInfo,
      installHarness,
      createProject,
      saveDocument,
      createNote,
      createTask,
      updateTask,
      verifyTask,
      addEvent,
      resumeContext,
    }),
    [projects, activeProjectId, workspace, page, loading, appInfo, theme, lang, t, setLang, toggleLang, sidebarCollapsed, paletteOpen, newProjectOpen, requestedDocumentId, setPage, selectProject, refresh, refreshAppInfo, installHarness, createProject, saveDocument, createNote, createTask, updateTask, verifyTask, addEvent, resumeContext],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = React.useContext(AppContext);
  if (!context) throw new Error("useApp doit être utilisé dans AppProvider");
  return context;
}
