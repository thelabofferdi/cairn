import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Archive,
  Check,
  Clock,
  ExternalLink,
  FolderOpen,
  HardDrive,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  DriveBackupFileMeta,
  DriveBackupStatus,
  FolioDriveArchivePayload,
} from '../types';
import {
  FOLIO_DRIVE_FOLDER_NAME,
  FOLIO_DRIVE_MASTER_FILENAME,
} from '../lib/googleDrive';

interface DriveBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  hasDriveToken: boolean;
  autoBackupEnabled: boolean;
  driveStatus: DriveBackupStatus;
  driveError: string | null;
  driveFolderUrl: string | null;
  lastBackupAt: number | null;
  driveFiles: DriveBackupFileMeta[];
  loadingFiles: boolean;
  workspaceCounts: {
    folders: number;
    notes: number;
    revisions: number;
  };
  onConnectDrive: (forceConsent?: boolean) => Promise<void>;
  onConfirmEnableAutoBackup: () => Promise<void>;
  onDisableAutoBackup: () => void;
  onCreateSnapshotNow: () => Promise<void>;
  onUpdateMasterNow: () => Promise<void>;
  onRefreshFiles: () => Promise<void>;
  onPreviewRestoreFile: (fileId: string) => Promise<FolioDriveArchivePayload>;
  onApplyRestoreArchive: (payload: FolioDriveArchivePayload) => Promise<void>;
  onDeleteDriveFile: (fileId: string) => Promise<void>;
}

type PendingConfirmation =
  | { kind: 'enable-autobackup' }
  | { kind: 'overwrite-master'; fileName: string }
  | { kind: 'delete-file'; file: DriveBackupFileMeta }
  | {
      kind: 'restore-file';
      file: DriveBackupFileMeta;
      payload: FolioDriveArchivePayload;
    };

function GoogleGIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-4 h-4 shrink-0"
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

