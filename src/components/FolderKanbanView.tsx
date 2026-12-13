import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  CloudUpload,
  FilePlus2,
  FileText,
  Folder as FolderIcon,
  ListTodo,
  Plus,
  RefreshCw,
  Scissors,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Folder,
  FolderObjective,
  GoogleTaskList,
  KanbanTicket,
  Note,
  TicketEffort,
  TicketStatus,
} from '../types';

interface FolderKanbanViewProps {
  folders: Folder[];
  notes: Note[];
  activeFolderId: string;
  onSelectFolder: (folderId: string) => void;
  tickets: KanbanTicket[];
  objectives: FolderObjective[];
  onUpdateObjective: (folderId: string, quarter: string, objective: string) => void;
  onCreateTicket: (input: {
    folderId: string;
    title: string;
    description: string;
    effort: TicketEffort;
    status: TicketStatus;
    linkedNoteId: string;
    dueDate: string;
    pushToGoogle: boolean;
  }) => Promise<void>;
  onUpdateTicket: (ticketId: string, patch: Partial<KanbanTicket>) => void;
  onSplitTicket: (ticketId: string, firstTitle: string, secondTitle: string) => void;
  onDeleteTicketLocalOnly: (ticketId: string) => void;
  onDeleteTicketWithGoogle: (ticket: KanbanTicket) => Promise<void>;
  onOpenLinkedNote: (noteId: string) => void;
  onCreateLinkedNoteForTicket: (ticket: KanbanTicket) => Promise<void>;
  user: User | null;
  hasWorkspaceToken: boolean;
  onConnectWorkspace: (forceConsent?: boolean) => Promise<void>;
  taskLists: GoogleTaskList[];
  selectedTaskListId: string;
  onSelectTaskListForFolder: (folderId: string, taskListId: string) => void;
  onRefreshTaskLists: () => Promise<void>;
  onCreateTaskList: (title: string) => Promise<void>;
  onPullFromGoogleTasks: (taskListId: string, folderId: string) => Promise<number>;
  onPushTicketToGoogle: (ticket: KanbanTicket, taskListId: string) => Promise<void>;
  onSyncDirtyTicketsToGoogle: (dirtyTickets: KanbanTicket[]) => Promise<number>;
  tasksLoading: boolean;
  tasksError: string | null;
}

const COLUMNS: Array<{
  status: TicketStatus;
  title: string;
  subtitle: string;
}> = [
  { status: 'todo', title: 'À faire', subtitle: 'Ready next' },
  { status: 'in_progress', title: 'En cours', subtitle: 'Continuous flow' },
  { status: 'done', title: 'Fait', subtitle: 'Delivered' },
];

const EFFORT_OPTIONS: Array<{ value: TicketEffort; label: string }> = [
  { value: '0.5d', label: '≤ 0.5j' },
  { value: '1d', label: '1j' },
  { value: '2d', label: '≤ 2j' },
  { value: 'over_2d', label: '> 2j (Split)' },
];

type PendingTasksConfirm =
  | { kind: 'sync-dirty'; tickets: KanbanTicket[] }
  | { kind: 'delete-google-ticket'; ticket: KanbanTicket };

function GoogleGIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-3.5 h-3.5 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function defaultQuarterLabel(): string {
  const now = new Date();
  const q = Math.floor(now.getMonth() / 3) + 1;
  return `Q${q} ${now.getFullYear()}`;
}

