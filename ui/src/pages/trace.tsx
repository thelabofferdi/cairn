import * as React from "react";
import { ArrowRight, CircleAlert, Clock, FileText, ListChecks, Waypoints } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApp } from "@/store";
import type { Document, EventKind, Task, TaskStatus, WorkEvent } from "@/lib/bridge";
import { ShieldCheck } from "lucide-react";
import { AgentBadge, documentMeta, EventIcon, eventKindMeta, KindIcon, StatusIcon, taskStatusMeta } from "@/lib/meta";
import { dateTime, initials, relativeTime } from "@/lib/format";
import type { Translate } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type NodeKind = "agent" | "event" | "task" | "document";
type EdgeKind = "agent-event" | "event-task" | "task-agent" | "doc-agent";

interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
  sub: string;
  x: number;
  y: number;
  color: string;
  agent?: string;
  event?: WorkEvent;
  task?: Task;
  doc?: Document;
}

interface GraphEdge {
  id: string;
  from: string;
  to: string;
  kind: EdgeKind;
  color: string;
}

interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  width: number;
  height: number;
  columns: { key: NodeKind; label: string; x: number; count: number }[];
  truncatedEvents: number;
  truncatedTasks: number;
}

const NODE_W = 168;
const NODE_H = 42;
const ROW_H = 50;
const COL_W = 202;
const PAD_X = 16;
const PAD_Y = 76;
const MAX_EVENTS = 10;
const MAX_TASKS = 10;
const MAX_DOCS = 6;

const EVENT_COLORS: Record<EventKind, string> = {
  session: "var(--muted-fg-3)",
  progress: "var(--success)",
  note: "var(--info)",
  decision: "var(--purple)",
  problem: "var(--attention)",
};

const TASK_COLORS: Record<TaskStatus, string> = {
  todo: "var(--muted-fg-3)",
  in_progress: "var(--primary)",
  review: "var(--info)",
  blocked: "var(--attention)",
  done: "var(--success)",
  declined: "var(--destructive)",
};

const DOC_COLORS: Record<Document["kind"], string> = {
  prd: "var(--primary)",
  design: "var(--purple)",
  architecture: "var(--info)",
  note: "var(--warning-fg)",
};

const AGENT_COLORS = ["var(--primary)", "var(--purple)", "var(--success)", "var(--attention)", "var(--info)"];

function agentColor(agent: string): string {
  let hash = 0;
  for (let i = 0; i < agent.length; i += 1) hash = (hash * 31 + agent.charCodeAt(i)) >>> 0;
  return AGENT_COLORS[hash % AGENT_COLORS.length];
}

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function edgePath(from: GraphNode, to: GraphNode): string {
  const forward = to.x > from.x;
  if (forward) {
    const x1 = from.x + NODE_W;
    const y1 = from.y + NODE_H / 2;
    const x2 = to.x;
    const y2 = to.y + NODE_H / 2;
    const dx = Math.max(36, Math.abs(x2 - x1) * 0.5);
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  }
  // Liens de propriété (tâche → agent, document → agent) : arc au-dessus du graphe.
  const x1 = from.x + NODE_W / 2;
  const y1 = from.y;
  const x2 = to.x + NODE_W / 2;
  const y2 = to.y;
  const lift = Math.min(34, 18 + Math.abs(x1 - x2) * 0.035);
  return `M ${x1} ${y1} C ${x1} ${y1 - lift}, ${x2} ${y2 - lift}, ${x2} ${y2}`;
}

