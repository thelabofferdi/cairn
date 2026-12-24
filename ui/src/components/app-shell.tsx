import * as React from "react";
import {
  BookOpen,
  Cable,
  Columns3,
  FilePlus2,
  FileText,
  FolderGit2,
  LayoutDashboard,
  ListChecks,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Sun,
  Waypoints,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LogoMark, Wordmark } from "@/components/logo";
import { useApp, type Page } from "@/store";
import { cn } from "@/lib/utils";
import { modKey } from "@/lib/format";
import type { MessageKey } from "@/lib/i18n";

const NAV: { page: Page; labelKey: MessageKey; icon: React.ComponentType<{ className?: string }> }[] = [
  { page: "overview", labelKey: "common.overview", icon: LayoutDashboard },
  { page: "documents", labelKey: "common.documents", icon: FileText },
  { page: "tasks", labelKey: "common.tasks", icon: ListChecks },
  { page: "kanban", labelKey: "common.kanban", icon: Columns3 },
  { page: "trace", labelKey: "common.trace", icon: Waypoints },
  { page: "journal", labelKey: "common.journal", icon: BookOpen },
  { page: "harnesses", labelKey: "common.harnesses", icon: Cable },
];

export const PAGE_KEYS: Record<Page, MessageKey> = {
  overview: "common.overview",
  documents: "common.documents",
  tasks: "common.tasks",
  kanban: "common.kanban",
  trace: "common.trace",
  journal: "common.journal",
  harnesses: "common.harnesses",
};

