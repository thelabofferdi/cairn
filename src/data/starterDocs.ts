import type { Folder, Note } from '../types';

const now = Date.now();

export function createStarterFolders(ownerId = 'local'): Folder[] {
  return [
    {
      id: 'folder-handbook',
      ownerId,
      name: 'Folio Method',
      parentId: '',
      order: 1,
      createdAt: now - 86400000 * 5,
      updatedAt: now - 86400000 * 2,
    },
    {
      id: 'folder-engineering',
      ownerId,
      name: 'System Architecture',
      parentId: '',
      order: 2,
      createdAt: now - 86400000 * 4,
      updatedAt: now - 86400000,
    },
    {
      id: 'folder-api',
      ownerId,
      name: 'Protocol Specs',
      parentId: 'folder-engineering',
      order: 1,
      createdAt: now - 86400000 * 3,
      updatedAt: now - 3600000 * 8,
    },
    {
      id: 'folder-notes',
      ownerId,
      name: 'Field Notes',
      parentId: '',
      order: 3,
      createdAt: now - 86400000 * 2,
      updatedAt: now - 3600000 * 4,
    },
  ];
}

export function createStarterNotes(ownerId = 'local'): Note[] {
  return [
    {
      id: 'note-welcome',
      ownerId,
      title: 'The Folio Method',
      folderId: 'folder-handbook',
      tags: ['essay', 'workflow', 'markdown'],
      isPinned: true,
      createdAt: now - 86400000 * 5,
      updatedAt: now - 3600000 * 2,
      content: `Every serious note deserves the clarity of a printed broadsheet. **Folio** rejects endless nested cards and cluttered toolbars in favor of a calm four-part document architecture: **Index**, **Body**, **Marginalia**, and **Connections**.

> Good writing separates the main argument from supporting commentary. Keep prose disciplined in the primary column and let marginalia carry caveats, questions, and open actions.

## How Documents Connect

Unlike isolated files, folios form an interconnected archive. Reference any other document inline using double brackets — for example [[Session & Token Architecture]] or [[Offline-First Sync Notes]].

The **Margin Rail** automatically surfaces:

- **Incoming Backlinks** — See every document across your workspace that cites the active folio.
- **Extracted Marginalia** — Blockquotes appear as numbered editorial side-notes for rapid scanning.
- **Interactive Action Ledger** — Checklists stay actionable in the margin without losing your reading position.

## Essential Controls

| Shortcut or Control | Purpose |
| :--- | :--- |
| \`Cmd/Ctrl + K\` | Instant full-text search across titles, tags, and body excerpts |
| \`Cmd/Ctrl + \\\\\` | Collapse the archival index for uninterrupted writing |
| \`[[Title]]\` | Link to an existing folio or spawn a new one on click |
| \`TOC\` | Parse headings into a customizable Table of Contents |
| \`History\` | Inspect line-by-line diffs and restore previous revisions |

## Workspace Checklist

- [x] Organize folios inside the collapsible archival index
- [x] Link related concepts with [[Writing Crisp Technical Prose]]
- [ ] Review [[Session & Token Architecture]] before release sign-off
- [ ] Export final broadsheet to standalone HTML`,
    },
    {
      id: 'note-auth-spec',
      ownerId,
      title: 'Session & Token Architecture',
      folderId: 'folder-api',
      tags: ['spec', 'api', 'security'],
      isPinned: true,
      createdAt: now - 86400000 * 3,
      updatedAt: now - 3600000 * 5,
      content: `This specification defines how edge nodes verify short-lived access tokens and enforce scoped permissions without identity-store round-trips. Related context is outlined in [[Offline-First Sync Notes]].

> Token verification must remain stateless at the perimeter; revocation relies on tight expiry windows and rotating signing keys.

## Request Lifecycle

1. Client presents a signed bearer token in the \`Authorization\` header.
2. Edge middleware validates signature, expiry (\`exp\`), and issuer claims.
3. Downstream handlers inspect scoped claims before mutating workspace records.

\`\`\`typescript
export interface SessionClaims {
  sub: string;
  workspaceId: string;
  scopes: Array<'notes:read' | 'notes:write'>;
  exp: number;
}

export async function verifyRequest(authHeader?: string): Promise<SessionClaims> {
  if (!authHeader?.startsWith('Bearer ')) {
    throw new Error('Missing bearer credentials');
  }
  const token = authHeader.slice(7).trim();
  return decodeAndValidateJwt(token);
}
\`\`\`

## Status & Recovery Matrix

| HTTP Status | Code | Recovery Strategy |
| :--- | :--- | :--- |
| \`401\` | \`TOKEN_EXPIRED\` | Refresh session silently and retry once |
| \`403\` | \`INSUFFICIENT_SCOPE\` | Prompt user for elevated workspace permission |
| \`429\` | \`RATE_LIMITED\` | Respect \`Retry-After\` header with exponential backoff |

## Open Verification Items

- [x] Enforce strict token expiration validation
- [ ] Benchmark JWKS cache warm-up latency`,
    },
    {
      id: 'note-sync-protocol',
      ownerId,
      title: 'Offline-First Sync Notes',
      folderId: 'folder-engineering',
      tags: ['decision', 'architecture', 'sync'],
      isPinned: false,
      createdAt: now - 86400000 * 2,
      updatedAt: now - 3600000 * 12,
      content: `Local edits must remain instantaneous regardless of network latency. By buffering keystrokes in memory and debouncing remote mutations, the editor remains responsive while preserving durability. See [[Session & Token Architecture]] for credential handling and [[The Folio Method]] for workspace structure.

> Always decouple local typing responsiveness from remote persistence latency.

### Architectural Decisions

- **Immediate Local Echo**: State updates happen synchronously on keystroke.
- **Debounced Persistence**: Remote writes coalesce over a \`1200ms\` window to eliminate redundant chatter.
- **Immutable Snapshots**: Version checkpoints record meaningful milestones without bloating live documents.

\`\`\`bash
# Validate TypeScript types and security rules
npm run lint
npx eslint firestore.rules
\`\`\``,
    },
    {
      id: 'note-reading-notes',
      ownerId,
      title: 'Writing Crisp Technical Prose',
      folderId: 'folder-notes',
      tags: ['field-note', 'writing'],
      isPinned: false,
      createdAt: now - 86400000,
      updatedAt: now - 3600000 * 18,
      content: `Clear engineering writing treats the reader's attention as a scarce resource. This field note pairs with [[The Folio Method]].

> Precision in language mirrors precision in system boundaries.

### Three Questions Before Publishing

1. **What problem does this solve?** State the context in the opening two sentences.
2. **What are the constraints?** Document trade-offs explicitly rather than burying them in footnotes.
3. **What is the next action?** End specs with concrete owners, decisions, or open questions.

### Editorial Cadence

- [x] Strip filler qualifiers from section headings
- [ ] Link adjacent specifications with \`[[Wiki-Links]]\``,
    },
  ];
}
