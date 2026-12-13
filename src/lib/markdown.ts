import { Marked, type RendererObject, type TokenizerAndRendererExtension } from 'marked';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js';
import type { Note } from '../types';

export interface HeadingItem {
  id: string;
  text: string;
  level: number;
  line: number;
}

export interface TocOptions {
  maxDepth: number;
  includeH1: boolean;
  ordered: boolean;
  includeHeader: boolean;
}

export interface MarginNoteItem {
  index: number;
  text: string;
  line: number;
}

export interface TaskItem {
  text: string;
  checked: boolean;
  line: number;
}

export interface SearchMatch {
  note: Note;
  score: number;
  snippet: string;
  matchedInTitle: boolean;
  matchedInTags: boolean;
}

export type FolioRole = 'spec' | 'essay' | 'note' | 'decision';

export const FOLIO_ROLES: Array<{ id: FolioRole; label: string; tag: string }> = [
  { id: 'essay', label: 'Essay', tag: 'essay' },
  { id: 'spec', label: 'Spec', tag: 'spec' },
  { id: 'note', label: 'Field Note', tag: 'field-note' },
  { id: 'decision', label: 'Decision', tag: 'decision' },
];

export function getFolioRole(tags: string[]): FolioRole | null {
  for (const role of FOLIO_ROLES) {
    if (tags.includes(role.tag)) return role.id;
  }
  return null;
}

export function formatFolioCode(index: number): string {
  return `FOL. ${String(index + 1).padStart(2, '0')}`;
}

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-') || 'section';
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const wikiLinkExtension: TokenizerAndRendererExtension = {
  name: 'wikiLink',
  level: 'inline',
  start(src: string) {
    return src.indexOf('[[');
  },
  tokenizer(src: string) {
    const match = /^\[\[([^[\]|]+?)(?:\|([^[\]]+?))?\]\]/.exec(src);
    if (match) {
      return {
        type: 'wikiLink',
        raw: match[0],
        target: match[1].trim(),
        label: (match[2] || match[1]).trim(),
      };
    }
    return undefined;
  },
  renderer(token) {
    const target = escapeHtml(String(token.target || ''));
    const label = escapeHtml(String(token.label || token.target || ''));
    return `<a href="#wikilink" class="folio-wikilink" data-wikilink="${target}">↗ ${label}</a>`;
  },
};

function createMarkedInstance(): Marked {
  const headingCounts = new Map<string, number>();

  const renderer: RendererObject = {
    heading({ tokens, depth }) {
      const textHtml = this.parser.parseInline(tokens);
      const plainText = textHtml.replace(/<[^>]*>/g, '');
      const baseSlug = slugifyHeading(plainText);
      const count = headingCounts.get(baseSlug) ?? 0;
      headingCounts.set(baseSlug, count + 1);
      const id = count === 0 ? baseSlug : `${baseSlug}-${count}`;
      return `<h${depth} id="${escapeHtml(id)}">${textHtml}</h${depth}>\n`;
    },
    code({ text, lang }) {
      const language = lang && hljs.getLanguage(lang) ? lang : undefined;
      let highlighted: string;
      try {
        highlighted = language
          ? hljs.highlight(text, { language }).value
          : hljs.highlightAuto(text).value;
      } catch {
        highlighted = escapeHtml(text);
      }
      const langClass = language ? ` language-${escapeHtml(language)}` : '';
      const langAttr = language ? ` data-lang="${escapeHtml(language)}"` : '';
      return `<pre${langAttr}><code class="hljs${langClass}">${highlighted}</code></pre>\n`;
    },
    link({ href, title, tokens }) {
      const textHtml = this.parser.parseInline(tokens);
      const safeHref = href || '#';
      const isExternal = /^https?:\/\//i.test(safeHref);
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      const relAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a href="${escapeHtml(safeHref)}"${titleAttr}${relAttr}>${textHtml}</a>`;
    },
  };

  const instance = new Marked({
    gfm: true,
    breaks: false,
  });
  instance.use({ extensions: [wikiLinkExtension], renderer });
  return instance;
}

export function renderMarkdownToHtml(markdown: string): string {
  const markedInstance = createMarkedInstance();
  const rawHtml = markedInstance.parse(markdown || '') as string;

  return DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: ['target', 'rel', 'data-lang', 'data-wikilink', 'class', 'id', 'checked', 'disabled', 'type'],
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus'],
  });
}

export function extractWikiLinks(markdown: string): string[] {
  const links: string[] = [];
  const seen = new Set<string>();
  const text = (markdown || '').replace(/```[\s\S]*?```/g, '');
  const regex = /\[\[([^[\]|]+?)(?:\|[^[\]]+?)?\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const target = match[1].trim();
    const key = target.toLowerCase();
    if (target && !seen.has(key)) {
      seen.add(key);
      links.push(target);
    }
  }
  return links;
}

export function extractMarginNotes(markdown: string): MarginNoteItem[] {
  const items: MarginNoteItem[] = [];
  const lines = (markdown || '').split('\n');
  let inCodeFence = false;
  let buffer: string[] = [];
  let startLine = 0;

  const flush = () => {
    if (buffer.length > 0) {
      const joined = buffer.join(' ').replace(/\s+/g, ' ').trim();
      if (joined) {
        items.push({ index: items.length + 1, text: joined, line: startLine });
      }
      buffer = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      flush();
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    const match = /^\s*>\s?(.*)$/.exec(line);
    if (match) {
      if (buffer.length === 0) startLine = i + 1;
      const cleaned = match[1].replace(/[*_`[\]]/g, '').trim();
      if (cleaned) buffer.push(cleaned);
    } else {
      flush();
    }
  }
  flush();
  return items;
}