function Sidebar() {
  const { projects, activeProjectId, workspace, page, setPage, selectProject, sidebarCollapsed, toggleSidebar, theme, toggleTheme, appInfo, setNewProjectOpen, t, lang, toggleLang } = useApp();
  const counts: Partial<Record<Page, number>> = {
    documents: workspace?.documents.length,
    tasks: workspace ? workspace.summary.tasks.todo + workspace.summary.tasks.in_progress + workspace.summary.tasks.review + workspace.summary.tasks.blocked : undefined,
    kanban: workspace ? workspace.summary.tasks.todo + workspace.summary.tasks.in_progress + workspace.summary.tasks.review + workspace.summary.tasks.blocked : undefined,
    journal: workspace?.summary.event_count,
  };

  return (
    <aside
      className={cn(
        "flex h-full shrink-0 flex-col border-r border-border-1 bg-panel transition-[width] duration-200 ease-out",
        sidebarCollapsed ? "w-[60px]" : "w-[264px]",
      )}
    >
      <div className={cn("flex h-14 shrink-0 items-center", sidebarCollapsed ? "justify-center px-0" : "justify-between pl-4 pr-2.5")}>
        {sidebarCollapsed ? (
          <LogoMark className="size-7" />
        ) : (
          <Wordmark />
        )}
        {!sidebarCollapsed && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" onClick={toggleSidebar} aria-label={t("sidebar.collapse")}>
                <PanelLeftClose />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("sidebar.collapse")}</TooltipContent>
          </Tooltip>
        )}
      </div>

      {sidebarCollapsed && (
        <div className="flex justify-center pb-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" onClick={toggleSidebar} aria-label={t("sidebar.expand")}>
                <PanelLeftOpen />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("sidebar.expand")}</TooltipContent>
          </Tooltip>
        </div>
      )}

      <nav className={cn("flex flex-col gap-0.5", sidebarCollapsed ? "items-center px-2" : "px-2.5")}>
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = page === item.page;
          const count = counts[item.page];
          const label = t(item.labelKey);
          if (sidebarCollapsed) {
            return (
              <Tooltip key={item.page}>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => setPage(item.page)}
                    aria-label={label}
                    className={cn(
                      "flex size-9 items-center justify-center rounded-md transition-colors",
                      active ? "bg-secondary text-fg" : "text-muted-fg hover:bg-secondary/70 hover:text-fg",
                    )}
                  >
                    <Icon className="size-[18px]" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">{label}</TooltipContent>
              </Tooltip>
            );
          }
          return (
            <button
              key={item.page}
              onClick={() => setPage(item.page)}
              className={cn(
                "group flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors",
                active ? "bg-secondary font-medium text-fg" : "text-muted-fg hover:bg-secondary/70 hover:text-fg",
              )}
            >
              <Icon className={cn("size-4 shrink-0", active ? "text-fg" : "text-muted-fg-2 group-hover:text-fg")} />
              <span className="flex-1 text-left">{label}</span>
              {typeof count === "number" && count > 0 && <span className="text-2xs tabular-nums text-muted-fg-3">{count}</span>}
            </button>
          );
        })}
      </nav>

      {!sidebarCollapsed && (
        <div className="mt-6 flex min-h-0 flex-1 flex-col px-2.5">
          <div className="flex h-7 items-center justify-between pl-2.5 pr-1">
            <span className="text-2xs font-medium uppercase tracking-[0.07em] text-muted-fg-3">{t("sidebar.projects")}</span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-xs" onClick={() => setNewProjectOpen(true)} aria-label={t("sidebar.newProject")}>
                  <Plus />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("sidebar.newProject")}</TooltipContent>
            </Tooltip>
          </div>
          <div className="mt-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pb-2">
            {projects.map((summary) => {
              const active = summary.project.id === activeProjectId;
              return (
                <button
                  key={summary.project.id}
                  onClick={() => selectProject(summary.project.id)}
                  className={cn(
                    "group flex h-9 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-left text-sm transition-colors",
                    active ? "bg-secondary font-medium text-fg" : "text-muted-fg hover:bg-secondary/70 hover:text-fg",
                  )}
                >
                  <FolderGit2 className={cn("size-4 shrink-0", active ? "text-primary-ink" : "text-muted-fg-2 group-hover:text-fg")} />
                  <span className="min-w-0 flex-1 truncate">{summary.project.name}</span>
                  {summary.tasks.todo + summary.tasks.in_progress + summary.tasks.review + summary.tasks.blocked + summary.tasks.done + summary.tasks.declined > 0 && (
                    <span className="text-2xs tabular-nums text-muted-fg-3">{summary.tasks.completion}%</span>
                  )}
                </button>
              );
            })}
            {projects.length === 0 && <p className="px-2.5 py-2 text-xs leading-relaxed text-muted-fg-3">{t("sidebar.noProjects")}</p>}
          </div>
        </div>
      )}

      {sidebarCollapsed && (
        <div className="flex min-h-0 flex-1 flex-col items-center gap-1.5 overflow-y-auto py-3">
          {projects.map((summary) => {
            const active = summary.project.id === activeProjectId;
            return (
              <Tooltip key={summary.project.id}>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => selectProject(summary.project.id)}
                    aria-label={summary.project.name}
                    className={cn(
                      "flex size-8 items-center justify-center rounded-md text-2xs font-semibold uppercase transition-colors",
                      active ? "bg-primary-soft text-primary-ink" : "text-muted-fg-2 hover:bg-secondary hover:text-fg",
                    )}
                  >
                    {summary.project.name.slice(0, 2)}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">{summary.project.name}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      )}

      <div className={cn("shrink-0 border-t border-border-1", sidebarCollapsed ? "flex flex-col items-center gap-1 p-2" : "p-3")}>
        {sidebarCollapsed ? (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={toggleTheme}
                  aria-label={t("common.themeSwitch")}
                  className="flex size-8 items-center justify-center rounded-md text-muted-fg transition-colors hover:bg-secondary hover:text-fg"
                >
                  {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">{theme === "dark" ? t("common.themeLight") : t("common.themeDark")}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={toggleLang}
                  aria-label={t("common.languageSwitch")}
                  className="flex size-8 items-center justify-center rounded-md text-2xs font-semibold uppercase text-muted-fg transition-colors hover:bg-secondary hover:text-fg"
                >
                  {lang === "fr" ? "EN" : "FR"}
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">{t("common.languageSwitch")}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="flex size-8 items-center justify-center">
                  <span className={cn("size-2 rounded-full", appInfo?.api_connected ? "bg-success" : "bg-muted-fg-3")} />
                </span>
              </TooltipTrigger>
              <TooltipContent side="right">{appInfo?.api_connected ? t("sidebar.apiConnected") : t("sidebar.sqliteOnly")}</TooltipContent>
            </Tooltip>
          </>
        ) : (
          <div className="rounded-lg border border-border-1 bg-card/70 px-3 py-2.5 shadow-plate">
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-fg">
                <span className={cn("size-1.5 shrink-0 rounded-full", appInfo?.api_connected ? "bg-success" : "bg-muted-fg-3")} />
                <span className="truncate">{appInfo?.api_connected ? t("sidebar.apiConnected") : t("sidebar.sqliteOnly")}</span>
              </span>
              <span className="flex shrink-0 items-center gap-0.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={toggleLang}
                      aria-label={t("common.languageSwitch")}
                      className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md px-1 text-2xs font-semibold uppercase text-muted-fg transition-colors hover:bg-secondary hover:text-fg"
                    >
                      {lang === "fr" ? "EN" : "FR"}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{t("common.languageSwitch")}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={toggleTheme}
                      aria-label={t("common.themeSwitch")}
                      className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-fg transition-colors hover:bg-secondary hover:text-fg"
                    >
                      {theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{theme === "dark" ? t("common.themeLight") : t("common.themeDark")}</TooltipContent>
                </Tooltip>
              </span>
            </div>
            <p className="mt-1 truncate text-2xs text-muted-fg-3" title={appInfo?.data_dir}>
              {appInfo?.data_dir ?? t("sidebar.localData")}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}

function Topbar() {
  const { workspace, page, setPaletteOpen, refresh, createNote, requestDocument, setPage, activeProjectId, t } = useApp();
  const [spinning, setSpinning] = React.useState(false);

  const onRefresh = async () => {
    setSpinning(true);
    await refresh();
    window.setTimeout(() => setSpinning(false), 450);
  };

  const onNewNote = async () => {
    try {
      const document = await createNote();
      if (document) {
        requestDocument(document.id);
        setPage("documents");
        toast.success(t("topbar.noteCreated"), { description: t("topbar.noteCreatedDesc") });
      }
    } catch (error) {
      toast.error(t("common.createFailed"), { description: String(error) });
    }
  };

  const project = workspace?.summary.project;

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border-1 bg-bg/85 px-5 backdrop-blur">
      <div className="flex min-w-0 items-center gap-2 text-sm">
        {project ? (
          <>
            <span className="truncate font-medium text-fg">{project.name}</span>
            <span className="text-muted-fg-3">/</span>
            <span className="truncate text-muted-fg">{t(PAGE_KEYS[page])}</span>
          </>
        ) : (
          <span className="text-muted-fg">Cairn</span>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => setPaletteOpen(true)}
          className="group flex h-8 items-center gap-2 rounded-md border border-border-2 bg-button px-2.5 text-xs text-muted-fg shadow-[inset_0_1px_var(--highlight-top),var(--sh-plate)] transition-colors hover:bg-button-hover hover:text-fg"
        >
          <Search className="size-3.5 text-muted-fg-2" />
          <span className="hidden sm:inline">{t("topbar.search")}</span>
          <kbd className="ml-1 hidden items-center gap-0.5 rounded-[4px] border border-border-1 bg-secondary px-1 py-px font-sans text-2xs text-muted-fg-2 sm:inline-flex">{modKey} K</kbd>
        </button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" onClick={onRefresh} aria-label={t("common.refresh")}>
              <RefreshCw className={cn(spinning && "animate-spin")} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t("common.refresh")}</TooltipContent>
        </Tooltip>
        {activeProjectId && (
          <Button size="sm" onClick={onNewNote} className="ml-1">
            <FilePlus2 />
            {t("common.newNote")}
          </Button>
        )}
      </div>
    </header>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full w-full overflow-hidden bg-bg">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar />
        <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
      </div>
    </div>
  );
}
