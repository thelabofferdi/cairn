import * as React from "react";
import { BookOpen, Cable, Columns3, Copy, FilePlus2, FileText, FolderGit2, LayoutDashboard, ListChecks, Moon, Plus, RefreshCw, Sun, Waypoints } from "lucide-react";
import { toast } from "sonner";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, CommandShortcut } from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useApp, type Page } from "@/store";
import { api, type SearchResults } from "@/lib/bridge";
import { copyText } from "@/lib/clipboard";
import { documentMeta, EventIcon, StatusIcon, taskStatusMeta } from "@/lib/meta";
import { modKey } from "@/lib/format";
import type { MessageKey } from "@/lib/i18n";

const PAGES: { page: Page; labelKey: MessageKey; icon: React.ComponentType<{ className?: string }> }[] = [
  { page: "overview", labelKey: "common.overview", icon: LayoutDashboard },
  { page: "documents", labelKey: "common.documents", icon: FileText },
  { page: "tasks", labelKey: "common.tasks", icon: ListChecks },
  { page: "kanban", labelKey: "common.kanban", icon: Columns3 },
  { page: "trace", labelKey: "common.trace", icon: Waypoints },
  { page: "journal", labelKey: "common.journal", icon: BookOpen },
  { page: "harnesses", labelKey: "common.harnesses", icon: Cable },
];