export function extractTasks(markdown: string): TaskItem[] {
  const tasks: TaskItem[] = [];
  const lines = (markdown || '').split('\n');
  let inCodeFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    const match = /^\s*[-*]\s\[([ xX])\]\s+(.+)$/.exec(line);
    if (match) {
      tasks.push({
        checked: match[1].toLowerCase() === 'x',
        text: match[2].replace(/[`*_~]/g, '').trim(),
        line: i + 1,
      });
    }
  }
  return tasks;
}

export function toggleTaskAtLine(markdown: string, lineOneBased: number): string {
  const lines = (markdown || '').split('\n');
  const idx = lineOneBased - 1;
  if (idx < 0 || idx >= lines.length) return markdown;
  lines[idx] = lines[idx].replace(/^(\s*[-*]\s\[)([ xX])(\]\s+)/, (_m, p1, state, p3) => {
    const nextState = String(state).toLowerCase() === 'x' ? ' ' : 'x';
    return `${p1}${nextState}${p3}`;
  });
  return lines.join('\n');
}

export function extractHeadings(markdown: string): HeadingItem[] {
  const headings: HeadingItem[] = [];
  const lines = (markdown || '').split('\n');
  let inCodeFence = false;
  const counts = new Map<string, number>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    const match = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (match) {
      const level = match[1].length;
      const text = match[2].replace(/[`*_~[\]]/g, '').trim();
      const base = slugifyHeading(text);
      const count = counts.get(base) ?? 0;
      counts.set(base, count + 1);
      const id = count === 0 ? base : `${base}-${count}`;
      headings.push({ id, text, level, line: i + 1 });
    }
  }
  return headings;
}

export function generateTocMarkdown(
  headings: HeadingItem[],
  options: TocOptions
): string {
  const filtered = headings.filter(
    (h) => h.level <= options.maxDepth && (options.includeH1 || h.level > 1)
  );
  if (filtered.length === 0) return '';

  const minLevel = Math.min(...filtered.map((h) => h.level));
  const counters = new Map<number, number>();

  const lines = filtered.map((heading) => {
    const indentLevel = Math.max(0, heading.level - minLevel);
    const indent = '  '.repeat(indentLevel);

    if (options.ordered) {
      for (const key of counters.keys()) {
        if (key > indentLevel) counters.delete(key);
      }
      const nextIndex = (counters.get(indentLevel) ?? 0) + 1;
      counters.set(indentLevel, nextIndex);
      return `${indent}${nextIndex}. [${heading.text}](#${heading.id})`;
    }

    return `${indent}- [${heading.text}](#${heading.id})`;
  });

  if (options.includeHeader) {
    return `## Table of Contents\n\n${lines.join('\n')}`;
  }
  return lines.join('\n');
}

export function getDocumentStats(content: string): {
  words: number;
  characters: number;
  readingMinutes: number;
} {
  const trimmed = (content || '').trim();
  if (!trimmed) {
    return { words: 0, characters: 0, readingMinutes: 0 };
  }
  const plain = trimmed
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/[#>*_~\-[\]()]/g, ' ');
  const words = plain
    .split(/\s+/)
    .filter((w) => w.length > 0).length;
  const characters = content.length;
  const readingMinutes = Math.max(1, Math.ceil(words / 220));
  return { words, characters, readingMinutes };
}

export function searchNotes(notes: Note[], rawQuery: string): SearchMatch[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return [];
  const terms = query.split(/\s+/).filter(Boolean);

  const results: SearchMatch[] = [];

  for (const note of notes) {
    const titleLower = note.title.toLowerCase();
    const contentLower = note.content.toLowerCase();
    const tagsLower = note.tags.map((t) => t.toLowerCase());

    const matchesAll = terms.every(
      (term) =>
        titleLower.includes(term) ||
        contentLower.includes(term) ||
        tagsLower.some((t) => t.includes(term))
    );

    if (!matchesAll) continue;

    let score = 0;
    let matchedInTitle = false;
    let matchedInTags = false;

    for (const term of terms) {
      if (titleLower.includes(term)) {
        score += titleLower.startsWith(term) ? 12 : 8;
        matchedInTitle = true;
      }
      if (tagsLower.some((t) => t.includes(term))) {
        score += 5;
        matchedInTags = true;
      }
      if (contentLower.includes(term)) {
        score += 3;
      }
    }
    if (note.isPinned) score += 1;

    const primaryTerm = terms[0];
    const idx = contentLower.indexOf(primaryTerm);
    let snippet = '';
    if (idx !== -1) {
      const start = Math.max(0, idx - 42);
      const end = Math.min(note.content.length, idx + primaryTerm.length + 78);
      const rawSlice = note.content
        .slice(start, end)
        .replace(/\s+/g, ' ')
        .trim();
      snippet = `${start > 0 ? '…' : ''}${rawSlice}${end < note.content.length ? '…' : ''}`;
    } else {
      const preview = note.content
        .replace(/[#>*`]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 110);
      snippet = preview + (note.content.length > 110 ? '…' : '');
    }

    results.push({
      note,
      score,
      snippet,
      matchedInTitle,
      matchedInTags,
    });
  }

  return results.sort((a, b) => b.score - a.score || b.note.updatedAt - a.note.updatedAt);
}

export interface DiffLine {
  type: 'equal' | 'added' | 'removed';
  text: string;
}

export function computeLineDiff(fromText: string, toText: string): DiffLine[] {
  const a = (fromText || '').split('\n');
  const b = (toText || '').split('\n');

  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }

  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);

  const result: DiffLine[] = [];
  for (let i = 0; i < prefix; i++) {
    result.push({ type: 'equal', text: a[i] });
  }

  if (midA.length * midB.length > 160000) {
    for (const line of midA) result.push({ type: 'removed', text: line });
    for (const line of midB) result.push({ type: 'added', text: line });
  } else {
    const m = midA.length;
    const n = midB.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () =>
      new Array<number>(n + 1).fill(0)
    );

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (midA[i] === midB[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        result.push({ type: 'equal', text: midA[i] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        result.push({ type: 'removed', text: midA[i] });
        i++;
      } else {
        result.push({ type: 'added', text: midB[j] });
        j++;
      }
    }
    while (i < m) {
      result.push({ type: 'removed', text: midA[i++] });
    }
    while (j < n) {
      result.push({ type: 'added', text: midB[j++] });
    }
  }

  for (let i = a.length - suffix; i < a.length; i++) {
    result.push({ type: 'equal', text: a[i] });
  }

  return result;
}
