import {
  BLUEPRINT_LIMITS,
  type DriveBackupFileMeta,
  type Folder,
  type FolderObjective,
  type FolioDriveArchivePayload,
  type KanbanTicket,
  type Note,
  type NoteRevision,
} from '../types';
import {
  createSafeId,
  sanitizeFolderName,
  sanitizeNoteContent,
  sanitizeNoteTitle,
  sanitizeOptionalId,
  sanitizeTags,
} from './firebase';
import { getDocumentStats } from './markdown';

export const FOLIO_DRIVE_FOLDER_NAME = 'Folio Archive Backups';
export const FOLIO_DRIVE_MASTER_FILENAME = 'folio-complete-archive.json';

const DRIVE_FILES_ENDPOINT = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_ENDPOINT = 'https://www.googleapis.com/upload/drive/v3/files';

export class DriveApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

function escapeDriveQueryString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function parseDriveError(res: Response): Promise<DriveApiError> {
  let message = `Google Drive request failed (${res.status})`;
  try {
    const data = await res.json();
    const apiMsg = data?.error?.message;
    if (typeof apiMsg === 'string' && apiMsg.trim()) {
      message = apiMsg;
    }
  } catch {
    // ignore json parse failure
  }
  return new DriveApiError(message, res.status);
}

async function driveJsonRequest<T>(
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
    throw await parseDriveError(res);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export function buildArchivePayload(
  folders: Folder[],
  notes: Note[],
  revisionsByNoteId: Record<string, NoteRevision[]>,
  accountEmail: string | null,
  kanbanTickets: KanbanTicket[] = [],
  folderObjectives: FolderObjective[] = []
): FolioDriveArchivePayload {
  let revisionCount = 0;
  const normalizedRevisions: Record<string, NoteRevision[]> = {};

  for (const [noteId, list] of Object.entries(revisionsByNoteId)) {
    if (!Array.isArray(list) || list.length === 0) continue;
    const sorted = [...list].sort((a, b) => b.createdAt - a.createdAt);
    normalizedRevisions[noteId] = sorted;
    revisionCount += sorted.length;
  }

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    accountEmail,
    folders,
    notes,
    revisionsByNoteId: normalizedRevisions,
    kanbanTickets,
    folderObjectives,
    stats: {
      folderCount: folders.length,
      noteCount: notes.length,
      revisionCount,
    },
  };
}

export async function ensureFolioBackupFolder(
  accessToken: string
): Promise<{ id: string; webViewLink?: string }> {
  const escapedName = escapeDriveQueryString(FOLIO_DRIVE_FOLDER_NAME);
  const query = `name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    spaces: 'drive',
    fields: 'files(id, name, webViewLink)',
    pageSize: '5',
  });

  const listData = await driveJsonRequest<{
    files?: Array<{ id: string; name: string; webViewLink?: string }>;
  }>(`${DRIVE_FILES_ENDPOINT}?${params.toString()}`, accessToken);

  if (listData.files && listData.files.length > 0) {
    return {
      id: listData.files[0].id,
      webViewLink: listData.files[0].webViewLink,
    };
  }

  const created = await driveJsonRequest<{
    id: string;
    name: string;
    webViewLink?: string;
  }>(`${DRIVE_FILES_ENDPOINT}?fields=id,name,webViewLink`, accessToken, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: FOLIO_DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      description: 'Automated Folio archive and full revision history backups.',
    }),
  });

  return {
    id: created.id,
    webViewLink: created.webViewLink,
  };
}

export async function listDriveBackups(
  accessToken: string,
  folderId: string
): Promise<DriveBackupFileMeta[]> {
  const escapedFolder = escapeDriveQueryString(folderId);
  const query = `'${escapedFolder}' in parents and mimeType = 'application/json' and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    spaces: 'drive',
    orderBy: 'modifiedTime desc',
    fields: 'files(id, name, modifiedTime, size, webViewLink)',
    pageSize: '30',
  });

  const data = await driveJsonRequest<{ files?: DriveBackupFileMeta[] }>(
    `${DRIVE_FILES_ENDPOINT}?${params.toString()}`,
    accessToken
  );

  return Array.isArray(data.files) ? data.files : [];
}

