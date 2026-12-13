import { useMemo, useState, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import {
  Search,
  X,
  Plus,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  FileText,
  FilePlus2,
  ChevronRight,
  ChevronDown,
  Pin,
  Pencil,
  Trash2,
  LogOut,
  Hash,
  Sparkles,
  HardDrive,
  KanbanSquare,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  type DriveBackupStatus,
  type Folder,
  type Note,
  type QuickFilter,
} from '../types';
import { formatFolioCode, searchNotes } from '../lib/markdown';

interface SidebarProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  folders: Folder[];
  notes: Note[];
  folioIndexById: Map<string, number>;
  activeNoteId: string | null;
  onSelectNote: (noteId: string) => void;
  onCreateNote: (folderId?: string, initialTitle?: string) => void;
  onCreateFolder: (name: string, parentId?: string) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  selectedTag: string | null;
  onSelectTag: (tag: string | null) => void;
  quickFilter: QuickFilter;
  onChangeQuickFilter: (f: QuickFilter) => void;
  user: User | null;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onLoadStarterDocs?: () => void;
  canLoadStarterDocs?: boolean;
  driveStatus: DriveBackupStatus;
  driveAutoBackupEnabled: boolean;
  onOpenDriveModal: () => void;
  activeKanbanFolderId: string;
  isKanbanMode: boolean;
  openTicketCountByFolder: Map<string, number>;
  onOpenFolderKanban: (folderId: string) => void;
}

