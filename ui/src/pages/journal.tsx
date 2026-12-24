import * as React from "react";
import { BookOpen, Plus, Search, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useApp } from "@/store";
import type { EventKind } from "@/lib/bridge";
import { AgentBadge, EVENT_KINDS, EventIcon, eventKindMeta } from "@/lib/meta";
import { dayKey, dayLabel, timeOnly } from "@/lib/format";
import { cn } from "@/lib/utils";

export function JournalPage() {
  const { workspace, addEvent, t, lang } = useApp();
  const events = workspace?.events ?? [];
  const tasks = workspace?.tasks ?? [];
  const agents = workspace?.summary.agents ?? [];
  const [composerOpen, setComposerOpen] = React.useState(false);
  const [kind, setKind] = React.useState<EventKind>("progress");
  const [summary, setSummary] = React.useState("");
  const [details, setDetails] = React.useState("");
  const [evidence, setEvidence] = React.useState("");
  const [taskId, setTaskId] = React.useState<string>("none");
  const [submitting, setSubmitting] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [kindFilter, setKindFilter] = React.useState<EventKind | "all">("all");
  const [agentFilter, setAgentFilter] = React.useState<string>("all");

  const submit = async () => {
    if (!summary.trim() || submitting) return;
    setSubmitting(true);
    try {
      await addEvent({ kind, summary: summary.trim(), details: details.trim(), evidence: evidence.trim(), taskId: taskId === "none" ? null : taskId });
      setSummary("");
      setDetails("");
      setEvidence("");
      setTaskId("none");
      setComposerOpen(false);
      toast.success(t("journal.added"));
    } catch (error) {
      toast.error(t("journal.addFailed"), { description: String(error) });
    } finally {
      setSubmitting(false);
    }
  };

  const normalized = query.trim().toLowerCase();
  const filtered = events.filter((event) => {
    if (kindFilter !== "all" && event.kind !== kindFilter) return false;
    if (agentFilter !== "all" && event.agent !== agentFilter) return false;
    if (normalized && !`${event.summary} ${event.details} ${event.evidence} ${event.agent}`.toLowerCase().includes(normalized)) return false;
    return true;
  });

  const groups: { key: string; label: string; items: typeof filtered }[] = [];
  for (const event of filtered) {
    const key = dayKey(event.created_at);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(event);
    else groups.push({ key, label: dayLabel(event.created_at, lang), items: [event] });
  }

  const kindCounts = (candidate: EventKind) => events.filter((event) => event.kind === candidate).length;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[1040px] px-6 py-6 lg:px-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-fg">{t("common.journal")}</h1>
            <p className="mt-1 text-sm text-muted-fg">{t("journal.subtitle")}</p>
          </div>
          <Button size="sm" onClick={() => setComposerOpen((open) => !open)}>
            {composerOpen ? <X /> : <Plus />}
            {composerOpen ? t("common.close") : t("journal.newEntry")}
          </Button>
        </div>

        {composerOpen && (
          <Card className="mt-5 animate-in-fast p-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {EVENT_KINDS.map((candidate) => {
                const meta = eventKindMeta[candidate];
                const Icon = meta.icon;
                const active = kind === candidate;
                return (
                  <button
                    key={candidate}
                    onClick={() => setKind(candidate)}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                      active ? cn(meta.soft, meta.tone) : "text-muted-fg hover:bg-secondary hover:text-fg",
                    )}
                  >
                    <Icon className="size-3.5" />
                    {t(meta.labelKey)}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-col gap-2.5">
              <Input autoFocus value={summary} onChange={(event) => setSummary(event.target.value)} placeholder={t("journal.summaryPlaceholder")} />
              <Textarea value={details} onChange={(event) => setDetails(event.target.value)} placeholder={t("journal.detailsPlaceholder")} className="min-h-[72px]" />
              <Input value={evidence} onChange={(event) => setEvidence(event.target.value)} placeholder={t("journal.evidencePlaceholder")} className="h-8 text-xs" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Select value={taskId} onValueChange={setTaskId}>
                  <SelectTrigger className="h-8 w-[240px] text-xs">
                    <SelectValue placeholder={t("journal.linkTask")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("journal.noTask")}</SelectItem>
                    {tasks.map((task) => (
                      <SelectItem key={task.id} value={task.id}>
                        {task.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setComposerOpen(false)}>
                    {t("common.cancel")}
                  </Button>
                  <Button size="sm" onClick={submit} disabled={!summary.trim() || submitting}>
                    <Plus />
                    {t("journal.addToJournal")}
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <div className="relative w-full max-w-[220px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-fg-3" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("journal.filterPlaceholder")} className="h-8 pl-8 text-xs" />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button
              onClick={() => setKindFilter("all")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                kindFilter === "all" ? "bg-card text-fg shadow-[0_1px_2px_oklch(0%_0_0/0.08),0_0_0_0.5px_oklch(0%_0_0/0.08)]" : "text-muted-fg hover:bg-secondary/70 hover:text-fg",
              )}
            >
              {t("common.all")}
              <span className="tabular-nums text-muted-fg-3">{events.length}</span>
            </button>
            {EVENT_KINDS.map((candidate) => (
              <button
                key={candidate}
                onClick={() => setKindFilter(candidate)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                  kindFilter === candidate ? "bg-card text-fg shadow-[0_1px_2px_oklch(0%_0_0/0.08),0_0_0_0.5px_oklch(0%_0_0/0.08)]" : "text-muted-fg hover:bg-secondary/70 hover:text-fg",
                )}
              >
                <span className={cn("size-1.5 rounded-full", eventKindMeta[candidate].dot)} />
                {t(eventKindMeta[candidate].labelKey)}
                <span className="tabular-nums text-muted-fg-3">{kindCounts(candidate)}</span>
              </button>
            ))}
          </div>
          <div className="ml-auto">
            <Select value={agentFilter} onValueChange={setAgentFilter}>
              <SelectTrigger className="h-8 w-[170px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("journal.allAgents")}</SelectItem>
                {agents.map((agent) => (
                  <SelectItem key={agent} value={agent}>
                    {agent}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-7">
          {groups.length === 0 && (
            <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-secondary text-muted-fg">
                <BookOpen className="size-5" />
              </span>
              <p className="text-sm font-medium text-fg">{events.length === 0 ? t("journal.emptyTitle") : t("journal.emptyFilter")}</p>
              <p className="max-w-sm text-sm text-muted-fg">{events.length === 0 ? t("journal.emptyText") : t("journal.emptyFilterText")}</p>
            </Card>
          )}
          {groups.map((group) => (
            <section key={group.key}>
              <div className="mb-2 flex items-center gap-2">
                <h2 className="text-xs font-medium uppercase tracking-[0.07em] text-muted-fg-2">{group.label}</h2>
                <span className="text-2xs tabular-nums text-muted-fg-3">{group.items.length}</span>
                <div className="h-px flex-1 bg-border-1" />
              </div>
              <div className="relative flex flex-col">
                <div className="absolute bottom-3 left-[13px] top-3 w-px bg-border-1" aria-hidden />
                {group.items.map((event) => {
                  const meta = eventKindMeta[event.kind];
                  const task = event.task_id ? tasks.find((item) => item.id === event.task_id) : null;
                  return (
                    <div key={event.id} className="relative flex items-start gap-3.5 rounded-lg px-1 py-2.5 transition-colors hover:bg-secondary/40">
                      <EventIcon kind={event.kind} className="relative z-10 mt-0.5 ring-4 ring-bg" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-2xs">
                          <span className={cn("font-medium uppercase tracking-[0.06em]", meta.tone)}>{t(meta.labelKey)}</span>
                          <AgentBadge agent={event.agent} />
                          <span className="text-muted-fg-3">{timeOnly(event.created_at, lang)}</span>
                        </div>
                        <p className="mt-1 text-sm font-medium text-fg">{event.summary}</p>
                        {event.details && <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-muted-fg">{event.details}</p>}
                        {event.evidence && (
                          <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-success-soft px-2 py-0.5 text-2xs text-success">
                            <ShieldCheck className="size-3" />
                            {t("common.evidence")} : {event.evidence}
                          </p>
                        )}
                        {task && (
                          <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-border-1 bg-card px-2 py-0.5 text-2xs text-muted-fg shadow-plate">
                            {t("journal.linkedTask")} <span className="font-medium text-fg">{task.title}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
