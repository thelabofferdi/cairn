import * as React from "react";
import { CircleAlert, GripVertical, MessageSquare, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useApp } from "@/store";
import type { Task, TaskStatus } from "@/lib/bridge";
import { AgentBadge, StatusIcon, taskStatusMeta } from "@/lib/meta";
import { relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const COLUMN_ORDER: TaskStatus[] = ["todo", "in_progress", "review", "blocked", "done", "declined"];

interface PendingMove {
  task: Task;
  status: TaskStatus;
  reason: string;
  evidence: string;
}

function FilterChip({ active, onClick, label, count, dot }: { active: boolean; onClick: () => void; label: string; count?: number; dot?: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors",
        active ? "border-border-3 bg-card font-medium text-fg shadow-plate" : "border-transparent text-muted-fg hover:bg-secondary/70 hover:text-fg",
      )}
    >
      {dot && <span className={cn("size-1.5 rounded-full", dot)} />}
      {label}
      {typeof count === "number" && <span className="text-2xs tabular-nums text-muted-fg-3">{count}</span>}
    </button>
  );
}

export function KanbanPage() {
  const { workspace, createTask, updateTask, t, lang } = useApp();
  const tasks = workspace?.tasks ?? [];
  const events = workspace?.events ?? [];
  const [agentFilter, setAgentFilter] = React.useState<string>("all");
  const [draggingId, setDraggingId] = React.useState<string | null>(null);
  const [overId, setOverId] = React.useState<TaskStatus | null>(null);
  const [pending, setPending] = React.useState<PendingMove | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [composer, setComposer] = React.useState<TaskStatus | null>(null);
  const [draftTitle, setDraftTitle] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  const agents = React.useMemo(() => {
    const set = new Set<string>();
    for (const task of tasks) set.add(task.agent);
    for (const agent of workspace?.summary.agents ?? []) set.add(agent);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [tasks, workspace?.summary.agents]);

  const visible = agentFilter === "all" ? tasks : tasks.filter((task) => task.agent === agentFilter);
  const total = visible.length;
  const done = visible.filter((task) => task.status === "done").length;
  const completion = total === 0 ? 0 : Math.round((done * 100) / total);

  const moveTask = React.useCallback(
    async (task: Task, status: TaskStatus, reason?: string, evidence?: string) => {
      setBusyId(task.id);
      try {
        const finalReason =
          reason ?? (status === "done" ? task.reason || t("kanban.doneReason") : status === "blocked" || status === "declined" ? "" : task.reason);
        const finalEvidence = evidence ?? task.evidence;
        await updateTask(task.id, status, finalReason, finalEvidence);
        toast.success(t("kanban.moved"), { description: `${task.title} · ${t(taskStatusMeta[status].labelKey)}` });
      } catch (error) {
        toast.error(t("common.updateFailed"), { description: String(error) });
      } finally {
        setBusyId(null);
      }
    },
    [updateTask, t],
  );

  const requestMove = React.useCallback(
    (task: Task, status: TaskStatus) => {
      if (task.status === status) return;
      if (status === "blocked" || status === "declined") {
        setPending({ task, status, reason: task.reason, evidence: task.evidence });
        return;
      }
      if (status === "done") {
        setPending({ task, status, reason: task.reason || t("kanban.doneReason"), evidence: task.evidence });
        return;
      }
      void moveTask(task, status);
    },
    [moveTask, t],
  );

  const submitQuick = async (status: TaskStatus) => {
    const title = draftTitle.trim();
    if (!title || creating) return;
    setCreating(true);
    try {
      const task = await createTask(title, "");
      setDraftTitle("");
      setComposer(null);
      if (status === "blocked" || status === "declined") {
        setPending({ task, status, reason: "", evidence: "" });
      } else if (status === "done") {
        setPending({ task, status, reason: t("kanban.doneReason"), evidence: "" });
      } else if (status !== "todo") {
        await moveTask(task, status);
      } else {
        toast.success(t("kanban.added"), { description: title });
      }
    } catch (error) {
      toast.error(t("common.createFailed"), { description: String(error) });
    } finally {
      setCreating(false);
    }
  };

  const confirmPending = async () => {
    if (!pending) return;
    if (pending.status === "done") {
      if (!pending.evidence.trim()) {
        toast.error(t("kanban.evidenceRequired"), { description: t("kanban.evidenceRequiredDesc") });
        return;
      }
    } else if (!pending.reason.trim()) {
      toast.error(t("kanban.reasonRequired"), { description: t("kanban.reasonRequiredDesc") });
      return;
    }
    const { task, status, reason, evidence } = pending;
    setPending(null);
    await moveTask(task, status, reason.trim(), evidence.trim());
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 px-6 pt-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-[1400px] flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-fg">{t("common.kanban")}</h1>
            <p className="mt-1 text-sm text-muted-fg">{t("kanban.subtitle")}</p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <div className="flex flex-wrap items-center justify-end gap-1">
              <FilterChip active={agentFilter === "all"} onClick={() => setAgentFilter("all")} label={t("common.all")} count={tasks.length} />
              {agents.map((agent) => (
                <FilterChip
                  key={agent}
                  active={agentFilter === agent}
                  onClick={() => setAgentFilter(agent)}
                  label={agent}
                  count={tasks.filter((task) => task.agent === agent).length}
                />
              ))}
            </div>
            <p className="text-2xs text-muted-fg-3">{t("kanban.summary", { done, total, percent: completion })}</p>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden px-5 py-5 lg:px-6">
        <div className="mx-auto flex h-full w-full max-w-[1400px] gap-2.5">
          {COLUMN_ORDER.map((status) => {
            const meta = taskStatusMeta[status];
            const items = visible.filter((task) => task.status === status);
            const isOver = overId === status && draggingId !== null;
            return (
              <section
                key={status}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (overId !== status) setOverId(status);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    setOverId((current) => (current === status ? null : current));
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const id = event.dataTransfer.getData("text/plain") || draggingId;
                  setOverId(null);
                  setDraggingId(null);
                  const task = tasks.find((item) => item.id === id);
                  if (task) requestMove(task, status);
                }}
                className={cn(
                  "flex h-full min-w-[168px] flex-1 flex-col rounded-xl border bg-panel/70 transition-colors",
                  isOver ? "border-primary/50 bg-primary-soft/50" : "border-border-1",
                )}
              >
                <header className="flex h-11 shrink-0 items-center gap-2 px-3">
                  <span className={cn("size-2 shrink-0 rounded-full", meta.dot)} />
                  <h2 className="text-xs font-semibold uppercase tracking-[0.07em] text-muted-fg-2">{t(meta.labelKey)}</h2>
                  <span className="rounded-full bg-secondary px-1.5 text-2xs tabular-nums text-muted-fg-2">{items.length}</span>
                  <span className="flex-1" />
                  <button
                    onClick={() => {
                      setComposer(composer === status ? null : status);
                      setDraftTitle("");
                    }}
                    aria-label={t("kanban.addIn", { status: t(meta.labelKey) })}
                    className="inline-flex size-6 items-center justify-center rounded-md text-muted-fg-2 transition-colors hover:bg-secondary hover:text-fg"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </header>

                {composer === status && (
                  <div className="mx-2.5 mb-2 rounded-lg border border-border-2 bg-card p-2 shadow-plate">
                    <Input
                      autoFocus
                      value={draftTitle}
                      onChange={(event) => setDraftTitle(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void submitQuick(status);
                        if (event.key === "Escape") setComposer(null);
                      }}
                      placeholder={t("kanban.titlePlaceholder")}
                      className="h-8 text-sm"
                    />
                    <div className="mt-1.5 flex justify-end gap-1">
                      <Button variant="ghost" size="xs" onClick={() => setComposer(null)}>
                        {t("common.cancel")}
                      </Button>
                      <Button size="xs" onClick={() => void submitQuick(status)} disabled={!draftTitle.trim() || creating}>
                        {t("kanban.add")}
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2.5 pb-3">
                  {items.length === 0 && (
                    <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border-2 px-3 py-6 text-center text-2xs text-muted-fg-3">
                      {draggingId ? t("kanban.dropHere") : t("kanban.empty")}
                    </div>
                  )}
                  {items.map((task) => {
                    const linked = events.filter((event) => event.task_id === task.id).length;
                    return (
                      <article
                        key={task.id}
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.setData("text/plain", task.id);
                          event.dataTransfer.effectAllowed = "move";
                          setDraggingId(task.id);
                        }}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setOverId(null);
                        }}
                        className={cn(
                          "group cursor-grab rounded-lg border border-border-1 bg-card p-3 shadow-plate transition-[opacity,background-color] hover:bg-card-hover active:cursor-grabbing",
                          draggingId === task.id && "opacity-40",
                          busyId === task.id && "animate-pulse",
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <StatusIcon status={task.status} className="mt-0.5 size-3.5" />
                          <p
                            className={cn(
                              "min-w-0 flex-1 text-sm font-medium leading-snug",
                              task.status === "done" || task.status === "declined" ? "text-muted-fg line-through decoration-border-3" : "text-fg",
                            )}
                          >
                            {task.title}
                          </p>
                          <GripVertical className="size-3.5 shrink-0 text-muted-fg-3 opacity-0 transition-opacity group-hover:opacity-100" />
                        </div>
                        {task.details && <p className="mt-1.5 line-clamp-2 pl-5 text-xs leading-relaxed text-muted-fg-2">{task.details}</p>}
                        {(task.status === "blocked" || task.status === "declined") && task.reason && (
                          <p
                            className={cn(
                              "mt-2 flex items-start gap-1.5 rounded-md px-2 py-1.5 text-2xs leading-relaxed",
                              task.status === "declined" ? "bg-destructive-soft text-destructive" : "bg-attention-soft text-attention",
                            )}
                          >
                            <CircleAlert className="mt-px size-3 shrink-0" />
                            <span className="min-w-0 break-words">{task.reason}</span>
                          </p>
                        )}
                        {task.evidence && (
                          <p className="mt-2 flex items-start gap-1.5 rounded-md bg-success-soft px-2 py-1.5 text-2xs leading-relaxed text-success">
                            <ShieldCheck className="mt-px size-3 shrink-0" />
                            <span className="min-w-0 break-words">{task.evidence}</span>
                          </p>
                        )}
                        <div className="mt-2.5 flex items-center justify-between gap-2 pl-5">
                          <AgentBadge agent={task.agent} />
                          <span className="flex items-center gap-2 text-2xs text-muted-fg-3">
                            {linked > 0 && (
                              <span className="inline-flex items-center gap-0.5" title={t(linked > 1 ? "kanban.linkedEventsPlural" : "kanban.linkedEvents", { count: linked })}>
                                <MessageSquare className="size-3" />
                                {linked}
                              </span>
                            )}
                            <span>{relativeTime(task.updated_at, lang)}</span>
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      <Dialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <DialogContent className="max-w-md">
          {pending && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span className={cn("size-2 rounded-full", taskStatusMeta[pending.status].dot)} />
                  {pending.status === "done" ? t("kanban.evidenceTitle") : pending.status === "blocked" ? t("kanban.blockTitle") : t("kanban.declineTitle")}
                </DialogTitle>
                <DialogDescription>
                  {pending.status === "done" ? t("kanban.evidenceDialogDesc", { title: pending.task.title }) : t("kanban.reasonDialogDesc", { title: pending.task.title })}
                </DialogDescription>
              </DialogHeader>
              {pending.status === "done" ? (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="kanban-evidence">
                    {t("kanban.evidenceLabel")} <span className="text-destructive">*</span>
                  </Label>
                  <Textarea
                    id="kanban-evidence"
                    autoFocus
                    value={pending.evidence}
                    onChange={(event) => setPending({ ...pending, evidence: event.target.value })}
                    placeholder={t("kanban.evidencePlaceholder")}
                    className="min-h-[88px]"
                  />
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="kanban-reason">
                    {t("kanban.reasonLabel")} <span className="text-destructive">*</span>
                  </Label>
                  <Textarea
                    id="kanban-reason"
                    autoFocus
                    value={pending.reason}
                    onChange={(event) => setPending({ ...pending, reason: event.target.value })}
                    placeholder={pending.status === "blocked" ? t("kanban.reasonBlockedPlaceholder") : t("kanban.reasonDeclinedPlaceholder")}
                    className="min-h-[88px]"
                  />
                </div>
              )}
              <DialogFooter>
                <Button variant="ghost" size="sm" onClick={() => setPending(null)}>
                  {t("common.cancel")}
                </Button>
                <Button
                  size="sm"
                  onClick={() => void confirmPending()}
                  disabled={pending.status === "done" ? !pending.evidence.trim() : !pending.reason.trim()}
                >
                  {pending.status === "done" ? t("kanban.verify") : pending.status === "blocked" ? t("kanban.block") : t("kanban.decline")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