export function Sidebar({
  isOpen,
  onCloseMobile,
  folders,
  notes,
  folioIndexById,
  activeNoteId,
  onSelectNote,
  onCreateNote,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  searchQuery,
  onSearchChange,
  searchInputRef,
  selectedTag,
  onSelectTag,
  quickFilter,
  onChangeQuickFilter,
  user,
  authReady,
  onSignIn,
  onSignOut,
  onLoadStarterDocs,
  canLoadStarterDocs,
  driveStatus,
  driveAutoBackupEnabled,
  onOpenDriveModal,
  activeKanbanFolderId,
  isKanbanMode,
  openTicketCountByFolder,
  onOpenFolderKanban,
}: SidebarProps) {
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => {
    const set = new Set<string>();
    folders.forEach((f) => set.add(f.id));
    return set;
  });

  const [creatingRootFolder, setCreatingRootFolder] = useState(false);
  const [newRootFolderName, setNewRootFolderName] = useState('');
  const [creatingSubfolderParentId, setCreatingSubfolderParentId] = useState<string | null>(null);
  const [newSubfolderName, setNewSubfolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);

  const folderMap = useMemo(() => {
    const map = new Map<string, Folder>();
    folders.forEach((f) => map.set(f.id, f));
    return map;
  }, [folders]);

  const getFolderPathLabel = (folderId: string): string => {
    if (!folderId) return 'Unfiled';
    const parts: string[] = [];
    let current = folderMap.get(folderId);
    let guard = 0;
    while (current && guard < 10) {
      parts.unshift(current.name);
      current = current.parentId ? folderMap.get(current.parentId) : undefined;
      guard++;
    }
    return parts.join(' / ') || 'Unfiled';
  };

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of notes) {
      for (const tag of note.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [notes]);

  const pinnedCount = useMemo(() => notes.filter((n) => n.isPinned).length, [notes]);
  const unfiledCount = useMemo(
    () => notes.filter((n) => !n.folderId || !folderMap.has(n.folderId)).length,
    [notes, folderMap]
  );

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return searchNotes(notes, searchQuery);
  }, [notes, searchQuery]);

  const filteredNotes = useMemo(() => {
    if (!selectedTag && quickFilter === 'all') return null;
    return notes
      .filter((note) => {
        if (quickFilter === 'pinned' && !note.isPinned) return false;
        if (quickFilter === 'unfiled' && note.folderId && folderMap.has(note.folderId)) return false;
        if (selectedTag && !note.tags.includes(selectedTag)) return false;
        return true;
      })
      .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.updatedAt - a.updatedAt);
  }, [notes, selectedTag, quickFilter, folderMap]);

  const foldersByParent = useMemo(() => {
    const map = new Map<string, Folder[]>();
    for (const folder of folders) {
      const pid = folder.parentId && folderMap.has(folder.parentId) ? folder.parentId : '';
      const arr = map.get(pid) || [];
      arr.push(folder);
      map.set(pid, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    }
    return map;
  }, [folders, folderMap]);

  const notesByFolder = useMemo(() => {
    const map = new Map<string, Note[]>();
    for (const note of notes) {
      const fid = note.folderId && folderMap.has(note.folderId) ? note.folderId : '';
      const arr = map.get(fid) || [];
      arr.push(note);
      map.set(fid, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.updatedAt - a.updatedAt);
    }
    return map;
  }, [notes, folderMap]);

  const toggleFolderExpanded = (folderId: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const countNotesInSubtree = (folderId: string): number => {
    let count = (notesByFolder.get(folderId) || []).length;
    const children = foldersByParent.get(folderId) || [];
    for (const child of children) {
      count += countNotesInSubtree(child.id);
    }
    return count;
  };

  const submitRootFolder = () => {
    const name = newRootFolderName.trim();
    if (name) onCreateFolder(name, '');
    setNewRootFolderName('');
    setCreatingRootFolder(false);
  };

  const submitSubfolder = (parentId: string) => {
    const name = newSubfolderName.trim();
    if (name) {
      onCreateFolder(name, parentId);
      setExpandedFolders((prev) => new Set(prev).add(parentId));
    }
    setNewSubfolderName('');
    setCreatingSubfolderParentId(null);
  };

  const submitRename = (folderId: string) => {
    const name = renameValue.trim();
    if (name) onRenameFolder(folderId, name);
    setRenamingFolderId(null);
    setRenameValue('');
  };

  const renderNoteButton = (note: Note, paddingLeftPx: number) => {
    const isActive = note.id === activeNoteId;
    const folIdx = folioIndexById.get(note.id) ?? 0;

    return (
      <button
        key={note.id}
        type="button"
        onClick={() => {
          onSelectNote(note.id);
          onCloseMobile();
        }}
        style={{ paddingLeft: `${paddingLeftPx}px` }}
        className={`w-full flex items-center justify-between gap-2 pr-2.5 py-1.5 rounded-md text-left text-[13px] transition-colors cursor-pointer ${
          isActive
            ? 'bg-white dark:bg-[#19201D] text-[#141413] dark:text-[#F4F6F4] font-medium border border-[#DBD8CE] dark:border-[#2C3630]'
            : 'text-[#4A4944] dark:text-[#A4ACA7] hover:text-[#141413] dark:hover:text-[#F4F6F4] hover:bg-[#E5E4DE]/70 dark:hover:bg-[#181E1B] border border-transparent'
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <FileText
            className={`w-3.5 h-3.5 shrink-0 ${
              isActive
                ? 'text-[#164E3F] dark:text-[#6AB89A]'
                : 'text-[#8C8A82] dark:text-[#68716B]'
            }`}
          />
          <span className="truncate">{note.title || 'Untitled Note'}</span>
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {note.isPinned && (
            <Pin className="w-3 h-3 text-[#164E3F] dark:text-[#6AB89A]" />
          )}
          <span className="font-mono text-[10px] text-[#8C8A82] dark:text-[#68716B] tabular-nums">
            {String(folIdx + 1).padStart(2, '0')}
          </span>
        </span>
      </button>
    );
  };

  const renderFolderTree = (parentId: string, depth = 0): ReactNode => {
    const childFolders = foldersByParent.get(parentId) || [];
    const childNotes = parentId === '' ? [] : notesByFolder.get(parentId) || [];

    return (
      <div className="space-y-0.5">
        {childFolders.map((folder, idx) => {
          const isExpanded = expandedFolders.has(folder.id);
          const totalNotes = countNotesInSubtree(folder.id);
          const openTickets = openTicketCountByFolder.get(folder.id) || 0;
          const isActiveKanban = isKanbanMode && activeKanbanFolderId === folder.id;
          const isRenaming = renamingFolderId === folder.id;
          const isDeleting = confirmDeleteFolderId === folder.id;

          return (
            <div key={folder.id}>
              <div
                style={{ paddingLeft: `${depth * 14 + 6}px` }}
                className={`group flex items-center justify-between gap-1 pr-1.5 py-1 rounded-md text-sm transition-colors ${
                  isActiveKanban
                    ? 'bg-[#E6EFEA] dark:bg-[#192821] text-[#164E3F] dark:text-[#6AB89A]'
                    : 'text-[#31302C] dark:text-[#C9CFCB] hover:bg-[#E5E4DE]/70 dark:hover:bg-[#181E1B]'
                }`}
              >
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => toggleFolderExpanded(folder.id)}
                    aria-label={isExpanded ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
                    className="p-0.5 text-[#7A7870] hover:text-[#141413] dark:hover:text-[#F4F6F4] shrink-0 cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {isRenaming ? (
                    <input
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') submitRename(folder.id);
                        if (e.key === 'Escape') setRenamingFolderId(null);
                      }}
                      onBlur={() => submitRename(folder.id)}
                      maxLength={BLUEPRINT_LIMITS.FOLDER_NAME_MAX_LENGTH}
                      autoFocus
                      className="flex-1 min-w-0 px-1.5 py-0.5 text-xs bg-white dark:bg-[#131715] border border-[#164E3F] dark:border-[#52B788] rounded focus:outline-none text-[#141413] dark:text-[#F4F6F4]"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleFolderExpanded(folder.id)}
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {isExpanded ? (
                        <FolderOpen className="w-3.5 h-3.5 text-[#164E3F] dark:text-[#6AB89A] shrink-0" />
                      ) : (
                        <FolderIcon className="w-3.5 h-3.5 text-[#7A7870] dark:text-[#78827B] shrink-0" />
                      )}
                      {depth === 0 && (
                        <span className="font-mono text-[10px] text-[#8C8A82] dark:text-[#68716B] tabular-nums shrink-0">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                      )}
                      <span className="truncate text-[13px] font-medium">{folder.name}</span>
                    </button>
                  )}
                </div>

                {!isRenaming && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    {isDeleting ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteFolder(folder.id);
                            setConfirmDeleteFolderId(null);
                          }}
                          className="px-1.5 py-0.5 text-[11px] font-medium bg-red-700 text-white rounded hover:bg-red-800 cursor-pointer"
                        >
                          Del
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFolderId(null)}
                          className="px-1 py-0.5 text-[11px] text-[#6B6A64] hover:text-[#141413] dark:hover:text-[#F4F6F4] cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="font-mono text-[10px] text-[#8C8A82] dark:text-[#68716B] tabular-nums px-1 group-hover:hidden flex items-center gap-1">
                          {openTickets > 0 && (
                            <span className="text-[#164E3F] dark:text-[#6AB89A]">
                              {openTickets}t ·
                            </span>
                          )}
                          <span>{totalNotes}</span>
                        </span>
                        <div className="hidden group-hover:flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              onOpenFolderKanban(folder.id);
                              onCloseMobile();
                            }}
                            title={`Open Kanban tickets for ${folder.name}`}
                            aria-label={`Open Kanban tickets for ${folder.name}`}
                            className="p-1 rounded text-[#164E3F] dark:text-[#6AB89A] hover:bg-[#DBD9D1] dark:hover:bg-[#232B26] cursor-pointer"
                          >
                            <KanbanSquare className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedFolders((prev) => new Set(prev).add(folder.id));
                              onCreateNote(folder.id);
                            }}
                            title="New folio in folder"
                            aria-label={`New folio in ${folder.name}`}
                            className="p-1 rounded text-[#7A7870] hover:text-[#141413] dark:hover:text-[#F4F6F4] hover:bg-[#DBD9D1] dark:hover:bg-[#232B26] cursor-pointer"
                          >
                            <FilePlus2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedFolders((prev) => new Set(prev).add(folder.id));
                              setCreatingSubfolderParentId(folder.id);
                              setNewSubfolderName('');
                            }}
                            title="New subfolder"
                            aria-label={`New subfolder in ${folder.name}`}
                            className="p-1 rounded text-[#7A7870] hover:text-[#141413] dark:hover:text-[#F4F6F4] hover:bg-[#DBD9D1] dark:hover:bg-[#232B26] cursor-pointer"
                          >
                            <FolderPlus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingFolderId(folder.id);
                              setRenameValue(folder.name);
                            }}
                            title="Rename folder"
                            aria-label={`Rename ${folder.name}`}
                            className="p-1 rounded text-[#7A7870] hover:text-[#141413] dark:hover:text-[#F4F6F4] hover:bg-[#DBD9D1] dark:hover:bg-[#232B26] cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFolderId(folder.id)}
                            title="Delete folder"
                            aria-label={`Delete ${folder.name}`}
                            className="p-1 rounded text-[#7A7870] hover:text-red-700 dark:hover:text-red-400 hover:bg-[#DBD9D1] dark:hover:bg-[#232B26] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {creatingSubfolderParentId === folder.id && (
                <div style={{ paddingLeft: `${(depth + 1) * 14 + 24}px` }} className="pr-2 py-1">
                  <input
                    type="text"
                    value={newSubfolderName}
                    onChange={(e) => setNewSubfolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') submitSubfolder(folder.id);
                      if (e.key === 'Escape') setCreatingSubfolderParentId(null);
                    }}
                    onBlur={() => submitSubfolder(folder.id)}
                    maxLength={BLUEPRINT_LIMITS.FOLDER_NAME_MAX_LENGTH}
                    placeholder="Subfolder name…"
                    autoFocus
                    className="w-full px-2 py-1 text-xs bg-white dark:bg-[#131715] border border-[#164E3F] dark:border-[#52B788] rounded-md focus:outline-none text-[#141413] dark:text-[#F4F6F4]"
                  />
                </div>
              )}

              {isExpanded && renderFolderTree(folder.id, depth + 1)}
            </div>
          );
        })}

        {childNotes.map((note) => renderNoteButton(note, depth * 14 + 22))}
      </div>
    );
  };

  const unfiledNotes = notesByFolder.get('') || [];

  const sidebarContent = (
    <aside
      aria-label="Archival Index"
      className="h-full w-72 flex flex-col bg-[#EFEFEA] dark:bg-[#111513] border-r border-[#DFDDD4] dark:border-[#232A26] select-none"
    >
      {/* Brand Header */}
      <div className="h-12 shrink-0 px-3.5 flex items-center justify-between gap-2 border-b border-[#DFDDD4] dark:border-[#232A26]">
        <span className="font-display text-lg font-bold tracking-tight text-[#141413] dark:text-[#F4F6F4] whitespace-nowrap shrink-0">
          Folio
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onCreateNote('')}
            title="New folio"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-[#164E3F] text-white hover:bg-[#113D31] dark:bg-[#2D6A4F] dark:hover:bg-[#388060] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Folio</span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close index"
            className="lg:hidden p-1.5 rounded-md text-[#6B6A64] hover:text-[#141413] dark:text-[#919A94] dark:hover:text-[#F4F6F4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Instant Full-Text Search */}
      <div className="p-3 shrink-0 border-b border-[#DFDDD4] dark:border-[#232A26]">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-[#8C8A82] dark:text-[#68716B] absolute left-2.5 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search archive…"
            aria-label="Search notes"
            className="w-full pl-8 pr-12 py-1.5 text-xs rounded-md bg-[#FBFBF9] dark:bg-[#171C19] border border-[#DBD8CE] dark:border-[#28312C] text-[#141413] dark:text-[#F4F6F4] placeholder:text-[#8C8A82] dark:placeholder:text-[#68716B] focus:outline-none focus:ring-1 focus:ring-[#164E3F] dark:focus:ring-[#52B788]"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 p-0.5 text-[#8C8A82] hover:text-[#141413] dark:hover:text-[#F4F6F4] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <span className="absolute right-2 text-[10px] font-mono text-[#8C8A82] dark:text-[#68716B] pointer-events-none">
              ⌘K
            </span>
          )}
        </div>
      </div>

      {/* Scrollable Index Body */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
        {searchQuery.trim() ? (
          <div className="space-y-2">
            <div className="px-1.5 flex items-center justify-between text-xs text-[#6B6A64] dark:text-[#8E9690]">
              <span className="font-medium">Search Matches</span>
              <span className="font-mono tabular-nums">{searchResults.length}</span>
            </div>

            {searchResults.length === 0 ? (
              <div className="px-2 py-6 text-center space-y-2.5">
                <p className="text-xs text-[#6B6A64] dark:text-[#8E9690]">
                  No folios matching “{searchQuery.trim()}”
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onCreateNote('', searchQuery.trim());
                    onSearchChange('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[#CCC9BE] dark:border-[#2C3630] text-[#31302C] dark:text-[#D5DBD7] hover:bg-white dark:hover:bg-[#19201D] transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create “{searchQuery.trim().slice(0, 24)}”</span>
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                {searchResults.map(({ note, snippet }) => {
                  const isActive = note.id === activeNoteId;
                  const folCode = formatFolioCode(folioIndexById.get(note.id) ?? 0);
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => {
                        onSelectNote(note.id);
                        onCloseMobile();
                      }}
                      className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-white dark:bg-[#19201D] border-[#DBD8CE] dark:border-[#2C3630]'
                          : 'bg-transparent border-transparent hover:bg-[#E5E4DE]/70 dark:hover:bg-[#181E1B]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-[#141413] dark:text-[#F4F6F4] truncate">
                          {note.title || 'Untitled Note'}
                        </span>
                        <span className="font-mono text-[10px] text-[#8C8A82] dark:text-[#68716B] shrink-0">
                          {folCode}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#6B6A64] dark:text-[#8E9690] truncate">
                        {getFolderPathLabel(note.folderId)}
                        {note.tags.length > 0 ? ` · ${note.tags.map((t) => `#${t}`).join(' ')}` : ''}
                      </div>
                      {snippet && (
                        <p className="mt-1 text-xs text-[#4A4944] dark:text-[#A4ACA7] line-clamp-2 leading-relaxed">
                          {snippet}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Quick Filters */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#E4E3DC] dark:bg-[#171D1A]">
              {(
                [
                  { id: 'all', label: 'All', count: notes.length },
                  { id: 'pinned', label: 'Pinned', count: pinnedCount },
                  { id: 'unfiled', label: 'Unfiled', count: unfiledCount },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeQuickFilter(item.id)}
                  className={`flex-1 flex items-center justify-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    quickFilter === item.id
                      ? 'bg-[#FBFBF9] dark:bg-[#222A25] text-[#141413] dark:text-[#F4F6F4] shadow-xs'
                      : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
                  }`}
                >
                  <span>{item.label}</span>
                  <span className="font-mono text-[10px] opacity-75 tabular-nums">
                    {item.count}
                  </span>
                </button>
              ))}
            </div>

            {/* Tag Taxonomy */}
            {tagCounts.length > 0 && (
              <div className="space-y-2">
                <div className="px-1.5 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#6B6A64] dark:text-[#8E9690]">
                    Taxonomy
                  </span>
                  {selectedTag && (
                    <button
                      type="button"
                      onClick={() => onSelectTag(null)}
                      className="text-[11px] text-[#164E3F] dark:text-[#6AB89A] hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1 px-1">
                  {tagCounts.map(([tag, count]) => {
                    const active = selectedTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onSelectTag(active ? null : tag)}
                        className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[#164E3F] border-[#164E3F] text-white dark:bg-[#2D6A4F] dark:border-[#2D6A4F]'
                            : 'bg-[#F7F7F4] dark:bg-[#171C19] border-[#DBD8CE] dark:border-[#262F2A] text-[#3E3D38] dark:text-[#C5CBC7] hover:border-[#B8B4A8] dark:hover:border-[#39453E]'
                        }`}
                      >
                        <Hash className="w-2.5 h-2.5 opacity-70" />
                        <span>{tag}</span>
                        <span
                          className={`font-mono text-[10px] tabular-nums ${
                            active ? 'text-white/80' : 'text-[#8C8A82] dark:text-[#68716B]'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Filtered List OR Archival Folder Tree */}
            {filteredNotes ? (
              <div className="space-y-1.5">
                <div className="px-1.5 flex items-center justify-between text-xs text-[#6B6A64] dark:text-[#8E9690]">
                  <span className="font-semibold">
                    {selectedTag
                      ? `#${selectedTag}`
                      : quickFilter === 'pinned'
                        ? 'Pinned Folios'
                        : 'Unfiled Folios'}
                  </span>
                  <span className="font-mono tabular-nums">{filteredNotes.length}</span>
                </div>

                {filteredNotes.length === 0 ? (
                  <p className="px-2 py-4 text-xs text-[#6B6A64] dark:text-[#8E9690]">
                    No folios match this filter.
                  </p>
                ) : (
                  <div className="space-y-0.5">
                    {filteredNotes.map((note) => {
                      const isActive = note.id === activeNoteId;
                      const folCode = formatFolioCode(folioIndexById.get(note.id) ?? 0);
                      return (
                        <button
                          key={note.id}
                          type="button"
                          onClick={() => {
                            onSelectNote(note.id);
                            onCloseMobile();
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-md border transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-white dark:bg-[#19201D] border-[#DBD8CE] dark:border-[#2C3630] text-[#141413] dark:text-[#F4F6F4]'
                              : 'border-transparent text-[#3E3D38] dark:text-[#C5CBC7] hover:bg-[#E5E4DE]/70 dark:hover:bg-[#181E1B]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-medium truncate">
                              {note.title || 'Untitled Note'}
                            </span>
                            <span className="font-mono text-[10px] text-[#8C8A82] dark:text-[#68716B] shrink-0">
                              {folCode}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#6B6A64] dark:text-[#8E9690] truncate">
                            {getFolderPathLabel(note.folderId)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="px-1.5 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#6B6A64] dark:text-[#8E9690]">
                    Index
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingRootFolder(true);
                      setNewRootFolderName('');
                    }}
                    title="New folder"
                    aria-label="New folder"
                    className="p-1 rounded text-[#6B6A64] hover:text-[#141413] dark:text-[#8E9690] dark:hover:text-[#F4F6F4] hover:bg-[#E5E4DE] dark:hover:bg-[#1C231F] transition-colors cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {creatingRootFolder && (
                  <div className="px-1.5">
                    <input
                      type="text"
                      value={newRootFolderName}
                      onChange={(e) => setNewRootFolderName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') submitRootFolder();
                        if (e.key === 'Escape') setCreatingRootFolder(false);
                      }}
                      onBlur={submitRootFolder}
                      maxLength={BLUEPRINT_LIMITS.FOLDER_NAME_MAX_LENGTH}
                      placeholder="Folder name…"
                      autoFocus
                      className="w-full px-2 py-1 text-xs bg-white dark:bg-[#131715] border border-[#164E3F] dark:border-[#52B788] rounded-md focus:outline-none text-[#141413] dark:text-[#F4F6F4]"
                    />
                  </div>
                )}

                {renderFolderTree('', 0)}

                {unfiledNotes.length > 0 && (
                  <div className="pt-2 space-y-0.5">
                    <div className="px-1.5 pb-1 text-xs font-semibold text-[#6B6A64] dark:text-[#8E9690]">
                      Unfiled
                    </div>
                    {unfiledNotes.map((note) => renderNoteButton(note, 10))}
                  </div>
                )}

                {folders.length === 0 && notes.length === 0 && (
                  <div className="px-2 py-4 text-center space-y-2">
                    <p className="text-xs text-[#6B6A64] dark:text-[#8E9690]">
                      Your archive is empty.
                    </p>
                    {canLoadStarterDocs && onLoadStarterDocs && (
                      <button
                        type="button"
                        onClick={onLoadStarterDocs}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#CCC9BE] dark:border-[#2C3630] text-[#31302C] dark:text-[#D5DBD7] hover:bg-white dark:hover:bg-[#19201D] transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Load Starter Folios</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Workspace Auth & Google Drive Footer */}
      <div className="shrink-0 p-3 border-t border-[#DFDDD4] dark:border-[#232A26] bg-[#EAE9E3] dark:bg-[#0F1311] space-y-2">
        {!authReady ? (
          <div className="text-xs text-[#8C8A82] dark:text-[#68716B]">Connecting…</div>
        ) : user ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User'}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover shrink-0 border border-[#CCC9BE] dark:border-[#2C3630]"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-[#DFDDD4] dark:bg-[#202823] flex items-center justify-center text-[11px] font-semibold text-[#141413] dark:text-[#F4F6F4] shrink-0">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#141413] dark:text-[#F4F6F4] truncate">
                    {user.displayName || user.email}
                  </div>
                  <div className="text-[11px] text-[#6B6A64] dark:text-[#8E9690] truncate">
                    Cloud archive synced
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="p-1.5 rounded-md text-[#6B6A64] hover:text-[#141413] dark:text-[#8E9690] dark:hover:text-[#F4F6F4] hover:bg-[#DFDDD4] dark:hover:bg-[#1E2521] transition-colors shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenDriveModal}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                driveStatus === 'needs_reconnect'
                  ? 'border-[#DFC99B] dark:border-[#524322] bg-[#FBF7EC] dark:bg-[#231E12] text-[#8C5E14] dark:text-[#E5B869]'
                  : driveAutoBackupEnabled &&
                      (driveStatus === 'ready' ||
                        driveStatus === 'backing_up' ||
                        driveStatus === 'backed_up')
                    ? 'border-[#C5DDD0] dark:border-[#2B4739] bg-[#EBF4EF] dark:bg-[#16261F] text-[#164E3F] dark:text-[#6AB89A]'
                    : 'border-[#D4D1C6] dark:border-[#2B3530] bg-[#FBFBF9] dark:bg-[#171C19] text-[#3E3D38] dark:text-[#C5CCC7] hover:bg-white dark:hover:bg-[#1E2521]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <HardDrive className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {driveStatus === 'needs_reconnect'
                    ? 'Reconnect Google Drive'
                    : driveStatus === 'backing_up'
                      ? 'Backing up history…'
                      : driveAutoBackupEnabled &&
                          (driveStatus === 'ready' || driveStatus === 'backed_up')
                        ? 'Drive auto-backup active'
                        : 'Configure Drive backup'}
                </span>
              </span>
              <span className="font-mono text-[10px] opacity-80 shrink-0">→</span>
            </button>
          </>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#6B6A64] dark:text-[#8E9690] truncate">
                Local archive
              </span>
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-white dark:bg-[#171C19] border border-[#D4D1C6] dark:border-[#2B3530] text-[#141413] dark:text-[#E2E5E2] hover:bg-[#F7F7F4] dark:hover:bg-[#1E2521] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  className="w-3.5 h-3.5 shrink-0"
                  aria-hidden="true"
                >
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>Sign in with Google</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onOpenDriveModal}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-[#D4D1C6] dark:border-[#2B3530] bg-[#FBFBF9] dark:bg-[#171C19] text-[#5A5954] dark:text-[#8E9691] hover:text-[#141413] dark:hover:text-[#F4F6F4] hover:bg-white dark:hover:bg-[#1E2521] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <HardDrive className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Google Drive backup</span>
              </span>
              <span className="font-mono text-[10px] opacity-80 shrink-0">Link</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );

  if (!isOpen) return null;

  return (
    <>
      <div className="hidden lg:block h-full shrink-0">{sidebarContent}</div>
      <div className="lg:hidden fixed inset-0 z-40 flex">
        <div
          className="fixed inset-0 bg-black/40"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
        <div className="relative z-50 h-full">{sidebarContent}</div>
      </div>
    </>
  );
}