export async function findMasterArchiveFile(
  accessToken: string,
  folderId: string
): Promise<DriveBackupFileMeta | null> {
  const escapedFolder = escapeDriveQueryString(folderId);
  const escapedName = escapeDriveQueryString(FOLIO_DRIVE_MASTER_FILENAME);
  const query = `'${escapedFolder}' in parents and name = '${escapedName}' and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    spaces: 'drive',
    fields: 'files(id, name, modifiedTime, size, webViewLink)',
    pageSize: '1',
  });

  const data = await driveJsonRequest<{ files?: DriveBackupFileMeta[] }>(
    `${DRIVE_FILES_ENDPOINT}?${params.toString()}`,
    accessToken
  );

  return data.files && data.files.length > 0 ? data.files[0] : null;
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  jsonContent: string
): { contentType: string; body: string } {
  const boundary = `folio_boundary_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 10)}`;

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonContent}\r\n` +
    `--${boundary}--`;

  return {
    contentType: `multipart/related; boundary=${boundary}`,
    body,
  };
}

export async function upsertMasterArchiveBackup(
  accessToken: string,
  folderId: string,
  payload: FolioDriveArchivePayload,
  knownMasterFileId?: string | null
): Promise<DriveBackupFileMeta> {
  const existingId =
    knownMasterFileId ||
    (await findMasterArchiveFile(accessToken, folderId))?.id ||
    null;

  const serialized = JSON.stringify(payload, null, 2);

  if (existingId) {
    const { contentType, body } = buildMultipartBody(
      {
        name: FOLIO_DRIVE_MASTER_FILENAME,
        mimeType: 'application/json',
        description: `Folio archive (${payload.stats.noteCount} folios, ${payload.stats.revisionCount} revisions)`,
      },
      serialized
    );

    return driveJsonRequest<DriveBackupFileMeta>(
      `${DRIVE_UPLOAD_ENDPOINT}/${encodeURIComponent(existingId)}?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink`,
      accessToken,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': contentType,
        },
        body,
      }
    );
  }

  const { contentType, body } = buildMultipartBody(
    {
      name: FOLIO_DRIVE_MASTER_FILENAME,
      parents: [folderId],
      mimeType: 'application/json',
      description: `Folio archive (${payload.stats.noteCount} folios, ${payload.stats.revisionCount} revisions)`,
    },
    serialized
  );

  return driveJsonRequest<DriveBackupFileMeta>(
    `${DRIVE_UPLOAD_ENDPOINT}?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': contentType,
      },
      body,
    }
  );
}

export async function createSnapshotBackupOnDrive(
  accessToken: string,
  folderId: string,
  payload: FolioDriveArchivePayload
): Promise<DriveBackupFileMeta> {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
    d.getDate()
  )}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
  const filename = `folio-history-${stamp}.json`;

  const serialized = JSON.stringify(payload, null, 2);
  const { contentType, body } = buildMultipartBody(
    {
      name: filename,
      parents: [folderId],
      mimeType: 'application/json',
      description: `Folio snapshot (${payload.stats.noteCount} folios, ${payload.stats.revisionCount} revisions)`,
    },
    serialized
  );

  return driveJsonRequest<DriveBackupFileMeta>(
    `${DRIVE_UPLOAD_ENDPOINT}?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': contentType,
      },
      body,
    }
  );
}

function sanitizeImportedId(raw: unknown, prefix: string): string {
  if (
    typeof raw === 'string' &&
    raw.length >= 1 &&
    raw.length <= BLUEPRINT_LIMITS.ID_MAX_LENGTH &&
    BLUEPRINT_LIMITS.ID_REGEX.test(raw)
  ) {
    return raw;
  }
  return createSafeId(prefix);
}

