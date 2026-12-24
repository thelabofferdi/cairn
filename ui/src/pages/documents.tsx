import * as React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Clock3, Eye, FilePlus2, History, Pencil, Plus, RotateCcw, Save, Search, SplitSquareHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useApp } from "@/store";
import { api, type Document, type Revision } from "@/lib/bridge";
import { AgentBadge, KindIcon } from "@/lib/meta";
import { dateTime, relativeTime, wordCount } from "@/lib/format";
import type { MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type ViewMode = "edit" | "split" | "preview";

const VIEWS: { mode: ViewMode; labelKey: MessageKey; icon: React.ComponentType<{ className?: string }> }[] = [
  { mode: "edit", labelKey: "documents.views.edit", icon: Pencil },
  { mode: "split", labelKey: "documents.views.split", icon: SplitSquareHorizontal },
  { mode: "preview", labelKey: "documents.views.preview", icon: Eye },
];

export function Markdown({ children }: { children: string }) {
  return (
    <div className="md-body">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  );
}

export function DocumentsPage() {
  const { workspace, activeProjectId, requestedDocumentId, requestDocument, saveDocument, refresh, t, lang } = useApp();
  const documents = workspace?.documents ?? [];
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [title, setTitle] = React.useState("");
  const [markdown, setMarkdown] = React.useState("");
  const [dirty, setDirty] = React.useState(false);
  const [view, setView] = React.useState<ViewMode>("split");
  const [query, setQuery] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [pending, setPending] = React.useState<Document | null>(null);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [revisions, setRevisions] = React.useState<Revision[]>([]);
  const [revisionId, setRevisionId] = React.useState<number | null>(null);
  const [historyLoading, setHistoryLoading] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);
  const revisionRef = React.useRef<{ id: string; revision: number } | null>(null);

  const selected = documents.find((doc) => doc.id === selectedId) ?? null;

  const openDocument = React.useCallback((doc: Document) => {
    setSelectedId(doc.id);
    setTitle(doc.title);
    setMarkdown(doc.markdown);
    setDirty(false);
    revisionRef.current = { id: doc.id, revision: doc.revision };
  }, []);

  React.useEffect(() => {
    if (requestedDocumentId) {
      const doc = documents.find((item) => item.id === requestedDocumentId);
      if (doc) {
        openDocument(doc);
        requestDocument(null);
      }
      return;
    }
    if (!selectedId && documents.length > 0) {
      openDocument(documents.find((doc) => doc.kind === "prd") ?? documents[0]);
    }
  }, [requestedDocumentId, documents, selectedId, openDocument, requestDocument]);

  React.useEffect(() => {
    if (!selected) return;
    const last = revisionRef.current;
    const changed = last?.id !== selected.id || last.revision !== selected.revision;
    if (changed && !dirty) {
      setTitle(selected.title);
      setMarkdown(selected.markdown);
      revisionRef.current = { id: selected.id, revision: selected.revision };
    }
  }, [selected, dirty]);

  const attemptOpen = (doc: Document) => {
    if (doc.id === selectedId) return;
    if (dirty) {
      setPending(doc);
      return;
    }
    openDocument(doc);
  };

  const save = React.useCallback(async () => {
    if (!selected || !activeProjectId || saving) return;
    if (!dirty) return;
    setSaving(true);
    try {
      const updated = await saveDocument({
        projectId: activeProjectId,
        kind: selected.kind,
        title: title.trim() || selected.title,
        markdown,
        documentId: selected.id,
      });
      setTitle(updated.title);
      setMarkdown(updated.markdown);
      setDirty(false);
      revisionRef.current = { id: updated.id, revision: updated.revision };
      toast.success(t("documents.savedToast"), { description: t("documents.savedToastDesc", { revision: updated.revision }) });
    } catch (error) {
      toast.error(t("documents.saveFailed"), { description: String(error) });
    } finally {
      setSaving(false);
    }
  }, [selected, activeProjectId, saving, dirty, saveDocument, title, markdown]);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  const createNote = async () => {
    if (!activeProjectId) return;
    try {
      const doc = await api.writeDocument({ projectId: activeProjectId, kind: "note", title: t("common.newNote"), markdown: `# ${t("common.newNote")}\n\n`, documentId: null });
      await refresh();
      openDocument(doc);
      toast.success(t("documents.noteCreated"));
    } catch (error) {
      toast.error(t("common.createFailed"), { description: String(error) });
    }
  };

  const openHistory = async () => {
    if (!selected) return;
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const list = await api.revisions(selected.id);
      setRevisions(list);
      setRevisionId(list[0]?.id ?? null);
    } catch (error) {
      toast.error(t("documents.historyFailed"), { description: String(error) });
    } finally {
      setHistoryLoading(false);
    }
  };

  const normalized = query.trim().toLowerCase();
  const matches = (doc: Document) => !normalized || doc.title.toLowerCase().includes(normalized) || doc.markdown.toLowerCase().includes(normalized);
  const essentials = documents.filter((doc) => doc.kind !== "note" && matches(doc));
  const notes = documents.filter((doc) => doc.kind === "note" && matches(doc));
  const activeRevision = revisions.find((revision) => revision.id === revisionId) ?? revisions[0] ?? null;

  const restoreRevision = async () => {
    if (!selected || !activeRevision || restoring) return;
    setRestoring(true);
    try {
      const updated = await api.restoreRevision(selected.id, activeRevision.revision);
      await refresh();
      openDocument(updated);
      setHistoryOpen(false);
      toast.success(t("documents.restored"), { description: t("documents.restoredDesc", { n: activeRevision.revision, revision: updated.revision }) });
    } catch (error) {
      toast.error(t("documents.restoreFailed"), { description: String(error) });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[286px] shrink-0 flex-col border-r border-border-1 bg-panel/60">
        <div className="flex flex-col gap-2.5 px-3.5 pb-3 pt-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-[-0.015em] text-fg">{t("common.documents")}</h2>
            <span className="text-2xs tabular-nums text-muted-fg-3">{documents.length}</span>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-fg-3" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("documents.search")} className="h-8 pl-8 text-xs" />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-4">
          <p className="px-2 pb-1 pt-2 text-2xs font-medium uppercase tracking-[0.07em] text-muted-fg-3">{t("documents.essentials")}</p>
          <div className="flex flex-col gap-0.5">
            {essentials.map((doc) => (
              <DocRow key={doc.id} doc={doc} active={doc.id === selectedId} onClick={() => attemptOpen(doc)} />
            ))}
            {essentials.length === 0 && <p className="px-2 py-2 text-xs text-muted-fg-3">{t("documents.noResult")}</p>}
          </div>
          <div className="mt-4 flex items-center justify-between pl-2 pr-1">
            <p className="text-2xs font-medium uppercase tracking-[0.07em] text-muted-fg-3">{t("documents.notes")}</p>
            <Button variant="ghost" size="icon-xs" onClick={createNote} aria-label={t("documents.newNote")}>
              <Plus />
            </Button>
          </div>
          <div className="mt-1 flex flex-col gap-0.5">
            {notes.map((doc) => (
              <DocRow key={doc.id} doc={doc} active={doc.id === selectedId} onClick={() => attemptOpen(doc)} />
            ))}
            {notes.length === 0 && (
              <button onClick={createNote} className="mt-1 flex items-center gap-2 rounded-md border border-dashed border-border-2 px-2.5 py-2 text-xs text-muted-fg-2 transition-colors hover:bg-secondary/60 hover:text-fg">
                <FilePlus2 className="size-3.5" />
                {t("documents.newNote")}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col bg-bg">
        {!selected ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
            <p className="text-sm text-muted-fg">{t("documents.selectHint")}</p>
          </div>
        ) : (
          <>
            <div className="shrink-0 border-b border-border-1 bg-bg px-6 pb-3 pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <KindIcon kind={selected.kind} className="size-9" />
                <input
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    setDirty(true);
                  }}
                  aria-label={t("documents.titleLabel")}
                  className="h-9 min-w-0 flex-1 border-0 bg-transparent p-0 text-xl font-semibold tracking-[-0.025em] text-fg outline-none placeholder:text-muted-fg-3"
                  placeholder={t("documents.titlePlaceholder")}
                />
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex h-8 items-center gap-0.5 rounded-md bg-secondary p-0.5">
                    {VIEWS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.mode}
                          onClick={() => setView(item.mode)}
                          className={cn(
                            "inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2 text-xs font-medium transition-all",
                            view === item.mode ? "bg-card text-fg shadow-[0_1px_2px_oklch(0%_0_0/0.08),0_0_0_0.5px_oklch(0%_0_0/0.06)]" : "text-muted-fg hover:text-fg",
                          )}
                        >
                          <Icon className="size-3.5" />
                          <span className="hidden xl:inline">{t(item.labelKey)}</span>
                        </button>
                      );
                    })}
                  </div>
                  <Button variant="outline" size="sm" onClick={openHistory}>
                    <History />
                    {t("documents.history")}
                  </Button>
                  {dirty ? (
                    <Button size="sm" onClick={save} disabled={saving} className="min-w-[104px]">
                      <Save />
                      {saving ? t("common.saving") : t("common.save")}
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" disabled className="min-w-[104px]">
                      <Check />
                      {t("documents.saved")}
                    </Button>
                  )}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 pl-12 text-xs text-muted-fg-2">
                <Badge variant="neutral">{t("common.revision", { n: selected.revision })}</Badge>
                <span className="inline-flex items-center gap-1.5">
                  {t("documents.lastWriteBy")} <AgentBadge agent={selected.agent} />
                </span>
                <span className="inline-flex items-center gap-1 text-muted-fg-3">
                  <Clock3 className="size-3" />
                  {relativeTime(selected.updated_at, lang)}
                </span>
                <span className="text-muted-fg-3">·</span>
                <span className="text-muted-fg-3">{t("common.words", { n: wordCount(markdown) })}</span>
                {dirty && (
                  <span className="inline-flex items-center gap-1.5 text-warning-fg">
                    <span className="size-1.5 rounded-full bg-attention" />
                    {t("documents.unsaved")}
                  </span>
                )}
              </div>
            </div>

            <div className="flex min-h-0 flex-1">
              {(view === "edit" || view === "split") && (
                <textarea
                  value={markdown}
                  onChange={(event) => {
                    setMarkdown(event.target.value);
                    setDirty(true);
                  }}
                  spellCheck={false}
                  aria-label={t("documents.markdownLabel")}
                  className={cn(
                    "h-full min-w-0 flex-1 resize-none border-0 bg-transparent px-6 py-5 font-mono text-[13.5px] leading-[1.7] text-fg outline-none placeholder:text-muted-fg-3",
                    view === "split" && "border-r border-border-1",
                  )}
                  placeholder={t("documents.markdownPlaceholder")}
                />
              )}
              {(view === "preview" || view === "split") && (
                <div className={cn("min-w-0 flex-1 overflow-y-auto", view === "preview" ? "px-6 py-6" : "px-6 py-5")}>
                  <div className={cn(view === "preview" && "mx-auto max-w-[760px]")}>
                    <Markdown>{markdown}</Markdown>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <Dialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("documents.unsavedTitle")}</DialogTitle>
            <DialogDescription>{t("documents.unsavedDesc", { title: selected?.title ?? "" })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPending(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (pending) openDocument(pending);
                setPending(null);
              }}
            >
              {t("documents.discard")}
            </Button>
            <Button
              onClick={async () => {
                const target = pending;
                await save();
                if (target) openDocument(target);
                setPending(null);
              }}
            >
              {t("documents.saveAndOpen")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{t("documents.historyTitle")}</SheetTitle>
            <SheetDescription>{selected ? t("documents.historyDesc", { title: selected.title }) : ""}</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-3">
            {historyLoading && <p className="text-sm text-muted-fg">{t("common.loading")}</p>}
            {!historyLoading && revisions.length === 0 && <p className="text-sm text-muted-fg">{t("documents.noRevisions")}</p>}
            {!historyLoading && revisions.length > 0 && (
              <>
                <div className="flex max-h-56 flex-col gap-1 overflow-y-auto pr-1">
                  {revisions.map((revision) => (
                    <button
                      key={revision.id}
                      onClick={() => setRevisionId(revision.id)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors",
                        activeRevision?.id === revision.id ? "border-primary/35 bg-primary-soft" : "border-border-1 bg-card hover:bg-card-hover",
                      )}
                    >
                      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-secondary text-xs font-semibold tabular-nums text-fg">{revision.revision}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-xs font-medium text-fg">
                          {t("documents.revision", { n: revision.revision })}
                          <AgentBadge agent={revision.agent} />
                        </span>
                        <span className="block text-2xs text-muted-fg-3">{dateTime(revision.created_at, lang)}</span>
                      </span>
                    </button>
                  ))}
                </div>
                {activeRevision && (
                  <div className="rounded-lg border border-border-1 bg-card p-4 shadow-plate">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border-1 pb-3">
                      <p className="max-w-[220px] text-2xs leading-relaxed text-muted-fg-3">{t("documents.restoreHint")}</p>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => void restoreRevision()}
                        disabled={restoring || activeRevision.revision === selected?.revision}
                      >
                        <RotateCcw />
                        {t("documents.restore")}
                      </Button>
                    </div>
                    <Markdown>{activeRevision.markdown}</Markdown>
                  </div>
                )}
              </>
            )}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function DocRow({ doc, active, onClick }: { doc: Document; active: boolean; onClick: () => void }) {
  const { t } = useApp();
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-2.5 rounded-md px-2 py-2 text-left transition-colors",
        active ? "bg-secondary" : "hover:bg-secondary/60",
      )}
    >
      <KindIcon kind={doc.kind} className="size-7" />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm", active ? "font-medium text-fg" : "text-fg")}>{doc.title}</span>
        <span className="mt-0.5 block truncate text-2xs text-muted-fg-3">
          {doc.kind === "note" ? t("documents.notePrefix") : ""}{t("common.revision", { n: doc.revision })} · {doc.agent}
        </span>
      </span>
    </button>
  );
}
