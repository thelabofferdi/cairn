import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { FilePlus2, Sparkles } from 'lucide-react';
import {
  auth,
  clearDriveAccessToken,
  connectGoogleDriveAccount,
  createSafeId,
  db,
  getDriveAccessToken,
  handleFirestoreError,
  OperationType,
  sanitizeFolderName,
  sanitizeNoteContent,
  sanitizeNoteTitle,
  sanitizeOptionalId,
  sanitizeTags,
  signInWithGoogle,
  signOutUser,
  testConnection,
  toMillis,
} from './lib/firebase';
import {
  buildArchivePayload,
  createSnapshotBackupOnDrive,
  deleteDriveBackupFile,
  downloadDriveBackup,
  DriveApiError,
  ensureFolioBackupFolder,
  listDriveBackups,
  upsertMasterArchiveBackup,
} from './lib/googleDrive';
import { createStarterFolders, createStarterNotes } from './data/starterDocs';
import { exportNoteAsHtml, exportNoteAsMarkdown } from './lib/export';
import {
  clearWorkspaceAccessToken,
  connectGoogleWorkspaceAccount,
  getWorkspaceAccessToken,
} from './lib/firebase';
import {
  createGoogleTask,
  createGoogleTaskList,
  decodeGoogleTaskNotes,
  deleteGoogleTask,
  fromRfc3339Due,
  listGoogleTaskLists,
  listGoogleTasks,
  patchGoogleTask,
  TasksApiError,
} from './lib/googleTasks';
import type {
  DriveBackupFileMeta,
  DriveBackupStatus,
  Folder,
  FolderObjective,
  FolioDriveArchivePayload,
  GoogleTaskList,
  KanbanTicket,
  Note,
  NoteRevision,
  QuickFilter,
  SyncStatus,
  ThemeMode,
  TicketEffort,
  TicketStatus,
  ViewMode,
} from './types';
import { Sidebar } from './components/Sidebar';
import { TopToolbar } from './components/TopToolbar';
import { EditorPane } from './components/EditorPane';
import { PreviewPane } from './components/PreviewPane';
import { TocGeneratorModal, type TocPlacement } from './components/TocGeneratorModal';
import { HistoryDrawer } from './components/HistoryDrawer';
import { DriveBackupModal } from './components/DriveBackupModal';
import { FolderKanbanView } from './components/FolderKanbanView';
import { formatFolioCode, getDocumentStats, toggleTaskAtLine, type HeadingItem } from './lib/markdown';
import { BLUEPRINT_LIMITS } from './types';

const LOCAL_FOLDERS_KEY = 'folio-local-folders-v1';
const LOCAL_NOTES_KEY = 'folio-local-notes-v1';
const LOCAL_ACTIVE_ID_KEY = 'folio-local-active-note-v1';
const LOCAL_REVISIONS_KEY = 'folio-local-revisions-v1';
const LOCAL_KANBAN_TICKETS_KEY = 'folio-kanban-tickets-v1';
const LOCAL_FOLDER_OBJECTIVES_KEY = 'folio-folder-objectives-v1';
const FOLDER_TASKLIST_MAP_KEY = 'folio-folder-tasklist-map-v1';
const THEME_KEY = 'folio-theme';
const DRIVE_AUTOBACKUP_PREF_KEY = 'folio-drive-autobackup-v1';
const DRIVE_LAST_BACKUP_AT_KEY = 'folio-drive-last-backup-v1';
const AUTO_SNAPSHOT_INTERVAL_MS = 45000;
const MAX_LOCAL_REVISIONS_PER_NOTE = 30;

