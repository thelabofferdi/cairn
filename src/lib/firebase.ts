import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { BLUEPRINT_LIMITS } from '../types';

const app = initializeApp(firebaseConfig);
const configuredDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-6adaae83-7899-45f1-b7aa-875944973681';
export const db = getFirestore(app, configuredDatabaseId);
export const auth = getAuth(app);

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/tasks.readonly',
] as const;

const googleProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: 'select_account' });

const workspaceConsentProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  workspaceConsentProvider.addScope(scope);
}
workspaceConsentProvider.setCustomParameters({ prompt: 'consent select_account' });

// Strictly in-memory OAuth access token cache (never persisted to localStorage/sessionStorage)
let cachedWorkspaceAccessToken: string | null = null;
let cachedWorkspaceTokenExpiresAt = 0;

export function getWorkspaceAccessToken(): string | null {
  if (!cachedWorkspaceAccessToken) return null;
  if (Date.now() >= cachedWorkspaceTokenExpiresAt) {
    cachedWorkspaceAccessToken = null;
    cachedWorkspaceTokenExpiresAt = 0;
    return null;
  }
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
  cachedWorkspaceTokenExpiresAt = 0;
}

// Backward-compatible aliases used by existing Drive backup hooks
export const getDriveAccessToken = getWorkspaceAccessToken;
export const clearDriveAccessToken = clearWorkspaceAccessToken;

function storeWorkspaceTokenFromCredential(accessToken?: string | null): string | null {
  if (!accessToken) return null;
  cachedWorkspaceAccessToken = accessToken;
  // Google OAuth access tokens typically live 60m; refresh cleanly at 50m
  cachedWorkspaceTokenExpiresAt = Date.now() + 50 * 60 * 1000;
  return cachedWorkspaceAccessToken;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  storeWorkspaceTokenFromCredential(credential?.accessToken);
  return result.user;
}

export async function connectGoogleDriveAccount(
  forceConsent = false
): Promise<{ user: User; accessToken: string }> {
  const provider = forceConsent ? workspaceConsentProvider : googleProvider;
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = storeWorkspaceTokenFromCredential(credential?.accessToken);
  if (!token) {
    throw new Error(
      'Google Workspace permission token was not returned. Please approve access in the popup.'
    );
  }
  return { user: result.user, accessToken: token };
}

export const connectGoogleWorkspaceAccount = connectGoogleDriveAccount;

export async function signOutUser(): Promise<void> {
  clearWorkspaceAccessToken();
  await signOut(auth);
}

export function createSafeId(prefix = 'id'): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const raw = `${prefix}_${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return raw.slice(0, BLUEPRINT_LIMITS.ID_MAX_LENGTH);
}

export function sanitizeFolderName(name: string): string {
  const trimmed = name.trim().slice(0, BLUEPRINT_LIMITS.FOLDER_NAME_MAX_LENGTH);
  return trimmed.length >= BLUEPRINT_LIMITS.FOLDER_NAME_MIN_LENGTH ? trimmed : 'Untitled Folder';
}

export function sanitizeNoteTitle(title: string): string {
  const trimmed = title.trim().slice(0, BLUEPRINT_LIMITS.NOTE_TITLE_MAX_LENGTH);
  return trimmed.length >= BLUEPRINT_LIMITS.NOTE_TITLE_MIN_LENGTH ? trimmed : 'Untitled Note';
}

export function sanitizeNoteContent(content: string): string {
  return content.slice(0, BLUEPRINT_LIMITS.NOTE_CONTENT_MAX_LENGTH);
}

export function sanitizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const rawTag of tags) {
    const tag = rawTag
      .trim()
      .toLowerCase()
      .replace(/^#+/, '')
      .slice(0, BLUEPRINT_LIMITS.TAG_MAX_LENGTH);
    if (tag.length >= BLUEPRINT_LIMITS.TAG_MIN_LENGTH && !seen.has(tag)) {
      seen.add(tag);
      cleaned.push(tag);
      if (cleaned.length >= BLUEPRINT_LIMITS.NOTE_TAGS_MAX_COUNT) break;
    }
  }
  return cleaned;
}

export function sanitizeOptionalId(id: string): string {
  if (!id || !BLUEPRINT_LIMITS.OPTIONAL_ID_REGEX.test(id)) return '';
  return id.slice(0, BLUEPRINT_LIMITS.ID_MAX_LENGTH);
}

export function toMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return Date.now();
}
