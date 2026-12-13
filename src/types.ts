export interface Folder {
  id: string;
  ownerId: string;
  name: string;
  parentId: string;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface Note {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  folderId: string;
  tags: string[];
  isPinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface UserWorkspace {
  uid: string;
  displayName: string;
  seededDemo: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface NoteRevision {
  id: string;
  ownerId: string;
  noteId: string;
  title: string;
  content: string;
  tags: string[];
  summary: string;
  wordCount: number;
  createdAt: number;
}

export type ViewMode = 'edit' | 'split' | 'preview' | 'kanban';

export type QuickFilter = 'all' | 'pinned' | 'unfiled';

export type SyncStatus = 'local' | 'saved' | 'saving' | 'unsaved' | 'error';

export type ThemeMode = 'light' | 'dark';

export type TicketStatus = 'todo' | 'in_progress' | 'done';

export type TicketEffort = '0.5d' | '1d' | '2d' | 'over_2d';

export interface KanbanTicket {
  id: string;
  folderId: string;
  title: string;
  description: string;
  status: TicketStatus;
  effort: TicketEffort;
  linkedNoteId: string;
  dueDate: string;
  googleTaskId: string;
  googleTaskListId: string;
  googleSyncedDirty: boolean;
  order: number;
  createdAt: number;
  updatedAt: number;
}

export interface FolderObjective {
  folderId: string;
  quarter: string;
  objective: string;
  updatedAt: number;
}

export interface GoogleTaskList {
  id: string;
  title: string;
  updated?: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string;
  completed?: string;
  updated?: string;
  position?: string;
}

export type DriveBackupStatus =
  | 'disconnected'
  | 'needs_reconnect'
  | 'ready'
  | 'backing_up'
  | 'backed_up'
  | 'error';

export interface DriveBackupFileMeta {
  id: string;
  name: string;
  modifiedTime: string;
  size?: string;
  webViewLink?: string;
}

export interface FolioDriveArchivePayload {
  schemaVersion: 1;
  exportedAt: string;
  accountEmail: string | null;
  folders: Folder[];
  notes: Note[];
  revisionsByNoteId: Record<string, NoteRevision[]>;
  kanbanTickets?: KanbanTicket[];
  folderObjectives?: FolderObjective[];
  stats: {
    folderCount: number;
    noteCount: number;
    revisionCount: number;
  };
}

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  OPTIONAL_ID_REGEX: /^$|^[a-zA-Z0-9_-]+$/,
  ID_MAX_LENGTH: 128,
  DISPLAY_NAME_MAX_LENGTH: 120,
  FOLDER_NAME_MIN_LENGTH: 1,
  FOLDER_NAME_MAX_LENGTH: 100,
  FOLDER_ORDER_MIN: 0,
  FOLDER_ORDER_MAX: 100000,
  NOTE_TITLE_MIN_LENGTH: 1,
  NOTE_TITLE_MAX_LENGTH: 200,
  NOTE_CONTENT_MAX_LENGTH: 200000,
  NOTE_TAGS_MAX_COUNT: 10,
  TAG_MIN_LENGTH: 1,
  TAG_MAX_LENGTH: 32,
  REVISION_SUMMARY_MAX_LENGTH: 100,
} as const;