export function FolderKanbanView({
  folders,
  notes,
  activeFolderId,
  onSelectFolder,
  tickets,
  objectives,
  onUpdateObjective,
  onCreateTicket,
  onUpdateTicket,
  onSplitTicket,
  onDeleteTicketLocalOnly,
  onDeleteTicketWithGoogle,
  onOpenLinkedNote,
  onCreateLinkedNoteForTicket,
  user,
  hasWorkspaceToken,
  onConnectWorkspace,
  taskLists,
  selectedTaskListId,
  onSelectTaskListForFolder,
  onRefreshTaskLists,
  onCreateTaskList,
  onPullFromGoogleTasks,
  onPushTicketToGoogle,
  onSyncDirtyTicketsToGoogle,
  tasksLoading,
  tasksError,
}: FolderKanbanViewProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerStatus, setComposerStatus] = useState<TicketStatus>('todo');
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newEffort, setNewEffort] = useState<TicketEffort>('1d');
  const [newLinkedNoteId, setNewLinkedNoteId] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [newPushToGoogle, setNewPushToGoogle] = useState(true);
  const [creatingTicket, setCreatingTicket] = useState(false);

  const [draggedTicketId, setDraggedTicketId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TicketStatus | null>(null);

  const [splittingTicketId, setSplittingTicketId] = useState<string | null>(null);
  const [splitFirstTitle, setSplitFirstTitle] = useState('');
  const [splitSecondTitle, setSplitSecondTitle] = useState('');

  const [editingObjective, setEditingObjective] = useState(false);
  const [quarterDraft, setQuarterDraft] = useState('');
  const [objectiveDraft, setObjectiveDraft] = useState('');

  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingTasksConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const scopeFolderId = activeFolderId === '__all__' ? '' : activeFolderId;

  const folderOptions = useMemo(() => {
    const byParent = new Map<string, Folder[]>();
    for (const f of folders) {
      const list = byParent.get(f.parentId || '') || [];
      list.push(f);
      byParent.set(f.parentId || '', list);
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    }
    const result: Array<{ id: string; label: string }> = [];
    const walk = (parentId: string, prefix: string) => {
      for (const f of byParent.get(parentId) || []) {
        const label = prefix ? `${prefix} / ${f.name}` : f.name;
        result.push({ id: f.id, label });
        walk(f.id, label);
      }
    };
    walk('', '');
    return result;
  }, [folders]);

  const activeFolderLabel = useMemo(() => {
    if (activeFolderId === '__all__') return 'All Workspace Folders';
    if (!activeFolderId) return 'Unfiled Workspace';
    return (
      folderOptions.find((f) => f.id === activeFolderId)?.label ||
      'Working Folder'
    );
  }, [activeFolderId, folderOptions]);

  const folderNotes = useMemo(() => {
    if (activeFolderId === '__all__') return notes;
    return notes.filter((n) => n.folderId === activeFolderId);
  }, [notes, activeFolderId]);

  const noteById = useMemo(() => {
    const map = new Map<string, Note>();
    for (const n of notes) map.set(n.id, n);
    return map;
  }, [notes]);

  const scopedTickets = useMemo(() => {
    const list =
      activeFolderId === '__all__'
        ? tickets
        : tickets.filter((t) => t.folderId === activeFolderId);
    return [...list].sort(
      (a, b) => a.order - b.order || b.updatedAt - a.updatedAt
    );
  }, [tickets, activeFolderId]);

  const ticketsByColumn = useMemo(() => {
    const grouped: Record<TicketStatus, KanbanTicket[]> = {
      todo: [],
      in_progress: [],
      done: [],
    };
    for (const t of scopedTickets) {
      grouped[t.status].push(t);
    }
    return grouped;
  }, [scopedTickets]);

  const dirtyGoogleTickets = useMemo(
    () =>
      scopedTickets.filter(
        (t) => Boolean(t.googleTaskId) && t.googleSyncedDirty
      ),
    [scopedTickets]
  );

  const activeObjective = useMemo(
    () => objectives.find((o) => o.folderId === scopeFolderId) || null,
    [objectives, scopeFolderId]
  );

  const openComposer = (status: TicketStatus) => {
    setComposerStatus(status);
    setNewTitle('');
    setNewDesc('');
    setNewEffort('1d');
    setNewLinkedNoteId('');
    setNewDueDate('');
    setNewPushToGoogle(Boolean(hasWorkspaceToken && selectedTaskListId));
    setComposerOpen(true);
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || creatingTicket) return;
    setCreatingTicket(true);
    setFeedback(null);
    try {
      await onCreateTicket({
        folderId: scopeFolderId,
        title: newTitle.trim(),
        description: newDesc.trim(),
        effort: newEffort,
        status: composerStatus,
        linkedNoteId: newLinkedNoteId,
        dueDate: newDueDate,
        pushToGoogle:
          newPushToGoogle && Boolean(hasWorkspaceToken && selectedTaskListId),
      });
      setComposerOpen(false);
    } finally {
      setCreatingTicket(false);
    }
  };

  const handleMoveTicket = (ticket: KanbanTicket, nextStatus: TicketStatus) => {
    if (ticket.status === nextStatus) return;
    onUpdateTicket(ticket.id, {
      status: nextStatus,
      googleSyncedDirty: Boolean(ticket.googleTaskId),
    });
  };

  const handleStartSplit = (ticket: KanbanTicket) => {
    setSplittingTicketId(ticket.id);
    setSplitFirstTitle(`${ticket.title} (Part 1)`);
    setSplitSecondTitle(`${ticket.title} (Part 2)`);
  };

  const handleConfirmSplit = (ticketId: string) => {
    if (!splitFirstTitle.trim() || !splitSecondTitle.trim()) return;
    onSplitTicket(
      ticketId,
      splitFirstTitle.trim(),
      splitSecondTitle.trim()
    );
    setSplittingTicketId(null);
  };

  const handleConnectClick = async () => {
    setConnectingGoogle(true);
    setFeedback(null);
    try {
      await onConnectWorkspace(true);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Unable to connect Google Tasks.'
      );
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handlePullTasks = async () => {
    if (!selectedTaskListId) return;
    setFeedback(null);
    const count = await onPullFromGoogleTasks(selectedTaskListId, scopeFolderId);
    setFeedback(
      `Imported ${count} ${count === 1 ? 'task' : 'tasks'} from Google Tasks into this folder.`
    );
  };

  const handleCreateListSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    await onCreateTaskList(newListName.trim());
    setCreatingList(false);
    setNewListName('');
  };

  const handleExecuteConfirm = async () => {
    if (!pendingConfirm || confirmBusy) return;
    setConfirmBusy(true);
    setFeedback(null);
    try {
      if (pendingConfirm.kind === 'sync-dirty') {
        const updated = await onSyncDirtyTicketsToGoogle(
          pendingConfirm.tickets
        );
        setFeedback(
          `Synchronized ${updated} ${
            updated === 1 ? 'ticket' : 'tickets'
          } with Google Tasks.`
        );
      } else if (pendingConfirm.kind === 'delete-google-ticket') {
        await onDeleteTicketWithGoogle(pendingConfirm.ticket);
        setFeedback(
          `Deleted "${pendingConfirm.ticket.title}" from Google Tasks and this board.`
        );
      }
      setPendingConfirm(null);
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : 'Google Tasks operation could not be completed.'
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#F7F7F4] dark:bg-[#0D100F] overflow-hidden">
      {/* Working Folder Masthead & Quarterly Impact Objective */}
      <div className="shrink-0 border-b border-[#E2E0D8] dark:border-[#242B27] bg-[#FBFBF9] dark:bg-[#131715] px-4 sm:px-6 py-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-md bg-[#E6EFEA] dark:bg-[#1C2D25] border border-[#C6DDD1] dark:border-[#2D473A] flex items-center justify-center shrink-0">
              <FolderIcon className="w-4 h-4 text-[#164E3F] dark:text-[#6AB89A]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#164E3F] dark:text-[#6AB89A]">
                  Kanban · Flux Continu
                </span>
                <span className="text-[#CCC9BE] dark:text-[#2E3832]" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#7A7870] dark:text-[#7E8781]">
                  {scopedTickets.length}{' '}
                  {scopedTickets.length === 1 ? 'ticket' : 'tickets'}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                <select
                  aria-label="Working folder for Kanban board"
                  value={activeFolderId}
                  onChange={(e) => onSelectFolder(e.target.value)}
                  className="font-display text-lg font-semibold bg-transparent text-[#141413] dark:text-[#F4F6F4] focus:outline-none cursor-pointer pr-2"
                >
                  <option value="__all__" className="bg-white dark:bg-[#131715]">
                    All Workspace Folders
                  </option>
                  <option value="" className="bg-white dark:bg-[#131715]">
                    Unfiled Workspace
                  </option>
                  {folderOptions.map((opt) => (
                    <option
                      key={opt.id}
                      value={opt.id}
                      className="bg-white dark:bg-[#131715]"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openComposer('todo')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#164E3F] hover:bg-[#113D31] dark:bg-[#2D6A4F] dark:hover:bg-[#388060] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Ticket (≤ 2j)</span>
            </button>
          </div>
        </div>

        {/* Quarterly Impact Objective Bar */}
        <div className="pt-2.5 border-t border-[#ECEAE2] dark:border-[#222925] flex flex-wrap items-center justify-between gap-3">
          {editingObjective ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onUpdateObjective(
                  scopeFolderId,
                  quarterDraft.trim() || defaultQuarterLabel(),
                  objectiveDraft.trim()
                );
                setEditingObjective(false);
              }}
              className="w-full flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                value={quarterDraft}
                onChange={(e) => setQuarterDraft(e.target.value)}
                placeholder="Q4 2026"
                maxLength={24}
                className="w-24 px-2.5 py-1 text-xs font-mono bg-white dark:bg-[#171C19] border border-[#DBD8CE] dark:border-[#2C3630] rounded-md text-[#141413] dark:text-[#F4F6F4] focus:outline-none focus:border-[#164E3F]"
              />
              <input
                type="text"
                value={objectiveDraft}
                onChange={(e) => setObjectiveDraft(e.target.value)}
                placeholder="Objectif trimestriel d'impact pour ce dossier…"
                maxLength={260}
                autoFocus
                className="flex-1 min-w-[220px] px-2.5 py-1 text-xs bg-white dark:bg-[#171C19] border border-[#DBD8CE] dark:border-[#2C3630] rounded-md text-[#141413] dark:text-[#F4F6F4] focus:outline-none focus:border-[#164E3F]"
              />
              <button
                type="submit"
                className="px-2.5 py-1 text-xs font-medium rounded-md bg-[#164E3F] text-white hover:bg-[#113D31] cursor-pointer"
              >
                Save Goal
              </button>
              <button
                type="button"
                onClick={() => setEditingObjective(false)}
                className="px-2 py-1 text-xs text-[#6B6A64] hover:text-[#141413] dark:text-[#8E9690] cursor-pointer"
              >
                Cancel
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <Target className="w-3.5 h-3.5 text-[#164E3F] dark:text-[#6AB89A] shrink-0" />
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B6A64] dark:text-[#8E9690] shrink-0">
                {activeObjective?.quarter || defaultQuarterLabel()}
              </span>
              <span className="text-xs text-[#31302C] dark:text-[#D5DBD7] truncate">
                {activeObjective?.objective ||
                  `Set a quarterly impact objective for ${activeFolderLabel} (continuous Kanban flow, tickets ≤ 2 days).`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setQuarterDraft(
                    activeObjective?.quarter || defaultQuarterLabel()
                  );
                  setObjectiveDraft(activeObjective?.objective || '');
                  setEditingObjective(true);
                }}
                className="text-[11px] font-medium text-[#164E3F] dark:text-[#6AB89A] hover:underline shrink-0 cursor-pointer"
              >
                {activeObjective?.objective ? 'Edit goal' : 'Set goal'}
              </button>
            </div>
          )}

          {/* Google Tasks Connection & Sync Strip */}
          <div className="flex flex-wrap items-center gap-2">
            {!user || !hasWorkspaceToken ? (
              <button
                type="button"
                disabled={connectingGoogle}
                onClick={handleConnectClick}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#171C19] border border-[#C9C6BA] dark:border-[#323D37] text-[#1F1F1F] dark:text-[#F4F6F4] hover:bg-[#F7F7F4] dark:hover:bg-[#1E2521] shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <GoogleGIcon />
                <span>
                  {connectingGoogle
                    ? 'Connecting…'
                    : user
                      ? 'Connect Google Tasks'
                      : 'Sign in with Google'}
                </span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <ListTodo className="w-3.5 h-3.5 text-[#164E3F] dark:text-[#6AB89A] shrink-0" />
                <select
                  aria-label="Google Tasks list linked to this folder"
                  value={selectedTaskListId}
                  onChange={(e) =>
                    onSelectTaskListForFolder(scopeFolderId, e.target.value)
                  }
                  className="px-2 py-1 text-xs bg-white dark:bg-[#171C19] border border-[#DBD8CE] dark:border-[#2C3630] rounded-md text-[#141413] dark:text-[#E2E5E2] focus:outline-none max-w-[175px]"
                >
                  <option value="">Link a Google TaskList…</option>
                  {taskLists.map((tl) => (
                    <option key={tl.id} value={tl.id}>
                      {tl.title}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={tasksLoading}
                  onClick={() => void onRefreshTaskLists()}
                  title="Refresh Google TaskLists"
                  aria-label="Refresh Google TaskLists"
                  className="p-1.5 rounded-md border border-[#DDDAD0] dark:border-[#28312C] text-[#5A5954] dark:text-[#8E9691] hover:bg-[#EFEFEA] dark:hover:bg-[#1E2521] transition-colors cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${tasksLoading ? 'animate-spin' : ''}`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setNewListName(
                      activeFolderId && activeFolderId !== '__all__'
                        ? `Folio · ${activeFolderLabel}`
                        : 'Folio Workspace'
                    );
                    setCreatingList((v) => !v);
                  }}
                  className="px-2 py-1 text-xs font-medium rounded-md border border-[#DDDAD0] dark:border-[#28312C] text-[#3E3D38] dark:text-[#C5CCC7] hover:bg-[#EFEFEA] dark:hover:bg-[#1E2521] transition-colors cursor-pointer"
                >
                  + List
                </button>

                {selectedTaskListId && (
                  <button
                    type="button"
                    disabled={tasksLoading}
                    onClick={() => void handlePullTasks()}
                    className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#C5DDD0] dark:border-[#2B4739] bg-[#EBF4EF] dark:bg-[#16261F] text-[#164E3F] dark:text-[#6AB89A] hover:bg-[#DFEDE5] dark:hover:bg-[#1C3027] transition-colors cursor-pointer disabled:opacity-55"
                  >
                    Pull Tasks
                  </button>
                )}

                {dirtyGoogleTickets.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPendingConfirm({
                        kind: 'sync-dirty',
                        tickets: dirtyGoogleTickets,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-[#164E3F] text-white hover:bg-[#113D31] dark:bg-[#2D6A4F] dark:hover:bg-[#388060] transition-colors cursor-pointer"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    <span>Sync {dirtyGoogleTickets.length} to Google Tasks</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Inline New Google TaskList Form */}
        {creatingList && hasWorkspaceToken && (
          <form
            onSubmit={(e) => void handleCreateListSubmit(e)}
            className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#ECEAE2] dark:border-[#222925]"
          >
            <span className="text-xs text-[#5A5954] dark:text-[#8E9691]">
              New Google TaskList:
            </span>
            <input
              type="text"
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              maxLength={100}
              autoFocus
              className="px-2.5 py-1 text-xs bg-white dark:bg-[#171C19] border border-[#164E3F] dark:border-[#52B788] rounded-md text-[#141413] dark:text-[#F4F6F4] focus:outline-none"
            />
            <button
              type="submit"
              className="px-2.5 py-1 text-xs font-medium rounded-md bg-[#164E3F] text-white hover:bg-[#113D31] cursor-pointer"
            >
              Create in Google Tasks
            </button>
            <button
              type="button"
              onClick={() => setCreatingList(false)}
              className="px-2 py-1 text-xs text-[#6B6A64] hover:text-[#141413] cursor-pointer"
            >
              Cancel
            </button>
          </form>
        )}

        {/* Feedback / Errors */}
        {(tasksError || feedback) && (
          <div
            className={`px-3 py-2 rounded-md border text-xs flex items-center justify-between gap-2 ${
              tasksError
                ? 'bg-[#FAF1EF] dark:bg-[#231412] border-[#E3C4BE] dark:border-[#4A2520] text-[#9A342B] dark:text-[#F09A91]'
                : 'bg-[#EBF4EF] dark:bg-[#16261F] border-[#C5DDD0] dark:border-[#2B4739] text-[#164E3F] dark:text-[#6AB89A]'
            }`}
          >
            <span>{tasksError || feedback}</span>
            {feedback && !tasksError && (
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="p-0.5 hover:opacity-75 cursor-pointer"
                aria-label="Dismiss notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Mandatory Explicit Confirmation Dialog for Mutating / Deleting Google Tasks */}
        {pendingConfirm && (
          <div
            role="alertdialog"
            aria-labelledby="tasks-confirm-title"
            className="p-3.5 rounded-lg border border-[#D7C49E] dark:border-[#524322] bg-[#FBF7EC] dark:bg-[#1F1A10] space-y-2.5"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[#8C5E14] dark:text-[#E5B869] shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <h4
                  id="tasks-confirm-title"
                  className="text-sm font-semibold text-[#141413] dark:text-[#F4F6F4]"
                >
                  {pendingConfirm.kind === 'sync-dirty'
                    ? `Update ${pendingConfirm.tickets.length} existing ${
                        pendingConfirm.tickets.length === 1 ? 'task' : 'tasks'
                      } in Google Tasks?`
                    : `Delete "${pendingConfirm.ticket.title}" from Google Tasks?`}
                </h4>
                {pendingConfirm.kind === 'sync-dirty' ? (
                  <div className="text-[#4B4942] dark:text-[#C5C0B4] space-y-1">
                    <p>
                      The following linked tickets will be updated (title, notes, due date, and completion status) in your Google Tasks account:
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5 font-mono text-[11px]">
                      {pendingConfirm.tickets.slice(0, 6).map((t) => (
                        <li key={t.id}>
                          {t.title} → {t.status === 'done' ? 'Completed' : t.status === 'in_progress' ? 'En cours' : 'À faire'}
                        </li>
                      ))}
                      {pendingConfirm.tickets.length > 6 && (
                        <li>+{pendingConfirm.tickets.length - 6} more</li>
                      )}
                    </ul>
                  </div>
                ) : (
                  <p className="text-[#4B4942] dark:text-[#C5C0B4]">
                    This permanently deletes the task from your Google Tasks list as well as from this Kanban board.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingConfirm(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#CCC9BE] dark:border-[#343C37] text-[#3E3D38] dark:text-[#C5CCC7] hover:bg-white dark:hover:bg-[#1B221E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void handleExecuteConfirm()}
                className={`px-3 py-1.5 text-xs font-medium rounded-md text-white cursor-pointer disabled:opacity-60 ${
                  pendingConfirm.kind === 'delete-google-ticket'
                    ? 'bg-[#A12C24] hover:bg-[#82221B]'
                    : 'bg-[#164E3F] hover:bg-[#113D31] dark:bg-[#2D6A4F] dark:hover:bg-[#388060]'
                }`}
              >
                {confirmBusy
                  ? 'Applying…'
                  : pendingConfirm.kind === 'delete-google-ticket'
                    ? 'Confirm Delete'
                    : 'Confirm Update'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Inline Ticket Composer Drawer */}
      {composerOpen && (
        <div className="shrink-0 border-b border-[#E2E0D8] dark:border-[#242B27] bg-white dark:bg-[#151A17] px-4 sm:px-6 py-4">
          <form
            onSubmit={(e) => void handleSubmitTicket(e)}
            className="max-w-4xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[#164E3F] dark:text-[#6AB89A]">
                New Kanban Ticket · {activeFolderLabel}
              </span>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1 text-[#6B6A64] hover:text-[#141413] dark:text-[#8E9690] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ticket title (keep ≤ 2 days of work)…"
                maxLength={180}
                autoFocus
                className="md:col-span-2 px-3 py-2 text-sm bg-[#F7F7F4] dark:bg-[#0D100F] border border-[#DBD8CE] dark:border-[#2A332E] rounded-md text-[#141413] dark:text-[#F4F6F4] focus:outline-none focus:border-[#164E3F]"
              />
              <div className="flex items-center gap-2">
                <select
                  aria-label="Ticket effort"
                  value={newEffort}
                  onChange={(e) => setNewEffort(e.target.value as TicketEffort)}
                  className="flex-1 px-2.5 py-2 text-xs font-mono bg-[#F7F7F4] dark:bg-[#0D100F] border border-[#DBD8CE] dark:border-[#2A332E] rounded-md text-[#141413] dark:text-[#F4F6F4]"
                >
                  {EFFORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      Effort: {opt.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Ticket column"
                  value={composerStatus}
                  onChange={(e) =>
                    setComposerStatus(e.target.value as TicketStatus)
                  }
                  className="px-2.5 py-2 text-xs bg-[#F7F7F4] dark:bg-[#0D100F] border border-[#DBD8CE] dark:border-[#2A332E] rounded-md text-[#141413] dark:text-[#F4F6F4]"
                >
                  {COLUMNS.map((col) => (
                    <option key={col.status} value={col.status}>
                      {col.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {newEffort === 'over_2d' && (
              <p className="text-xs text-[#8C5E14] dark:text-[#E5B869] flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Plus de 2 jours ? Vous pourrez redécouper ce ticket en sous-tickets indécoupables directement depuis la colonne.
                </span>
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Outcome / acceptance note (optional)…"
                maxLength={500}
                className="px-3 py-1.5 text-xs bg-[#F7F7F4] dark:bg-[#0D100F] border border-[#DBD8CE] dark:border-[#2A332E] rounded-md text-[#141413] dark:text-[#F4F6F4] focus:outline-none focus:border-[#164E3F]"
              />
              <select
                aria-label="Link to Folio document"
                value={newLinkedNoteId}
                onChange={(e) => setNewLinkedNoteId(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-[#F7F7F4] dark:bg-[#0D100F] border border-[#DBD8CE] dark:border-[#2A332E] rounded-md text-[#141413] dark:text-[#F4F6F4]"
              >
                <option value="">Link to a Folio document (optional)…</option>
                {folderNotes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title || 'Untitled Note'}
                  </option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Due date"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono bg-[#F7F7F4] dark:bg-[#0D100F] border border-[#DBD8CE] dark:border-[#2A332E] rounded-md text-[#141413] dark:text-[#F4F6F4]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {hasWorkspaceToken && selectedTaskListId ? (
                <label className="inline-flex items-center gap-2 text-xs text-[#3E3D38] dark:text-[#C5CCC7] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newPushToGoogle}
                    onChange={(e) => setNewPushToGoogle(e.target.checked)}
                    className="rounded border-[#CCC9BE] text-[#164E3F] focus:ring-[#164E3F]"
                  />
                  <span>Also create in linked Google Tasks list</span>
                </label>
              ) : (
                <span className="text-[11px] text-[#7A7870] dark:text-[#7E8781]">
                  Saved in your working folder &amp; backed up in Drive archives
                </span>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#DDDAD0] dark:border-[#28312C] text-[#5A5954] dark:text-[#8E9691] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingTicket || !newTitle.trim()}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#164E3F] hover:bg-[#113D31] dark:bg-[#2D6A4F] dark:hover:bg-[#388060] text-white transition-colors cursor-pointer disabled:opacity-55"
                >
                  {creatingTicket ? 'Adding…' : 'Add Ticket'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Continuous-Flow 3-Column Kanban Board */}
      <div className="flex-1 min-h-0 overflow-x-auto overflow-y-auto p-4 sm:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-full items-start max-w-7xl mx-auto">
          {COLUMNS.map((col) => {
            const colTickets = ticketsByColumn[col.status];
            const isDropTarget = dragOverCol === col.status;

            return (
              <section
                key={col.status}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverCol !== col.status) setDragOverCol(col.status);
                }}
                onDragLeave={() => {
                  if (dragOverCol === col.status) setDragOverCol(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  const id = e.dataTransfer.getData('text/plain') || draggedTicketId;
                  setDraggedTicketId(null);
                  if (!id) return;
                  const found = tickets.find((t) => t.id === id);
                  if (found) handleMoveTicket(found, col.status);
                }}
                className={`rounded-lg border p-3 flex flex-col gap-3 min-h-[340px] transition-colors ${
                  isDropTarget
                    ? 'bg-[#EBF4EF]/80 dark:bg-[#16261F]/80 border-[#164E3F] dark:border-[#52B788]'
                    : 'bg-[#EFEFEA] dark:bg-[#111513] border-[#E2E0D8] dark:border-[#242B27]'
                }`}
              >
                {/* Column Header */}
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DFDDD4] dark:border-[#232A26]">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F4F6F4]">
                        {col.title}
                      </h3>
                      <span className="font-mono text-xs tabular-nums text-[#6B6A64] dark:text-[#8E9690]">
                        {colTickets.length}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#7A7870] dark:text-[#7E8781]">
                      {col.subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openComposer(col.status)}
                    title={`Add ticket to ${col.title}`}
                    aria-label={`Add ticket to ${col.title}`}
                    className="p-1.5 rounded-md text-[#5A5954] hover:text-[#141413] hover:bg-white dark:text-[#8E9691] dark:hover:text-[#F4F6F4] dark:hover:bg-[#1A211D] transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {/* Tickets Stack */}
                {colTickets.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-8 text-center px-4">
                    <p className="text-xs text-[#7A7870] dark:text-[#7E8781]">
                      No tickets in {col.title}
                    </p>
                    <button
                      type="button"
                      onClick={() => openComposer(col.status)}
                      className="mt-2 text-xs font-medium text-[#164E3F] dark:text-[#6AB89A] hover:underline cursor-pointer"
                    >
                      + Add small ticket
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {colTickets.map((ticket) => {
                      const linkedNote = ticket.linkedNoteId
                        ? noteById.get(ticket.linkedNoteId) || null
                        : null;
                      const isOverTwoDays = ticket.effort === 'over_2d';
                      const isSplitting = splittingTicketId === ticket.id;

                      return (
                        <article
                          key={ticket.id}
                          draggable={!isSplitting}
                          onDragStart={(e) => {
                            setDraggedTicketId(ticket.id);
                            e.dataTransfer.setData('text/plain', ticket.id);
                          }}
                          onDragEnd={() => {
                            setDraggedTicketId(null);
                            setDragOverCol(null);
                          }}
                          className={`p-3 rounded-md border bg-white dark:bg-[#171C19] transition-colors space-y-2.5 ${
                            isOverTwoDays && ticket.status !== 'done'
                              ? 'border-[#DFC99B] dark:border-[#524322]'
                              : 'border-[#DBD8CE] dark:border-[#262F2A]'
                          }`}
                        >
                          {/* Top Metadata Line */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`font-mono text-[10px] font-medium ${
                                  isOverTwoDays
                                    ? 'text-[#8C5E14] dark:text-[#E5B869]'
                                    : 'text-[#164E3F] dark:text-[#6AB89A]'
                                }`}
                              >
                                {EFFORT_OPTIONS.find(
                                  (e) => e.value === ticket.effort
                                )?.label || '1j'}
                              </span>
                              {ticket.googleTaskId && (
                                <span
                                  title={
                                    ticket.googleSyncedDirty
                                      ? 'Local change pending sync to Google Tasks'
                                      : 'Linked with Google Tasks'
                                  }
                                  className={`inline-flex items-center gap-1 font-mono text-[10px] ${
                                    ticket.googleSyncedDirty
                                      ? 'text-[#8C5E14] dark:text-[#E5B869]'
                                      : 'text-[#6B6A64] dark:text-[#8E9690]'
                                  }`}
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>
                                    {ticket.googleSyncedDirty
                                      ? 'GTasks · modified'
                                      : 'GTasks'}
                                  </span>
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {isOverTwoDays && ticket.status !== 'done' && (
                                <button
                                  type="button"
                                  onClick={() => handleStartSplit(ticket)}
                                  title="Découper jusqu'à l'indécoupable (≤ 2j)"
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded border border-[#DFC99B] dark:border-[#524322] bg-[#FBF7EC] dark:bg-[#231E12] text-[#8C5E14] dark:text-[#E5B869] hover:opacity-85 cursor-pointer"
                                >
                                  <Scissors className="w-2.5 h-2.5" />
                                  <span>Split</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  if (ticket.googleTaskId) {
                                    setPendingConfirm({
                                      kind: 'delete-google-ticket',
                                      ticket,
                                    });
                                  } else {
                                    onDeleteTicketLocalOnly(ticket.id);
                                  }
                                }}
                                title="Delete ticket"
                                aria-label={`Delete ${ticket.title}`}
                                className="p-1 rounded text-[#8C8A82] hover:text-[#9A342B] dark:hover:text-[#F09A91] transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          {/* Title & Description */}
                          <div>
                            <h4
                              className={`text-[13px] font-semibold leading-snug ${
                                ticket.status === 'done'
                                  ? 'line-through text-[#7A7870] dark:text-[#7E8781]'
                                  : 'text-[#141413] dark:text-[#F4F6F4]'
                              }`}
                            >
                              {ticket.title}
                            </h4>
                            {ticket.description && (
                              <p className="mt-1 text-xs text-[#5A5954] dark:text-[#8E9691] line-clamp-2">
                                {ticket.description}
                              </p>
                            )}
                          </div>

                          {/* Inline Ticket Splitter (> 2j rule) */}
                          {isSplitting && (
                            <div className="p-2.5 rounded border border-[#DFC99B] dark:border-[#524322] bg-[#FBF7EC] dark:bg-[#1F1A10] space-y-2">
                              <div className="font-mono text-[10px] uppercase tracking-wider text-[#8C5E14] dark:text-[#E5B869]">
                                Split into 2 tickets (1j each)
                              </div>
                              <input
                                type="text"
                                value={splitFirstTitle}
                                onChange={(e) =>
                                  setSplitFirstTitle(e.target.value)
                                }
                                className="w-full px-2 py-1 text-xs bg-white dark:bg-[#131715] border border-[#DBD8CE] dark:border-[#2C3630] rounded text-[#141413] dark:text-[#F4F6F4]"
                              />
                              <input
                                type="text"
                                value={splitSecondTitle}
                                onChange={(e) =>
                                  setSplitSecondTitle(e.target.value)
                                }
                                className="w-full px-2 py-1 text-xs bg-white dark:bg-[#131715] border border-[#DBD8CE] dark:border-[#2C3630] rounded text-[#141413] dark:text-[#F4F6F4]"
                              />
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSplittingTicketId(null)}
                                  className="px-2 py-1 text-[11px] text-[#6B6A64] cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmSplit(ticket.id)}
                                  className="px-2.5 py-1 text-[11px] font-medium rounded bg-[#164E3F] text-white cursor-pointer"
                                >
                                  Confirm Split
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Due date & Linked Folio Spec */}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-2 min-w-0">
                              {linkedNote ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenLinkedNote(linkedNote.id)}
                                  className="inline-flex items-center gap-1 text-[#164E3F] dark:text-[#6AB89A] hover:underline truncate max-w-[175px] cursor-pointer"
                                >
                                  <FileText className="w-3 h-3 shrink-0" />
                                  <span className="truncate">
                                    {linkedNote.title}
                                  </span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onCreateLinkedNoteForTicket(ticket)
                                  }
                                  className="inline-flex items-center gap-1 text-[#6B6A64] dark:text-[#8E9690] hover:text-[#164E3F] dark:hover:text-[#6AB89A] cursor-pointer"
                                >
                                  <FilePlus2 className="w-3 h-3 shrink-0" />
                                  <span>Write spec</span>
                                </button>
                              )}
                            </div>

                            {ticket.dueDate && (
                              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#7A7870] dark:text-[#7E8781]">
                                <Calendar className="w-3 h-3" />
                                <span>{ticket.dueDate}</span>
                              </span>
                            )}
                          </div>

                          {/* Footer: Quick Stage Moves + Push Unlinked Ticket to Google Tasks */}
                          <div className="pt-2 border-t border-[#F0EFE9] dark:border-[#222925] flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1">
                              {ticket.status !== 'todo' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleMoveTicket(
                                      ticket,
                                      ticket.status === 'done'
                                        ? 'in_progress'
                                        : 'todo'
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] rounded border border-[#E2E0D8] dark:border-[#28312C] text-[#5A5954] dark:text-[#8E9691] hover:bg-[#EFEFEA] dark:hover:bg-[#1E2521] cursor-pointer"
                                >
                                  <ArrowLeft className="w-3 h-3" />
                                  <span>
                                    {ticket.status === 'done'
                                      ? 'En cours'
                                      : 'À faire'}
                                  </span>
                                </button>
                              )}
                              {ticket.status !== 'done' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleMoveTicket(
                                      ticket,
                                      ticket.status === 'todo'
                                        ? 'in_progress'
                                        : 'done'
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] rounded border border-[#C5DDD0] dark:border-[#2B4739] bg-[#EBF4EF] dark:bg-[#16261F] text-[#164E3F] dark:text-[#6AB89A] hover:opacity-85 cursor-pointer"
                                >
                                  <span>
                                    {ticket.status === 'todo'
                                      ? 'En cours'
                                      : 'Fait'}
                                  </span>
                                  {ticket.status === 'in_progress' ? (
                                    <Check className="w-3 h-3" />
                                  ) : (
                                    <ArrowRight className="w-3 h-3" />
                                  )}
                                </button>
                              )}
                            </div>

                            {!ticket.googleTaskId &&
                              hasWorkspaceToken &&
                              selectedTaskListId && (
                                <button
                                  type="button"
                                  disabled={tasksLoading}
                                  onClick={() =>
                                    void onPushTicketToGoogle(
                                      ticket,
                                      selectedTaskListId
                                    )
                                  }
                                  title="Add this ticket to Google Tasks"
                                  className="text-[10px] font-mono text-[#164E3F] dark:text-[#6AB89A] hover:underline cursor-pointer disabled:opacity-50"
                                >
                                  + GTasks
                                </button>
                              )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
