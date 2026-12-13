import { useState } from 'react';
import {
  PanelLeft,
  PanelLeftClose,
  Columns2,
  Eye,
  PenLine,
  Maximize2,
  Minimize2,
  Sun,
  Moon,
  Download,
  FileCode2,
  Check,
  ListTree,
  History,
  HardDrive,
  KanbanSquare,
} from 'lucide-react';
import type { DriveBackupStatus, SyncStatus, ThemeMode, ViewMode } from '../types';

interface TopToolbarProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  folioCode: string;
  breadcrumbFolder: string;
  noteTitle: string;
  hasActiveNote: boolean;
  syncStatus: SyncStatus;
  onExportMarkdown: () => void;
  onExportHtml: () => void;
  onOpenTocModal: () => void;
  onOpenHistory: () => void;
  driveStatus: DriveBackupStatus;
  driveAutoBackupEnabled: boolean;
  onOpenDriveModal: () => void;
}

export function TopToolbar({
  sidebarOpen,
  onToggleSidebar,
  focusMode,
  onToggleFocusMode,
  viewMode,
  onChangeViewMode,
  theme,
  onToggleTheme,
  folioCode,
  breadcrumbFolder,
  noteTitle,
  hasActiveNote,
  syncStatus,
  onExportMarkdown,
  onExportHtml,
  onOpenTocModal,
  onOpenHistory,
  driveStatus,
  driveAutoBackupEnabled,
  onOpenDriveModal,
}: TopToolbarProps) {
  const [exportedType, setExportedType] = useState<'md' | 'html' | null>(null);

  const handleExportMd = () => {
    onExportMarkdown();
    setExportedType('md');
    setTimeout(() => setExportedType((prev) => (prev === 'md' ? null : prev)), 1600);
  };

  const handleExportHtml = () => {
    onExportHtml();
    setExportedType('html');
    setTimeout(() => setExportedType((prev) => (prev === 'html' ? null : prev)), 1600);
  };

  const syncLabel =
    syncStatus === 'saving'
      ? 'Saving…'
      : syncStatus === 'unsaved'
        ? 'Unsaved'
        : syncStatus === 'saved'
          ? 'Synced'
          : syncStatus === 'error'
            ? 'Sync error'
            : 'Local draft';

  return (
    <header className="h-12 shrink-0 border-b border-[#E2E0D8] dark:border-[#242B27] bg-[#FBFBF9] dark:bg-[#131715] px-3 sm:px-4 flex items-center justify-between gap-4">
      {/* Left Zone: Sidebar toggle + Folio Accession & Breadcrumb + Save status */}
      <div className="flex items-center gap-2.5 min-w-0">
        {!focusMode && (
          <button
            type="button"
            onClick={onToggleSidebar}
            title={sidebarOpen ? 'Collapse index (Cmd/Ctrl+\\)' : 'Expand index (Cmd/Ctrl+\\)'}
            aria-label={sidebarOpen ? 'Collapse index' : 'Expand index'}
            className="p-1.5 rounded-md text-[#6B6A64] hover:text-[#141413] hover:bg-[#EFEFEA] dark:text-[#8E9690] dark:hover:text-[#F4F6F4] dark:hover:bg-[#1B221E] transition-colors shrink-0 cursor-pointer"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-4 h-4" />
            ) : (
              <PanelLeft className="w-4 h-4" />
            )}
          </button>
        )}

        {hasActiveNote ? (
          <div className="flex items-center gap-1.5 min-w-0 text-sm">
            {folioCode && (
              <span className="hidden lg:inline font-mono text-[11px] tracking-wider text-[#164E3F] dark:text-[#6AB89A] shrink-0">
                {folioCode}
              </span>
            )}
            {folioCode && (
              <span className="hidden lg:inline text-[#CCC9BE] dark:text-[#2E3832] shrink-0" aria-hidden="true">
                ·
              </span>
            )}
            <span className="hidden sm:inline text-[#7A7870] dark:text-[#7E8781] truncate max-w-[150px]">
              {breadcrumbFolder || 'Unfiled'}
            </span>
            <span className="hidden sm:inline text-[#CCC9BE] dark:text-[#2E3832] shrink-0" aria-hidden="true">
              /
            </span>
            <span className="font-medium text-[#141413] dark:text-[#F4F6F4] truncate max-w-[160px] sm:max-w-[240px]">
              {noteTitle || 'Untitled Note'}
            </span>
            <span className="hidden md:inline text-[#CCC9BE] dark:text-[#2E3832] shrink-0 mx-0.5" aria-hidden="true">
              ·
            </span>
            <span
              className={`hidden md:inline text-xs whitespace-nowrap shrink-0 ${
                syncStatus === 'error'
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-[#8C8A82] dark:text-[#68716B]'
              }`}
            >
              {syncLabel}
            </span>
          </div>
        ) : (
          <span className="text-sm text-[#6B6A64] dark:text-[#8E9690] truncate">
            No folio selected
          </span>
        )}
      </div>

      {/* Right Zone: View switcher, TOC, History, Drive, Export, Focus, Theme */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* View Mode Segmented Control */}
        <div
          className="flex items-center p-0.5 rounded-lg bg-[#EFEFEA] dark:bg-[#19201D] border border-[#E2E0D8] dark:border-[#262F2A]"
          role="group"
          aria-label="Workspace view mode"
        >
          <button
            type="button"
            disabled={!hasActiveNote}
            onClick={() => onChangeViewMode('edit')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              viewMode === 'edit'
                ? 'bg-white dark:bg-[#232C27] text-[#141413] dark:text-[#F4F6F4] shadow-xs'
                : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
            }`}
          >
            <PenLine className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Write</span>
          </button>
          <button
            type="button"
            disabled={!hasActiveNote}
            onClick={() => onChangeViewMode('split')}
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              viewMode === 'split'
                ? 'bg-white dark:bg-[#232C27] text-[#141413] dark:text-[#F4F6F4] shadow-xs'
                : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>Split</span>
          </button>
          <button
            type="button"
            disabled={!hasActiveNote}
            onClick={() => onChangeViewMode('preview')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              viewMode === 'preview'
                ? 'bg-white dark:bg-[#232C27] text-[#141413] dark:text-[#F4F6F4] shadow-xs'
                : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Read</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('kanban')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'kanban'
                ? 'bg-white dark:bg-[#232C27] text-[#164E3F] dark:text-[#6AB89A] shadow-xs'
                : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
            }`}
          >
            <KanbanSquare className="w-3.5 h-3.5" />
            <span>Kanban</span>
          </button>
        </div>

        {hasActiveNote && viewMode !== 'kanban' && (
          <>
            {/* TOC & History */}
            <button
              type="button"
              onClick={onOpenTocModal}
              title="Generate Table of Contents"
              aria-label="Generate Table of Contents"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#3E3D38] dark:text-[#C5CBC7] hover:bg-[#EFEFEA] dark:hover:bg-[#1B221E] border border-[#DDDAD0] dark:border-[#28312C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ListTree className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">TOC</span>
            </button>
            <button
              type="button"
              onClick={onOpenHistory}
              title="Version History"
              aria-label="Version History"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#3E3D38] dark:text-[#C5CBC7] hover:bg-[#EFEFEA] dark:hover:bg-[#1B221E] border border-[#DDDAD0] dark:border-[#28312C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">History</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onOpenDriveModal}
          title={
            driveStatus === 'needs_reconnect'
              ? 'Google Drive needs reconnect'
              : driveAutoBackupEnabled && driveStatus !== 'disconnected'
                ? 'Google Drive auto-backup active'
                : 'Google Drive archive backup'
          }
          aria-label="Google Drive backup"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            driveStatus === 'needs_reconnect'
              ? 'border-[#DFC99B] dark:border-[#524322] bg-[#FBF7EC] dark:bg-[#231E12] text-[#8C5E14] dark:text-[#E5B869]'
              : driveAutoBackupEnabled &&
                  (driveStatus === 'backed_up' ||
                    driveStatus === 'ready' ||
                    driveStatus === 'backing_up')
                ? 'border-[#C5DDD0] dark:border-[#2B4739] bg-[#EBF4EF] dark:bg-[#16261F] text-[#164E3F] dark:text-[#6AB89A]'
                : 'border-[#DDDAD0] dark:border-[#28312C] text-[#3E3D38] dark:text-[#C5CCC7] hover:bg-[#EFEFEA] dark:hover:bg-[#1B221E]'
          }`}
        >
          <HardDrive className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">
            {driveStatus === 'backing_up'
              ? 'Backing up…'
              : driveStatus === 'needs_reconnect'
                ? 'Reconnect Drive'
                : 'Drive'}
          </span>
        </button>

        {hasActiveNote && viewMode !== 'kanban' && (
          <div className="flex items-center gap-1 border-l border-[#E2E0D8] dark:border-[#242B27] pl-2">
            <button
              type="button"
              onClick={handleExportMd}
              title="Download as Markdown (.md)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-[#3E3D38] dark:text-[#C5CCC7] hover:bg-[#EFEFEA] dark:hover:bg-[#1B221E] border border-[#DDDAD0] dark:border-[#28312C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {exportedType === 'md' ? (
                <Check className="w-3.5 h-3.5 text-[#164E3F] dark:text-[#6AB89A]" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>.md</span>
            </button>
            <button
              type="button"
              onClick={handleExportHtml}
              title="Download as standalone HTML (.html)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-white bg-[#164E3F] hover:bg-[#113D31] dark:bg-[#2D6A4F] dark:hover:bg-[#388060] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {exportedType === 'html' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <FileCode2 className="w-3.5 h-3.5" />
              )}
              <span>Export HTML</span>
            </button>
          </div>
        )}

        {/* Focus Mode Toggle */}
        <button
          type="button"
          onClick={onToggleFocusMode}
          title={focusMode ? 'Exit Focus Mode (Esc)' : 'Distraction-Free Focus Mode'}
          aria-label={focusMode ? 'Exit focus mode' : 'Enter focus mode'}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            focusMode
              ? 'bg-[#E6EFEA] text-[#164E3F] dark:bg-[#1C2D25] dark:text-[#74C6A3] border border-[#B9D6C8] dark:border-[#2F4A3D]'
              : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4] hover:bg-[#EFEFEA] dark:hover:bg-[#1B221E]'
          }`}
        >
          {focusMode ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
          <span className="hidden lg:inline">{focusMode ? 'Exit Focus' : 'Focus'}</span>
        </button>

        {/* Theme Switch */}
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light paper theme' : 'Switch to dark ink theme'}
          aria-label={theme === 'dark' ? 'Switch to light paper theme' : 'Switch to dark ink theme'}
          className="p-1.5 rounded-md text-[#6B6A64] hover:text-[#141413] hover:bg-[#EFEFEA] dark:text-[#8E9690] dark:hover:text-[#F4F6F4] dark:hover:bg-[#1B221E] transition-colors shrink-0 cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
