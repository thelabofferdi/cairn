import {
  ArrowUpRight,
  Boxes,
  Circle,
  CircleCheck,
  CircleDot,
  CircleX,
  Eye,
  FileText,
  Gavel,
  OctagonAlert,
  Palette,
  Play,
  StickyNote,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { DocumentKind, EventKind, TaskStatus } from "./bridge";
import type { MessageKey } from "./i18n";
import { cn } from "./utils";

export const documentMeta: Record<DocumentKind, { labelKey: MessageKey; descriptionKey: MessageKey; icon: LucideIcon; tone: string; soft: string }> = {
  prd: { labelKey: "doc.prd", descriptionKey: "doc.prd.desc", icon: FileText, tone: "text-primary-ink", soft: "bg-primary-soft" },
  design: { labelKey: "doc.design", descriptionKey: "doc.design.desc", icon: Palette, tone: "text-purple", soft: "bg-purple-soft" },
  architecture: { labelKey: "doc.architecture", descriptionKey: "doc.architecture.desc", icon: Boxes, tone: "text-info", soft: "bg-info-soft" },
  note: { labelKey: "doc.note", descriptionKey: "doc.note.desc", icon: StickyNote, tone: "text-warning-fg", soft: "bg-warning-subtle" },
};

export const taskStatusMeta: Record<TaskStatus, { labelKey: MessageKey; icon: LucideIcon; tone: string; soft: string; dot: string }> = {
  todo: { labelKey: "status.todo", icon: Circle, tone: "text-muted-fg", soft: "bg-secondary", dot: "bg-muted-fg-3" },
  in_progress: { labelKey: "status.in_progress", icon: CircleDot, tone: "text-primary-ink", soft: "bg-primary-soft", dot: "bg-primary" },
  review: { labelKey: "status.review", icon: Eye, tone: "text-info", soft: "bg-info-soft", dot: "bg-info" },
  blocked: { labelKey: "status.blocked", icon: OctagonAlert, tone: "text-attention", soft: "bg-attention-soft", dot: "bg-attention" },
  done: { labelKey: "status.done", icon: CircleCheck, tone: "text-success", soft: "bg-success-soft", dot: "bg-success" },
  declined: { labelKey: "status.declined", icon: CircleX, tone: "text-destructive", soft: "bg-destructive-soft", dot: "bg-destructive" },
};

export const eventKindMeta: Record<EventKind, { labelKey: MessageKey; icon: LucideIcon; tone: string; soft: string; dot: string }> = {
  session: { labelKey: "event.session", icon: Play, tone: "text-muted-fg", soft: "bg-secondary", dot: "bg-muted-fg-3" },
  progress: { labelKey: "event.progress", icon: ArrowUpRight, tone: "text-success", soft: "bg-success-soft", dot: "bg-success" },
  note: { labelKey: "event.note", icon: StickyNote, tone: "text-info", soft: "bg-info-soft", dot: "bg-info" },
  decision: { labelKey: "event.decision", icon: Gavel, tone: "text-purple", soft: "bg-purple-soft", dot: "bg-purple" },
  problem: { labelKey: "event.problem", icon: TriangleAlert, tone: "text-attention", soft: "bg-attention-soft", dot: "bg-attention" },
};

export const TASK_STATUSES: TaskStatus[] = ["todo", "in_progress", "review", "blocked", "done", "declined"];
export const EVENT_KINDS: EventKind[] = ["progress", "note", "decision", "problem", "session"];
export const DOCUMENT_KINDS: DocumentKind[] = ["prd", "design", "architecture", "note"];

export function KindIcon({ kind, className }: { kind: DocumentKind; className?: string }) {
  const meta = documentMeta[kind];
  const Icon = meta.icon;
  return (
    <span className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-md", meta.soft, meta.tone, className)}>
      <Icon className="size-4" />
    </span>
  );
}

export function StatusIcon({ status, className }: { status: TaskStatus; className?: string }) {
  const Icon = taskStatusMeta[status].icon;
  return <Icon className={cn("size-4 shrink-0", taskStatusMeta[status].tone, className)} />;
}

export function EventIcon({ kind, className }: { kind: EventKind; className?: string }) {
  const meta = eventKindMeta[kind];
  const Icon = meta.icon;
  return (
    <span className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-full", meta.soft, meta.tone, className)}>
      <Icon className="size-3.5" />
    </span>
  );
}

export function AgentBadge({ agent, className }: { agent: string; className?: string }) {
  const palette = ["bg-primary-soft text-primary-ink", "bg-purple-soft text-purple", "bg-success-soft text-success", "bg-attention-soft text-attention", "bg-info-soft text-info"];
  let hash = 0;
  for (let i = 0; i < agent.length; i += 1) hash = (hash * 31 + agent.charCodeAt(i)) >>> 0;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-px text-2xs font-medium leading-5", palette[hash % palette.length], className)}>
      <span className="size-1.5 rounded-full bg-current opacity-70" />
      {agent}
    </span>
  );
}