function buildGraph(workspace: NonNullable<ReturnType<typeof useApp>["workspace"]>, agentFilter: string, t: Translate, lang: "fr" | "en"): Graph {
  const { events, tasks, documents, summary } = workspace;
  const agentSet = new Set<string>([...summary.agents, ...tasks.map((task) => task.agent), ...documents.map((doc) => doc.agent)]);
  const agents = [...agentSet].filter((agent) => agentFilter === "all" || agent === agentFilter).sort((a, b) => a.localeCompare(b));
  const agentIds = new Set(agents);

  const allAgentEvents = events.filter((event) => agentIds.has(event.agent));
  const visibleEvents = allAgentEvents.slice(0, MAX_EVENTS);
  const linkedTaskIds = new Set<string>();
  for (const event of visibleEvents) if (event.task_id) linkedTaskIds.add(event.task_id);
  const linkedTasks = tasks.filter((task) => linkedTaskIds.has(task.id));
  const otherTasks = tasks.filter((task) => !linkedTaskIds.has(task.id) && agentIds.has(task.agent));
  const visibleTasks = [...linkedTasks, ...otherTasks].slice(0, MAX_TASKS);
  const visibleTaskIds = new Set(visibleTasks.map((task) => task.id));
  const visibleDocs = documents.filter((doc) => agentIds.has(doc.agent)).slice(0, MAX_DOCS);

  const columnsCount = [agents.length, visibleEvents.length, visibleTasks.length, visibleDocs.length];
  const maxRows = Math.max(1, ...columnsCount);
  const colX = (index: number) => PAD_X + index * COL_W;
  const colY = (index: number, count: number) => PAD_Y + ((maxRows - count) * ROW_H) / 2 + index * ROW_H;

  const nodes: GraphNode[] = [];
  const nodeById = new Map<string, GraphNode>();
  const push = (node: GraphNode) => {
    nodes.push(node);
    nodeById.set(node.id, node);
  };

  agents.forEach((agent, index) => {
    const eventCount = events.filter((event) => event.agent === agent).length;
    const taskCount = tasks.filter((task) => task.agent === agent).length;
    push({
      id: `agent:${agent}`,
      kind: "agent",
      label: truncate(agent, 14),
      sub: lang === "fr" ? `${eventCount} journal · ${taskCount} tâches` : `${eventCount} journal · ${taskCount} tasks`,
      x: colX(0),
      y: colY(index, agents.length),
      color: agentColor(agent),
      agent,
    });
  });

  visibleEvents.forEach((event, index) => {
    push({
      id: `event:${event.id}`,
      kind: "event",
      label: truncate(event.summary, 24),
      sub: `${t(eventKindMeta[event.kind].labelKey)} · ${relativeTime(event.created_at, lang)}`,
      x: colX(1),
      y: colY(index, visibleEvents.length),
      color: EVENT_COLORS[event.kind],
      agent: event.agent,
      event,
    });
  });

  visibleTasks.forEach((task, index) => {
    push({
      id: `task:${task.id}`,
      kind: "task",
      label: truncate(task.title, 24),
      sub: `${t(taskStatusMeta[task.status].labelKey)} · ${truncate(task.agent, 12)}`,
      x: colX(2),
      y: colY(index, visibleTasks.length),
      color: TASK_COLORS[task.status],
      agent: task.agent,
      task,
    });
  });

  visibleDocs.forEach((doc, index) => {
    push({
      id: `doc:${doc.id}`,
      kind: "document",
      label: truncate(doc.title, 24),
      sub: `${t(documentMeta[doc.kind].labelKey)} · ${t("common.revision", { n: doc.revision })}`,
      x: colX(3),
      y: colY(index, visibleDocs.length),
      color: DOC_COLORS[doc.kind],
      agent: doc.agent,
      doc,
    });
  });

  const edges: GraphEdge[] = [];
  const addEdge = (from: string, to: string, kind: EdgeKind, color: string) => {
    if (!nodeById.has(from) || !nodeById.has(to)) return;
    edges.push({ id: `${kind}:${from}->${to}`, from, to, kind, color });
  };
  for (const event of visibleEvents) {
    addEdge(`agent:${event.agent}`, `event:${event.id}`, "agent-event", "var(--primary)");
    if (event.task_id && visibleTaskIds.has(event.task_id)) {
      addEdge(`event:${event.id}`, `task:${event.task_id}`, "event-task", "var(--success)");
    }
  }
  for (const task of visibleTasks) addEdge(`task:${task.id}`, `agent:${task.agent}`, "task-agent", "var(--purple)");
  for (const doc of visibleDocs) addEdge(`doc:${doc.id}`, `agent:${doc.agent}`, "doc-agent", "var(--info)");

  return {
    nodes,
    edges,
    width: PAD_X * 2 + 3 * COL_W + NODE_W,
    height: PAD_Y + maxRows * ROW_H + 16,
    columns: [
      { key: "agent", label: t("trace.agents"), x: colX(0), count: agents.length },
      { key: "event", label: t("trace.journal"), x: colX(1), count: visibleEvents.length },
      { key: "task", label: t("trace.tasks"), x: colX(2), count: visibleTasks.length },
      { key: "document", label: t("trace.documents"), x: colX(3), count: visibleDocs.length },
    ],
    truncatedEvents: Math.max(0, allAgentEvents.length - visibleEvents.length),
    truncatedTasks: Math.max(0, tasks.filter((task) => agentIds.has(task.agent)).length - visibleTasks.length),
  };
}