export function CommandPalette() {
  const {
    paletteOpen,
    setPaletteOpen,
    setPage,
    workspace,
    projects,
    activeProjectId,
    selectProject,
    requestDocument,
    createNote,
    resumeContext,
    refresh,
    toggleTheme,
    theme,
    setNewProjectOpen,
    t,
  } = useApp();
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<SearchResults | null>(null);
  const [searching, setSearching] = React.useState(false);

  React.useEffect(() => {
    if (!paletteOpen) {
      setQuery("");
      setResults(null);
      setSearching(false);
    }
  }, [paletteOpen]);

  React.useEffect(() => {
    const needle = query.trim();
    if (!paletteOpen || needle.length < 2 || !activeProjectId) {
      setResults(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const found = await api.search(needle, activeProjectId);
        if (!cancelled) setResults(found);
      } catch {
        if (!cancelled) setResults(null);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, paletteOpen, activeProjectId]);

  const run = (action: () => void | Promise<void>) => {
    setPaletteOpen(false);
    void Promise.resolve().then(action);
  };

  const needle = query.trim();
  const hasResults = results !== null && (results.documents.length > 0 || results.tasks.length > 0 || results.events.length > 0);

  return (
    <Dialog open={paletteOpen} onOpenChange={setPaletteOpen}>
      <DialogContent showClose={false} className="max-w-xl gap-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">{t("palette.title")}</DialogTitle>
        <Command loop>
          <CommandInput value={query} onValueChange={setQuery} placeholder={t("palette.placeholder")} />
          <CommandList>
            <CommandEmpty>{searching ? t("palette.searching") : t("palette.empty")}</CommandEmpty>
            {hasResults && results && (
              <>
                {results.documents.length > 0 && (
                  <CommandGroup heading={t("palette.searchDocuments")}>
                    {results.documents.map((doc) => {
                      const Icon = documentMeta[doc.kind].icon;
                      return (
                        <CommandItem
                          key={`search-doc-${doc.id}`}
                          value={`${needle} document ${doc.title}`}
                          onSelect={() =>
                            run(() => {
                              requestDocument(doc.id);
                              setPage("documents");
                            })
                          }
                        >
                          <Icon />
                          <span className="truncate">{doc.title}</span>
                          <span className="ml-auto text-2xs text-muted-fg-3">{t("common.revision", { n: doc.revision })}</span>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                )}
                {results.tasks.length > 0 && (
                  <CommandGroup heading={t("palette.searchTasks")}>
                    {results.tasks.map((task) => (
                      <CommandItem key={`search-task-${task.id}`} value={`${needle} tache ${task.title}`} onSelect={() => run(() => setPage("tasks"))}>
                        <StatusIcon status={task.status} className="size-4" />
                        <span className="truncate">{task.title}</span>
                        <span className="ml-auto text-2xs text-muted-fg-3">{t(taskStatusMeta[task.status].labelKey)}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
                {results.events.length > 0 && (
                  <CommandGroup heading={t("palette.searchEvents")}>
                    {results.events.map((event) => (
                      <CommandItem key={`search-event-${event.id}`} value={`${needle} journal ${event.summary}`} onSelect={() => run(() => setPage("journal"))}>
                        <EventIcon kind={event.kind} className="size-5" />
                        <span className="truncate">{event.summary}</span>
                        <span className="ml-auto text-2xs text-muted-fg-3">{event.agent}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
                <CommandSeparator />
              </>
            )}
            <CommandGroup heading={t("palette.navigation")}>
              {PAGES.map((item) => {
                const Icon = item.icon;
                const label = t(item.labelKey);
                return (
                  <CommandItem key={item.page} value={`page ${label}`} onSelect={() => run(() => setPage(item.page))}>
                    <Icon />
                    {label}
                  </CommandItem>
                );
              })}
            </CommandGroup>
            {workspace && workspace.documents.length > 0 && (
              <CommandGroup heading={t("palette.documents")}>
                {workspace.documents.map((doc) => {
                  const Icon = documentMeta[doc.kind].icon;
                  return (
                    <CommandItem
                      key={doc.id}
                      value={`document ${doc.title} ${doc.kind}`}
                      onSelect={() =>
                        run(() => {
                          requestDocument(doc.id);
                          setPage("documents");
                        })
                      }
                    >
                      <Icon />
                      <span className="truncate">{doc.title}</span>
                      <span className="ml-auto text-2xs text-muted-fg-3">{t("common.revision", { n: doc.revision })}</span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
            {projects.length > 0 && (
              <CommandGroup heading={t("palette.projects")}>
                {projects.map((summary) => (
                  <CommandItem key={summary.project.id} value={`projet ${summary.project.name} ${summary.project.repo_path}`} onSelect={() => run(() => selectProject(summary.project.id))}>
                    <FolderGit2 />
                    <span className="truncate">{summary.project.name}</span>
                    <span className="ml-auto max-w-[45%] truncate font-mono text-2xs text-muted-fg-3">{summary.project.repo_path}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            <CommandSeparator />
            <CommandGroup heading={t("palette.actions")}>
              <CommandItem
                value="action nouvelle note"
                onSelect={() =>
                  run(async () => {
                    try {
                      const doc = await createNote();
                      if (doc) {
                        requestDocument(doc.id);
                        setPage("documents");
                        toast.success(t("palette.noteCreated"));
                      }
                    } catch (error) {
                      toast.error(t("common.createFailed"), { description: String(error) });
                    }
                  })
                }
              >
                <FilePlus2 />
                {t("common.newNote")}
              </CommandItem>
              <CommandItem
                value="action copier contexte reprise"
                onSelect={() =>
                  run(async () => {
                    try {
                      const markdown = await resumeContext();
                      await copyText(markdown, t("palette.contextCopied"), t("common.copyFailed"));
                    } catch (error) {
                      toast.error(t("common.copyFailed"), { description: String(error) });
                    }
                  })
                }
              >
                <Copy />
                {t("palette.copyContext")}
              </CommandItem>
              <CommandItem value="action nouvelle tache" onSelect={() => run(() => setPage("tasks"))}>
                <ListChecks />
                {t("palette.openTasks")}
              </CommandItem>
              <CommandItem value="action nouvelle entree journal" onSelect={() => run(() => setPage("journal"))}>
                <BookOpen />
                {t("palette.openJournal")}
              </CommandItem>
              <CommandItem value="action kanban" onSelect={() => run(() => setPage("kanban"))}>
                <Columns3 />
                {t("palette.openKanban")}
              </CommandItem>
              <CommandItem value="action trace relations" onSelect={() => run(() => setPage("trace"))}>
                <Waypoints />
                {t("palette.openTrace")}
              </CommandItem>
              <CommandItem value="action harnais connexion hooks" onSelect={() => run(() => setPage("harnesses"))}>
                <Cable />
                {t("palette.connectHarness")}
              </CommandItem>
              <CommandItem value="action nouvel espace projet" onSelect={() => run(() => setNewProjectOpen(true))}>
                <Plus />
                {t("palette.newProject")}
              </CommandItem>
              <CommandItem value="action theme sombre clair" onSelect={() => run(() => toggleTheme())}>
                {theme === "dark" ? <Sun /> : <Moon />}
                {t("palette.themeTo", { theme: theme === "dark" ? t("palette.themeLight") : t("palette.themeDark") })}
              </CommandItem>
              <CommandItem value="action actualiser" onSelect={() => run(() => void refresh())}>
                <RefreshCw />
                {t("common.refresh")}
                <CommandShortcut>{modKey} R</CommandShortcut>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
