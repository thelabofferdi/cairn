import { invoke } from "@tauri-apps/api/core";
import { demoCall } from "./demo";

export type DocumentKind = "prd" | "design" | "architecture" | "note";
export type TaskStatus = "todo" | "in_progress" | "review" | "blocked" | "done" | "declined";
export type EventKind = "session" | "progress" | "note" | "decision" | "problem";

export interface Project {
  id: string;
  name: string;
  repo_path: string;
  created_at: string;
  updated_at: string;
}

export interface TaskCounts {
  todo: number;
  in_progress: number;
  review: number;
  blocked: number;
  done: number;
  declined: number;
  completion: number;
}

export interface ProjectSummary {
  project: Project;
  tasks: TaskCounts;
  event_count: number;
  problem_count: number;
  agents: string[];
}

export interface Document {
  id: string;
  project_id: string;
  kind: DocumentKind;
  title: string;
  markdown: string;
  agent: string;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface Revision {
  id: number;
  document_id: string;
  markdown: string;
  agent: string;
  revision: number;
  created_at: string;
}

export interface Task {
  id: string;
  project_id: string;
  title: string;
  details: string;
  status: TaskStatus;
  reason: string;
  evidence: string;
  agent: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface WorkEvent {
  id: string;
  project_id: string;
  task_id: string | null;
  kind: EventKind;
  summary: string;
  details: string;
  evidence: string;
  agent: string;
  created_at: string;
}

export interface Workspace {
  summary: ProjectSummary;
  documents: Document[];
  tasks: Task[];
  events: WorkEvent[];
}

export interface SearchResults {
  documents: Document[];
  tasks: Task[];
  events: WorkEvent[];
}

export interface GitInfo {
  repo: boolean;
  branch: string | null;
  commit: string | null;
  subject: string | null;
  dirty: boolean;
  changed_files: string[];
}

export interface DoctorCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface DoctorReport {
  ok: boolean;
  version: string;
  data_dir: string;
  checks: DoctorCheck[];
}

export interface HarnessStatus {
  id: string;
  name: string;
  installed: boolean;
  binary: string | null;
  config_path: string;
  config_exists: boolean;
  enforcement: "hook" | "instructions" | string;
}

export interface AppInfo {
  version: string;
  data_dir: string;
  api_url: string | null;
  api_connected: boolean;
  binary_path: string;
  mcp_command: string;
  cwd: string;
  harnesses: HarnessStatus[];
}

export interface InstallAction {
  harness: string;
  path: string;
  status: "created" | "updated" | "unchanged" | string;
  content: string | null;
}

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauri) return invoke<T>(cmd, args);
  return demoCall<T>(cmd, args);
}

export const api = {
  listProjects: () => call<ProjectSummary[]>("list_projects"),
  workspace: (projectId: string) => call<Workspace>("workspace", { projectId }),
  startProject: (repoPath: string, name?: string) => call<ProjectSummary>("start_project", { repoPath, name: name?.trim() ? name.trim() : null }),
  writeDocument: (input: { projectId: string; kind: DocumentKind; title: string; markdown: string; documentId?: string | null; append?: boolean }) =>
    call<Document>("write_document", {
      projectId: input.projectId,
      kind: input.kind,
      title: input.title,
      markdown: input.markdown,
      documentId: input.documentId ?? null,
      append: input.append ?? false,
    }),
  revisions: (documentId: string) => call<Revision[]>("revisions", { documentId }),
  restoreRevision: (documentId: string, revision: number) => call<Document>("restore_revision", { documentId, revision }),
  createTask: (projectId: string, title: string, details: string) => call<Task>("create_task", { projectId, title, details }),
  updateTask: (id: string, status: TaskStatus, reason: string, evidence?: string) =>
    call<Task>("update_task", { id, status, reason, evidence: evidence ?? null }),
  verifyTask: (id: string, evidence: string, reason?: string) => call<Task>("verify_task", { id, evidence, reason: reason ?? null }),
  addEvent: (input: { projectId: string; taskId?: string | null; kind: EventKind; summary: string; details: string; evidence?: string }) =>
    call<WorkEvent>("add_event", {
      projectId: input.projectId,
      taskId: input.taskId ?? null,
      kind: input.kind,
      summary: input.summary,
      details: input.details,
      evidence: input.evidence ?? null,
    }),
  resume: (projectId: string) => call<string>("resume", { projectId }),
  search: (query: string, projectId?: string | null) => call<SearchResults>("search", { query, projectId: projectId ?? null }),
  gitInfo: (projectId: string) => call<GitInfo>("git_info", { projectId }),
  doctor: () => call<DoctorReport>("doctor"),
  appInfo: (projectId?: string | null) => call<AppInfo>("app_info", { projectId: projectId ?? null }),
  installHarness: (harness: string, projectId?: string | null) => call<InstallAction[]>("install_harness", { harness, projectId: projectId ?? null }),
  pickFolder: (initial?: string | null) => call<string | null>("pick_folder", { initial: initial ?? null }),
};

export const isDemo = !isTauri;
