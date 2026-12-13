import type { Note, ThemeMode } from '../types';
import { renderMarkdownToHtml } from './markdown';

function slugifyFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'untitled-note';
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportNoteAsMarkdown(note: Note, folderPath?: string): void {
  const lines: string[] = ['---'];
  lines.push(`title: "${note.title.replace(/"/g, '\\"')}"`);
  if (folderPath) {
    lines.push(`folder: "${folderPath.replace(/"/g, '\\"')}"`);
  }
  if (note.tags.length > 0) {
    lines.push(`tags: [${note.tags.map((t) => `"${t.replace(/"/g, '\\"')}"`).join(', ')}]`);
  }
  lines.push(`updated: "${new Date(note.updatedAt).toISOString()}"`);
  lines.push('---', '');

  const hasH1AtStart = /^\s*#\s+/.test(note.content);
  const body = hasH1AtStart ? note.content : `# ${note.title}\n\n${note.content}`;
  const fullMarkdown = `${lines.join('\n')}${body}\n`;

  triggerFileDownload(`${slugifyFilename(note.title)}.md`, fullMarkdown, 'text/markdown;charset=utf-8');
}

export function exportNoteAsHtml(
  note: Note,
  folderPath?: string,
  theme: ThemeMode = 'light'
): void {
  const renderedBody = renderMarkdownToHtml(note.content);
  const formattedDate = new Date(note.updatedAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const metaParts: string[] = [];
  if (folderPath) metaParts.push(escapeHtmlAttr(folderPath));
  if (note.tags.length > 0) metaParts.push(note.tags.map((t) => `#${escapeHtmlAttr(t)}`).join(' · '));
  metaParts.push(`Updated ${escapeHtmlAttr(formattedDate)}`);

  const isDark = theme === 'dark';
  const bg = isDark ? '#0D100F' : '#F7F7F4';
  const paper = isDark ? '#131715' : '#FFFFFF';
  const text = isDark ? '#E2E5E2' : '#262623';
  const heading = isDark ? '#F4F6F4' : '#141413';
  const muted = isDark ? '#919A94' : '#6B6A64';
  const border = isDark ? '#262D29' : '#E2E0D8';
  const surface = isDark ? '#19201D' : '#EFEFEA';
  const link = isDark ? '#6AB89A' : '#164E3F';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlAttr(note.title)}</title>
  <style>
    :root { color-scheme: ${isDark ? 'dark' : 'light'}; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 3rem 1.5rem;
      background: ${bg};
      color: ${text};
      font-family: -apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", "Segoe UI", sans-serif;
      line-height: 1.78;
      -webkit-font-smoothing: antialiased;
    }
    main {
      max-width: 780px;
      margin: 0 auto;
      background: ${paper};
      border: 1px solid ${border};
      border-radius: 6px;
      padding: 3.25rem 3.5rem;
    }
    .doc-meta {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.75rem;
      letter-spacing: 0.04em;
      color: ${muted};
      margin-bottom: 0.85rem;
    }
    .doc-title {
      font-family: Georgia, "Fraunces", serif;
      font-size: 2.35rem;
      line-height: 1.15;
      letter-spacing: -0.025em;
      color: ${heading};
      margin: 0 0 2rem 0;
      padding-bottom: 1.15rem;
      border-bottom: 1px solid ${border};
    }
    h1, h2, h3, h4 {
      color: ${heading};
      letter-spacing: -0.02em;
      line-height: 1.25;
      margin-top: 2.15rem;
      margin-bottom: 0.8rem;
    }
    h1 { font-family: Georgia, "Fraunces", serif; font-size: 1.8rem; }
    h2 { font-family: Georgia, "Fraunces", serif; font-size: 1.4rem; padding-bottom: 0.35rem; border-bottom: 1px solid ${border}; }
    h3 { font-size: 1.075rem; }
    p { margin: 0 0 1.1rem 0; }
    a { color: ${link}; text-decoration: underline; text-underline-offset: 3px; }
    ul, ol { margin: 0 0 1.1rem 0; padding-left: 1.5rem; }
    li { margin-bottom: 0.35rem; }
    blockquote {
      margin: 1.5rem 0;
      padding: 1rem 0.25rem;
      border-top: 1px solid ${border};
      border-bottom: 1px solid ${border};
      font-family: Georgia, "Fraunces", serif;
      font-size: 1.05rem;
      font-style: italic;
      color: ${text};
    }
    blockquote p:last-child { margin-bottom: 0; }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.84em;
      background: ${surface};
      border: 1px solid ${border};
      padding: 0.1rem 0.35rem;
      border-radius: 4px;
    }
    pre {
      margin: 1.35rem 0;
      padding: 1.05rem 1.2rem;
      background: #171A18;
      color: #E6EBE8;
      border: 1px solid #282E2A;
      border-radius: 6px;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.84rem;
      line-height: 1.62;
    }
    pre code { background: transparent; border: none; padding: 0; color: inherit; }
    pre .hljs-comment, pre .hljs-quote { color: #7C857E; font-style: italic; }
    pre .hljs-keyword, pre .hljs-selector-tag { color: #84D2B4; }
    pre .hljs-string, pre .hljs-doctag { color: #B7E4C7; }
    pre .hljs-number, pre .hljs-literal, pre .hljs-attr { color: #E9C46A; }
    pre .hljs-title, pre .hljs-section, pre .hljs-name, pre .hljs-type, pre .hljs-built_in { color: #A8DADC; }
    table { width: 100%; border-collapse: collapse; margin: 1.35rem 0; font-size: 0.875rem; font-variant-numeric: tabular-nums; }
    th, td { border-bottom: 1px solid ${border}; padding: 0.6rem 0.75rem; text-align: left; }
    th { background: ${surface}; color: ${heading}; font-weight: 600; border-top: 1px solid ${border}; }
    hr { border: none; border-top: 1px solid ${border}; margin: 2.25rem 0; }
    @media print {
      body { background: #FFFFFF; color: #141413; padding: 0; }
      main { border: none; padding: 0; max-width: 100%; }
    }
  </style>
</head>
<body>
  <main>
    <div class="doc-meta">${metaParts.join(' &middot; ')}</div>
    <h1 class="doc-title">${escapeHtmlAttr(note.title)}</h1>
    ${renderedBody}
  </main>
</body>
</html>`;

  triggerFileDownload(`${slugifyFilename(note.title)}.html`, html, 'text/html;charset=utf-8');
}
