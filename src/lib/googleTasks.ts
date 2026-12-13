import type {
  GoogleTaskItem,
  GoogleTaskList,
  KanbanTicket,
  TicketEffort,
  TicketStatus,
} from '../types';

const TASKS_BASE_URL = 'https://tasks.googleapis.com/tasks/v1';

export class TasksApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'TasksApiError';
    this.status = status;
  }
}

async function parseTasksError(res: Response): Promise<TasksApiError> {
  let message = `Google Tasks request failed (${res.status})`;
  try {
    const data = await res.json();
    const apiMsg = data?.error?.message;
    if (typeof apiMsg === 'string' && apiMsg.trim()) {
      message = apiMsg;
    }
  } catch {
    // ignore json parse failure
  }
  return new TasksApiError(message, res.status);
}

async function tasksJsonRequest<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    throw await parseTasksError(res);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

const META_REGEX = /\n?\[folio:([^\]]+)\]\s*$/;

export function encodeTicketNotesForGoogle(ticket: KanbanTicket): string {
  const cleanDesc = (ticket.description || '').trim();
  const parts = [
    `lane=${ticket.status}`,
    `effort=${ticket.effort}`,
    `folder=${ticket.folderId || 'unfiled'}`,
  ];
  if (ticket.linkedNoteId) {
    parts.push(`note=${ticket.linkedNoteId}`);
  }
  const footer = `[folio:${parts.join(';')}]`;
  return cleanDesc ? `${cleanDesc}\n\n${footer}` : footer;
}

export function decodeGoogleTaskNotes(
  rawNotes: string | undefined,
  googleStatus: 'needsAction' | 'completed'
): {
  description: string;
  status: TicketStatus;
  effort: TicketEffort;
  linkedNoteId: string;
} {
  const text = rawNotes || '';
  const match = META_REGEX.exec(text);
  let status: TicketStatus = googleStatus === 'completed' ? 'done' : 'todo';
  let effort: TicketEffort = '1d';
  let linkedNoteId = '';

  if (match) {
    const entries = match[1].split(';');
    for (const entry of entries) {
      const [key, val] = entry.split('=');
      if (key === 'lane' && googleStatus !== 'completed') {
        if (val === 'todo' || val === 'in_progress') status = val;
      } else if (
        key === 'effort' &&
        (val === '0.5d' || val === '1d' || val === '2d' || val === 'over_2d')
      ) {
        effort = val;
      } else if (key === 'note' && val && /^[a-zA-Z0-9_-]+$/.test(val)) {
        linkedNoteId = val;
      }
    }
  }

  const description = text.replace(META_REGEX, '').trim();
  return { description, status, effort, linkedNoteId };
}

function toRfc3339Due(dueDate: string): string | undefined {
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return undefined;
  return `${dueDate}T00:00:00.000Z`;
}

export function fromRfc3339Due(due: string | undefined): string {
  if (!due) return '';
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(due);
  return match ? match[1] : '';
}

export async function listGoogleTaskLists(
  accessToken: string
): Promise<GoogleTaskList[]> {
  const data = await tasksJsonRequest<{ items?: GoogleTaskList[] }>(
    `${TASKS_BASE_URL}/users/@me/lists?maxResults=50`,
    accessToken
  );
  return Array.isArray(data.items) ? data.items : [];
}

export async function createGoogleTaskList(
  accessToken: string,
  title: string
): Promise<GoogleTaskList> {
  const safeTitle = title.trim().slice(0, 120) || 'Folio Workspace';
  return tasksJsonRequest<GoogleTaskList>(
    `${TASKS_BASE_URL}/users/@me/lists`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title: safeTitle }),
    }
  );
}

export async function listGoogleTasks(
  accessToken: string,
  taskListId: string
): Promise<GoogleTaskItem[]> {
  const params = new URLSearchParams({
    showCompleted: 'true',
    showHidden: 'true',
    maxResults: '100',
  });
  const data = await tasksJsonRequest<{ items?: GoogleTaskItem[] }>(
    `${TASKS_BASE_URL}/lists/${encodeURIComponent(taskListId)}/tasks?${params.toString()}`,
    accessToken
  );
  return Array.isArray(data.items) ? data.items : [];
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  ticket: KanbanTicket
): Promise<GoogleTaskItem> {
  const payload: Record<string, unknown> = {
    title: ticket.title.trim().slice(0, 1024) || 'Untitled Ticket',
    notes: encodeTicketNotesForGoogle(ticket),
    status: ticket.status === 'done' ? 'completed' : 'needsAction',
  };
  const due = toRfc3339Due(ticket.dueDate);
  if (due) {
    payload.due = due;
  }

  return tasksJsonRequest<GoogleTaskItem>(
    `${TASKS_BASE_URL}/lists/${encodeURIComponent(taskListId)}/tasks`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
}

export async function patchGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string,
  ticket: KanbanTicket
): Promise<GoogleTaskItem> {
  const payload: Record<string, unknown> = {
    id: taskId,
    title: ticket.title.trim().slice(0, 1024) || 'Untitled Ticket',
    notes: encodeTicketNotesForGoogle(ticket),
    status: ticket.status === 'done' ? 'completed' : 'needsAction',
  };
  if (ticket.status !== 'done') {
    payload.completed = null;
  }
  const due = toRfc3339Due(ticket.dueDate);
  if (due) {
    payload.due = due;
  }

  return tasksJsonRequest<GoogleTaskItem>(
    `${TASKS_BASE_URL}/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  await tasksJsonRequest<void>(
    `${TASKS_BASE_URL}/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    {
      method: 'DELETE',
    }
  );
}
