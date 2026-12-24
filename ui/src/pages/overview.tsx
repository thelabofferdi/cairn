import * as React from "react";
import {
  ArrowRight,
  Cable,
  Check,
  CircleAlert,
  Copy,
  FilePlus2,
  FolderGit2,
  GitBranch,
  ListChecks,
  Sparkles,
  Terminal,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useApp } from "@/store";
import { api, type EventKind, type GitInfo } from "@/lib/bridge";
import { AgentBadge, documentMeta, DOCUMENT_KINDS, EventIcon, KindIcon, StatusIcon, TASK_STATUSES, taskStatusMeta } from "@/lib/meta";
import { dayKey, initials, relativeTime, shortDate } from "@/lib/format";
import type { MessageKey } from "@/lib/i18n";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/utils";

const DAYS = 14;

const EVENT_BAR_COLORS: Record<EventKind, string> = {
  progress: "var(--success)",
  decision: "var(--purple)",
  note: "var(--info)",
  problem: "var(--attention)",
  session: "var(--muted-fg-3)",
};

const EVENT_ORDER: EventKind[] = ["progress", "decision", "note", "problem", "session"];

const EVENT_LABEL_KEYS: Record<EventKind, MessageKey> = {
  progress: "overview.kindProgress",
  decision: "overview.kindDecision",
  note: "overview.kindNote",
  problem: "overview.kindProblem",
  session: "overview.kindSession",
};

function ProgressRing({ value, label, size = 136, stroke = 11 }: { value: number; label: string; size?: number; stroke?: number }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, value));
  const offset = circumference * (1 - clamped / 100);
  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--secondary)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--primary)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[28px] font-semibold leading-none tracking-[-0.04em] tabular-nums text-fg">
          {clamped}
          <span className="text-base font-medium text-muted-fg-2">%</span>
        </span>
        <span className="mt-1 text-2xs text-muted-fg-3">{label}</span>
      </div>
    </div>
  );
}

