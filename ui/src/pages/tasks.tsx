import * as React from "react";
import { Check, ChevronRight, CircleCheck, ListPlus, Plus, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useApp } from "@/store";
import type { Task, TaskStatus } from "@/lib/bridge";
import { AgentBadge, EventIcon, eventKindMeta, StatusIcon, TASK_STATUSES, taskStatusMeta } from "@/lib/meta";
import { dateTime, relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const GROUP_ORDER: TaskStatus[] = ["in_progress", "review", "todo", "blocked", "done", "declined"];

export function TasksPage() {
  const { workspace, createTask, updateTask, verifyTask, t, lang } = useApp();
  const tasks = workspace?.tasks ?? [];
  const events = workspace?.events ?? [];
  const counts = workspace?.summary.tasks;
  const [filter, setFilter] = React.useState<TaskStatus | "all">("all");
  const [composerOpen, setComposerOpen] = React.useState(false);
  const [newTitle, setNewTitle] = React.useState("");
  const [newDetails, setNewDetails] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [draftStatus, setDraftStatus] = React.useState<TaskStatus>("todo");
  const [draftReason, setDraftReason] = React.useState("");
  const [draftEvidence, setDraftEvidence] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [verifyTarget, setVerifyTarget] = React.useState<Task | null>(null);
  const [verifyEvidence, setVerifyEvidence] = React.useState("");
  const [verifying, setVerifying] = React.useState(false);

  const selected = tasks.find((task) => task.id === selectedId) ?? null;

  React.useEffect(() => {
    if (selected) {
      setDraftStatus(selected.status);
      setDraftReason(selected.reason);
      setDraftEvidence(selected.evidence);
    }
  }, [selectedId, selected?.status, selected?.reason, selected?.evidence]);

  const submitNew = async () => {
    if (!newTitle.trim() || creating) return;
    setCreating(true);
    try {
      await createTask(newTitle.trim(), newDetails.trim());
      setNewTitle("");
      setNewDetails("");
      setComposerOpen(false);
      toast.success(t("tasks.added"));
    } catch (error) {
      toast.error(t("common.createFailed"), { description: String(error) });
    } finally {
      setCreating(false);
    }
  };

  const openVerify = (task: Task) => {
    setVerifyTarget(task);
    setVerifyEvidence(task.evidence);
  };

  const confirmVerify = async () => {
    if (!verifyTarget || verifying) return;
    if (!verifyEvidence.trim()) {
      toast.error(t("tasks.evidenceRequired"), { description: t("tasks.evidenceRequiredDesc") });
      return;
    }
    setVerifying(true);
    try {
      await verifyTask(verifyTarget.id, verifyEvidence.trim(), verifyTarget.reason || t("tasks.markDoneReason"));
      toast.success(t("tasks.verified"), { description: t("tasks.verifiedDesc", { title: verifyTarget.title }) });
      setVerifyTarget(null);
    } catch (error) {
      toast.error(t("common.updateFailed"), { description: String(error) });
    } finally {
      setVerifying(false);
    }
  };

  const saveTask = async () => {
    if (!selected || saving) return;
    if ((draftStatus === "blocked" || draftStatus === "declined") && !draftReason.trim()) {
      toast.error(t("tasks.reasonRequired"), { description: t("tasks.reasonRequiredDesc") });
      return;
    }
    if (draftStatus === "done" && !draftEvidence.trim()) {
      toast.error(t("tasks.evidenceRequired"), { description: t("tasks.evidenceRequiredDesc") });
      return;
    }
    setSaving(true);
    try {
      await updateTask(selected.id, draftStatus, draftReason.trim(), draftEvidence.trim());
      toast.success(t("tasks.updated"), { description: `${t(taskStatusMeta[draftStatus].labelKey)} · ${selected.title}` });
      setSelectedId(null);
    } catch (error) {
      toast.error(t("common.updateFailed"), { description: String(error) });
    } finally {
      setSaving(false);
    }
  };

  const visible = filter === "all" ? tasks : tasks.filter((task) => task.status === filter);
  const groups = filter === "all" ? GROUP_ORDER.map((status) => ({ status, items: tasks.filter((task) => task.status === status) })).filter((group) => group.items.length > 0) : [{ status: filter, items: visible }];
  const linkedEvents = selected ? events.filter((event) => event.task_id === selected.id) : [];

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[1160px] px-6 py-6 lg:px-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-fg">{t("common.tasks")}</h1>
            <p className="mt-1 text-sm text-muted-fg">{t("tasks.subtitle")}</p>
          </div>
          <Button size="sm" onClick={() => setComposerOpen((open) => !open)}>
            {composerOpen ? <X /> : <Plus />}
            {composerOpen ? t("common.close") : t("tasks.new")}
          </Button>
        </div>

        {composerOpen && (
          <Card className="mt-5 animate-in-fast p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-fg">
              <ListPlus className="size-4 text-muted-fg-2" />
              {t("tasks.planTitle")}
            </div>
            <div className="mt-3 flex flex-col gap-2.5">
              <Input autoFocus value={newTitle} onChange={(event) => setNewTitle(event.target.value)} onKeyDown={(event) => event.key === "Enter" && !event.shiftKey && submitNew()} placeholder={t("tasks.titlePlaceholder")} />
              <Textarea value={newDetails} onChange={(event) => setNewDetails(event.target.value)} placeholder={t("tasks.detailsPlaceholder")} className="min-h-[64px]" />
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-fg-3">{t("tasks.reasonHint")}</p>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setComposerOpen(false)}>
                    {t("common.cancel")}
                  </Button>
                  <Button size="sm" onClick={submitNew} disabled={!newTitle.trim() || creating}>
                    <Plus />
                    {t("tasks.addToPlan")}
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-1.5">
          <FilterChip active={filter === "all"} onClick={() => setFilter("all")} label={t("tasks.all")} count={tasks.length} />
          {TASK_STATUSES.map((status) => (
            <FilterChip key={status} active={filter === status} onClick={() => setFilter(status)} label={t(taskStatusMeta[status].labelKey)} count={counts?.[status] ?? 0} dot={taskStatusMeta[status].dot} />
          ))}
        </div>

        <div className="mt-4 flex flex-col gap-5">
          {groups.length === 0 && (
            <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-secondary text-muted-fg">
                <CircleCheck className="size-5" />
              </span>
              <p className="text-sm font-medium text-fg">{tasks.length === 0 ? t("tasks.emptyTitle") : t("tasks.emptyFilter")}</p>
              <p className="max-w-sm text-sm text-muted-fg">{tasks.length === 0 ? t("tasks.emptyText") : t("tasks.emptyFilterText")}</p>
            </Card>
          )}
          {groups.map((group) => (
            <section key={group.status}>
              <div className="mb-2 flex items-center gap-2 px-1">
                <span className={cn("size-1.5 rounded-full", taskStatusMeta[group.status].dot)} />
                <h2 className="text-xs font-medium uppercase tracking-[0.07em] text-muted-fg-2">{t(taskStatusMeta[group.status].labelKey)}</h2>
                <span className="text-2xs tabular-nums text-muted-fg-3">{group.items.length}</span>
              </div>
              <div className="flex flex-col gap-2">
                {group.items.map((task) => (
                  <Card key={task.id} className="group flex items-start gap-3 p-3.5 transition-colors hover:bg-card-hover">
                    <button onClick={() => setSelectedId(task.id)} className="mt-0.5 rounded-full transition-transform hover:scale-110" aria-label={t("tasks.openTask", { title: task.title })}>
                      <StatusIcon status={task.status} className="size-[18px]" />
                    </button>
                    <button onClick={() => setSelectedId(task.id)} className="min-w-0 flex-1 text-left">
                      <span className={cn("block text-sm font-medium", task.status === "done" || task.status === "declined" ? "text-muted-fg line-through decoration-border-3" : "text-fg")}>{task.title}</span>
                      {task.details && <span className="mt-0.5 line-clamp-2 block text-sm text-muted-fg">{task.details}</span>}
                      <span className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-2xs text-muted-fg-3">
                        <AgentBadge agent={task.agent} />
                        <span>{t("common.created").toLowerCase()} {relativeTime(task.created_at, lang)}</span>
                        {task.reason && (
                          <span className={cn("inline-flex items-center gap-1", task.status === "declined" ? "text-destructive" : task.status === "blocked" ? "text-attention" : "text-muted-fg-2")}>
                            {t("common.reason")} : {task.reason}
                          </span>
                        )}
                        {task.evidence && (
                          <span className="inline-flex items-center gap-1 text-success">
                            <ShieldCheck className="size-3" />
                            {task.evidence}
                          </span>
                        )}
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                      {task.status !== "done" && (
                        <Button variant="ghost" size="xs" onClick={() => openVerify(task)} className="text-muted-fg hover:text-success">
                          <Check />
                          {t("tasks.finish")}
                        </Button>
                      )}
                      <Button variant="ghost" size="icon-xs" onClick={() => setSelectedId(task.id)} aria-label={t("tasks.openDetail")}>
                        <ChevronRight />
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>

      <Sheet open={selected !== null} onOpenChange={(open) => !open && setSelectedId(null)}>
        <SheetContent>
          {selected && (
            <>
              <SheetHeader>
                <div className="flex items-center gap-2">
                  <StatusIcon status={selected.status} />
                  <span className="text-2xs font-medium uppercase tracking-[0.07em] text-muted-fg-2">{t("tasks.sheetTask")}</span>
                </div>
                <SheetTitle className="mt-1 leading-snug">{selected.title}</SheetTitle>
                <SheetDescription>{selected.details || t("tasks.noDescription")}</SheetDescription>
              </SheetHeader>
              <SheetBody className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="task-status">{t("common.status")}</Label>
                  <Select value={draftStatus} onValueChange={(value) => setDraftStatus(value as TaskStatus)}>
                    <SelectTrigger id="task-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TASK_STATUSES.map((status) => (
                        <SelectItem key={status} value={status}>
                          <span className="flex items-center gap-2">
                            <span className={cn("size-1.5 rounded-full", taskStatusMeta[status].dot)} />
                            {t(taskStatusMeta[status].labelKey)}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="task-reason">
                    {t("common.reason")}
                    {(draftStatus === "blocked" || draftStatus === "declined") && <span className="ml-1 text-destructive">*</span>}
                  </Label>
                  <Textarea
                    id="task-reason"
                    value={draftReason}
                    onChange={(event) => setDraftReason(event.target.value)}
                    placeholder={draftStatus === "blocked" || draftStatus === "declined" ? t("tasks.reasonPlaceholderRequired") : t("tasks.reasonPlaceholder")}
                    className="min-h-[84px]"
                  />
                  <p className="text-xs text-muted-fg-3">{t("tasks.reasonHint2")}</p>
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="task-evidence">
                    {t("tasks.evidenceLabel")}
                    {draftStatus === "done" && <span className="ml-1 text-destructive">*</span>}
                  </Label>
                  <Textarea
                    id="task-evidence"
                    value={draftEvidence}
                    onChange={(event) => setDraftEvidence(event.target.value)}
                    placeholder={t("tasks.evidencePlaceholder")}
                    className="min-h-[64px]"
                  />
                  <p className="text-xs text-muted-fg-3">{t("tasks.evidenceHint")}</p>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-lg border border-border-1 bg-card p-3.5 text-xs shadow-plate">
                  <div>
                    <p className="text-muted-fg-3">{t("common.agent")}</p>
                    <div className="mt-1">
                      <AgentBadge agent={selected.agent} />
                    </div>
                  </div>
                  <div>
                    <p className="text-muted-fg-3">{t("common.created")}</p>
                    <p className="mt-1 text-fg">{dateTime(selected.created_at, lang)}</p>
                  </div>
                  <div>
                    <p className="text-muted-fg-3">{t("common.updated")}</p>
                    <p className="mt-1 text-fg">{dateTime(selected.updated_at, lang)}</p>
                  </div>
                  <div>
                    <p className="text-muted-fg-3">{t("common.completed")}</p>
                    <p className="mt-1 text-fg">{selected.completed_at ? dateTime(selected.completed_at, lang) : "—"}</p>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <p className="text-xs font-medium uppercase tracking-[0.07em] text-muted-fg-2">{t("tasks.linkedJournal")}</p>
                  {linkedEvents.length === 0 ? (
                    <p className="text-sm text-muted-fg-3">{t("tasks.noLinked")}</p>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {linkedEvents.map((event) => (
                        <div key={event.id} className="flex items-start gap-2.5 rounded-md border border-border-1 bg-card p-2.5">
                          <EventIcon kind={event.kind} />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-fg">{event.summary}</p>
                            {event.details && <p className="mt-0.5 text-xs text-muted-fg">{event.details}</p>}
                            {event.evidence && (
                              <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-success-soft px-1.5 py-0.5 text-2xs text-success">
                                <ShieldCheck className="size-3" />
                                {event.evidence}
                              </p>
                            )}
                            <p className="mt-1 text-2xs text-muted-fg-3">
                              {t(eventKindMeta[event.kind].labelKey)} · {event.agent} · {relativeTime(event.created_at, lang)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </SheetBody>
              <SheetFooter>
                {selected.status !== "done" && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mr-auto"
                    onClick={() => {
                      setDraftStatus("done");
                      setDraftReason(draftReason || t("tasks.markDoneReason"));
                    }}
                  >
                    <Check />
                    {t("tasks.finish")}
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setSelectedId(null)}>
                  {t("common.close")}
                </Button>
                <Button
                  size="sm"
                  onClick={saveTask}
                  disabled={saving || (draftStatus === selected.status && draftReason === selected.reason && draftEvidence === selected.evidence)}
                >
                  {saving ? t("common.saving") : t("common.save")}
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={verifyTarget !== null} onOpenChange={(open) => !open && setVerifyTarget(null)}>
        <DialogContent className="max-w-md">
          {verifyTarget && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-success" />
                  {t("tasks.verifyTitle")}
                </DialogTitle>
                <DialogDescription>{t("tasks.verifyDesc", { title: verifyTarget.title })}</DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-2">
                <Label htmlFor="verify-evidence">
                  {t("tasks.evidenceLabel")} <span className="text-destructive">*</span>
                </Label>
                <Textarea
                  id="verify-evidence"
                  autoFocus
                  value={verifyEvidence}
                  onChange={(event) => setVerifyEvidence(event.target.value)}
                  placeholder={t("tasks.evidencePlaceholder")}
                  className="min-h-[84px]"
                />
                <p className="text-xs text-muted-fg-3">{t("tasks.evidenceHint")}</p>
              </div>
              <DialogFooter>
                <Button variant="ghost" size="sm" onClick={() => setVerifyTarget(null)}>
                  {t("common.cancel")}
                </Button>
                <Button size="sm" onClick={() => void confirmVerify()} disabled={!verifyEvidence.trim() || verifying}>
                  <Check />
                  {t("tasks.finish")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FilterChip({ active, onClick, label, count, dot }: { active: boolean; onClick: () => void; label: string; count: number; dot?: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
        active ? "bg-card text-fg shadow-[0_1px_2px_oklch(0%_0_0/0.08),0_0_0_0.5px_oklch(0%_0_0/0.08)]" : "text-muted-fg hover:bg-secondary/70 hover:text-fg",
      )}
    >
      {dot && <span className={cn("size-1.5 rounded-full", dot)} />}
      {label}
      <span className="tabular-nums text-muted-fg-3">{count}</span>
    </button>
  );
}
