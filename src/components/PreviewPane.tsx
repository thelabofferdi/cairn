import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  CheckSquare,
  ListTree,
  Plus,
  Square,
  X,
} from 'lucide-react';
import type { Note } from '../types';
import {
  extractHeadings,
  extractMarginNotes,
  extractTasks,
  extractWikiLinks,
  FOLIO_ROLES,
  getFolioRole,
  renderMarkdownToHtml,
} from '../lib/markdown';

interface PreviewPaneProps {
  note: Note;
  folioCode: string;
  allNotes: Note[];
  folderPath: string;
  focusMode: boolean;
  isSplitView: boolean;
  onNavigateWikiLink: (targetTitle: string) => void;
  onToggleTaskLine: (lineOneBased: number) => void;
  onScrollSync?: (scrollRatio: number) => void;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
}

export function PreviewPane({
  note,
  folioCode,
  allNotes,
  folderPath,
  focusMode,
  isSplitView,
  onNavigateWikiLink,
  onToggleTaskLine,
  onScrollSync,
  scrollContainerRef,
}: PreviewPaneProps) {
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [marginDrawerOpen, setMarginDrawerOpen] = useState(false);
  const [readProgress, setReadProgress] = useState(0);
  const articleRef = useRef<HTMLElement | null>(null);

  const renderedHtml = useMemo(() => renderMarkdownToHtml(note.content), [note.content]);
  const headings = useMemo(() => extractHeadings(note.content), [note.content]);
  const marginNotes = useMemo(() => extractMarginNotes(note.content), [note.content]);
  const tasks = useMemo(() => extractTasks(note.content), [note.content]);
  const outgoingLinks = useMemo(() => extractWikiLinks(note.content), [note.content]);

  const roleInfo = useMemo(() => {
    const roleId = getFolioRole(note.tags);
    return roleId ? FOLIO_ROLES.find((r) => r.id === roleId) ?? null : null;
  }, [note.tags]);

  const roleTagSet = useMemo(() => new Set(FOLIO_ROLES.map((r) => r.tag)), []);
  const displayTags = useMemo(
    () => note.tags.filter((t) => !roleTagSet.has(t)),
    [note.tags, roleTagSet]
  );

  // Compute incoming backlinks from other notes citing [[This Note]]
  const backlinks = useMemo(() => {
    const currentTitleLower = (note.title || '').trim().toLowerCase();
    if (!currentTitleLower) return [];
    return allNotes.filter((other) => {
      if (other.id === note.id) return false;
      const links = extractWikiLinks(other.content);
      return links.some((target) => target.toLowerCase() === currentTitleLower);
    });
  }, [allNotes, note.id, note.title]);

  const noteTitleLookup = useMemo(() => {
    const map = new Map<string, Note>();
    for (const n of allNotes) {
      map.set((n.title || '').trim().toLowerCase(), n);
    }
    return map;
  }, [allNotes]);

  const marginItemCount =
    backlinks.length + outgoingLinks.length + marginNotes.length + tasks.length;

  // Enable copy buttons on <pre> blocks and interactive checkboxes inside rendered prose
  useEffect(() => {
    const container = articleRef.current;
    if (!container) return;

    const preElements = container.querySelectorAll('pre');
    preElements.forEach((pre) => {
      if (pre.querySelector('.folio-copy-btn')) return;
      pre.style.position = 'relative';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        'folio-copy-btn absolute top-2.5 right-2.5 px-2 py-1 text-[11px] font-sans font-medium rounded bg-[#232A26] hover:bg-[#2F3933] text-[#E6EBE8] border border-[#36413B] transition-colors cursor-pointer';
      btn.textContent = 'Copy';
      btn.addEventListener('click', () => {
        const code = pre.querySelector('code')?.textContent || pre.textContent || '';
        navigator.clipboard?.writeText(code).then(() => {
          btn.textContent = 'Copied';
          setTimeout(() => {
            btn.textContent = 'Copy';
          }, 1400);
        });
      });
      pre.appendChild(btn);
    });

    // Make task checkboxes interactive in preview
    const checkboxes = container.querySelectorAll('input[type="checkbox"]');
    checkboxes.forEach((cb, index) => {
      cb.removeAttribute('disabled');
      const task = tasks[index];
      if (!task) return;
      cb.addEventListener('change', (ev) => {
        ev.preventDefault();
        onToggleTaskLine(task.line);
      });
    });
  }, [renderedHtml, tasks, onToggleTaskLine]);

  // Reset scroll progress when switching notes
  useEffect(() => {
    setReadProgress(0);
  }, [note.id]);

  const handleArticleClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = (e.target as HTMLElement).closest('a.folio-wikilink');
    if (target) {
      e.preventDefault();
      const wikiTarget = target.getAttribute('data-wikilink');
      if (wikiTarget) {
        onNavigateWikiLink(wikiTarget);
      }
    }
  };

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll > 0) {
      const ratio = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
      setReadProgress(ratio);
      if (onScrollSync) onScrollSync(ratio);
    } else {
      setReadProgress(0);
    }
  };

  const scrollToHeading = (id: string) => {
    const el = articleRef.current?.querySelector(`[id="${CSS.escape(id)}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setOutlineOpen(false);
  };

  const formattedDate = new Date(note.updatedAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const showPersistentMargin = !isSplitView && !focusMode;

  const marginRailContent = (
    <div className="space-y-6 text-xs">
      {/* Connections (Backlinks & Outgoing Wiki-Links) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between border-b border-[#E8E5DC] dark:border-[#232A26] pb-1.5">
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B6A64] dark:text-[#8E9690]">
            Connections
          </span>
          <span className="font-mono text-[10px] text-[#8C8A82] tabular-nums">
            {backlinks.length + outgoingLinks.length}
          </span>
        </div>

        {backlinks.length === 0 && outgoingLinks.length === 0 ? (
          <p className="text-[11px] text-[#8C8A82] dark:text-[#68716B] leading-relaxed">
            Use <span className="font-mono">[[Title]]</span> to link folios into a shared archive.
          </p>
        ) : (
          <div className="space-y-3">
            {backlinks.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-[#6B6A64] dark:text-[#8E9690]">
                  Referenced In
                </div>
                {backlinks.map((bl) => (
                  <button
                    key={bl.id}
                    type="button"
                    onClick={() => onNavigateWikiLink(bl.title)}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-left text-[#164E3F] dark:text-[#74C6A3] hover:bg-[#EFEFEA] dark:hover:bg-[#19201D] transition-colors cursor-pointer"
                  >
                    <span className="truncate font-medium">{bl.title}</span>
                    <ArrowUpRight className="w-3 h-3 shrink-0 opacity-75" />
                  </button>
                ))}
              </div>
            )}

            {outgoingLinks.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-[#6B6A64] dark:text-[#8E9690]">
                  Outgoing Links
                </div>
                {outgoingLinks.map((target) => {
                  const exists = noteTitleLookup.has(target.toLowerCase());
                  return (
                    <button
                      key={target}
                      type="button"
                      onClick={() => onNavigateWikiLink(target)}
                      title={exists ? `Open ${target}` : `Create folio "${target}"`}
                      className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-left text-[#31302C] dark:text-[#C9CFCB] hover:bg-[#EFEFEA] dark:hover:bg-[#19201D] transition-colors cursor-pointer"
                    >
                      <span className="truncate">{target}</span>
                      {exists ? (
                        <ArrowUpRight className="w-3 h-3 shrink-0 text-[#164E3F] dark:text-[#6AB89A]" />
                      ) : (
                        <Plus className="w-3 h-3 shrink-0 text-[#8C8A82]" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Extracted Marginalia (Blockquotes) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between border-b border-[#E8E5DC] dark:border-[#232A26] pb-1.5">
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B6A64] dark:text-[#8E9690]">
            Marginalia
          </span>
          <span className="font-mono text-[10px] text-[#8C8A82] tabular-nums">
            {marginNotes.length}
          </span>
        </div>

        {marginNotes.length === 0 ? (
          <p className="text-[11px] text-[#8C8A82] dark:text-[#68716B] leading-relaxed">
            Blockquotes (<span className="font-mono">&gt; note</span>) surface here as numbered editorial notes.
          </p>
        ) : (
          <div className="space-y-3">
            {marginNotes.map((item) => (
              <div key={item.index} className="space-y-0.5">
                <div className="font-mono text-[10px] text-[#164E3F] dark:text-[#6AB89A] tabular-nums">
                  {String(item.index).padStart(2, '0')}. · L{item.line}
                </div>
                <p className="font-display italic text-[12.5px] leading-relaxed text-[#3E3D38] dark:text-[#C5CBC7]">
                  “{item.text}”
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Interactive Action Ledger */}
      {tasks.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between border-b border-[#E8E5DC] dark:border-[#232A26] pb-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B6A64] dark:text-[#8E9690]">
              Action Ledger
            </span>
            <span className="font-mono text-[10px] text-[#8C8A82] tabular-nums">
              {tasks.filter((t) => t.checked).length}/{tasks.length}
            </span>
          </div>
          <div className="space-y-1.5">
            {tasks.map((task) => (
              <button
                key={task.line}
                type="button"
                onClick={() => onToggleTaskLine(task.line)}
                className="w-full flex items-start gap-2 text-left py-1 px-1.5 rounded hover:bg-[#EFEFEA] dark:hover:bg-[#19201D] transition-colors cursor-pointer"
              >
                {task.checked ? (
                  <CheckSquare className="w-3.5 h-3.5 text-[#164E3F] dark:text-[#6AB89A] shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-[#8C8A82] shrink-0 mt-0.5" />
                )}
                <span
                  className={`text-[12px] leading-snug ${
                    task.checked
                      ? 'line-through text-[#8C8A82] dark:text-[#68716B]'
                      : 'text-[#31302C] dark:text-[#D5DBD7]'
                  }`}
                >
                  {task.text}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );

  return (
    <div className="relative h-full flex bg-white dark:bg-[#131715]">
      {/* Thin Reading-Depth Hairline */}
      <div className="absolute top-0 left-0 right-0 h-[2px] bg-transparent z-20 pointer-events-none">
        <div
          className="h-full bg-[#164E3F] dark:bg-[#52B788] transition-[width] duration-75"
          style={{ width: `${Math.round(readProgress * 100)}%` }}
        />
      </div>

      {/* Main Broadsheet Column */}
      <div className="relative flex-1 min-w-0 flex flex-col">
        {/* Top-Right Floating Outline & Margin Toggles */}
        <div className="absolute top-3.5 right-4 z-10 flex items-center gap-1.5">
          {headings.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setOutlineOpen((v) => !v);
                  setMarginDrawerOpen(false);
                }}
                title="Document Outline"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-[#FBFBF9]/95 dark:bg-[#171C19]/95 border border-[#DDDAD0] dark:border-[#28312C] text-[#4A4944] dark:text-[#C5CBC7] hover:text-[#141413] dark:hover:text-white shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ListTree className="w-3.5 h-3.5" />
                <span>Outline</span>
                <span className="font-mono text-[10px] text-[#8C8A82] tabular-nums">
                  {headings.length}
                </span>
              </button>

              {outlineOpen && (
                <div className="absolute right-0 mt-1.5 w-64 max-h-80 overflow-y-auto rounded-lg bg-[#FBFBF9] dark:bg-[#171C19] border border-[#DBD8CE] dark:border-[#28312C] shadow-lg p-2">
                  <div className="flex items-center justify-between px-2 py-1 mb-1 border-b border-[#ECEAE4] dark:border-[#232A26]">
                    <span className="text-xs font-semibold text-[#31302C] dark:text-[#D5DBD7]">
                      Section Index
                    </span>
                    <button
                      type="button"
                      onClick={() => setOutlineOpen(false)}
                      className="p-0.5 text-[#8C8A82] hover:text-[#141413] dark:hover:text-white cursor-pointer"
                      aria-label="Close outline"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <nav className="space-y-0.5">
                    {headings.map((h) => (
                      <button
                        key={`${h.id}-${h.line}`}
                        type="button"
                        onClick={() => scrollToHeading(h.id)}
                        style={{ paddingLeft: `${(h.level - 1) * 10 + 8}px` }}
                        className="w-full text-left py-1 pr-2 text-xs text-[#4A4944] dark:text-[#A4ACA7] hover:text-[#141413] dark:hover:text-white hover:bg-[#EFEFEA] dark:hover:bg-[#1E2521] rounded truncate transition-colors cursor-pointer"
                      >
                        {h.text}
                      </button>
                    ))}
                  </nav>
                </div>
              )}
            </div>
          )}

          {!showPersistentMargin && !focusMode && (
            <button
              type="button"
              onClick={() => {
                setMarginDrawerOpen((v) => !v);
                setOutlineOpen(false);
              }}
              title="Toggle Margin Rail (Connections & Marginalia)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                marginDrawerOpen
                  ? 'bg-[#164E3F] text-white border-[#164E3F] dark:bg-[#2D6A4F] dark:border-[#2D6A4F]'
                  : 'bg-[#FBFBF9]/95 dark:bg-[#171C19]/95 border-[#DDDAD0] dark:border-[#28312C] text-[#4A4944] dark:text-[#C5CBC7] hover:text-[#141413] dark:hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Margin</span>
              {marginItemCount > 0 && (
                <span className="font-mono text-[10px] opacity-80 tabular-nums">
                  {marginItemCount}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Toggleable Margin Popover in Split View */}
        {!showPersistentMargin && marginDrawerOpen && (
          <div className="absolute top-12 right-4 z-20 w-72 max-h-[75vh] overflow-y-auto rounded-lg bg-[#FBFBF9] dark:bg-[#151A17] border border-[#DBD8CE] dark:border-[#28312C] shadow-xl p-4">
            {marginRailContent}
          </div>
        )}

        {/* Scrollable Folio Sheet */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-6 sm:px-10 lg:px-14 py-9"
        >
          <div className={`mx-auto ${focusMode ? 'max-w-[74ch]' : 'max-w-[68ch]'}`}>
            {/* Archival Broadsheet Masthead */}
            <div className="mb-7">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tracking-wider text-[#6B6A64] dark:text-[#8E9690] mb-2.5">
                <span className="text-[#164E3F] dark:text-[#6AB89A] font-medium">
                  {folioCode}
                </span>
                {roleInfo && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="uppercase">{roleInfo.label}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{folderPath || 'Unfiled'}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formattedDate}</span>
                {displayTags.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{displayTags.map((t) => `#${t}`).join(' · ')}</span>
                  </>
                )}
              </div>

              <h1 className="font-display text-2xl sm:text-[2.15rem] font-bold tracking-tight leading-[1.18] text-[#141413] dark:text-[#F4F6F4] text-balance pb-4 border-b border-[#E2E0D8] dark:border-[#262D29]">
                {note.title || 'Untitled Folio'}
              </h1>
            </div>

            {note.content.trim().length === 0 ? (
              <p className="text-sm text-[#8C8A82] dark:text-[#68716B] italic">
                Begin composing in Markdown to render this folio broadsheet.
              </p>
            ) : (
              <article
                ref={articleRef}
                onClick={handleArticleClick}
                className="folio-prose pb-20"
                dangerouslySetInnerHTML={{ __html: renderedHtml }}
              />
            )}
          </div>
        </div>
      </div>

      {/* Persistent Asymmetric Margin Rail in Read Mode (lg+) */}
      {showPersistentMargin && (
        <aside
          aria-label="Margin notes and connections"
          className="hidden lg:block w-72 xl:w-80 shrink-0 border-l border-[#ECEAE4] dark:border-[#212824] bg-[#FBFBF9] dark:bg-[#111513] overflow-y-auto px-5 py-9"
        >
          {marginRailContent}
        </aside>
      )}
    </div>
  );
}