function ActivityChart({ events }: { events: { kind: EventKind; created_at: string }[] }) {
  const { t, lang } = useApp();
  const days = React.useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const counts = new Map<string, Record<EventKind, number>>();
    for (const event of events) {
      const key = dayKey(event.created_at);
      const entry = counts.get(key) ?? { session: 0, progress: 0, note: 0, decision: 0, problem: 0 };
      entry[event.kind] += 1;
      counts.set(key, entry);
    }
    return Array.from({ length: DAYS }, (_, index) => {
      const date = new Date(today);
      date.setDate(today.getDate() - (DAYS - 1 - index));
      const key = dayKey(date.toISOString());
      const entry = counts.get(key);
      const segments = entry ? EVENT_ORDER.map((kind) => ({ kind, count: entry[kind] })).filter((segment) => segment.count > 0) : [];
      const total = segments.reduce((sum, segment) => sum + segment.count, 0);
      return { key, date, total, segments, isToday: index === DAYS - 1 };
    });
  }, [events]);

  const maxTotal = Math.max(1, ...days.map((day) => day.total));
  const activeDays = days.filter((day) => day.total > 0).length;
  const totals = EVENT_ORDER.map((kind) => ({ kind, count: days.reduce((sum, day) => sum + (day.segments.find((segment) => segment.kind === kind)?.count ?? 0), 0) })).filter((item) => item.count > 0);

  return (
    <div className="flex flex-col">
      <div className="flex h-[132px] items-end gap-1.5">
        {days.map((day) => (
          <div
            key={day.key}
            className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
            title={`${day.date.toLocaleDateString(lang === "fr" ? "fr-FR" : "en-US", { weekday: "long", day: "numeric", month: "long" })} · ${day.total} ${day.total > 1 ? (lang === "fr" ? "entrées" : "entries") : lang === "fr" ? "entrée" : "entry"}`}
          >
            <div className="flex w-full flex-1 items-end">
              <div
                className={cn("flex w-full flex-col-reverse overflow-hidden rounded-[4px] transition-opacity", day.total === 0 ? "bg-secondary" : "group-hover:opacity-80")}
                style={{ height: `${day.total === 0 ? 3 : Math.max(8, (day.total / maxTotal) * 100)}%` }}
              >
                {day.segments.map((segment) => (
                  <div key={segment.kind} style={{ flexGrow: segment.count, backgroundColor: EVENT_BAR_COLORS[segment.kind] }} />
                ))}
              </div>
            </div>
            <span className={cn("text-[9px] uppercase leading-none", day.isToday ? "font-semibold text-fg" : "text-muted-fg-3")}>
              {day.date.toLocaleDateString(lang === "fr" ? "fr-FR" : "en-US", { weekday: "narrow" })}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border-1 pt-3">
        {totals.length === 0 && <span className="text-2xs text-muted-fg-3">{t("overview.noEntries")}</span>}
        {totals.map((item) => (
          <span key={item.kind} className="inline-flex items-center gap-1.5 text-2xs text-muted-fg-2">
            <span className="size-1.5 rounded-full" style={{ backgroundColor: EVENT_BAR_COLORS[item.kind] }} />
            {t(EVENT_LABEL_KEYS[item.kind])}
            <span className="tabular-nums text-muted-fg-3">{item.count}</span>
          </span>
        ))}
        <span className="ml-auto text-2xs text-muted-fg-3">{t("overview.activeDays", { active: activeDays, days: DAYS })}</span>
      </div>
    </div>
  );
}

function GettingStarted() {
  const { workspace, setPage, t } = useApp();
  if (!workspace) return null;
  const { tasks, events } = workspace;
  const hasAgentTrace = events.some((event) => event.agent !== "moi" && event.kind !== "session");
  const hasTrace = tasks.length > 0 || events.some((event) => event.kind !== "session");
  const steps = [
    { done: true, title: t("overview.gsWorkspace"), hint: t("overview.gsWorkspaceHint") },
    { done: hasAgentTrace, title: t("overview.gsHarness"), hint: t("overview.gsHarnessHint") },
    { done: hasTrace, title: t("overview.gsTrace"), hint: t("overview.gsTraceHint") },
  ];
  if (steps.every((step) => step.done)) return null;
  return (
    <Card className="mt-6 border border-primary/20 bg-primary-soft/30">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4 text-primary-ink" />
          {t("overview.gettingStarted")}
        </CardTitle>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="xs" onClick={() => setPage("harnesses")}>
            {t("overview.gsOpenHarnesses")}
          </Button>
          <Button variant="ghost" size="xs" onClick={() => setPage("kanban")} className="text-muted-fg">
            {t("overview.openKanban")}
            <ArrowRight />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {steps.map((step, index) => (
          <div key={step.title} className={cn("flex items-start gap-2.5 rounded-lg border px-3 py-2.5", step.done ? "border-success/30 bg-card" : "border-border-1 bg-card/70")}>
            <span className={cn("mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold", step.done ? "bg-success text-white" : "bg-secondary text-muted-fg-2")}>
              {step.done ? <Check className="size-3" /> : index + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-medium text-fg">{step.title}</span>
              <span className="mt-0.5 block truncate font-mono text-2xs text-muted-fg-3">{step.hint}</span>
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function ProjectGit({ projectId }: { projectId: string }) {
  const { t } = useApp();
  const [git, setGit] = React.useState<GitInfo | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    api
      .gitInfo(projectId)
      .then((info) => {
        if (!cancelled) setGit(info);
      })
      .catch(() => {
        if (!cancelled) setGit(null);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);
  if (!git || !git.repo) return null;
  const detail = git.dirty ? t("overview.gitDirty", { count: git.changed_files.length }) : t("overview.gitClean");
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-fg-2" title={git.subject ?? undefined}>
      <GitBranch className="size-3.5 shrink-0" />
      <span className="font-mono text-[12px]">{git.branch ?? "HEAD"}</span>
      {git.commit && <span className="font-mono text-[11px] text-muted-fg-3">{git.commit}</span>}
      <span className={cn("size-1.5 rounded-full", git.dirty ? "bg-attention" : "bg-success")} />
      <span className="text-muted-fg-3">{detail}</span>
    </span>
  );
}

export function OverviewPage() {
  const { workspace, appInfo, setPage, requestDocument, createNote, resumeContext, t, lang } = useApp();
  if (!workspace) return null;
  const { summary, documents, events, tasks } = workspace;
  const { project, tasks: counts } = summary;
  const total = counts.todo + counts.in_progress + counts.review + counts.blocked + counts.done + counts.declined;
  const recent = events.slice(0, 6);
  const agents = summary.agents
    .map((agent) => {
      const agentEvents = events.filter((event) => event.agent === agent);
      return { agent, count: agentEvents.length, last: agentEvents[0]?.created_at ?? project.updated_at };
    })
    .sort((a, b) => b.count - a.count);
  const essentials = DOCUMENT_KINDS.filter((kind) => kind !== "note")
    .map((kind) => documents.find((doc) => doc.kind === kind))
    .filter(Boolean);
  const notes = documents.filter((doc) => doc.kind === "note");
  const nextSteps = tasks.filter((task) => task.status === "in_progress" || task.status === "review" || task.status === "todo").slice(0, 5);
  const last14 = events.filter((event) => Date.now() - new Date(event.created_at).getTime() <= DAYS * 86_400_000);

  const onNewNote = async () => {
    try {
      const document = await createNote();
      if (document) {
        requestDocument(document.id);
        setPage("documents");
      }
    } catch (error) {
      toast.error(t("common.createFailed"), { description: String(error) });
    }
  };

  const onCopyContext = async () => {
    try {
      const markdown = await resumeContext();
      await copyText(markdown, t("overview.copyContextDone"), t("common.copyFailed"));
    } catch (error) {
      toast.error(t("common.copyFailed"), { description: String(error) });
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[1160px] px-6 py-6 lg:px-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-fg">{project.name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-fg">
              <button
                onClick={() => copyText(project.repo_path, t("overview.copyPath"), t("common.copyFailed"))}
                className="group inline-flex max-w-full items-center gap-1.5 rounded-md text-xs text-muted-fg-2 transition-colors hover:text-fg"
                title={t("overview.copyPathTitle")}
              >
                <FolderGit2 className="size-3.5 shrink-0" />
                <span className="truncate font-mono text-[12px]">{project.repo_path}</span>
                <Copy className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-70" />
              </button>
              <span className="text-muted-fg-3">·</span>
              <span className="text-xs text-muted-fg-3">{t("overview.createdOn", { date: shortDate(project.created_at, lang) })}</span>
              <span className="text-muted-fg-3">·</span>
              <ProjectGit projectId={project.id} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void onCopyContext()} title={t("overview.copyContextTitle")}>
              <Copy />
              {t("overview.copyContext")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPage("kanban")}>
              {t("overview.openKanban")}
            </Button>
            <Button size="sm" onClick={onNewNote}>
              <FilePlus2 />
              {t("common.newNote")}
            </Button>
          </div>
        </div>

        <GettingStarted />

        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="flex flex-col">
            <CardHeader className="flex-row items-center justify-between pb-1">
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="size-4 text-muted-fg-2" />
                {t("overview.advancement")}
              </CardTitle>
              <Badge variant={counts.blocked > 0 ? "attention" : "neutral"}>
                {t("overview.tasksCount", { done: counts.done, total })}
              </Badge>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col items-center">
              <div className="mt-1">
                <ProgressRing value={counts.completion} label={t("overview.done")} />
              </div>
              <div className="mt-4 grid w-full grid-cols-2 gap-x-4 gap-y-2">
                {TASK_STATUSES.map((status) => {
                  const meta = taskStatusMeta[status];
                  const count = counts[status];
                  const percent = total === 0 ? 0 : Math.round((count * 100) / total);
                  return (
                    <div key={status} className="flex items-center gap-2">
                      <span className={cn("size-1.5 shrink-0 rounded-full", meta.dot)} />
                      <span className="min-w-0 flex-1 truncate text-xs text-muted-fg">{t(meta.labelKey)}</span>
                      <span className="text-xs tabular-nums text-muted-fg-2">{count}</span>
                      <span className="w-8 text-right text-2xs tabular-nums text-muted-fg-3">{percent}%</span>
                    </div>
                  );
                })}
              </div>
              <Button variant="ghost" size="xs" onClick={() => setPage("kanban")} className="mt-3 self-end text-muted-fg">
                {t("overview.viewKanban")}
                <ArrowRight />
              </Button>
            </CardContent>
          </Card>

          <Card className="flex flex-col lg:col-span-2">
            <CardHeader className="flex-row items-start justify-between gap-3 pb-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ListChecks className="size-4 text-muted-fg-2" />
                  {t("overview.activityRhythm")}
                </CardTitle>
                <p className="mt-1 text-xs text-muted-fg-3">{t("overview.activitySubtitle")}</p>
              </div>
              <div className="flex shrink-0 items-center gap-4 text-right">
                <div>
                  <p className="text-xl font-semibold leading-none tabular-nums tracking-[-0.03em] text-fg">{last14.length}</p>
                  <p className="mt-1 text-2xs text-muted-fg-3">{t("overview.entries14")}</p>
                </div>
                <div>
                  <p className="text-xl font-semibold leading-none tabular-nums tracking-[-0.03em] text-fg">{summary.event_count}</p>
                  <p className="mt-1 text-2xs text-muted-fg-3">{t("overview.total")}</p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col justify-end">
              <ActivityChart events={events} />
            </CardContent>
          </Card>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="flex flex-col gap-4 lg:col-span-2">
            <Card>
              <CardHeader className="flex-row items-center justify-between pb-2">
                <CardTitle>{t("overview.recent")}</CardTitle>
                <Button variant="ghost" size="xs" onClick={() => setPage("journal")} className="text-muted-fg">
                  {t("overview.allJournal")}
                  <ArrowRight />
                </Button>
              </CardHeader>
              <CardContent className="px-2 pb-2">
                {recent.length === 0 ? (
                  <p className="px-3 py-6 text-center text-sm text-muted-fg">{t("overview.noActivity")}</p>
                ) : (
                  <ul className="flex flex-col">
                    {recent.map((event) => (
                      <li key={event.id}>
                        <button onClick={() => setPage("journal")} className="flex w-full items-start gap-3 rounded-md px-3 py-2.5 text-left transition-colors hover:bg-secondary/60">
                          <EventIcon kind={event.kind} className="mt-0.5" />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="text-sm font-medium text-fg">{event.summary}</span>
                            </span>
                            {event.details && <span className="mt-0.5 line-clamp-1 block text-xs text-muted-fg-2">{event.details}</span>}
                            <span className="mt-1 flex items-center gap-2 text-2xs text-muted-fg-3">
                              <AgentBadge agent={event.agent} />
                              <span>{relativeTime(event.created_at, lang)}</span>
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between pb-2">
                <CardTitle>{t("overview.documents")}</CardTitle>
                <Button variant="ghost" size="xs" onClick={() => setPage("documents")} className="text-muted-fg">
                  {t("overview.allDocuments")}
                  <ArrowRight />
                </Button>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {essentials.map((doc) => {
                  if (!doc) return null;
                  const meta = documentMeta[doc.kind];
                  return (
                    <button
                      key={doc.id}
                      onClick={() => {
                        requestDocument(doc.id);
                        setPage("documents");
                      }}
                      className="group flex items-start gap-3 rounded-lg border border-border-1 bg-card p-3 text-left shadow-plate transition-colors hover:bg-card-hover"
                    >
                      <KindIcon kind={doc.kind} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-medium text-fg">{doc.title}</span>
                          <span className="shrink-0 text-2xs tabular-nums text-muted-fg-3">{t("common.revision", { n: doc.revision })}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted-fg-2">{t(meta.descriptionKey)}</span>
                        <span className="mt-1.5 flex items-center gap-1.5 text-2xs text-muted-fg-3">
                          <span>{doc.agent}</span>
                          <span>·</span>
                          <span>{relativeTime(doc.updated_at, lang)}</span>
                        </span>
                      </span>
                    </button>
                  );
                })}
                <button
                  onClick={() => setPage("documents")}
                  className="flex items-start gap-3 rounded-lg border border-dashed border-border-2 p-3 text-left transition-colors hover:bg-secondary/50"
                >
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary text-muted-fg">
                    <FilePlus2 className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-fg">{t("overview.notes")}</span>
                    <span className="mt-0.5 block text-xs text-muted-fg-2">
                      {notes.length === 0 ? t("overview.noNotes") : t(notes.length > 1 ? "overview.notesCountPlural" : "overview.notesCount", { count: notes.length })}
                    </span>
                  </span>
                </button>
              </CardContent>
            </Card>
          </div>

          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader className="flex-row items-center justify-between pb-2">
                <CardTitle>{t("overview.nextSteps")}</CardTitle>
                <Button variant="ghost" size="xs" onClick={() => setPage("kanban")} className="text-muted-fg">
                  {t("common.kanban")}
                  <ArrowRight />
                </Button>
              </CardHeader>
              <CardContent className="flex flex-col gap-1 px-3">
                {nextSteps.length === 0 && <p className="px-2 py-3 text-sm text-muted-fg">{t("overview.noPending")}</p>}
                {nextSteps.map((task) => (
                  <button key={task.id} onClick={() => setPage("kanban")} className="flex items-start gap-2.5 rounded-md px-2 py-2 text-left transition-colors hover:bg-secondary/60">
                    <StatusIcon status={task.status} className="mt-0.5 size-4" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-fg">{task.title}</span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-2xs text-muted-fg-3">
                        <span>{t(taskStatusMeta[task.status].labelKey)}</span>
                        <span>·</span>
                        <span>{task.agent}</span>
                      </span>
                    </span>
                  </button>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle>{t("overview.activeAgents")}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-1 px-3">
                {agents.length === 0 && <p className="px-2 py-3 text-sm text-muted-fg">{t("overview.noAgents")}</p>}
                {agents.map(({ agent, count, last }) => (
                  <div key={agent} className="flex items-center gap-2.5 rounded-md px-2 py-1.5">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-2xs font-semibold text-muted-fg">{initials(agent)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-fg">{agent}</span>
                      <span className="block text-2xs text-muted-fg-3">
                        {t(count > 1 ? "overview.eventsCountPlural" : "overview.eventsCount", { count })} · {relativeTime(last, lang)}
                      </span>
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2">
                  <Cable className="size-4 text-muted-fg-2" />
                  {t("overview.harnesses")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed text-muted-fg">{t("overview.harnessesText")}</p>
                <div className="mt-3 flex items-center gap-2 rounded-md border border-border-1 bg-panel px-2.5 py-2">
                  <Terminal className="size-3.5 shrink-0 text-muted-fg-2" />
                  <code className="min-w-0 flex-1 truncate font-mono text-xs text-fg">{appInfo?.mcp_command ?? "cairn mcp"}</code>
                  <Button variant="ghost" size="icon-xs" onClick={() => copyText(appInfo?.mcp_command ?? "cairn mcp", t("overview.copyMcp"), t("common.copyFailed"))} aria-label={t("overview.copyMcp")}>
                    <Copy />
                  </Button>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <Badge variant={appInfo?.api_connected ? "success" : "neutral"}>
                    <span className={cn("size-1.5 rounded-full", appInfo?.api_connected ? "bg-success" : "bg-muted-fg-3")} />
                    {appInfo?.api_connected ? t("overview.apiActive") : t("sidebar.sqliteOnly")}
                  </Badge>
                  <Button variant="ghost" size="xs" onClick={() => setPage("harnesses")} className="text-muted-fg">
                    {t("overview.configure")}
                    <ArrowRight />
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2">
                  {summary.problem_count > 0 ? <TriangleAlert className="size-4 text-attention" /> : <CircleAlert className="size-4 text-muted-fg-2" />}
                  {t("overview.problems")}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-2xl font-semibold leading-none tabular-nums tracking-[-0.03em] text-fg">{summary.problem_count}</p>
                  <p className="mt-1 text-xs text-muted-fg-3">{summary.problem_count > 0 ? t("overview.problemsHint") : t("overview.noProblems")}</p>
                </div>
                <span className={cn("inline-flex size-9 items-center justify-center rounded-lg", summary.problem_count > 0 ? "bg-attention-soft text-attention" : "bg-secondary text-muted-fg")}>
                  {summary.problem_count > 0 ? <TriangleAlert className="size-4" /> : <Check className="size-4" />}
                </span>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