export async function downloadDriveBackup(
  accessToken: string,
  fileId: string
): Promise<FolioDriveArchivePayload> {
  const res = await fetch(
    `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    throw await parseDriveError(res);
  }

  const raw = (await res.json()) as Partial<FolioDriveArchivePayload> | null;
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.notes)) {
    throw new Error('This Google Drive file is not a valid Folio archive backup.');
  }

  const folderIdMap = new Map<string, string>();
  const sanitizedFolders: Folder[] = Array.isArray(raw.folders)
    ? raw.folders
        .filter((f): f is Folder => Boolean(f && typeof f === 'object'))
        .map((f, idx) => {
          const safeId = sanitizeImportedId(f.id, 'folder');
          if (typeof f.id === 'string') folderIdMap.set(f.id, safeId);
          return {
            id: safeId,
            ownerId: 'restored',
            name: sanitizeFolderName(String(f.name || 'Untitled Folder')),
            parentId: '',
            order:
              typeof f.order === 'number' && Number.isFinite(f.order)
                ? Math.max(
                    BLUEPRINT_LIMITS.FOLDER_ORDER_MIN,
                    Math.min(BLUEPRINT_LIMITS.FOLDER_ORDER_MAX, Math.round(f.order))
                  )
                : idx + 1,
            createdAt:
              typeof f.createdAt === 'number' && Number.isFinite(f.createdAt)
                ? f.createdAt
                : Date.now(),
            updatedAt:
              typeof f.updatedAt === 'number' && Number.isFinite(f.updatedAt)
                ? f.updatedAt
                : Date.now(),
          };
        })
    : [];

  // Re-link parentId safely after ID sanitization
  if (Array.isArray(raw.folders)) {
    raw.folders.forEach((orig, idx) => {
      if (!orig || typeof orig !== 'object' || !sanitizedFolders[idx]) return;
      const mappedParent =
        typeof orig.parentId === 'string' && orig.parentId
          ? folderIdMap.get(orig.parentId) || sanitizeOptionalId(orig.parentId)
          : '';
      sanitizedFolders[idx].parentId =
        mappedParent !== sanitizedFolders[idx].id ? mappedParent : '';
    });
  }

  const noteIdMap = new Map<string, string>();
  const sanitizedNotes: Note[] = raw.notes
    .filter((n): n is Note => Boolean(n && typeof n === 'object'))
    .map((n) => {
      const safeId = sanitizeImportedId(n.id, 'note');
      if (typeof n.id === 'string') noteIdMap.set(n.id, safeId);
      const rawFolderId = typeof n.folderId === 'string' ? n.folderId : '';
      const mappedFolderId = rawFolderId
        ? folderIdMap.get(rawFolderId) || sanitizeOptionalId(rawFolderId)
        : '';

      return {
        id: safeId,
        ownerId: 'restored',
        title: sanitizeNoteTitle(String(n.title || 'Untitled Note')),
        content: sanitizeNoteContent(String(n.content || '')),
        folderId: mappedFolderId,
        tags: sanitizeTags(Array.isArray(n.tags) ? n.tags.map(String) : []),
        isPinned: Boolean(n.isPinned),
        createdAt:
          typeof n.createdAt === 'number' && Number.isFinite(n.createdAt)
            ? n.createdAt
            : Date.now(),
        updatedAt:
          typeof n.updatedAt === 'number' && Number.isFinite(n.updatedAt)
            ? n.updatedAt
            : Date.now(),
      };
    });

  const validNoteIds = new Set(sanitizedNotes.map((n) => n.id));
  const sanitizedRevisions: Record<string, NoteRevision[]> = {};
  const rawRevs =
    raw.revisionsByNoteId && typeof raw.revisionsByNoteId === 'object'
      ? raw.revisionsByNoteId
      : {};

  for (const [origNoteId, list] of Object.entries(rawRevs)) {
    if (!Array.isArray(list)) continue;
    const mappedNoteId = noteIdMap.get(origNoteId) || sanitizeOptionalId(origNoteId);
    if (!mappedNoteId || !validNoteIds.has(mappedNoteId)) continue;

    const cleanedList: NoteRevision[] = list
      .filter((r): r is NoteRevision => Boolean(r && typeof r === 'object'))
      .map((r) => {
        const safeContent = sanitizeNoteContent(String(r.content || ''));
        return {
          id: sanitizeImportedId(r.id, 'rev'),
          ownerId: 'restored',
          noteId: mappedNoteId,
          title: sanitizeNoteTitle(String(r.title || 'Untitled Note')),
          content: safeContent,
          tags: sanitizeTags(Array.isArray(r.tags) ? r.tags.map(String) : []),
          summary:
            String(r.summary || 'Snapshot')
              .trim()
              .slice(0, BLUEPRINT_LIMITS.REVISION_SUMMARY_MAX_LENGTH) || 'Snapshot',
          wordCount:
            typeof r.wordCount === 'number' && Number.isFinite(r.wordCount)
              ? Math.max(0, Math.min(BLUEPRINT_LIMITS.NOTE_CONTENT_MAX_LENGTH, Math.round(r.wordCount)))
              : getDocumentStats(safeContent).words,
          createdAt:
            typeof r.createdAt === 'number' && Number.isFinite(r.createdAt)
              ? r.createdAt
              : Date.now(),
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);

    if (cleanedList.length > 0) {
      sanitizedRevisions[mappedNoteId] = cleanedList;
    }
  }

  const sanitizedTickets: KanbanTicket[] = Array.isArray(raw.kanbanTickets)
    ? raw.kanbanTickets
        .filter((t): t is KanbanTicket => Boolean(t && typeof t === 'object'))
        .map((t, idx) => {
          const rawFolder = typeof t.folderId === 'string' ? t.folderId : '';
          const mappedFolder = rawFolder
            ? folderIdMap.get(rawFolder) || sanitizeOptionalId(rawFolder)
            : '';
          const rawNote = typeof t.linkedNoteId === 'string' ? t.linkedNoteId : '';
          const mappedNote = rawNote
            ? noteIdMap.get(rawNote) || sanitizeOptionalId(rawNote)
            : '';
          const status =
            t.status === 'todo' || t.status === 'in_progress' || t.status === 'done'
              ? t.status
              : 'todo';
          const effort =
            t.effort === '0.5d' ||
            t.effort === '1d' ||
            t.effort === '2d' ||
            t.effort === 'over_2d'
              ? t.effort
              : '1d';
          return {
            id: sanitizeImportedId(t.id, 'tkt'),
            folderId: mappedFolder,
            title: String(t.title || 'Untitled Ticket').trim().slice(0, 200) || 'Untitled Ticket',
            description: String(t.description || '').slice(0, 4000),
            status,
            effort,
            linkedNoteId: mappedNote,
            dueDate:
              typeof t.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate)
                ? t.dueDate
                : '',
            googleTaskId: typeof t.googleTaskId === 'string' ? t.googleTaskId.slice(0, 128) : '',
            googleTaskListId:
              typeof t.googleTaskListId === 'string' ? t.googleTaskListId.slice(0, 128) : '',
            googleSyncedDirty: Boolean(t.googleSyncedDirty),
            order: typeof t.order === 'number' && Number.isFinite(t.order) ? t.order : idx,
            createdAt:
              typeof t.createdAt === 'number' && Number.isFinite(t.createdAt)
                ? t.createdAt
                : Date.now(),
            updatedAt:
              typeof t.updatedAt === 'number' && Number.isFinite(t.updatedAt)
                ? t.updatedAt
                : Date.now(),
          };
        })
    : [];

  const sanitizedObjectives: FolderObjective[] = Array.isArray(raw.folderObjectives)
    ? raw.folderObjectives
        .filter((o): o is FolderObjective => Boolean(o && typeof o === 'object'))
        .map((o) => {
          const rawFolder = typeof o.folderId === 'string' ? o.folderId : '';
          const mappedFolder = rawFolder
            ? folderIdMap.get(rawFolder) || sanitizeOptionalId(rawFolder)
            : '';
          return {
            folderId: mappedFolder,
            quarter: String(o.quarter || '').trim().slice(0, 32),
            objective: String(o.objective || '').trim().slice(0, 400),
            updatedAt:
              typeof o.updatedAt === 'number' && Number.isFinite(o.updatedAt)
                ? o.updatedAt
                : Date.now(),
          };
        })
    : [];

  return buildArchivePayload(
    sanitizedFolders,
    sanitizedNotes,
    sanitizedRevisions,
    typeof raw.accountEmail === 'string' ? raw.accountEmail : null,
    sanitizedTickets,
    sanitizedObjectives
  );
}

export async function deleteDriveBackupFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  await driveJsonRequest<void>(
    `${DRIVE_FILES_ENDPOINT}/${encodeURIComponent(fileId)}`,
    accessToken,
    {
      method: 'DELETE',
    }
  );
}