function FilterChip({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count?: number }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors",
        active ? "border-border-3 bg-card font-medium text-fg shadow-plate" : "border-transparent text-muted-fg hover:bg-secondary/70 hover:text-fg",
      )}
    >
      {label}
      {typeof count === "number" && <span className="text-2xs tabular-nums text-muted-fg-3">{count}</span>}
    </button>
  );
}

function LegendRow({ color, dashed, label }: { color: string; dashed?: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2 text-2xs text-muted-fg-2">
      <svg width="28" height="8" className="shrink-0">
        <line x1="0" y1="4" x2="28" y2="4" stroke={color} strokeWidth="1.75" strokeDasharray={dashed ? "4 3" : undefined} />
      </svg>
      {label}
    </div>
  );
}

function NodeDetail({ node, graph, onSelect }: { node: GraphNode; graph: Graph; onSelect: (id: string) => void }) {
  const { workspace, setPage, requestDocument, t, lang } = useApp();
  if (!workspace) return null;
  const nodeIds = new Set(graph.nodes.map((item) => item.id));

  if (node.kind === "agent" && node.agent) {
    const agent = node.agent;
    const agentEvents = workspace.events.filter((event) => event.agent === agent);
    const agentTasks = workspace.tasks.filter((task) => task.agent === agent);
    const agentDocs = workspace.documents.filter((doc) => doc.agent === agent);
    const steps = [
      ...agentEvents.map((event) => ({
        id: `event:${event.id}`,
        time: event.created_at,
        icon: <EventIcon kind={event.kind} className="size-6" />,
        title: event.summary,
        sub: t(eventKindMeta[event.kind].labelKey),
      })),
      ...agentTasks.map((task) => ({
        id: `task:${task.id}`,
        time: task.updated_at,
        icon: <StatusIcon status={task.status} className="size-4" />,
        title: task.title,
        sub: t("trace.stepTask", { status: t(taskStatusMeta[task.status].labelKey) }),
      })),
      ...agentDocs.map((doc) => ({
        id: `doc:${doc.id}`,
        time: doc.updated_at,
        icon: <KindIcon kind={doc.kind} className="size-6" />,
        title: doc.title,
        sub: t("trace.stepDocument", { revision: doc.revision }),
      })),
    ].sort((a, b) => b.time.localeCompare(a.time));

    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-border-1 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold" style={{ backgroundColor: `color-mix(in oklch, ${node.color} 16%, transparent)`, color: node.color }}>
              {initials(agent)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-fg">{agent}</p>
              <p className="text-2xs text-muted-fg-3">{t("trace.agentSub", { count: agentEvents.length })}</p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[
              { label: t("trace.journal"), value: agentEvents.length },
              { label: t("trace.tasks"), value: agentTasks.length },
              { label: t("trace.documents"), value: agentDocs.length },
            ].map((stat) => (
              <div key={stat.label} className="rounded-md border border-border-1 bg-panel px-2 py-1.5">
                <p className="text-base font-semibold tabular-nums leading-none text-fg">{stat.value}</p>
                <p className="mt-1 text-2xs text-muted-fg-3">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          <p className="px-1 pb-2 text-2xs font-medium uppercase tracking-[0.07em] text-muted-fg-3">{t("trace.steps")}</p>
          {steps.length === 0 && <p className="px-1 py-3 text-sm text-muted-fg-3">{t("trace.noSteps")}</p>}
          <ol className="flex flex-col gap-0.5">
            {steps.map((step) => {
              const clickable = nodeIds.has(step.id);
              const content = (
                <>
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center">{step.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-fg">{step.title}</span>
                    <span className="block text-2xs text-muted-fg-3">
                      {step.sub} · {relativeTime(step.time, lang)}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={step.id}>
                  {clickable ? (
                    <button onClick={() => onSelect(step.id)} className="flex w-full items-start gap-2 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-secondary/60">
                      {content}
                    </button>
                  ) : (
                    <div className="flex items-start gap-2 px-1.5 py-1.5">{content}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    );
  }

  if (node.kind === "event" && node.event) {
    const event = node.event;
    const task = event.task_id ? workspace.tasks.find((item) => item.id === event.task_id) : undefined;
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="border-b border-border-1 px-4 py-4">
          <div className="flex items-center gap-2">
            <EventIcon kind={event.kind} />
            <Badge variant="neutral">{t(eventKindMeta[event.kind].labelKey)}</Badge>
            <span className="ml-auto text-2xs text-muted-fg-3">{relativeTime(event.created_at, lang)}</span>
          </div>
          <p className="mt-3 text-sm font-semibold leading-snug text-fg">{event.summary}</p>
          {event.details && <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-muted-fg">{event.details}</p>}
        </div>
        <div className="flex flex-col gap-3 px-4 py-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-fg-3">{t("trace.agent")}</span>
            <AgentBadge agent={event.agent} />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-fg-3">{t("trace.timestamp")}</span>
            <span className="text-muted-fg">{dateTime(event.created_at, lang)}</span>
          </div>
          {task && (
            <button
              onClick={() => nodeIds.has(`task:${task.id}`) && onSelect(`task:${task.id}`)}
              className="flex items-start gap-2 rounded-lg border border-border-1 bg-panel p-2.5 text-left transition-colors hover:bg-card-hover"
            >
              <StatusIcon status={task.status} className="mt-0.5" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium text-fg">{task.title}</span>
                <span className="block text-2xs text-muted-fg-3">{t("trace.linkedTask", { status: t(taskStatusMeta[task.status].labelKey) })}</span>
              </span>
            </button>
          )}
          <Button variant="outline" size="sm" className="mt-1 justify-between" onClick={() => setPage("journal")}>
            {t("trace.openJournal")}
            <ArrowRight />
          </Button>
        </div>
      </div>
    );
  }

  if (node.kind === "task" && node.task) {
    const task = node.task;
    const linked = workspace.events.filter((event) => event.task_id === task.id);
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="border-b border-border-1 px-4 py-4">
          <div className="flex items-center gap-2">
            <StatusIcon status={task.status} />
            <Badge variant="neutral">{t(taskStatusMeta[task.status].labelKey)}</Badge>
            <span className="ml-auto text-2xs text-muted-fg-3">{relativeTime(task.updated_at, lang)}</span>
          </div>
          <p className="mt-3 text-sm font-semibold leading-snug text-fg">{task.title}</p>
          {task.details && <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-muted-fg">{task.details}</p>}
          {task.reason && (
            <p className={cn("mt-2.5 flex items-start gap-1.5 rounded-md px-2 py-1.5 text-2xs leading-relaxed", task.status === "declined" ? "bg-destructive-soft text-destructive" : "bg-attention-soft text-attention")}>
              <CircleAlert className="mt-px size-3 shrink-0" />
              <span className="min-w-0 break-words">{task.reason}</span>
            </p>
          )}
          {task.evidence && (
            <p className="mt-2.5 flex items-start gap-1.5 rounded-md bg-success-soft px-2 py-1.5 text-2xs leading-relaxed text-success">
              <ShieldCheck className="mt-px size-3 shrink-0" />
              <span className="min-w-0 break-words">{task.evidence}</span>
            </p>
          )}
        </div>
        <div className="flex flex-col gap-3 px-4 py-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-fg-3">{t("trace.agent")}</span>
            <AgentBadge agent={task.agent} />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-fg-3">{t("common.created")}</span>
            <span className="text-muted-fg">{dateTime(task.created_at, lang)}</span>
          </div>
          <div>
            <p className="pb-1.5 text-2xs font-medium uppercase tracking-[0.07em] text-muted-fg-3">{t("trace.linkedJournal", { count: linked.length })}</p>
            {linked.length === 0 && <p className="text-xs text-muted-fg-3">{t("trace.noLinked")}</p>}
            <div className="flex flex-col gap-1">
              {linked.map((event) => (
                <button
                  key={event.id}
                  onClick={() => nodeIds.has(`event:${event.id}`) && onSelect(`event:${event.id}`)}
                  className="flex items-start gap-2 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-secondary/60"
                >
                  <EventIcon kind={event.kind} className="size-6" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-fg">{event.summary}</span>
                    <span className="block text-2xs text-muted-fg-3">
                      {t(eventKindMeta[event.kind].labelKey)} · {relativeTime(event.created_at, lang)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <Button variant="outline" size="sm" className="justify-between" onClick={() => setPage("kanban")}>
            {t("trace.openKanban")}
            <ArrowRight />
          </Button>
        </div>
      </div>
    );
  }

  if (node.kind === "document" && node.doc) {
    const doc = node.doc;
    const excerpt = doc.markdown.replace(/^#.*$/gm, "").replace(/[*_`>#-]/g, "").replace(/\s+/g, " ").trim().slice(0, 220);
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="border-b border-border-1 px-4 py-4">
          <div className="flex items-center gap-2">
            <KindIcon kind={doc.kind} className="size-7" />
            <Badge variant="neutral">{t(documentMeta[doc.kind].labelKey)}</Badge>
            <span className="ml-auto text-2xs text-muted-fg-3">{t("common.revision", { n: doc.revision })}</span>
          </div>
          <p className="mt-3 text-sm font-semibold leading-snug text-fg">{doc.title}</p>
          {excerpt && <p className="mt-1.5 text-xs leading-relaxed text-muted-fg">{excerpt}…</p>}
        </div>
        <div className="flex flex-col gap-3 px-4 py-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-fg-3">{t("trace.writtenBy")}</span>
            <AgentBadge agent={doc.agent} />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-fg-3">{t("trace.updated")}</span>
            <span className="text-muted-fg">{dateTime(doc.updated_at, lang)}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="justify-between"
            onClick={() => {
              requestDocument(doc.id);
              setPage("documents");
            }}
          >
            {t("trace.openDocument")}
            <ArrowRight />
          </Button>
        </div>
      </div>
    );
  }

  return null;
}

export function TracePage() {
  const { workspace, t, lang } = useApp();
  const [agentFilter, setAgentFilter] = React.useState<string>("all");
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const graph = React.useMemo(() => (workspace ? buildGraph(workspace, agentFilter, t, lang) : null), [workspace, agentFilter, t, lang]);
  const nodeById = React.useMemo(() => new Map((graph?.nodes ?? []).map((node) => [node.id, node])), [graph]);
  const activeId = hoveredId ?? selectedId;
  const connected = React.useMemo(() => {
    if (!activeId || !graph) return null;
    const ids = new Set<string>([activeId]);
    for (const edge of graph.edges) {
      if (edge.from === activeId) ids.add(edge.to);
      if (edge.to === activeId) ids.add(edge.from);
    }
    return ids;
  }, [activeId, graph]);

  if (!workspace || !graph) return null;
  const selectedNode = selectedId ? nodeById.get(selectedId) ?? null : null;
  const agents = [...new Set([...workspace.summary.agents, ...workspace.tasks.map((task) => task.agent), ...workspace.documents.map((doc) => doc.agent)])].sort((a, b) => a.localeCompare(b));

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 px-6 pt-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-[1400px] flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-[-0.025em] text-fg">
              {t("common.trace")}
              <Waypoints className="size-5 text-muted-fg-3" />
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-fg">{t("trace.subtitle")}</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1">
            <FilterChip active={agentFilter === "all"} onClick={() => setAgentFilter("all")} label={t("common.all")} count={agents.length} />
            {agents.map((agent) => (
              <FilterChip
                key={agent}
                active={agentFilter === agent}
                onClick={() => setAgentFilter(agent)}
                label={agent}
                count={workspace.events.filter((event) => event.agent === agent).length}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-4 px-6 py-4 lg:px-8">
        <div
          className="relative min-w-0 flex-1 overflow-auto rounded-xl border border-border-1 bg-panel/60"
          style={{
            backgroundImage: "radial-gradient(circle at 1px 1px, color-mix(in oklch, var(--fg) 7%, transparent) 1px, transparent 0)",
            backgroundSize: "20px 20px",
          }}
          onClick={() => setSelectedId(null)}
        >
          <svg width={graph.width} height={graph.height} className="block select-none" role="img" aria-label={t("trace.graphLabel")}>
            {graph.columns.map((column) => (
              <g key={column.key}>
                <text x={column.x} y={24} fontSize={10} fontWeight={600} letterSpacing="0.08em" fill="var(--muted-fg-2)">
                  {column.label.toUpperCase()}
                </text>
                <text x={column.x + NODE_W} y={24} fontSize={9.5} textAnchor="end" fill="var(--muted-fg-3)">
                  {column.count}
                </text>
                <line x1={column.x} y1={34} x2={column.x + NODE_W} y2={34} stroke="var(--border-1)" strokeWidth={1} />
              </g>
            ))}

            {graph.columns.map((column) => {
              if (column.count > 0) return null;
              const y = PAD_Y + ((Math.max(1, ...graph.columns.map((item) => item.count)) - 1) * ROW_H) / 2;
              return (
                <g key={`empty-${column.key}`}>
                  <rect x={column.x} y={y} width={NODE_W} height={NODE_H} rx={10} fill="none" stroke="var(--border-2)" strokeDasharray="4 4" />
                  <text x={column.x + NODE_W / 2} y={y + NODE_H / 2 + 4} fontSize={10.5} textAnchor="middle" fill="var(--muted-fg-3)">
                    {t("trace.emptyColumn")}
                  </text>
                </g>
              );
            })}

            {graph.edges.map((edge) => {
              const from = nodeById.get(edge.from);
              const to = nodeById.get(edge.to);
              if (!from || !to) return null;
              const highlighted = activeId !== null && (edge.from === activeId || edge.to === activeId);
              const dimmed = activeId !== null && !highlighted;
              return (
                <path
                  key={edge.id}
                  d={edgePath(from, to)}
                  fill="none"
                  stroke={edge.color}
                  strokeWidth={highlighted ? 2 : 1.25}
                  strokeOpacity={highlighted ? 0.95 : dimmed ? 0.07 : 0.26}
                  strokeDasharray={edge.kind === "task-agent" || edge.kind === "doc-agent" ? "4 4" : undefined}
                  strokeLinecap="round"
                />
              );
            })}

            {graph.nodes.map((node) => {
              const isActive = node.id === activeId;
              const isSelected = node.id === selectedId;
              const dimmed = connected !== null && !connected.has(node.id);
              return (
                <g
                  key={node.id}
                  data-node={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  opacity={dimmed ? 0.32 : 1}
                  className="cursor-pointer transition-opacity"
                  onMouseEnter={() => setHoveredId(node.id)}
                  onMouseLeave={() => setHoveredId((current) => (current === node.id ? null : current))}
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelectedId((current) => (current === node.id ? null : node.id));
                  }}
                >
                  <rect
                    width={NODE_W}
                    height={NODE_H}
                    rx={10}
                    fill="var(--card)"
                    stroke={isSelected ? node.color : isActive ? "var(--border-3)" : "var(--border-2)"}
                    strokeWidth={isSelected ? 1.75 : 1}
                  />
                  {node.kind === "agent" ? (
                    <>
                      <circle cx={21} cy={NODE_H / 2} r={10.5} fill={node.color} fillOpacity={0.16} />
                      <text x={21} y={NODE_H / 2 + 3.2} fontSize={8.5} fontWeight={700} textAnchor="middle" fill={node.color}>
                        {initials(node.label)}
                      </text>
                      <text x={38} y={18} fontSize={10.5} fontWeight={600} fill="var(--fg)">
                        {node.label}
                      </text>
                      <text x={38} y={31} fontSize={9} fill="var(--muted-fg-2)">
                        {node.sub}
                      </text>
                    </>
                  ) : (
                    <>
                      <rect x={0} y={8} width={3} height={NODE_H - 16} rx={1.5} fill={node.color} />
                      <text x={12} y={18} fontSize={10.5} fontWeight={600} fill="var(--fg)">
                        {node.label}
                      </text>
                      <text x={12} y={31} fontSize={9} fill="var(--muted-fg-2)">
                        {node.sub}
                      </text>
                    </>
                  )}
                </g>
              );
            })}
          </svg>

        </div>

        <aside className="flex w-[300px] shrink-0 flex-col overflow-hidden rounded-xl border border-border-1 bg-card shadow-card">
          {selectedNode ? (
            <>
              <div className="flex items-center justify-between border-b border-border-1 px-4 py-2.5">
                <span className="text-2xs font-medium uppercase tracking-[0.07em] text-muted-fg-3">{t("trace.nodeDetail")}</span>
                <button onClick={() => setSelectedId(null)} className="text-2xs text-muted-fg-3 transition-colors hover:text-fg">
                  {t("trace.close")}
                </button>
              </div>
              <NodeDetail node={selectedNode} graph={graph} onSelect={setSelectedId} />
            </>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-fg">
                <Waypoints className="size-4 text-muted-fg-2" />
                {t("trace.read")}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-fg">{t("trace.readHint")}</p>
              <div className="mt-4 flex flex-col gap-2 rounded-lg border border-border-1 bg-panel p-3">
                <LegendRow color="var(--primary)" label={t("trace.legendAgentEvent")} />
                <LegendRow color="var(--success)" label={t("trace.legendEventTask")} />
                <LegendRow color="var(--purple)" dashed label={t("trace.legendTaskAgent")} />
                <LegendRow color="var(--info)" dashed label={t("trace.legendDocAgent")} />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {[
                  { icon: ListChecks, label: t("trace.tasks"), value: workspace.tasks.length },
                  { icon: FileText, label: t("trace.documents"), value: workspace.documents.length },
                  { icon: Clock, label: t("trace.entries"), value: workspace.events.length },
                  { icon: Waypoints, label: t("trace.agents"), value: agents.length },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="rounded-lg border border-border-1 bg-panel px-3 py-2">
                      <Icon className="size-3.5 text-muted-fg-3" />
                      <p className="mt-1.5 text-lg font-semibold tabular-nums leading-none text-fg">{item.value}</p>
                      <p className="mt-1 text-2xs text-muted-fg-3">{item.label}</p>
                    </div>
                  );
                })}
              </div>
              {(graph.truncatedEvents > 0 || graph.truncatedTasks > 0) && (
                <p className="mt-3 rounded-lg border border-border-1 bg-panel px-3 py-2 text-2xs leading-relaxed text-muted-fg-3">
                  {t("trace.truncated", { events: graph.truncatedEvents, tasks: graph.truncatedTasks })}
                </p>
              )}
              <div className="mt-4 rounded-lg border border-border-1 bg-panel p-3">
                <p className="text-2xs font-medium uppercase tracking-[0.07em] text-muted-fg-3">{t("trace.howToRead")}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-fg">{t("trace.howToReadText")}</p>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