function formatDateTime(value: string | number | null): string {
  if (!value) return 'Never';
  const date = typeof value === 'number' ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatBytes(size?: string): string {
  const bytes = Number(size);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isSafeHttpsUrl(url?: string | null): url is string {
  return Boolean(url && /^https:\/\//i.test(url));
}

export function DriveBackupModal({
  isOpen,
  onClose,
  user,
  hasDriveToken,
  autoBackupEnabled,
  driveStatus,
  driveError,
  driveFolderUrl,
  lastBackupAt,
  driveFiles,
  loadingFiles,
  workspaceCounts,
  onConnectDrive,
  onConfirmEnableAutoBackup,
  onDisableAutoBackup,
  onCreateSnapshotNow,
  onUpdateMasterNow,
  onRefreshFiles,
  onPreviewRestoreFile,
  onApplyRestoreArchive,
  onDeleteDriveFile,
}: DriveBackupModalProps) {
  const [connecting, setConnecting] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [localFeedback, setLocalFeedback] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingConfirmation | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setPendingConfirm(null);
      setLocalFeedback(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (pendingConfirm) {
          setPendingConfirm(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, onClose, pendingConfirm]);

  if (!isOpen) return null;

  const masterExists = driveFiles.some(
    (f) => f.name === FOLIO_DRIVE_MASTER_FILENAME
  );

  const handleConnectClick = async (forceConsent = false) => {
    setConnecting(true);
    setLocalFeedback(null);
    try {
      await onConnectDrive(forceConsent);
    } catch (err) {
      setLocalFeedback(
        err instanceof Error
          ? err.message
          : 'Could not link Google Drive account.'
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleToggleAutoBackup = () => {
    if (autoBackupEnabled) {
      onDisableAutoBackup();
      return;
    }
    setPendingConfirm({ kind: 'enable-autobackup' });
  };

  const handleRequestUpdateMaster = async () => {
    if (masterExists) {
      setPendingConfirm({
        kind: 'overwrite-master',
        fileName: FOLIO_DRIVE_MASTER_FILENAME,
      });
      return;
    }
    setBusyAction('master');
    try {
      await onUpdateMasterNow();
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateSnapshot = async () => {
    setBusyAction('snapshot');
    setLocalFeedback(null);
    try {
      await onCreateSnapshotNow();
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrepareRestore = async (file: DriveBackupFileMeta) => {
    setBusyAction(`inspect:${file.id}`);
    setLocalFeedback(null);
    try {
      const payload = await onPreviewRestoreFile(file.id);
      setPendingConfirm({ kind: 'restore-file', file, payload });
    } catch (err) {
      setLocalFeedback(
        err instanceof Error ? err.message : 'Unable to read backup file.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    const action = pendingConfirm;
    setBusyAction('confirm');
    setLocalFeedback(null);

    try {
      if (action.kind === 'enable-autobackup') {
        await onConfirmEnableAutoBackup();
      } else if (action.kind === 'overwrite-master') {
        await onUpdateMasterNow();
      } else if (action.kind === 'delete-file') {
        await onDeleteDriveFile(action.file.id);
      } else if (action.kind === 'restore-file') {
        await onApplyRestoreArchive(action.payload);
        setLocalFeedback(
          `Restored ${action.payload.stats.noteCount} folios and ${action.payload.stats.revisionCount} historical revisions.`
        );
      }
      setPendingConfirm(null);
    } catch (err) {
      setLocalFeedback(
        err instanceof Error ? err.message : 'Action could not be completed.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-backup-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-[#FBFBF9] dark:bg-[#131715] border border-[#DBD8CE] dark:border-[#242B27] rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E0D8] dark:border-[#242B27] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-[#E6EFEA] dark:bg-[#1C2D25] border border-[#C6DDD1] dark:border-[#2D473A] flex items-center justify-center shrink-0">
              <HardDrive className="w-4 h-4 text-[#164E3F] dark:text-[#6AB89A]" />
            </div>
            <div className="min-w-0">
              <h2
                id="drive-backup-title"
                className="font-display text-lg font-semibold text-[#141413] dark:text-[#F4F6F4] truncate"
              >
                Google Drive Archive Backup
              </h2>
              <p className="text-xs text-[#6B6A64] dark:text-[#8E9690] truncate">
                Link your Google account to auto-back up folders, folios &amp; full revision history
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Drive backup settings"
            className="p-1.5 rounded-md text-[#6B6A64] hover:text-[#141413] hover:bg-[#EFEFEA] dark:text-[#8E9690] dark:hover:text-[#F4F6F4] dark:hover:bg-[#1B221E] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Account & Drive Connection Card */}
          <section className="p-4 rounded-lg border border-[#E2E0D8] dark:border-[#242B27] bg-white dark:bg-[#171C19] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#7A7870] dark:text-[#7E8781]">
                  Linked Google Account
                </div>
                {user ? (
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-sm font-medium text-[#141413] dark:text-[#F4F6F4] truncate">
                      {user.displayName || user.email}
                    </span>
                    {user.email && user.displayName && (
                      <span className="text-xs text-[#6B6A64] dark:text-[#8E9690] truncate">
                        ({user.email})
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-[#5A5954] dark:text-[#8E9691]">
                    Not linked yet — link your Google account to store backups in Google Drive.
                  </p>
                )}
              </div>

              {!user || !hasDriveToken ? (
                <button
                  type="button"
                  disabled={connecting}
                  onClick={() => handleConnectClick(Boolean(user && !hasDriveToken))}
                  className="inline-flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium rounded-md bg-white dark:bg-[#1E2521] border border-[#C9C6BA] dark:border-[#323D37] text-[#1F1F1F] dark:text-[#F4F6F4] hover:bg-[#F7F7F4] dark:hover:bg-[#252E29] shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <GoogleGIcon />
                  <span>
                    {connecting
                      ? 'Connecting…'
                      : user
                        ? 'Reconnect Google Drive'
                        : 'Sign in with Google'}
                  </span>
                </button>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#164E3F] dark:text-[#6AB89A]">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Drive linked</span>
                  </span>
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={() => handleConnectClick(true)}
                    className="px-2.5 py-1 text-xs rounded-md border border-[#DDDAD0] dark:border-[#28312C] text-[#5A5954] dark:text-[#8E9691] hover:bg-[#EFEFEA] dark:hover:bg-[#1E2521] transition-colors cursor-pointer"
                  >
                    Switch account
                  </button>
                </div>
              )}
            </div>

            {user && !hasDriveToken && (
              <p className="text-xs text-[#7B5A1E] dark:text-[#D8B467] bg-[#FBF6EA] dark:bg-[#241E11] border border-[#EAE0C3] dark:border-[#3E331A] rounded-md px-3 py-2">
                For your security, Google Drive session access resets when the page reloads. Click <strong>Reconnect Google Drive</strong> to resume automatic backups.
              </p>
            )}

            {/* Archive Coverage Stats */}
            <div className="pt-2 border-t border-[#ECEAE2] dark:border-[#222925] grid grid-cols-3 gap-3 text-center">
              <div className="py-1.5">
                <div className="font-mono text-base font-semibold tabular-nums text-[#141413] dark:text-[#F4F6F4]">
                  {workspaceCounts.folders}
                </div>
                <div className="text-[11px] text-[#6B6A64] dark:text-[#8E9690]">
                  Folders
                </div>
              </div>
              <div className="py-1.5 border-x border-[#ECEAE2] dark:border-[#222925]">
                <div className="font-mono text-base font-semibold tabular-nums text-[#141413] dark:text-[#F4F6F4]">
                  {workspaceCounts.notes}
                </div>
                <div className="text-[11px] text-[#6B6A64] dark:text-[#8E9690]">
                  Folios
                </div>
              </div>
              <div className="py-1.5">
                <div className="font-mono text-base font-semibold tabular-nums text-[#164E3F] dark:text-[#6AB89A]">
                  {workspaceCounts.revisions}
                </div>
                <div className="text-[11px] text-[#6B6A64] dark:text-[#8E9690]">
                  History revisions
                </div>
              </div>
            </div>
          </section>

          {/* Auto-Backup Controls */}
          <section className="p-4 rounded-lg border border-[#E2E0D8] dark:border-[#242B27] bg-white dark:bg-[#171C19] space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F4F6F4]">
                    Automatic Full History Backup
                  </h3>
                  {autoBackupEnabled && hasDriveToken && (
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[#164E3F] dark:text-[#6AB89A]">
                      {driveStatus === 'backing_up' ? 'Syncing…' : 'Active'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#5A5954] dark:text-[#8E9691] leading-relaxed">
                  Automatically updates <code className="font-mono">{FOLIO_DRIVE_MASTER_FILENAME}</code> inside your{' '}
                  <span className="font-medium text-[#141413] dark:text-[#E2E5E2]">
                    {FOLIO_DRIVE_FOLDER_NAME}
                  </span>{' '}
                  folder whenever notes, folders, or version history snapshots change.
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={autoBackupEnabled}
                disabled={!hasDriveToken}
                onClick={handleToggleAutoBackup}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  autoBackupEnabled
                    ? 'bg-[#164E3F] dark:bg-[#2D6A4F] border-[#164E3F] dark:border-[#2D6A4F]'
                    : 'bg-[#E5E3DB] dark:bg-[#242B27] border-[#D0CDC2] dark:border-[#323C36]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    autoBackupEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECEAE2] dark:border-[#222925] text-xs text-[#6B6A64] dark:text-[#8E9690]">
              <div className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Last Drive backup: {formatDateTime(lastBackupAt)}</span>
              </div>

              {isSafeHttpsUrl(driveFolderUrl) && (
                <a
                  href={driveFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#164E3F] dark:text-[#6AB89A] hover:underline"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Open folder in Drive</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {hasDriveToken && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleCreateSnapshot}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#164E3F] hover:bg-[#113D31] dark:bg-[#2D6A4F] dark:hover:bg-[#388060] text-white transition-colors cursor-pointer disabled:opacity-55"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>
                    {busyAction === 'snapshot'
                      ? 'Saving snapshot…'
                      : 'Create Drive Snapshot'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleRequestUpdateMaster}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#DDDAD0] dark:border-[#28312C] text-[#3E3D38] dark:text-[#C5CCC7] hover:bg-[#EFEFEA] dark:hover:bg-[#1E2521] transition-colors cursor-pointer disabled:opacity-55"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>
                    {busyAction === 'master'
                      ? 'Updating archive…'
                      : masterExists
                        ? 'Update Main Archive'
                        : 'Save Main Archive'}
                  </span>
                </button>
              </div>
            )}
          </section>

          {/* Errors / Feedback */}
          {(driveError || localFeedback) && (
            <div
              className={`px-3.5 py-2.5 rounded-md border text-xs flex items-start gap-2 ${
                driveError
                  ? 'bg-[#FAF1EF] dark:bg-[#231412] border-[#E3C4BE] dark:border-[#4A2520] text-[#9A342B] dark:text-[#F09A91]'
                  : 'bg-[#EBF4EF] dark:bg-[#16261F] border-[#C5DDD0] dark:border-[#2B4739] text-[#164E3F] dark:text-[#6AB89A]'
              }`}
            >
              {driveError ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <Check className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{driveError || localFeedback}</span>
            </div>
          )}

          {/* Explicit Confirmation Card for Mutating / Destructive Operations */}
          {pendingConfirm && (
            <section
              role="alertdialog"
              aria-labelledby="drive-confirm-title"
              className="p-4 rounded-lg border border-[#D7C49E] dark:border-[#524322] bg-[#FBF7EC] dark:bg-[#1F1A10] space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#8C5E14] dark:text-[#E5B869] shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <h4
                    id="drive-confirm-title"
                    className="text-sm font-semibold text-[#141413] dark:text-[#F4F6F4]"
                  >
                    {pendingConfirm.kind === 'enable-autobackup' &&
                      'Enable automatic Google Drive backups?'}
                    {pendingConfirm.kind === 'overwrite-master' &&
                      `Overwrite "${pendingConfirm.fileName}" on Google Drive?`}
                    {pendingConfirm.kind === 'delete-file' &&
                      `Delete "${pendingConfirm.file.name}" from Google Drive?`}
                    {pendingConfirm.kind === 'restore-file' &&
                      `Restore archive from "${pendingConfirm.file.name}"?`}
                  </h4>
                  <p className="text-[#4B4942] dark:text-[#C5C0B4] leading-relaxed">
                    {pendingConfirm.kind === 'enable-autobackup' &&
                      `Folio will create the "${FOLIO_DRIVE_FOLDER_NAME}" folder (if needed) and automatically update "${FOLIO_DRIVE_MASTER_FILENAME}" with all ${workspaceCounts.folders} folders, ${workspaceCounts.notes} folios, and ${workspaceCounts.revisions} historical revisions whenever changes are saved.`}
                    {pendingConfirm.kind === 'overwrite-master' &&
                      `This will replace the existing contents of "${pendingConfirm.fileName}" in Google Drive with your current ${workspaceCounts.notes} folios and ${workspaceCounts.revisions} version history snapshots.`}
                    {pendingConfirm.kind === 'delete-file' &&
                      `This permanently deletes "${pendingConfirm.file.name}" from your Google Drive "${FOLIO_DRIVE_FOLDER_NAME}" folder. Local or cloud workspace notes will not be deleted.`}
                    {pendingConfirm.kind === 'restore-file' &&
                      `This backup contains ${pendingConfirm.payload.stats.folderCount} folders, ${pendingConfirm.payload.stats.noteCount} folios, and ${pendingConfirm.payload.stats.revisionCount} historical revisions (saved ${formatDateTime(pendingConfirm.payload.exportedAt)}). Restoring will upsert these folders, folios, and revision snapshots into your active workspace.`}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busyAction === 'confirm'}
                  onClick={() => setPendingConfirm(null)}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#CCC9BE] dark:border-[#343C37] text-[#3E3D38] dark:text-[#C5CCC7] hover:bg-white dark:hover:bg-[#1B221E] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyAction === 'confirm'}
                  onClick={executeConfirmedAction}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md text-white transition-colors cursor-pointer disabled:opacity-60 ${
                    pendingConfirm.kind === 'delete-file'
                      ? 'bg-[#A12C24] hover:bg-[#82221B]'
                      : 'bg-[#164E3F] hover:bg-[#113D31] dark:bg-[#2D6A4F] dark:hover:bg-[#388060]'
                  }`}
                >
                  {busyAction === 'confirm'
                    ? 'Applying…'
                    : pendingConfirm.kind === 'delete-file'
                      ? 'Confirm Delete'
                      : pendingConfirm.kind === 'restore-file'
                        ? 'Confirm Restore'
                        : 'Confirm & Proceed'}
                </button>
              </div>
            </section>
          )}

          {/* Drive Backups List */}
          {hasDriveToken && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6B6A64] dark:text-[#8E9690]">
                  Saved Backups in Google Drive
                </h3>
                <button
                  type="button"
                  disabled={loadingFiles}
                  onClick={() => void onRefreshFiles()}
                  className="inline-flex items-center gap-1 text-xs text-[#5A5954] dark:text-[#8E9691] hover:text-[#141413] dark:hover:text-[#F4F6F4] cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`}
                  />
                  <span>Refresh</span>
                </button>
              </div>

              {driveFiles.length === 0 ? (
                <div className="p-4 rounded-lg border border-dashed border-[#D9D7CE] dark:border-[#242B27] text-center text-xs text-[#6B6A64] dark:text-[#8E9690]">
                  {loadingFiles
                    ? 'Loading Drive backups…'
                    : 'No backups found in Drive yet. Enable auto-backup or create a snapshot above.'}
                </div>
              ) : (
                <div className="divide-y divide-[#ECEAE2] dark:divide-[#222925] rounded-lg border border-[#E2E0D8] dark:border-[#242B27] bg-white dark:bg-[#171C19]">
                  {driveFiles.map((file) => {
                    const isMaster = file.name === FOLIO_DRIVE_MASTER_FILENAME;
                    const sizeStr = formatBytes(file.size);
                    return (
                      <div
                        key={file.id}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-medium text-[#141413] dark:text-[#F4F6F4] truncate">
                              {file.name}
                            </span>
                            {isMaster && (
                              <span className="font-mono text-[10px] uppercase tracking-wider text-[#164E3F] dark:text-[#6AB89A]">
                                Master
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#6B6A64] dark:text-[#8E9690] flex items-center gap-2">
                            <span>{formatDateTime(file.modifiedTime)}</span>
                            {sizeStr && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {sizeStr}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isSafeHttpsUrl(file.webViewLink) && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open in Google Drive"
                              className="p-1.5 rounded-md text-[#6B6A64] hover:text-[#141413] dark:text-[#8E9690] dark:hover:text-[#F4F6F4] hover:bg-[#EFEFEA] dark:hover:bg-[#1E2521] transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handlePrepareRestore(file)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[#DDDAD0] dark:border-[#28312C] text-[#3E3D38] dark:text-[#C5CCC7] hover:bg-[#EFEFEA] dark:hover:bg-[#1E2521] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>
                              {busyAction === `inspect:${file.id}`
                                ? 'Reading…'
                                : 'Restore'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              setPendingConfirm({ kind: 'delete-file', file })
                            }
                            title="Delete backup from Drive"
                            aria-label={`Delete ${file.name}`}
                            className="p-1.5 rounded-md text-[#8C5B55] hover:text-[#9A342B] dark:text-[#B57B74] dark:hover:text-[#F09A91] hover:bg-[#FAF1EF] dark:hover:bg-[#2A1715] transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