function loadLocalKanbanTickets(): KanbanTicket[] {
  try {
    const raw = localStorage.getItem(LOCAL_KANBAN_TICKETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  const now = Date.now();
  return [
    {
      id: 'tkt-starter-1',
      folderId: 'folder-handbook',
      title: 'Rédiger le guide des liens [[Wiki-Links]]',
      description: 'Documenter la navigation inter-folios et la création rapide.',
      status: 'done',
      effort: '0.5d',
      linkedNoteId: 'note-welcome',
      dueDate: '',
      googleTaskId: '',
      googleTaskListId: '',
      googleSyncedDirty: false,
      order: 1,
      createdAt: now - 86400000 * 2,
      updatedAt: now - 3600000 * 4,
    },
    {
      id: 'tkt-starter-2',
      folderId: 'folder-handbook',
      title: 'Valider la synchronisation automatique Google Drive',
      description: 'Tester la sauvegarde de tout l’historique et une restauration test.',
      status: 'in_progress',
      effort: '1d',
      linkedNoteId: '',
      dueDate: '',
      googleTaskId: '',
      googleTaskListId: '',
      googleSyncedDirty: false,
      order: 2,
      createdAt: now - 86400000,
      updatedAt: now - 3600000 * 2,
    },
    {
      id: 'tkt-starter-3',
      folderId: 'folder-handbook',
      title: 'Refondre toute l’architecture de recherche & export PDF/HTML',
      description: 'Ticket volontairement trop gros à découper en sous-tickets ≤ 2j.',
      status: 'todo',
      effort: 'over_2d',
      linkedNoteId: '',
      dueDate: '',
      googleTaskId: '',
      googleTaskListId: '',
      googleSyncedDirty: false,
      order: 3,
      createdAt: now - 3600000 * 10,
      updatedAt: now - 3600000 * 10,
    },
  ];
}

function loadLocalFolderObjectives(): FolderObjective[] {
  try {
    const raw = localStorage.getItem(LOCAL_FOLDER_OBJECTIVES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  const now = Date.now();
  const q = `Q${Math.floor(new Date().getMonth() / 3) + 1} ${new Date().getFullYear()}`;
  return [
    {
      folderId: 'folder-handbook',
      quarter: q,
      objective: 'Livrer un espace d’écriture & Kanban fluide en flux continu avec sauvegarde Drive et Google Tasks.',
      updatedAt: now,
    },
  ];
}

function loadFolderTaskListMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(FOLDER_TASKLIST_MAP_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

function loadLocalFolders(): Folder[] {
  try {
    const raw = localStorage.getItem(LOCAL_FOLDERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return createStarterFolders('local');
}

function loadLocalNotes(): Note[] {
  try {
    const raw = localStorage.getItem(LOCAL_NOTES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return createStarterNotes('local');
}

function loadLocalRevisions(): Record<string, NoteRevision[]> {
  try {
    const raw = localStorage.getItem(LOCAL_REVISIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  const now = Date.now();
  return {
    'note-welcome': [
      {
        id: 'rev-welcome-2',
        ownerId: 'local',
        noteId: 'note-welcome',
        title: 'The Folio Method',
        content: `Every serious note deserves the clarity of a printed broadsheet. **Folio** rejects endless nested cards in favor of a calm four-part document architecture: **Index**, **Body**, **Marginalia**, and **Connections**.\n\n> Good writing separates the main argument from supporting commentary.\n\n## Core Architecture\n\n- **Index** — Numbered archival folders and accession codes.\n- **Body** — Monospace drafting paired with editorial serif reading.\n- **Marginalia** — Blockquotes lifted into a dedicated right-hand margin rail.`,
        tags: ['essay', 'workflow', 'markdown'],
        summary: 'Refined broadsheet spec',
        wordCount: 73,
        createdAt: now - 3600000 * 6,
      },
      {
        id: 'rev-welcome-1',
        ownerId: 'local',
        noteId: 'note-welcome',
        title: 'The Folio Method',
        content: `**Folio** is a distraction-free workspace for structured notes and technical specifications.\n\n## Initial Principles\n\n- Organize documents in numbered archival folders\n- Connect ideas with [[Wiki-Links]]\n- Preview prose in broadsheet typography`,
        tags: ['essay'],
        summary: 'Initial draft',
        wordCount: 33,
        createdAt: now - 86400000 * 2,
      },
    ],
  };
}

export default function App() {
  // Auth & cloud readiness
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [seededDemo, setSeededDemo] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [authError, setAuthError] = useState<string | null>(null);

  // Workspace data
  const [folders, setFolders] = useState<Folder[]>(() => loadLocalFolders());
  const [notes, setNotes] = useState<Note[]>(() => loadLocalNotes());
  const [activeNoteId, setActiveNoteId] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_ACTIVE_ID_KEY);
      if (saved) return saved;
    } catch {
      // ignore
    }
    return 'note-welcome';
  });

  // UI state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [splitRatio, setSplitRatio] = useState(50);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [tocModalOpen, setTocModalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [localRevisions, setLocalRevisions] = useState<Record<string, NoteRevision[]>>(() =>
    loadLocalRevisions()
  );
  const [cloudRevisions, setCloudRevisions] = useState<NoteRevision[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  );

  // Google Drive Backup state (token stays strictly in memory in firebase.ts)
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [driveAutoBackupEnabled, setDriveAutoBackupEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DRIVE_AUTOBACKUP_PREF_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [hasDriveToken, setHasDriveToken] = useState<boolean>(() =>
    Boolean(getDriveAccessToken())
  );
  const [driveStatus, setDriveStatus] = useState<DriveBackupStatus>('disconnected');
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveFolderId, setDriveFolderId] = useState<string | null>(null);
  const [driveFolderUrl, setDriveFolderUrl] = useState<string | null>(null);
  const [driveMasterFileId, setDriveMasterFileId] = useState<string | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveBackupFileMeta[]>([]);
  const [driveFilesLoading, setDriveFilesLoading] = useState(false);
  const [lastDriveBackupAt, setLastDriveBackupAt] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(DRIVE_LAST_BACKUP_AT_KEY);
      const parsed = raw ? Number(raw) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  });
  const [driveBackupBump, setDriveBackupBump] = useState(0);
  const [knownRevisionCount, setKnownRevisionCount] = useState<number | null>(null);

  // Folder Kanban & Google Tasks state
  const [activeKanbanFolderId, setActiveKanbanFolderId] = useState<string>('folder-handbook');
  const [kanbanTickets, setKanbanTickets] = useState<KanbanTicket[]>(() =>
    loadLocalKanbanTickets()
  );
  const [folderObjectives, setFolderObjectives] = useState<FolderObjective[]>(() =>
    loadLocalFolderObjectives()
  );
  const [folderTaskListMap, setFolderTaskListMap] = useState<Record<string, string>>(() =>
    loadFolderTaskListMap()
  );
  const [googleTaskLists, setGoogleTaskLists] = useState<GoogleTaskList[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksError, setTasksError] = useState<string | null>(null);

  // Refs for keyboard shortcuts, debounced saves, snapshots, and scroll sync
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const localSnapshotTimerRef = useRef<number | null>(null);
  const driveAutoBackupTimerRef = useRef<number | null>(null);
  const driveBackupInFlightRef = useRef<boolean>(false);
  const pendingNoteEditsRef = useRef<Map<string, Note>>(new Map());
  const lastSnapshotMetaRef = useRef<
    Map<string, { title: string; content: string; timestamp: number }>
  >(new Map());
  const scrollSyncSourceRef = useRef<'editor' | 'preview' | null>(null);
  const scrollSyncTimeoutRef = useRef<number | null>(null);

  // Persist theme class
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Persist local workspace when signed out
  useEffect(() => {
    if (!authReady || user) return;
    try {
      localStorage.setItem(LOCAL_FOLDERS_KEY, JSON.stringify(folders));
      localStorage.setItem(LOCAL_NOTES_KEY, JSON.stringify(notes));
      localStorage.setItem(LOCAL_REVISIONS_KEY, JSON.stringify(localRevisions));
      if (activeNoteId) {
        localStorage.setItem(LOCAL_ACTIVE_ID_KEY, activeNoteId);
      }
    } catch {
      // ignore
    }
  }, [authReady, user, folders, notes, localRevisions, activeNoteId]);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      setAuthError(null);

      if (firebaseUser) {
        const activeToken = getDriveAccessToken();
        setHasDriveToken(Boolean(activeToken));
        if (activeToken) {
          setDriveStatus('ready');
        } else {
          setDriveStatus((prev) =>
            prev === 'backing_up' ? 'ready' : driveAutoBackupEnabled ? 'needs_reconnect' : 'disconnected'
          );
        }

        setSyncStatus('saving');
        await testConnection();
        try {
          const userDocRef = doc(db, 'users', firebaseUser.uid);
          const snap = await getDoc(userDocRef);
          if (!snap.exists()) {
            const displayName = (
              firebaseUser.displayName ||
              firebaseUser.email ||
              'Workspace User'
            ).slice(0, 120);
            await setDoc(userDocRef, {
              uid: firebaseUser.uid,
              displayName,
              seededDemo: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            setSeededDemo(false);
          } else {
            const data = snap.data();
            setSeededDemo(Boolean(data?.seededDemo));
          }
          setSyncStatus('saved');
        } catch (err) {
          setSyncStatus('error');
          handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
        }
      } else {
        clearDriveAccessToken();
        setHasDriveToken(false);
        setDriveStatus('disconnected');
        setDriveFolderId(null);
        setDriveFolderUrl(null);
        setDriveMasterFileId(null);
        setDriveFiles([]);
        setDriveError(null);
        setGoogleTaskLists([]);
        setTasksError(null);
        setKnownRevisionCount(null);

        setSyncStatus('local');
        const localFolders = loadLocalFolders();
        const localNotes = loadLocalNotes();
        setFolders(localFolders);
        setNotes(localNotes);
        setActiveNoteId((prev) =>
          localNotes.some((n) => n.id === prev) ? prev : localNotes[0]?.id ?? null
        );
      }
    });
    return unsubscribe;
  }, [driveAutoBackupEnabled]);

  // Firestore real-time listeners when authenticated
  useEffect(() => {
    if (!authReady || !user?.uid) return;
    const uid = user.uid;

    const foldersPath = `users/${uid}/folders`;
    const foldersQuery = query(
      collection(db, foldersPath),
      where('ownerId', '==', uid),
      limit(100)
    );

    const notesPath = `users/${uid}/notes`;
    const notesQuery = query(
      collection(db, notesPath),
      where('ownerId', '==', uid),
      limit(200)
    );

    const unsubFolders = onSnapshot(
      foldersQuery,
      (snapshot) => {
        const nextFolders: Folder[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            name: String(data.name || 'Untitled Folder'),
            parentId: String(data.parentId || ''),
            order: typeof data.order === 'number' ? data.order : 0,
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt),
          };
        });
        setFolders(nextFolders);
      },
      (error) => {
        setSyncStatus('error');
        handleFirestoreError(error, OperationType.LIST, foldersPath);
      }
    );

    const unsubNotes = onSnapshot(
      notesQuery,
      (snapshot) => {
        const nextNotes: Note[] = snapshot.docs.map((d) => {
          const data = d.data();
          const pending = pendingNoteEditsRef.current.get(d.id);
          if (pending) return pending;
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            title: String(data.title || 'Untitled Note'),
            content: String(data.content || ''),
            folderId: String(data.folderId || ''),
            tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
            isPinned: Boolean(data.isPinned),
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt),
          };
        });
        setNotes(nextNotes);
        setActiveNoteId((prev) => {
          if (prev && nextNotes.some((n) => n.id === prev)) return prev;
          return nextNotes[0]?.id ?? null;
        });
      },
      (error) => {
        setSyncStatus('error');
        handleFirestoreError(error, OperationType.LIST, notesPath);
      }
    );

    return () => {
      unsubFolders();
      unsubNotes();
    };
  }, [authReady, user?.uid]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setFocusMode(false);
        setSidebarOpen(true);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        if (focusMode) {
          setFocusMode(false);
          setSidebarOpen(true);
        } else {
          setSidebarOpen((v) => !v);
        }
      } else if (e.key === 'Escape' && focusMode) {
        setFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusMode]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? null,
    [notes, activeNoteId]
  );

  const folderMap = useMemo(() => {
    const map = new Map<string, Folder>();
    folders.forEach((f) => map.set(f.id, f));
    return map;
  }, [folders]);

  const getFolderPath = useCallback(
    (folderId: string): string => {
      if (!folderId) return '';
      const parts: string[] = [];
      let current = folderMap.get(folderId);
      let guard = 0;
      while (current && guard < 10) {
        parts.unshift(current.name);
        current = current.parentId ? folderMap.get(current.parentId) : undefined;
        guard++;
      }
      return parts.join(' / ');
    },
    [folderMap]
  );

  const createRevisionSnapshot = useCallback(
    async (noteToSnapshot: Note, summary: string, force = false) => {
      const safeTitle = sanitizeNoteTitle(noteToSnapshot.title);
      const safeContent = sanitizeNoteContent(noteToSnapshot.content);
      const safeTags = sanitizeTags(noteToSnapshot.tags);
      const safeSummary =
        summary.trim().slice(0, BLUEPRINT_LIMITS.REVISION_SUMMARY_MAX_LENGTH) ||
        'Snapshot';
      const now = Date.now();

      if (!force) {
        const last = lastSnapshotMetaRef.current.get(noteToSnapshot.id);
        if (last) {
          const unchanged =
            last.title === safeTitle && last.content === safeContent;
          const tooRecent = now - last.timestamp < AUTO_SNAPSHOT_INTERVAL_MS;
          if (unchanged || tooRecent) return;
        } else {
          // Prime baseline on first edit without spamming an identical initial revision
          lastSnapshotMetaRef.current.set(noteToSnapshot.id, {
            title: safeTitle,
            content: safeContent,
            timestamp: now,
          });
          return;
        }
      }

      const revId = createSafeId('rev');
      const wordCount = Math.min(
        getDocumentStats(safeContent).words,
        BLUEPRINT_LIMITS.NOTE_CONTENT_MAX_LENGTH
      );

      const newRev: NoteRevision = {
        id: revId,
        ownerId: user?.uid || 'local',
        noteId: noteToSnapshot.id,
        title: safeTitle,
        content: safeContent,
        tags: safeTags,
        summary: safeSummary,
        wordCount,
        createdAt: now,
      };

      lastSnapshotMetaRef.current.set(noteToSnapshot.id, {
        title: safeTitle,
        content: safeContent,
        timestamp: now,
      });

      if (user?.uid) {
        const uid = user.uid;
        const revPath = `users/${uid}/notes/${noteToSnapshot.id}/revisions/${revId}`;
        try {
          await setDoc(
            doc(db, 'users', uid, 'notes', noteToSnapshot.id, 'revisions', revId),
            {
              ownerId: uid,
              noteId: noteToSnapshot.id,
              title: safeTitle,
              content: safeContent,
              tags: safeTags,
              summary: safeSummary,
              wordCount,
              createdAt: serverTimestamp(),
            }
          );
          if (activeNoteId === noteToSnapshot.id) {
            setCloudRevisions((prev) => [newRev, ...prev].slice(0, 50));
          }
          setDriveBackupBump((v) => v + 1);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, revPath);
        }
      } else {
        setLocalRevisions((prev) => {
          const existing = prev[noteToSnapshot.id] || [];
          return {
            ...prev,
            [noteToSnapshot.id]: [newRev, ...existing].slice(
              0,
              MAX_LOCAL_REVISIONS_PER_NOTE
            ),
          };
        });
        setDriveBackupBump((v) => v + 1);
      }
    },
    [user?.uid, activeNoteId]
  );

  // Load revisions from Firestore when History drawer opens
  useEffect(() => {
    if (!historyOpen || !activeNote?.id || !user?.uid) return;
    const uid = user.uid;
    const noteId = activeNote.id;
    const path = `users/${uid}/notes/${noteId}/revisions`;

    let cancelled = false;
    setHistoryLoading(true);

    const revQuery = query(
      collection(db, path),
      where('ownerId', '==', uid),
      where('noteId', '==', noteId),
      limit(50)
    );

    getDocs(revQuery)
      .then((snapshot) => {
        if (cancelled) return;
        const loaded: NoteRevision[] = snapshot.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId || uid),
              noteId: String(data.noteId || noteId),
              title: String(data.title || 'Untitled Note'),
              content: String(data.content || ''),
              tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
              summary: String(data.summary || 'Snapshot'),
              wordCount:
                typeof data.wordCount === 'number' ? data.wordCount : 0,
              createdAt: toMillis(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAt - a.createdAt);
        setCloudRevisions(loaded);
        setHistoryLoading(false);
      })
      .catch((error) => {
        if (!cancelled) {
          setHistoryLoading(false);
          handleFirestoreError(error, OperationType.LIST, path);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [historyOpen, activeNote?.id, user?.uid]);

  const flushNoteToFirestore = useCallback(
    async (noteToSave: Note) => {
      if (!user?.uid) return;
      const uid = user.uid;
      const path = `users/${uid}/notes/${noteToSave.id}`;
      setSyncStatus('saving');
      try {
        await updateDoc(doc(db, 'users', uid, 'notes', noteToSave.id), {
          title: sanitizeNoteTitle(noteToSave.title),
          content: sanitizeNoteContent(noteToSave.content),
          folderId: sanitizeOptionalId(noteToSave.folderId),
          tags: sanitizeTags(noteToSave.tags),
          isPinned: Boolean(noteToSave.isPinned),
          updatedAt: serverTimestamp(),
        });
        pendingNoteEditsRef.current.delete(noteToSave.id);
        setSyncStatus('saved');
        await createRevisionSnapshot(noteToSave, 'Auto-snapshot', false);
      } catch (err) {
        setSyncStatus('error');
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user?.uid, createRevisionSnapshot]
  );

  const scheduleDebouncedNoteSave = useCallback(
    (updatedNote: Note) => {
      if (!user?.uid) {
        setSyncStatus('local');
        if (localSnapshotTimerRef.current) {
          window.clearTimeout(localSnapshotTimerRef.current);
        }
        localSnapshotTimerRef.current = window.setTimeout(() => {
          void createRevisionSnapshot(updatedNote, 'Auto-snapshot', false);
        }, 4000);
        return;
      }
      pendingNoteEditsRef.current.set(updatedNote.id, updatedNote);
      setSyncStatus('unsaved');

      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        const queued = pendingNoteEditsRef.current.get(updatedNote.id);
        if (queued) {
          void flushNoteToFirestore(queued);
        }
      }, 1200);
    },
    [user?.uid, flushNoteToFirestore, createRevisionSnapshot]
  );

  const updateActiveNote = useCallback(
    (patch: Partial<Note>, immediateCloudSave = false) => {
      if (!activeNote) return;

      // Seed baseline before the first edit if not yet recorded
      if (!lastSnapshotMetaRef.current.has(activeNote.id)) {
        lastSnapshotMetaRef.current.set(activeNote.id, {
          title: sanitizeNoteTitle(activeNote.title),
          content: sanitizeNoteContent(activeNote.content),
          timestamp: Date.now() - AUTO_SNAPSHOT_INTERVAL_MS,
        });
      }

      const nextNote: Note = {
        ...activeNote,
        ...patch,
        updatedAt: Date.now(),
      };
      setNotes((prev) => prev.map((n) => (n.id === activeNote.id ? nextNote : n)));

      if (user?.uid) {
        if (immediateCloudSave) {
          if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
          pendingNoteEditsRef.current.set(nextNote.id, nextNote);
          void flushNoteToFirestore(nextNote);
        } else {
          scheduleDebouncedNoteSave(nextNote);
        }
      } else {
        scheduleDebouncedNoteSave(nextNote);
      }
    },
    [activeNote, user?.uid, flushNoteToFirestore, scheduleDebouncedNoteSave]
  );

  const handleSelectNote = useCallback(
    (noteId: string) => {
      if (activeNote) {
        if (pendingNoteEditsRef.current.has(activeNote.id)) {
          if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
          const pending = pendingNoteEditsRef.current.get(activeNote.id);
          if (pending) void flushNoteToFirestore(pending);
        } else if (!user?.uid) {
          void createRevisionSnapshot(activeNote, 'Auto-snapshot', false);
        }
      }
      setActiveNoteId(noteId);
    },
    [activeNote, user?.uid, flushNoteToFirestore, createRevisionSnapshot]
  );

  const handleCreateNote = useCallback(
    async (folderId = '', initialTitle = '') => {
      const id = createSafeId('note');
      const now = Date.now();
      const title = sanitizeNoteTitle(initialTitle || 'Untitled Note');
      const safeFolderId = sanitizeOptionalId(folderId);
      const ownerId = user?.uid || 'local';

      const newNote: Note = {
        id,
        ownerId,
        title,
        content: '',
        folderId: safeFolderId,
        tags: selectedTag ? sanitizeTags([selectedTag]) : [],
        isPinned: quickFilter === 'pinned',
        createdAt: now,
        updatedAt: now,
      };

      setNotes((prev) => [newNote, ...prev]);
      setActiveNoteId(id);
      if (viewMode === 'preview') setViewMode('split');

      if (user?.uid) {
        const path = `users/${user.uid}/notes/${id}`;
        setSyncStatus('saving');
        try {
          await setDoc(doc(db, 'users', user.uid, 'notes', id), {
            ownerId: user.uid,
            title: newNote.title,
            content: newNote.content,
            folderId: newNote.folderId,
            tags: newNote.tags,
            isPinned: newNote.isPinned,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setSyncStatus('saved');
        } catch (err) {
          setSyncStatus('error');
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }

      requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    },
    [user?.uid, selectedTag, quickFilter, viewMode]
  );

  const handleDeleteNote = useCallback(async () => {
    if (!activeNote) return;
    const targetId = activeNote.id;
    pendingNoteEditsRef.current.delete(targetId);

    const remaining = notes.filter((n) => n.id !== targetId);
    setNotes(remaining);
    setActiveNoteId(remaining[0]?.id ?? null);

    if (user?.uid) {
      const path = `users/${user.uid}/notes/${targetId}`;
      setSyncStatus('saving');
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'notes', targetId));
        setSyncStatus('saved');
      } catch (err) {
        setSyncStatus('error');
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    }
  }, [activeNote, notes, user?.uid]);

  const handleCreateFolder = useCallback(
    async (name: string, parentId = '') => {
      const id = createSafeId('folder');
      const now = Date.now();
      const safeName = sanitizeFolderName(name);
      const safeParent = sanitizeOptionalId(parentId);
      const siblingCount = folders.filter((f) => f.parentId === safeParent).length;
      const order = Math.min(siblingCount + 1, 100000);

      const newFolder: Folder = {
        id,
        ownerId: user?.uid || 'local',
        name: safeName,
        parentId: safeParent,
        order,
        createdAt: now,
        updatedAt: now,
      };

      setFolders((prev) => [...prev, newFolder]);

      if (user?.uid) {
        const path = `users/${user.uid}/folders/${id}`;
        setSyncStatus('saving');
        try {
          await setDoc(doc(db, 'users', user.uid, 'folders', id), {
            ownerId: user.uid,
            name: safeName,
            parentId: safeParent,
            order,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setSyncStatus('saved');
        } catch (err) {
          setSyncStatus('error');
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
    },
    [folders, user?.uid]
  );

  const handleRenameFolder = useCallback(
    async (folderId: string, name: string) => {
      const safeName = sanitizeFolderName(name);
      setFolders((prev) =>
        prev.map((f) => (f.id === folderId ? { ...f, name: safeName, updatedAt: Date.now() } : f))
      );

      if (user?.uid) {
        const path = `users/${user.uid}/folders/${folderId}`;
        setSyncStatus('saving');
        try {
          await updateDoc(doc(db, 'users', user.uid, 'folders', folderId), {
            name: safeName,
            updatedAt: serverTimestamp(),
          });
          setSyncStatus('saved');
        } catch (err) {
          setSyncStatus('error');
          handleFirestoreError(err, OperationType.UPDATE, path);
        }
      }
    },
    [user?.uid]
  );

  const handleDeleteFolder = useCallback(
    async (folderId: string) => {
      const folder = folders.find((f) => f.id === folderId);
      if (!folder) return;
      const fallbackParent = folder.parentId || '';

      // Move direct child folders and notes safely to parent/unfiled
      const childFoldersToReparent = folders.filter((f) => f.parentId === folderId);
      const childNotesToMove = notes.filter((n) => n.folderId === folderId);

      setFolders((prev) =>
        prev
          .filter((f) => f.id !== folderId)
          .map((f) => (f.parentId === folderId ? { ...f, parentId: fallbackParent } : f))
      );
      setNotes((prev) =>
        prev.map((n) => (n.folderId === folderId ? { ...n, folderId: fallbackParent } : n))
      );

      if (user?.uid) {
        const uid = user.uid;
        setSyncStatus('saving');
        try {
          const batch = writeBatch(db);
          for (const cf of childFoldersToReparent) {
            batch.update(doc(db, 'users', uid, 'folders', cf.id), {
              parentId: fallbackParent,
              order: cf.order,
              updatedAt: serverTimestamp(),
            });
          }
          for (const cn of childNotesToMove) {
            batch.update(doc(db, 'users', uid, 'notes', cn.id), {
              folderId: fallbackParent,
              updatedAt: serverTimestamp(),
            });
          }
          batch.delete(doc(db, 'users', uid, 'folders', folderId));
          await batch.commit();
          setSyncStatus('saved');
        } catch (err) {
          setSyncStatus('error');
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/folders/${folderId}`);
        }
      }
    },
    [folders, notes, user?.uid]
  );

  const handleLoadStarterDocs = useCallback(async () => {
    if (!user?.uid || seededDemo) return;
    const uid = user.uid;
    const starterFolders = createStarterFolders(uid);
    const starterNotes = createStarterNotes(uid);

    setSyncStatus('saving');
    try {
      const batch = writeBatch(db);
      for (const folder of starterFolders) {
        batch.set(doc(db, 'users', uid, 'folders', folder.id), {
          ownerId: uid,
          name: folder.name,
          parentId: folder.parentId,
          order: folder.order,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const note of starterNotes) {
        batch.set(doc(db, 'users', uid, 'notes', note.id), {
          ownerId: uid,
          title: note.title,
          content: note.content,
          folderId: note.folderId,
          tags: note.tags,
          isPinned: note.isPinned,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.update(doc(db, 'users', uid), {
        seededDemo: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setSeededDemo(true);
      setActiveNoteId(starterNotes[0].id);
      setSyncStatus('saved');
    } catch (err) {
      setSyncStatus('error');
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
  }, [user?.uid, seededDemo]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
      const token = getDriveAccessToken();
      setHasDriveToken(Boolean(token));
      if (token) {
        setDriveStatus('ready');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in could not be completed.';
      setAuthError(message);
    }
  };

  const handleSignOut = async () => {
    if (activeNote && pendingNoteEditsRef.current.has(activeNote.id)) {
      const pending = pendingNoteEditsRef.current.get(activeNote.id);
      if (pending) await flushNoteToFirestore(pending);
    }
    clearDriveAccessToken();
    setHasDriveToken(false);
    setDriveStatus('disconnected');
    setGoogleTaskLists([]);
    setTasksError(null);
    await signOutUser();
  };

  // Resizable split divider drag handler
  const startSplitResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      setSplitRatio(Math.min(72, Math.max(28, pct)));
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // Proportional scroll sync between editor & preview in Split view
  const handleEditorScrollSync = (ratio: number) => {
    if (viewMode !== 'split' || scrollSyncSourceRef.current === 'preview') return;
    const previewEl = previewScrollRef.current;
    if (!previewEl) return;

    scrollSyncSourceRef.current = 'editor';
    const maxScroll = previewEl.scrollHeight - previewEl.clientHeight;
    if (maxScroll > 0) {
      previewEl.scrollTop = ratio * maxScroll;
    }
    if (scrollSyncTimeoutRef.current) window.clearTimeout(scrollSyncTimeoutRef.current);
    scrollSyncTimeoutRef.current = window.setTimeout(() => {
      scrollSyncSourceRef.current = null;
    }, 60);
  };

  const handlePreviewScrollSync = (ratio: number) => {
    if (viewMode !== 'split' || scrollSyncSourceRef.current === 'editor') return;
    const editorEl = textareaRef.current;
    if (!editorEl) return;

    scrollSyncSourceRef.current = 'preview';
    const maxScroll = editorEl.scrollHeight - editorEl.clientHeight;
    if (maxScroll > 0) {
      editorEl.scrollTop = ratio * maxScroll;
    }
    if (scrollSyncTimeoutRef.current) window.clearTimeout(scrollSyncTimeoutRef.current);
    scrollSyncTimeoutRef.current = window.setTimeout(() => {
      scrollSyncSourceRef.current = null;
    }, 60);
  };

  const handleInsertToc = useCallback(
    (tocMarkdown: string, placement: TocPlacement) => {
      if (!activeNote) return;
      const existing = activeNote.content;
      let nextContent = '';
      let cursorPos = 0;

      if (placement === 'cursor' && textareaRef.current) {
        const el = textareaRef.current;
        const start = el.selectionStart;
        const end = el.selectionEnd;
        const before = existing.slice(0, start);
        const after = existing.slice(end);
        const lead = before.length === 0 ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
        const trail = after.length === 0 ? '' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
        nextContent = `${before}${lead}${tocMarkdown}${trail}${after}`;
        cursorPos = before.length + lead.length + tocMarkdown.length;
      } else {
        const trimmedStart = existing.replace(/^\s+/, '');
        nextContent = trimmedStart ? `${tocMarkdown}\n\n${trimmedStart}` : tocMarkdown;
        cursorPos = tocMarkdown.length;
      }

      updateActiveNote(
        { content: nextContent.slice(0, BLUEPRINT_LIMITS.NOTE_CONTENT_MAX_LENGTH) },
        true
      );

      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(cursorPos, cursorPos);
        }
      });
    },
    [activeNote, updateActiveNote]
  );

  const handleJumpToHeading = useCallback(
    (heading: HeadingItem) => {
      if (previewScrollRef.current) {
        const target = previewScrollRef.current.querySelector(
          `[id="${CSS.escape(heading.id)}"]`
        );
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }

      if (textareaRef.current && activeNote) {
        const lines = activeNote.content.split('\n');
        let offset = 0;
        const targetIdx = Math.max(0, Math.min(heading.line - 1, lines.length - 1));
        for (let i = 0; i < targetIdx; i++) {
          offset += lines[i].length + 1;
        }
        const lineLength = lines[targetIdx]?.length ?? 0;
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(offset, offset + lineLength);
      }
    },
    [activeNote]
  );

  const handleSaveCheckpoint = useCallback(async () => {
    if (!activeNote) return;
    await createRevisionSnapshot(activeNote, 'Checkpoint', true);
  }, [activeNote, createRevisionSnapshot]);

  const handleRestoreRevision = useCallback(
    async (revision: NoteRevision) => {
      if (!activeNote) return;
      // Save current state before restoring so no edits are lost
      await createRevisionSnapshot(activeNote, 'Before restore', true);
      updateActiveNote(
        {
          title: revision.title,
          content: revision.content,
          tags: sanitizeTags(revision.tags),
        },
        true
      );
      lastSnapshotMetaRef.current.set(activeNote.id, {
        title: sanitizeNoteTitle(revision.title),
        content: sanitizeNoteContent(revision.content),
        timestamp: Date.now(),
      });
    },
    [activeNote, createRevisionSnapshot, updateActiveNote]
  );

  const handleDeleteRevision = useCallback(
    async (revisionId: string) => {
      if (!activeNote) return;
      if (user?.uid) {
        const uid = user.uid;
        const path = `users/${uid}/notes/${activeNote.id}/revisions/${revisionId}`;
        setCloudRevisions((prev) => prev.filter((r) => r.id !== revisionId));
        try {
          await deleteDoc(
            doc(db, 'users', uid, 'notes', activeNote.id, 'revisions', revisionId)
          );
          setDriveBackupBump((v) => v + 1);
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, path);
        }
      } else {
        setLocalRevisions((prev) => {
          const list = prev[activeNote.id] || [];
          return {
            ...prev,
            [activeNote.id]: list.filter((r) => r.id !== revisionId),
          };
        });
        setDriveBackupBump((v) => v + 1);
      }
    },
    [activeNote, user?.uid]
  );

  // Google Drive full archive & revision history backup orchestration
  const handleDriveApiFailure = useCallback((err: unknown) => {
    if (err instanceof DriveApiError && err.status === 401) {
      clearDriveAccessToken();
      setHasDriveToken(false);
      setDriveStatus('needs_reconnect');
      setDriveError('Google Drive session expired. Reconnect your Google account to continue.');
      return;
    }
    setDriveStatus('error');
    setDriveError(
      err instanceof Error ? err.message : 'Google Drive operation failed.'
    );
  }, []);

  const collectAllRevisionsForBackup = useCallback(async (): Promise<{
    revisionsByNoteId: Record<string, NoteRevision[]>;
    totalCount: number;
  }> => {
    const merged: Record<string, NoteRevision[]> = {};

    for (const [nId, list] of Object.entries(localRevisions)) {
      if (Array.isArray(list) && list.length > 0) {
        merged[nId] = [...list];
      }
    }

    if (user?.uid && notes.length > 0) {
      const uid = user.uid;
      const chunkSize = 8;
      for (let i = 0; i < notes.length; i += chunkSize) {
        const slice = notes.slice(i, i + chunkSize);
        await Promise.all(
          slice.map(async (note) => {
            const path = `users/${uid}/notes/${note.id}/revisions`;
            const q = query(
              collection(db, path),
              where('ownerId', '==', uid),
              where('noteId', '==', note.id),
              limit(100)
            );
            const snap = await getDocs(q);
            const loaded: NoteRevision[] = snap.docs
              .map((d) => {
                const data = d.data();
                return {
                  id: d.id,
                  ownerId: String(data.ownerId || uid),
                  noteId: String(data.noteId || note.id),
                  title: String(data.title || 'Untitled Note'),
                  content: String(data.content || ''),
                  tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
                  summary: String(data.summary || 'Snapshot'),
                  wordCount:
                    typeof data.wordCount === 'number' ? data.wordCount : 0,
                  createdAt: toMillis(data.createdAt),
                };
              })
              .sort((a, b) => b.createdAt - a.createdAt);

            if (loaded.length > 0) {
              merged[note.id] = loaded;
            }
          })
        );
      }
    }

    let totalCount = 0;
    for (const list of Object.values(merged)) {
      totalCount += list.length;
    }
    setKnownRevisionCount(totalCount);
    return { revisionsByNoteId: merged, totalCount };
  }, [localRevisions, user?.uid, notes]);

  const refreshDriveFiles = useCallback(
    async (explicitToken?: string) => {
      const token = explicitToken || getDriveAccessToken();
      if (!token) {
        setHasDriveToken(false);
        setDriveStatus(driveAutoBackupEnabled ? 'needs_reconnect' : 'disconnected');
        return;
      }

      setDriveFilesLoading(true);
      setDriveError(null);
      try {
        const folder = await ensureFolioBackupFolder(token);
        setDriveFolderId(folder.id);
        setDriveFolderUrl(folder.webViewLink || null);
        const files = await listDriveBackups(token, folder.id);
        setDriveFiles(files);
        const master = files.find((f) => f.name === 'folio-complete-archive.json');
        setDriveMasterFileId(master ? master.id : null);
      } catch (err) {
        handleDriveApiFailure(err);
      } finally {
        setDriveFilesLoading(false);
      }
    },
    [driveAutoBackupEnabled, handleDriveApiFailure]
  );

  const runDriveBackupNow = useCallback(
    async (mode: 'master' | 'snapshot', explicitToken?: string) => {
      const token = explicitToken || getDriveAccessToken();
      if (!token) {
        setHasDriveToken(false);
        setDriveStatus('needs_reconnect');
        return;
      }
      if (driveBackupInFlightRef.current) return;
      driveBackupInFlightRef.current = true;
      setDriveStatus('backing_up');
      setDriveError(null);

      try {
        const { revisionsByNoteId } = await collectAllRevisionsForBackup();
        const payload = buildArchivePayload(
          folders,
          notes,
          revisionsByNoteId,
          user?.email || null,
          kanbanTickets,
          folderObjectives
        );
        let folderId = driveFolderId;
        if (!folderId) {
          const folder = await ensureFolioBackupFolder(token);
          folderId = folder.id;
          setDriveFolderId(folder.id);
          setDriveFolderUrl(folder.webViewLink || null);
        }

        if (mode === 'master') {
          const saved = await upsertMasterArchiveBackup(
            token,
            folderId,
            payload,
            driveMasterFileId
          );
          setDriveMasterFileId(saved.id);
        } else {
          await createSnapshotBackupOnDrive(token, folderId, payload);
        }

        const now = Date.now();
        setLastDriveBackupAt(now);
        try {
          localStorage.setItem(DRIVE_LAST_BACKUP_AT_KEY, String(now));
        } catch {
          // ignore
        }
        setDriveStatus('backed_up');
        const files = await listDriveBackups(token, folderId);
        setDriveFiles(files);
      } catch (err) {
        handleDriveApiFailure(err);
        throw err;
      } finally {
        driveBackupInFlightRef.current = false;
      }
    },
    [
      collectAllRevisionsForBackup,
      folders,
      notes,
      user?.email,
      kanbanTickets,
      folderObjectives,
      driveFolderId,
      driveMasterFileId,
      handleDriveApiFailure,
    ]
  );

  const handleConnectGoogleDrive = useCallback(
    async (forceConsent = false) => {
      setDriveError(null);
      const { accessToken } = await connectGoogleDriveAccount(forceConsent);
      setHasDriveToken(true);
      setDriveStatus('ready');
      await refreshDriveFiles(accessToken);
      await collectAllRevisionsForBackup();
    },
    [refreshDriveFiles, collectAllRevisionsForBackup]
  );

  const handleConfirmEnableAutoBackup = useCallback(async () => {
    setDriveAutoBackupEnabled(true);
    try {
      localStorage.setItem(DRIVE_AUTOBACKUP_PREF_KEY, 'true');
    } catch {
      // ignore
    }
    await runDriveBackupNow('master');
  }, [runDriveBackupNow]);

  const handleDisableAutoBackup = useCallback(() => {
    setDriveAutoBackupEnabled(false);
    try {
      localStorage.setItem(DRIVE_AUTOBACKUP_PREF_KEY, 'false');
    } catch {
      // ignore
    }
    if (driveAutoBackupTimerRef.current) {
      window.clearTimeout(driveAutoBackupTimerRef.current);
    }
    if (hasDriveToken) {
      setDriveStatus('ready');
    }
  }, [hasDriveToken]);

  const handlePreviewRestoreFromDrive = useCallback(
    async (fileId: string): Promise<FolioDriveArchivePayload> => {
      const token = getDriveAccessToken();
      if (!token) {
        setHasDriveToken(false);
        setDriveStatus('needs_reconnect');
        throw new Error('Reconnect Google Drive to read backup files.');
      }
      try {
        return await downloadDriveBackup(token, fileId);
      } catch (err) {
        handleDriveApiFailure(err);
        throw err;
      }
    },
    [handleDriveApiFailure]
  );

  const handleApplyRestoreArchive = useCallback(
    async (payload: FolioDriveArchivePayload) => {
      if (user?.uid) {
        const uid = user.uid;
        setSyncStatus('saving');
        const existingFolderIds = new Set(folders.map((f) => f.id));
        const existingNoteIds = new Set(notes.map((n) => n.id));

        try {
          for (const folder of payload.folders) {
            const safeName = sanitizeFolderName(folder.name);
            const safeParent = sanitizeOptionalId(folder.parentId);
            const folderRef = doc(db, 'users', uid, 'folders', folder.id);
            if (existingFolderIds.has(folder.id)) {
              await updateDoc(folderRef, {
                name: safeName,
                parentId: safeParent,
                order: folder.order,
                updatedAt: serverTimestamp(),
              });
            } else {
              await setDoc(folderRef, {
                ownerId: uid,
                name: safeName,
                parentId: safeParent,
                order: folder.order,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          }

          for (const note of payload.notes) {
            const safeTitle = sanitizeNoteTitle(note.title);
            const safeContent = sanitizeNoteContent(note.content);
            const safeFolderId = sanitizeOptionalId(note.folderId);
            const safeTags = sanitizeTags(note.tags);
            const noteRef = doc(db, 'users', uid, 'notes', note.id);

            if (existingNoteIds.has(note.id)) {
              await updateDoc(noteRef, {
                title: safeTitle,
                content: safeContent,
                folderId: safeFolderId,
                tags: safeTags,
                isPinned: Boolean(note.isPinned),
                updatedAt: serverTimestamp(),
              });
            } else {
              await setDoc(noteRef, {
                ownerId: uid,
                title: safeTitle,
                content: safeContent,
                folderId: safeFolderId,
                tags: safeTags,
                isPinned: Boolean(note.isPinned),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }

            const noteRevs = payload.revisionsByNoteId[note.id] || [];
            for (const rev of noteRevs) {
              const revRef = doc(
                db,
                'users',
                uid,
                'notes',
                note.id,
                'revisions',
                rev.id
              );
              const existingRev = await getDoc(revRef);
              if (!existingRev.exists()) {
                await setDoc(revRef, {
                  ownerId: uid,
                  noteId: note.id,
                  title: sanitizeNoteTitle(rev.title),
                  content: sanitizeNoteContent(rev.content),
                  tags: sanitizeTags(rev.tags),
                  summary: rev.summary,
                  wordCount: rev.wordCount,
                  createdAt: serverTimestamp(),
                });
              }
            }
          }

          if (payload.notes.length > 0 && !activeNoteId) {
            setActiveNoteId(payload.notes[0].id);
          }
          setSyncStatus('saved');
          await collectAllRevisionsForBackup();
        } catch (err) {
          setSyncStatus('error');
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
        }
      } else {
        setFolders((prev) => {
          const map = new Map(prev.map((f) => [f.id, f]));
          for (const f of payload.folders) map.set(f.id, { ...f, ownerId: 'local' });
          return Array.from(map.values());
        });
        setNotes((prev) => {
          const map = new Map(prev.map((n) => [n.id, n]));
          for (const n of payload.notes) map.set(n.id, { ...n, ownerId: 'local' });
          return Array.from(map.values());
        });
        setLocalRevisions((prev) => {
          const next = { ...prev };
          for (const [nId, revs] of Object.entries(payload.revisionsByNoteId)) {
            const existing = next[nId] || [];
            const map = new Map(existing.map((r) => [r.id, r]));
            for (const r of revs) map.set(r.id, { ...r, ownerId: 'local' });
            next[nId] = Array.from(map.values())
              .sort((a, b) => b.createdAt - a.createdAt)
              .slice(0, MAX_LOCAL_REVISIONS_PER_NOTE);
          }
          return next;
        });
      }

      if (Array.isArray(payload.kanbanTickets) && payload.kanbanTickets.length > 0) {
        setKanbanTickets((prev) => {
          const map = new Map(prev.map((t) => [t.id, t]));
          for (const t of payload.kanbanTickets || []) map.set(t.id, t);
          return Array.from(map.values());
        });
      }
      if (Array.isArray(payload.folderObjectives) && payload.folderObjectives.length > 0) {
        setFolderObjectives((prev) => {
          const map = new Map(prev.map((o) => [o.folderId, o]));
          for (const o of payload.folderObjectives || []) map.set(o.folderId, o);
          return Array.from(map.values());
        });
      }
    },
    [user?.uid, folders, notes, activeNoteId, collectAllRevisionsForBackup]
  );

  const handleDeleteDriveFile = useCallback(
    async (fileId: string) => {
      const token = getDriveAccessToken();
      if (!token) {
        setHasDriveToken(false);
        setDriveStatus('needs_reconnect');
        throw new Error('Reconnect Google Drive to manage backup files.');
      }
      try {
        await deleteDriveBackupFile(token, fileId);
        setDriveFiles((prev) => prev.filter((f) => f.id !== fileId));
        if (driveMasterFileId === fileId) {
          setDriveMasterFileId(null);
        }
      } catch (err) {
        handleDriveApiFailure(err);
        throw err;
      }
    },
    [driveMasterFileId, handleDriveApiFailure]
  );

  // Refresh Drive files & revision count whenever Drive modal opens
  useEffect(() => {
    if (!driveModalOpen) return;
    void collectAllRevisionsForBackup();
    if (getDriveAccessToken()) {
      void refreshDriveFiles();
    }
  }, [driveModalOpen, collectAllRevisionsForBackup, refreshDriveFiles]);

  // Debounced Automatic Google Drive Backup when enabled and linked
  useEffect(() => {
    if (!driveAutoBackupEnabled || !hasDriveToken) return;
    if (!getDriveAccessToken()) {
      setHasDriveToken(false);
      setDriveStatus('needs_reconnect');
      return;
    }

    if (driveAutoBackupTimerRef.current) {
      window.clearTimeout(driveAutoBackupTimerRef.current);
    }

    driveAutoBackupTimerRef.current = window.setTimeout(() => {
      void runDriveBackupNow('master').catch(() => {
        // Error state already surfaced via handleDriveApiFailure
      });
    }, 4500);

    return () => {
      if (driveAutoBackupTimerRef.current) {
        window.clearTimeout(driveAutoBackupTimerRef.current);
      }
    };
  }, [
    driveAutoBackupEnabled,
    hasDriveToken,
    folders,
    notes,
    localRevisions,
    kanbanTickets,
    folderObjectives,
    driveBackupBump,
    runDriveBackupNow,
  ]);

  // Persist Kanban tickets, folder objectives, and TaskList mapping locally
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_KANBAN_TICKETS_KEY, JSON.stringify(kanbanTickets));
      localStorage.setItem(LOCAL_FOLDER_OBJECTIVES_KEY, JSON.stringify(folderObjectives));
      localStorage.setItem(FOLDER_TASKLIST_MAP_KEY, JSON.stringify(folderTaskListMap));
    } catch {
      // ignore
    }
  }, [kanbanTickets, folderObjectives, folderTaskListMap]);

  // Keep Kanban folder aligned with active note's folder unless viewing Kanban directly
  useEffect(() => {
    if (viewMode !== 'kanban' && activeNote) {
      setActiveKanbanFolderId(activeNote.folderId || '');
    }
  }, [activeNote?.id, activeNote?.folderId, viewMode]);

  const handleTasksApiFailure = useCallback((err: unknown) => {
    if (err instanceof TasksApiError && (err.status === 401 || err.status === 403)) {
      clearWorkspaceAccessToken();
      setHasDriveToken(false);
      setDriveStatus('needs_reconnect');
      setTasksError(
        'Google Tasks permission needs to be refreshed. Click Connect Google Tasks to continue.'
      );
      return;
    }
    setTasksError(
      err instanceof Error ? err.message : 'Google Tasks request failed.'
    );
  }, []);

  const handleRefreshGoogleTaskLists = useCallback(
    async (explicitToken?: string) => {
      const token = explicitToken || getWorkspaceAccessToken();
      if (!token) return;
      setTasksLoading(true);
      setTasksError(null);
      try {
        const lists = await listGoogleTaskLists(token);
        setGoogleTaskLists(lists);
        const scopeKey = activeKanbanFolderId === '__all__' ? '' : activeKanbanFolderId;
        if (!folderTaskListMap[scopeKey] && lists.length > 0) {
          setFolderTaskListMap((prev) => ({
            ...prev,
            [scopeKey]: prev[scopeKey] || lists[0].id,
          }));
        }
      } catch (err) {
        handleTasksApiFailure(err);
      } finally {
        setTasksLoading(false);
      }
    },
    [activeKanbanFolderId, folderTaskListMap, handleTasksApiFailure]
  );

  const handleConnectWorkspaceForTasks = useCallback(
    async (forceConsent = true) => {
      setTasksError(null);
      const { accessToken } = await connectGoogleWorkspaceAccount(forceConsent);
      setHasDriveToken(true);
      setDriveStatus('ready');
      await handleRefreshGoogleTaskLists(accessToken);
    },
    [handleRefreshGoogleTaskLists]
  );

  useEffect(() => {
    if (viewMode === 'kanban' && hasDriveToken && googleTaskLists.length === 0) {
      void handleRefreshGoogleTaskLists();
    }
  }, [viewMode, hasDriveToken, googleTaskLists.length, handleRefreshGoogleTaskLists]);

  const handleCreateGoogleTaskListForFolder = useCallback(
    async (title: string) => {
      const token = getWorkspaceAccessToken();
      if (!token) {
        setHasDriveToken(false);
        return;
      }
      setTasksLoading(true);
      setTasksError(null);
      try {
        const created = await createGoogleTaskList(token, title);
        setGoogleTaskLists((prev) => [created, ...prev]);
        const scopeKey = activeKanbanFolderId === '__all__' ? '' : activeKanbanFolderId;
        setFolderTaskListMap((prev) => ({ ...prev, [scopeKey]: created.id }));
      } catch (err) {
        handleTasksApiFailure(err);
      } finally {
        setTasksLoading(false);
      }
    },
    [activeKanbanFolderId, handleTasksApiFailure]
  );

  const handlePullFromGoogleTasks = useCallback(
    async (taskListId: string, folderId: string): Promise<number> => {
      const token = getWorkspaceAccessToken();
      if (!token) {
        setHasDriveToken(false);
        throw new Error('Connect Google Tasks first.');
      }
      setTasksLoading(true);
      setTasksError(null);
      try {
        const items = await listGoogleTasks(token, taskListId);
        const now = Date.now();
        setKanbanTickets((prev) => {
          const byGoogleId = new Map<string, KanbanTicket>();
          for (const t of prev) {
            if (t.googleTaskId) byGoogleId.set(t.googleTaskId, t);
          }

          const updatedMap = new Map(prev.map((t) => [t.id, t]));
          items.forEach((item, idx) => {
            if (!item.title?.trim()) return;
            const decoded = decodeGoogleTaskNotes(item.notes, item.status);
            const existing = byGoogleId.get(item.id);
            if (existing) {
              updatedMap.set(existing.id, {
                ...existing,
                title: item.title.trim(),
                description: decoded.description,
                status: decoded.status,
                effort: decoded.effort,
                linkedNoteId: decoded.linkedNoteId || existing.linkedNoteId,
                dueDate: fromRfc3339Due(item.due),
                googleTaskListId: taskListId,
                googleSyncedDirty: false,
                updatedAt: now,
              });
            } else {
              const id = createSafeId('tkt');
              updatedMap.set(id, {
                id,
                folderId,
                title: item.title.trim(),
                description: decoded.description,
                status: decoded.status,
                effort: decoded.effort,
                linkedNoteId: decoded.linkedNoteId,
                dueDate: fromRfc3339Due(item.due),
                googleTaskId: item.id,
                googleTaskListId: taskListId,
                googleSyncedDirty: false,
                order: prev.length + idx + 1,
                createdAt: now,
                updatedAt: now,
              });
            }
          });
          return Array.from(updatedMap.values());
        });
        return items.filter((i) => Boolean(i.title?.trim())).length;
      } catch (err) {
        handleTasksApiFailure(err);
        throw err;
      } finally {
        setTasksLoading(false);
      }
    },
    [handleTasksApiFailure]
  );

  const handleCreateKanbanTicket = useCallback(
    async (input: {
      folderId: string;
      title: string;
      description: string;
      effort: TicketEffort;
      status: TicketStatus;
      linkedNoteId: string;
      dueDate: string;
      pushToGoogle: boolean;
    }) => {
      const now = Date.now();
      let newTicket: KanbanTicket = {
        id: createSafeId('tkt'),
        folderId: input.folderId,
        title: input.title,
        description: input.description,
        status: input.status,
        effort: input.effort,
        linkedNoteId: input.linkedNoteId,
        dueDate: input.dueDate,
        googleTaskId: '',
        googleTaskListId: '',
        googleSyncedDirty: false,
        order: kanbanTickets.length + 1,
        createdAt: now,
        updatedAt: now,
      };

      const targetListId = folderTaskListMap[input.folderId] || '';
      if (input.pushToGoogle && targetListId) {
        const token = getWorkspaceAccessToken();
        if (token) {
          try {
            const created = await createGoogleTask(token, targetListId, newTicket);
            newTicket = {
              ...newTicket,
              googleTaskId: created.id,
              googleTaskListId: targetListId,
              googleSyncedDirty: false,
            };
          } catch (err) {
            handleTasksApiFailure(err);
          }
        }
      }

      setKanbanTickets((prev) => [newTicket, ...prev]);
      setDriveBackupBump((v) => v + 1);
    },
    [kanbanTickets.length, folderTaskListMap, handleTasksApiFailure]
  );

  const handleUpdateKanbanTicket = useCallback(
    (ticketId: string, patch: Partial<KanbanTicket>) => {
      setKanbanTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId ? { ...t, ...patch, updatedAt: Date.now() } : t
        )
      );
      setDriveBackupBump((v) => v + 1);
    },
    []
  );

  const handleSplitKanbanTicket = useCallback(
    (ticketId: string, firstTitle: string, secondTitle: string) => {
      const now = Date.now();
      setKanbanTickets((prev) => {
        const orig = prev.find((t) => t.id === ticketId);
        if (!orig) return prev;
        const t1: KanbanTicket = {
          ...orig,
          id: createSafeId('tkt'),
          title: firstTitle,
          effort: '1d',
          googleTaskId: '',
          googleTaskListId: '',
          googleSyncedDirty: false,
          createdAt: now,
          updatedAt: now,
        };
        const t2: KanbanTicket = {
          ...orig,
          id: createSafeId('tkt'),
          title: secondTitle,
          effort: '1d',
          googleTaskId: '',
          googleTaskListId: '',
          googleSyncedDirty: false,
          createdAt: now + 1,
          updatedAt: now + 1,
        };
        return prev.flatMap((t) => (t.id === ticketId ? [t1, t2] : [t]));
      });
      setDriveBackupBump((v) => v + 1);
    },
    []
  );

  const handleDeleteTicketLocalOnly = useCallback((ticketId: string) => {
    setKanbanTickets((prev) => prev.filter((t) => t.id !== ticketId));
    setDriveBackupBump((v) => v + 1);
  }, []);

  const handleDeleteTicketWithGoogle = useCallback(
    async (ticket: KanbanTicket) => {
      const token = getWorkspaceAccessToken();
      if (!token) {
        setHasDriveToken(false);
        throw new Error('Reconnect Google Tasks to delete this task from Google.');
      }
      if (ticket.googleTaskId && ticket.googleTaskListId) {
        try {
          await deleteGoogleTask(
            token,
            ticket.googleTaskListId,
            ticket.googleTaskId
          );
        } catch (err) {
          handleTasksApiFailure(err);
          throw err;
        }
      }
      setKanbanTickets((prev) => prev.filter((t) => t.id !== ticket.id));
      setDriveBackupBump((v) => v + 1);
    },
    [handleTasksApiFailure]
  );

  const handlePushSingleTicketToGoogle = useCallback(
    async (ticket: KanbanTicket, taskListId: string) => {
      const token = getWorkspaceAccessToken();
      if (!token) {
        setHasDriveToken(false);
        throw new Error('Connect Google Tasks first.');
      }
      setTasksLoading(true);
      setTasksError(null);
      try {
        const created = await createGoogleTask(token, taskListId, ticket);
        setKanbanTickets((prev) =>
          prev.map((t) =>
            t.id === ticket.id
              ? {
                  ...t,
                  googleTaskId: created.id,
                  googleTaskListId: taskListId,
                  googleSyncedDirty: false,
                  updatedAt: Date.now(),
                }
              : t
          )
        );
      } catch (err) {
        handleTasksApiFailure(err);
        throw err;
      } finally {
        setTasksLoading(false);
      }
    },
    [handleTasksApiFailure]
  );

  const handleSyncDirtyTicketsToGoogle = useCallback(
    async (dirtyTickets: KanbanTicket[]): Promise<number> => {
      const token = getWorkspaceAccessToken();
      if (!token) {
        setHasDriveToken(false);
        throw new Error('Reconnect Google Tasks to push updates.');
      }
      setTasksLoading(true);
      setTasksError(null);
      let syncedCount = 0;
      const syncedIds = new Set<string>();
      try {
        for (const ticket of dirtyTickets) {
          if (!ticket.googleTaskId || !ticket.googleTaskListId) continue;
          await patchGoogleTask(
            token,
            ticket.googleTaskListId,
            ticket.googleTaskId,
            ticket
          );
          syncedIds.add(ticket.id);
          syncedCount++;
        }
        setKanbanTickets((prev) =>
          prev.map((t) =>
            syncedIds.has(t.id) ? { ...t, googleSyncedDirty: false } : t
          )
        );
        return syncedCount;
      } catch (err) {
        handleTasksApiFailure(err);
        throw err;
      } finally {
        setTasksLoading(false);
      }
    },
    [handleTasksApiFailure]
  );

  const handleUpdateFolderObjective = useCallback(
    (folderId: string, quarter: string, objective: string) => {
      const now = Date.now();
      setFolderObjectives((prev) => {
        const exists = prev.some((o) => o.folderId === folderId);
        if (exists) {
          return prev.map((o) =>
            o.folderId === folderId
              ? { ...o, quarter, objective, updatedAt: now }
              : o
          );
        }
        return [...prev, { folderId, quarter, objective, updatedAt: now }];
      });
      setDriveBackupBump((v) => v + 1);
    },
    []
  );

  const handleOpenLinkedNoteFromTicket = useCallback(
    (noteId: string) => {
      handleSelectNote(noteId);
      setViewMode('split');
    },
    [handleSelectNote]
  );

  const handleCreateLinkedNoteForTicket = useCallback(
    async (ticket: KanbanTicket) => {
      const id = createSafeId('note');
      const now = Date.now();
      const title = sanitizeNoteTitle(ticket.title);
      const safeFolderId = sanitizeOptionalId(ticket.folderId);
      const ownerId = user?.uid || 'local';

      const newNote: Note = {
        id,
        ownerId,
        title,
        content: `> Ticket scope (${ticket.effort === 'over_2d' ? '> 2j — split' : ticket.effort}): ${ticket.description || 'Define clear acceptance criteria and keep implementation concise.'}\n\n## Outcome\n\n- [ ] Complete deliverables\n`,
        folderId: safeFolderId,
        tags: ['spec'],
        isPinned: false,
        createdAt: now,
        updatedAt: now,
      };

      setNotes((prev) => [newNote, ...prev]);
      setActiveNoteId(id);
      setViewMode('split');
      handleUpdateKanbanTicket(ticket.id, {
        linkedNoteId: id,
        googleSyncedDirty: Boolean(ticket.googleTaskId),
      });

      if (user?.uid) {
        const path = `users/${user.uid}/notes/${id}`;
        setSyncStatus('saving');
        try {
          await setDoc(doc(db, 'users', user.uid, 'notes', id), {
            ownerId: user.uid,
            title: newNote.title,
            content: newNote.content,
            folderId: newNote.folderId,
            tags: newNote.tags,
            isPinned: newNote.isPinned,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setSyncStatus('saved');
        } catch (err) {
          setSyncStatus('error');
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
    },
    [user?.uid, handleUpdateKanbanTicket]
  );

  const openTicketCountByFolder = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of kanbanTickets) {
      if (t.status === 'done') continue;
      map.set(t.folderId, (map.get(t.folderId) || 0) + 1);
    }
    return map;
  }, [kanbanTickets]);

  const handleToggleTaskLine = useCallback(
    (lineOneBased: number) => {
      if (!activeNote) return;
      const nextContent = toggleTaskAtLine(activeNote.content, lineOneBased);
      if (nextContent !== activeNote.content) {
        updateActiveNote({ content: nextContent });
      }
    },
    [activeNote, updateActiveNote]
  );

  const handleNavigateWikiLink = useCallback(
    (targetTitle: string) => {
      const normalized = targetTitle.trim().toLowerCase();
      if (!normalized) return;
      const existing = notes.find(
        (n) => n.title.trim().toLowerCase() === normalized
      );
      if (existing) {
        handleSelectNote(existing.id);
        return;
      }
      void handleCreateNote(activeNote?.folderId || '', targetTitle.trim());
    },
    [notes, handleSelectNote, handleCreateNote, activeNote?.folderId]
  );

  const folioIndexById = useMemo(() => {
    const sorted = [...notes].sort(
      (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)
    );
    const map = new Map<string, number>();
    sorted.forEach((n, idx) => map.set(n.id, idx));
    return map;
  }, [notes]);

  const activeFolioCode = activeNote
    ? formatFolioCode(folioIndexById.get(activeNote.id) ?? 0)
    : '';

  const activeRevisions = useMemo(() => {
    if (!activeNote) return [];
    if (user?.uid) return cloudRevisions;
    return localRevisions[activeNote.id] || [];
  }, [activeNote, user?.uid, cloudRevisions, localRevisions]);

  const activeFolderPath = activeNote ? getFolderPath(activeNote.folderId) : '';

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#F7F7F4] dark:bg-[#0D100F] text-[#141413] dark:text-[#E2E5E2]">
      {/* Collapsible Folder & Search Sidebar */}
      {!focusMode && (
        <Sidebar
          isOpen={sidebarOpen}
          onCloseMobile={() => setSidebarOpen(false)}
          folders={folders}
          notes={notes}
          folioIndexById={folioIndexById}
          activeNoteId={activeNoteId}
          onSelectNote={handleSelectNote}
          onCreateNote={handleCreateNote}
          onCreateFolder={handleCreateFolder}
          onRenameFolder={handleRenameFolder}
          onDeleteFolder={handleDeleteFolder}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchInputRef={searchInputRef}
          selectedTag={selectedTag}
          onSelectTag={setSelectedTag}
          quickFilter={quickFilter}
          onChangeQuickFilter={setQuickFilter}
          user={user}
          authReady={authReady}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onLoadStarterDocs={handleLoadStarterDocs}
          canLoadStarterDocs={Boolean(user && !seededDemo)}
          driveStatus={driveStatus}
          driveAutoBackupEnabled={driveAutoBackupEnabled}
          onOpenDriveModal={() => setDriveModalOpen(true)}
          activeKanbanFolderId={activeKanbanFolderId}
          isKanbanMode={viewMode === 'kanban'}
          openTicketCountByFolder={openTicketCountByFolder}
          onOpenFolderKanban={(folderId) => {
            setActiveKanbanFolderId(folderId);
            setViewMode('kanban');
          }}
        />
      )}

      {/* Main Workspace Viewport */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        <TopToolbar
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          focusMode={focusMode}
          onToggleFocusMode={() => setFocusMode((v) => !v)}
          viewMode={viewMode}
          onChangeViewMode={(nextMode) => {
            if (nextMode === 'kanban' && activeNote) {
              setActiveKanbanFolderId(activeNote.folderId || '');
            }
            setViewMode(nextMode);
          }}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          folioCode={activeFolioCode}
          breadcrumbFolder={activeFolderPath}
          noteTitle={activeNote?.title ?? ''}
          hasActiveNote={Boolean(activeNote)}
          syncStatus={syncStatus}
          onExportMarkdown={() => activeNote && exportNoteAsMarkdown(activeNote, activeFolderPath)}
          onExportHtml={() => activeNote && exportNoteAsHtml(activeNote, activeFolderPath, theme)}
          onOpenTocModal={() => setTocModalOpen(true)}
          onOpenHistory={() => setHistoryOpen(true)}
          driveStatus={driveStatus}
          driveAutoBackupEnabled={driveAutoBackupEnabled}
          onOpenDriveModal={() => setDriveModalOpen(true)}
        />

        {authError && (
          <div className="px-4 py-2 text-xs bg-[#FAF1EF] dark:bg-[#231412] border-b border-[#E3C4BE] dark:border-[#4A2520] text-[#9A342B] dark:text-[#F09A91] flex items-center justify-between gap-2">
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 min-h-0 overflow-hidden">
          {viewMode === 'kanban' ? (
            <FolderKanbanView
              folders={folders}
              notes={notes}
              activeFolderId={activeKanbanFolderId}
              onSelectFolder={setActiveKanbanFolderId}
              tickets={kanbanTickets}
              objectives={folderObjectives}
              onUpdateObjective={handleUpdateFolderObjective}
              onCreateTicket={handleCreateKanbanTicket}
              onUpdateTicket={handleUpdateKanbanTicket}
              onSplitTicket={handleSplitKanbanTicket}
              onDeleteTicketLocalOnly={handleDeleteTicketLocalOnly}
              onDeleteTicketWithGoogle={handleDeleteTicketWithGoogle}
              onOpenLinkedNote={handleOpenLinkedNoteFromTicket}
              onCreateLinkedNoteForTicket={handleCreateLinkedNoteForTicket}
              user={user}
              hasWorkspaceToken={hasDriveToken}
              onConnectWorkspace={handleConnectWorkspaceForTasks}
              taskLists={googleTaskLists}
              selectedTaskListId={
                folderTaskListMap[
                  activeKanbanFolderId === '__all__' ? '' : activeKanbanFolderId
                ] || ''
              }
              onSelectTaskListForFolder={(folderId, taskListId) =>
                setFolderTaskListMap((prev) => ({ ...prev, [folderId]: taskListId }))
              }
              onRefreshTaskLists={() => handleRefreshGoogleTaskLists()}
              onCreateTaskList={handleCreateGoogleTaskListForFolder}
              onPullFromGoogleTasks={handlePullFromGoogleTasks}
              onPushTicketToGoogle={handlePushSingleTicketToGoogle}
              onSyncDirtyTicketsToGoogle={handleSyncDirtyTicketsToGoogle}
              tasksLoading={tasksLoading}
              tasksError={tasksError}
            />
          ) : !activeNote ? (
            <div className="h-full flex items-center justify-center p-8">
              <div className="max-w-md text-center space-y-4">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#7A7872] dark:text-[#7E8782]">
                  Folio Archive
                </p>
                <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#E2E5E2] text-balance">
                  Select a folio or start writing
                </h2>
                <p className="text-sm text-[#5A5954] dark:text-[#8E9691] leading-relaxed">
                  Organize essays, technical specs, and field notes with numbered folders, marginalia, wiki-links, and one-click export.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleCreateNote('')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-[#164E3F] text-white hover:bg-[#113D31] dark:bg-[#2D6A4F] dark:hover:bg-[#388060] transition-colors cursor-pointer"
                  >
                    <FilePlus2 className="w-4 h-4" />
                    <span>New Document</span>
                  </button>
                  {user && !seededDemo && notes.length === 0 && (
                    <button
                      type="button"
                      onClick={handleLoadStarterDocs}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md border border-[#D9D7CE] dark:border-[#242B27] text-[#3E3E3B] dark:text-[#C5CCC8] hover:bg-[#EFEFEA] dark:hover:bg-[#181D1A] transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Load Starter Docs</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : viewMode === 'edit' ? (
            <EditorPane
              note={activeNote}
              folioCode={activeFolioCode}
              folders={folders}
              focusMode={focusMode}
              onUpdateTitle={(title) => updateActiveNote({ title })}
              onUpdateContent={(content) => updateActiveNote({ content })}
              onUpdateFolder={(folderId) => updateActiveNote({ folderId }, true)}
              onUpdateTags={(tags) => updateActiveNote({ tags: sanitizeTags(tags) }, true)}
              onTogglePin={() => updateActiveNote({ isPinned: !activeNote.isPinned }, true)}
              onDeleteNote={handleDeleteNote}
              textareaRef={textareaRef}
            />
          ) : viewMode === 'preview' ? (
            <PreviewPane
              note={activeNote}
              folioCode={activeFolioCode}
              allNotes={notes}
              folderPath={activeFolderPath}
              focusMode={focusMode}
              isSplitView={false}
              onNavigateWikiLink={handleNavigateWikiLink}
              onToggleTaskLine={handleToggleTaskLine}
              scrollContainerRef={previewScrollRef}
            />
          ) : (
            /* Split-Pane Live Preview (stacks cleanly to editor on narrow mobile if split selected) */
            <div ref={splitContainerRef} className="h-full flex min-w-0">
              <div
                style={{ width: `${splitRatio}%` }}
                className="h-full min-w-0 hidden md:block"
              >
                <EditorPane
                  note={activeNote}
                  folioCode={activeFolioCode}
                  folders={folders}
                  focusMode={focusMode}
                  onUpdateTitle={(title) => updateActiveNote({ title })}
                  onUpdateContent={(content) => updateActiveNote({ content })}
                  onUpdateFolder={(folderId) => updateActiveNote({ folderId }, true)}
                  onUpdateTags={(tags) => updateActiveNote({ tags: sanitizeTags(tags) }, true)}
                  onTogglePin={() => updateActiveNote({ isPinned: !activeNote.isPinned }, true)}
                  onDeleteNote={handleDeleteNote}
                  onScrollSync={handleEditorScrollSync}
                  textareaRef={textareaRef}
                />
              </div>

              {/* Mobile fallback inside split mode */}
              <div className="h-full w-full md:hidden">
                <EditorPane
                  note={activeNote}
                  folioCode={activeFolioCode}
                  folders={folders}
                  focusMode={focusMode}
                  onUpdateTitle={(title) => updateActiveNote({ title })}
                  onUpdateContent={(content) => updateActiveNote({ content })}
                  onUpdateFolder={(folderId) => updateActiveNote({ folderId }, true)}
                  onUpdateTags={(tags) => updateActiveNote({ tags: sanitizeTags(tags) }, true)}
                  onTogglePin={() => updateActiveNote({ isPinned: !activeNote.isPinned }, true)}
                  onDeleteNote={handleDeleteNote}
                  textareaRef={textareaRef}
                />
              </div>

              {/* Draggable hairline split divider */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize editor and preview panes"
                onMouseDown={startSplitResize}
                className="hidden md:flex w-1.5 shrink-0 items-center justify-center bg-[#E2E0D8] dark:bg-[#242B27] hover:bg-[#164E3F]/50 dark:hover:bg-[#52B788]/40 cursor-col-resize transition-colors"
              />

              <div
                style={{ width: `${100 - splitRatio}%` }}
                className="h-full min-w-0 hidden md:block"
              >
                <PreviewPane
                  note={activeNote}
                  folioCode={activeFolioCode}
                  allNotes={notes}
                  folderPath={activeFolderPath}
                  focusMode={focusMode}
                  isSplitView={true}
                  onNavigateWikiLink={handleNavigateWikiLink}
                  onToggleTaskLine={handleToggleTaskLine}
                  onScrollSync={handlePreviewScrollSync}
                  scrollContainerRef={previewScrollRef}
                />
              </div>
            </div>
          )}
        </main>
      </div>

      {activeNote && (
        <TocGeneratorModal
          isOpen={tocModalOpen}
          onClose={() => setTocModalOpen(false)}
          noteTitle={activeNote.title}
          markdownContent={activeNote.content}
          onInsertToc={handleInsertToc}
          onJumpToHeading={handleJumpToHeading}
        />
      )}

      {activeNote && (
        <HistoryDrawer
          isOpen={historyOpen}
          onClose={() => setHistoryOpen(false)}
          note={activeNote}
          revisions={activeRevisions}
          loading={historyLoading}
          onSaveCheckpoint={handleSaveCheckpoint}
          onRestoreRevision={handleRestoreRevision}
          onDeleteRevision={handleDeleteRevision}
          driveStatus={driveStatus}
          driveAutoBackupEnabled={driveAutoBackupEnabled}
          onOpenDriveModal={() => setDriveModalOpen(true)}
        />
      )}

      <DriveBackupModal
        isOpen={driveModalOpen}
        onClose={() => setDriveModalOpen(false)}
        user={user}
        hasDriveToken={hasDriveToken}
        autoBackupEnabled={driveAutoBackupEnabled}
        driveStatus={driveStatus}
        driveError={driveError}
        driveFolderUrl={driveFolderUrl}
        lastBackupAt={lastDriveBackupAt}
        driveFiles={driveFiles}
        loadingFiles={driveFilesLoading}
        workspaceCounts={{
          folders: folders.length,
          notes: notes.length,
          revisions:
            knownRevisionCount ??
            Object.values(localRevisions).reduce((sum, list) => sum + list.length, 0),
        }}
        onConnectDrive={handleConnectGoogleDrive}
        onConfirmEnableAutoBackup={handleConfirmEnableAutoBackup}
        onDisableAutoBackup={handleDisableAutoBackup}
        onCreateSnapshotNow={() => runDriveBackupNow('snapshot')}
        onUpdateMasterNow={() => runDriveBackupNow('master')}
        onRefreshFiles={() => refreshDriveFiles()}
        onPreviewRestoreFile={handlePreviewRestoreFromDrive}
        onApplyRestoreArchive={handleApplyRestoreArchive}
        onDeleteDriveFile={handleDeleteDriveFile}
      />
    </div>
  );
}
