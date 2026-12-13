import { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  History,
  RotateCcw,
  Trash2,
  X,
  HardDrive,
} from 'lucide-react';
import type { DriveBackupStatus, Note, NoteRevision } from '../types';
import {
  computeLineDiff,
  getDocumentStats,
  renderMarkdownToHtml,
} from '../lib/markdown';

type RevisionViewTab = 'preview' | 'changes' | 'source';

interface HistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  note: Note;
  revisions: NoteRevision[];
  loading: boolean;
  onSaveCheckpoint: () => Promise<void> | void;
  onRestoreRevision: (revision: NoteRevision) => Promise<void> | void;
  onDeleteRevision: (revisionId: string) => Promise<void> | void;
  driveStatus: DriveBackupStatus;
  driveAutoBackupEnabled: boolean;
  onOpenDriveModal: () => void;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function formatTimestamp(timestamp: number): string {
  return new Date(timestamp).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function HistoryDrawer({
  isOpen,
  onClose,
  note,
  revisions,
  loading,
  onSaveCheckpoint,
  onRestoreRevision,
  onDeleteRevision,
  driveStatus,
  driveAutoBackupEnabled,
  onOpenDriveModal,
}: HistoryDrawerProps) {
  const [selectedId, setSelectedId] = useState<'current' | string>('current');
  const [viewTab, setViewTab] = useState<RevisionViewTab>('preview');
  const [checkpointSaved, setCheckpointSaved] = useState(false);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (revisions.length > 0) {
      setSelectedId((prev) =>
        prev !== 'current' && revisions.some((r) => r.id === prev)
          ? prev
          : revisions[0].id
      );
    } else {
      setSelectedId('current');
    }
  }, [isOpen, revisions]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, onClose]);

  const currentStats = useMemo(
    () => getDocumentStats(note.content),
    [note.content]
  );

  const selectedRevision = useMemo(
    () =>
      selectedId === 'current'
        ? null
        : revisions.find((r) => r.id === selectedId) ?? null,
    [selectedId, revisions]
  );

  const displayTitle = selectedRevision ? selectedRevision.title : note.title;
  const displayContent = selectedRevision
    ? selectedRevision.content
    : note.content;
  const displayTags = selectedRevision ? selectedRevision.tags : note.tags;

  const renderedHtml = useMemo(
    () => renderMarkdownToHtml(displayContent),
    [displayContent]
  );

  const diffLines = useMemo(() => {
    if (!selectedRevision) return [];
    return computeLineDiff(note.content, selectedRevision.content);
  }, [note.content, selectedRevision]);

  const diffStats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const d of diffLines) {
      if (d.type === 'added') added++;
      if (d.type === 'removed') removed++;
    }
    return { added, removed };
  }, [diffLines]);

  if (!isOpen) return null;

  const handleSaveCheckpoint = async () => {
    await onSaveCheckpoint();
    setCheckpointSaved(true);
    setTimeout(() => setCheckpointSaved(false), 1600);
  };

  const handleRestore = async () => {
    if (!selectedRevision || restoring) return;
    setRestoring(true);
    try {
      await onRestoreRevision(selectedRevision);
      setSelectedId('current');
      onClose();
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl h-full bg-[#FBFBF9] dark:bg-[#131715] border-l border-[#DBD8CE] dark:border-[#242B27] shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="px-5 py-3.5 border-b border-[#E2E0D8] dark:border-[#242B27] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#164E3F] dark:text-[#6AB89A] shrink-0" />
              <h2
                id="history-drawer-title"
                className="font-display text-base font-bold text-[#141413] dark:text-[#F4F6F4] truncate"
              >
                Archival Revisions
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#6B6A64] dark:text-[#8E9690] truncate">
              <span>{note.title || 'Untitled Folio'}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {revisions.length}{' '}
                {revisions.length === 1 ? 'saved revision' : 'saved revisions'}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDriveModal();
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                driveAutoBackupEnabled &&
                (driveStatus === 'ready' ||
                  driveStatus === 'backing_up' ||
                  driveStatus === 'backed_up')
                  ? 'border-[#C5DDD0] dark:border-[#2B4739] bg-[#EBF4EF] dark:bg-[#16261F] text-[#164E3F] dark:text-[#6AB89A]'
                  : 'border-[#DDDAD0] dark:border-[#28312C] text-[#3E3D38] dark:text-[#C5CCC7] hover:bg-[#EFEFEA] dark:hover:bg-[#1B221E]'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {driveAutoBackupEnabled &&
                (driveStatus === 'ready' ||
                  driveStatus === 'backing_up' ||
                  driveStatus === 'backed_up')
                  ? 'Drive Auto-Backup'
                  : 'Link Google Drive'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleSaveCheckpoint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#164E3F] text-white hover:bg-[#113D31] dark:bg-[#2D6A4F] dark:hover:bg-[#388060] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {checkpointSaved ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <BookmarkPlus className="w-3.5 h-3.5" />
              )}
              <span>{checkpointSaved ? 'Checkpoint Saved' : 'Save Checkpoint'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close version history"
              className="p-1.5 rounded-md text-[#8C8A82] hover:text-[#141413] dark:hover:text-[#F4F6F4] hover:bg-[#EFEFEA] dark:hover:bg-[#1B221E] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Drawer Split Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left: Revision Timeline */}
          <div className="w-full md:w-72 shrink-0 border-b md:border-b-0 md:border-r border-[#E2E0D8] dark:border-[#242B27] bg-[#F2F1EC] dark:bg-[#101412] overflow-y-auto max-h-56 md:max-h-none p-3 space-y-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedId('current');
                if (viewTab === 'changes') setViewTab('preview');
              }}
              className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                selectedId === 'current'
                  ? 'bg-white dark:bg-[#19201D] border-[#DBD8CE] dark:border-[#2C3630]'
                  : 'border-transparent hover:bg-[#E7E6DF] dark:hover:bg-[#181E1B]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-[#141413] dark:text-[#F4F6F4]">
                  Current Version
                </span>
                <span className="font-mono text-[10px] font-medium text-[#164E3F] dark:text-[#6AB89A]">
                  LIVE
                </span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#6B6A64] dark:text-[#8E9690] tabular-nums">
                {currentStats.words.toLocaleString()} w ·{' '}
                {formatRelativeTime(note.updatedAt)}
              </div>
            </button>

            <div className="pt-2 pb-1 px-1 text-[11px] font-semibold text-[#6B6A64] dark:text-[#8E9690]">
              Saved Revisions
            </div>

            {loading ? (
              <div className="space-y-2 px-1 py-2">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-14 rounded-lg bg-[#E4E2DA] dark:bg-[#1B221E] animate-pulse"
                  />
                ))}
              </div>
            ) : revisions.length === 0 ? (
              <div className="px-2 py-6 text-center space-y-1.5">
                <p className="text-xs font-medium text-[#31302C] dark:text-[#C9CFCB]">
                  No revisions recorded yet
                </p>
                <p className="text-[11px] text-[#6B6A64] dark:text-[#8E9690] leading-relaxed">
                  Snapshots record automatically as you edit, or click Save Checkpoint above.
                </p>
              </div>
            ) : (
              revisions.map((rev, index) => {
                const isSelected = selectedId === rev.id;
                const previousWordCount =
                  index < revisions.length - 1
                    ? revisions[index + 1].wordCount
                    : rev.wordCount;
                const delta = rev.wordCount - previousWordCount;
                const deltaLabel =
                  index === revisions.length - 1
                    ? null
                    : delta > 0
                      ? `+${delta}`
                      : delta < 0
                        ? `${delta}`
                        : null;

                return (
                  <div
                    key={rev.id}
                    className={`group relative rounded-lg border transition-colors ${
                      isSelected
                        ? 'bg-white dark:bg-[#19201D] border-[#DBD8CE] dark:border-[#2C3630]'
                        : 'border-transparent hover:bg-[#E7E6DF] dark:hover:bg-[#181E1B]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(rev.id)}
                      className="w-full text-left p-2.5 pr-8 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#141413] dark:text-[#F4F6F4] truncate">
                          {formatTimestamp(rev.createdAt)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B6A64] dark:text-[#8E9690] tabular-nums">
                        <span>{rev.summary}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{rev.wordCount.toLocaleString()} w</span>
                        {deltaLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-mono ${
                                delta > 0
                                  ? 'text-[#164E3F] dark:text-[#6AB89A]'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {deltaLabel}
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedId === rev.id) setSelectedId('current');
                        onDeleteRevision(rev.id);
                      }}
                      title="Delete revision"
                      aria-label={`Delete revision from ${formatTimestamp(rev.createdAt)}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 absolute top-2.5 right-2 p-1 rounded text-[#8C8A82] hover:text-red-700 dark:hover:text-red-400 hover:bg-[#DFDDD4] dark:hover:bg-[#232B26] transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Right: Selected Revision Preview & Diff */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-white dark:bg-[#131715]">
            <div className="px-5 py-2.5 border-b border-[#E2E0D8] dark:border-[#242B27] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#141413] dark:text-[#F4F6F4] truncate">
                  {displayTitle || 'Untitled Folio'}
                </div>
                <div className="text-[11px] text-[#6B6A64] dark:text-[#8E9690] truncate">
                  {selectedRevision
                    ? `${selectedRevision.summary} · ${formatTimestamp(selectedRevision.createdAt)}`
                    : 'Live working copy'}
                  {displayTags.length > 0
                    ? ` · ${displayTags.map((t) => `#${t}`).join(' ')}`
                    : ''}
                </div>
              </div>

              <div
                className="flex items-center p-0.5 rounded-lg bg-[#EFEFEA] dark:bg-[#19201D] border border-[#E2E0D8] dark:border-[#262F2A] shrink-0"
                role="group"
                aria-label="Revision view mode"
              >
                <button
                  type="button"
                  onClick={() => setViewTab('preview')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    viewTab === 'preview'
                      ? 'bg-white dark:bg-[#232C27] text-[#141413] dark:text-[#F4F6F4] shadow-xs'
                      : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
                  }`}
                >
                  Preview
                </button>
                {selectedRevision && (
                  <button
                    type="button"
                    onClick={() => setViewTab('changes')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      viewTab === 'changes'
                        ? 'bg-white dark:bg-[#232C27] text-[#141413] dark:text-[#F4F6F4] shadow-xs'
                        : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
                    }`}
                  >
                    Changes
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewTab('source')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    viewTab === 'source'
                      ? 'bg-white dark:bg-[#232C27] text-[#141413] dark:text-[#F4F6F4] shadow-xs'
                      : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
                  }`}
                >
                  Source
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {viewTab === 'changes' && selectedRevision ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B6A64] dark:text-[#8E9690] pb-2 border-b border-[#ECEAE4] dark:border-[#212824]">
                    <span>
                      Comparing current draft against revision from{' '}
                      {formatTimestamp(selectedRevision.createdAt)}
                    </span>
                    <span className="font-mono tabular-nums">
                      +{diffStats.added} / -{diffStats.removed} lines
                    </span>
                  </div>
                  {diffStats.added === 0 &&
                  diffStats.removed === 0 &&
                  selectedRevision.title === note.title ? (
                    <p className="text-xs text-[#6B6A64] dark:text-[#8E9690] py-6 text-center">
                      This revision matches your current document content.
                    </p>
                  ) : (
                    <div className="font-mono text-xs leading-relaxed border border-[#E2E0D8] dark:border-[#242B27] rounded-lg overflow-hidden">
                      {selectedRevision.title !== note.title && (
                        <div className="px-3 py-2 border-b border-[#E2E0D8] dark:border-[#242B27] bg-[#F7F7F4] dark:bg-[#111513] space-y-1">
                          <div className="text-red-700 dark:text-red-300">
                            - Title: {note.title}
                          </div>
                          <div className="text-[#164E3F] dark:text-[#6AB89A]">
                            + Title: {selectedRevision.title}
                          </div>
                        </div>
                      )}
                      {diffLines.map((line, idx) => (
                        <div
                          key={idx}
                          className={`px-3 py-0.5 whitespace-pre-wrap break-words flex gap-2.5 ${
                            line.type === 'added'
                              ? 'bg-[#E9F3EE] dark:bg-[#192D23] text-[#113D31] dark:text-[#B7E4C7]'
                              : line.type === 'removed'
                                ? 'bg-red-50 dark:bg-red-950/35 text-red-900 dark:text-red-200'
                                : 'text-[#57564F] dark:text-[#8E9690]'
                          }`}
                        >
                          <span className="select-none opacity-70 w-3 shrink-0">
                            {line.type === 'added'
                              ? '+'
                              : line.type === 'removed'
                                ? '-'
                                : ' '}
                          </span>
                          <span className="min-w-0 flex-1">
                            {line.text || ' '}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : viewTab === 'source' ? (
                <pre className="font-mono text-xs leading-relaxed text-[#31302C] dark:text-[#C9CFCB] whitespace-pre-wrap break-words">
                  {displayContent || '(Empty folio)'}
                </pre>
              ) : displayContent.trim().length === 0 ? (
                <p className="text-sm text-[#8C8A82] dark:text-[#68716B] italic">
                  This revision has an empty body.
                </p>
              ) : (
                <article
                  className="folio-prose pb-8"
                  dangerouslySetInnerHTML={{ __html: renderedHtml }}
                />
              )}
            </div>

            {selectedRevision && (
              <div className="px-5 py-3 border-t border-[#E2E0D8] dark:border-[#242B27] bg-[#F4F3EE] dark:bg-[#111513] flex flex-wrap items-center justify-between gap-3 shrink-0">
                <span className="text-xs text-[#6B6A64] dark:text-[#8E9690]">
                  A snapshot of your current version is saved before restoring.
                </span>
                <button
                  type="button"
                  disabled={restoring}
                  onClick={handleRestore}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#164E3F] text-white hover:bg-[#113D31] dark:bg-[#2D6A4F] dark:hover:bg-[#388060] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{restoring ? 'Restoring…' : 'Restore This Version'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
