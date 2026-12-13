import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, CornerDownLeft, ListTree, X } from 'lucide-react';
import {
  extractHeadings,
  generateTocMarkdown,
  type HeadingItem,
  type TocOptions,
} from '../lib/markdown';

export type TocPlacement = 'top' | 'cursor';

interface TocGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  noteTitle: string;
  markdownContent: string;
  onInsertToc: (tocMarkdown: string, placement: TocPlacement) => void;
  onJumpToHeading: (heading: HeadingItem) => void;
}

export function TocGeneratorModal({
  isOpen,
  onClose,
  noteTitle,
  markdownContent,
  onInsertToc,
  onJumpToHeading,
}: TocGeneratorModalProps) {
  const [options, setOptions] = useState<TocOptions>({
    maxDepth: 3,
    includeH1: true,
    ordered: false,
    includeHeader: true,
  });
  const [placement, setPlacement] = useState<TocPlacement>('top');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [isOpen, onClose]);

  const allHeadings = useMemo(
    () => extractHeadings(markdownContent),
    [markdownContent]
  );

  const filteredHeadings = useMemo(
    () =>
      allHeadings.filter(
        (h) => h.level <= options.maxDepth && (options.includeH1 || h.level > 1)
      ),
    [allHeadings, options.maxDepth, options.includeH1]
  );

  const minLevel = useMemo(
    () =>
      filteredHeadings.length > 0
        ? Math.min(...filteredHeadings.map((h) => h.level))
        : 1,
    [filteredHeadings]
  );

  const generatedMarkdown = useMemo(
    () => generateTocMarkdown(allHeadings, options),
    [allHeadings, options]
  );

  if (!isOpen) return null;

  const handleCopy = () => {
    if (!generatedMarkdown) return;
    navigator.clipboard?.writeText(generatedMarkdown).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };

  const handleInsert = () => {
    if (!generatedMarkdown) return;
    onInsertToc(generatedMarkdown, placement);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="toc-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[#FBFBF9] dark:bg-[#131715] border border-[#DBD8CE] dark:border-[#262F2A] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E0D8] dark:border-[#242B27] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ListTree className="w-4 h-4 text-[#164E3F] dark:text-[#6AB89A] shrink-0" />
              <h2
                id="toc-modal-title"
                className="font-display text-base font-bold text-[#141413] dark:text-[#F4F6F4] truncate"
              >
                Table of Contents Generator
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#6B6A64] dark:text-[#8E9690] truncate">
              <span>{noteTitle || 'Untitled Folio'}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {filteredHeadings.length} of {allHeadings.length}{' '}
                {allHeadings.length === 1 ? 'heading' : 'headings'} selected
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-[#8C8A82] hover:text-[#141413] dark:hover:text-[#F4F6F4] hover:bg-[#EFEFEA] dark:hover:bg-[#1B221E] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Configuration Controls */}
        <div className="px-5 py-3 border-b border-[#E2E0D8] dark:border-[#242B27] bg-[#F4F3EE] dark:bg-[#111513] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="flex items-center p-0.5 rounded-lg bg-[#E6E4DC] dark:bg-[#181E1B]"
              role="group"
              aria-label="Heading depth"
            >
              {(
                [
                  { depth: 2, label: 'H1–H2' },
                  { depth: 3, label: 'H1–H3' },
                  { depth: 4, label: 'H1–H4' },
                  { depth: 6, label: 'All' },
                ] as const
              ).map((item) => (
                <button
                  key={item.depth}
                  type="button"
                  onClick={() =>
                    setOptions((prev) => ({ ...prev, maxDepth: item.depth }))
                  }
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    options.maxDepth === item.depth
                      ? 'bg-[#FBFBF9] dark:bg-[#232C27] text-[#141413] dark:text-[#F4F6F4] shadow-xs'
                      : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div
              className="flex items-center p-0.5 rounded-lg bg-[#E6E4DC] dark:bg-[#181E1B]"
              role="group"
              aria-label="List style"
            >
              <button
                type="button"
                onClick={() => setOptions((prev) => ({ ...prev, ordered: false }))}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !options.ordered
                    ? 'bg-[#FBFBF9] dark:bg-[#232C27] text-[#141413] dark:text-[#F4F6F4] shadow-xs'
                    : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
                }`}
              >
                Bulleted
              </button>
              <button
                type="button"
                onClick={() => setOptions((prev) => ({ ...prev, ordered: true }))}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  options.ordered
                    ? 'bg-[#FBFBF9] dark:bg-[#232C27] text-[#141413] dark:text-[#F4F6F4] shadow-xs'
                    : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
                }`}
              >
                Numbered
              </button>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs text-[#4A4944] dark:text-[#C5CBC7]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={options.includeH1}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, includeH1: e.target.checked }))
                }
                className="rounded accent-[#164E3F] dark:accent-[#52B788] cursor-pointer"
              />
              <span>Include H1</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={options.includeHeader}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    includeHeader: e.target.checked,
                  }))
                }
                className="rounded accent-[#164E3F] dark:accent-[#52B788] cursor-pointer"
              />
              <span>Include section heading</span>
            </label>
          </div>
        </div>

        {/* Body */}
        {filteredHeadings.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2">
            <p className="text-sm font-medium text-[#141413] dark:text-[#F4F6F4]">
              {allHeadings.length === 0
                ? 'No headings found in this folio'
                : 'No headings match the selected depth filter'}
            </p>
            <p className="text-xs text-[#6B6A64] dark:text-[#8E9690] max-w-md mx-auto leading-relaxed">
              {allHeadings.length === 0
                ? 'Add Markdown headings such as # Title or ## Section Name to automatically parse an outline and generate anchor links.'
                : 'Increase the heading depth or enable Include H1 above to include headings from this folio.'}
            </p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#E2E0D8] dark:divide-[#242B27] overflow-hidden">
            <div className="flex flex-col min-h-0 overflow-hidden bg-white dark:bg-[#131715]">
              <div className="px-4 py-2.5 border-b border-[#ECEAE4] dark:border-[#212824] flex items-center justify-between text-xs text-[#6B6A64] dark:text-[#8E9690] shrink-0">
                <span className="font-medium">Parsed Outline</span>
                <span>Click heading to jump</span>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-0.5 max-h-72 md:max-h-96">
                {filteredHeadings.map((heading) => {
                  const indent = Math.max(0, heading.level - minLevel) * 14;
                  return (
                    <button
                      key={`${heading.id}-${heading.line}`}
                      type="button"
                      onClick={() => {
                        onJumpToHeading(heading);
                        onClose();
                      }}
                      style={{ paddingLeft: `${indent + 8}px` }}
                      className="w-full flex items-center justify-between gap-3 pr-2.5 py-1.5 rounded-md text-left hover:bg-[#EFEFEA] dark:hover:bg-[#1B221E] transition-colors group cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] text-[#8C8A82] dark:text-[#68716B] shrink-0">
                          H{heading.level}
                        </span>
                        <span className="text-[13px] text-[#262623] dark:text-[#E2E5E2] group-hover:text-[#164E3F] dark:group-hover:text-[#6AB89A] truncate">
                          {heading.text}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-[#8C8A82] dark:text-[#68716B] tabular-nums shrink-0">
                        L{heading.line}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col min-h-0 overflow-hidden bg-[#F7F7F4] dark:bg-[#0F1311]">
              <div className="px-4 py-2.5 border-b border-[#ECEAE4] dark:border-[#212824] flex items-center justify-between text-xs text-[#6B6A64] dark:text-[#8E9690] shrink-0">
                <span className="font-medium">Generated Markdown</span>
                <span className="font-mono tabular-nums">
                  {generatedMarkdown.split('\n').length} lines
                </span>
              </div>
              <pre className="flex-1 overflow-y-auto p-4 font-mono text-xs leading-relaxed text-[#31302C] dark:text-[#C9CFCB] whitespace-pre-wrap break-words max-h-72 md:max-h-96 select-all">
                {generatedMarkdown}
              </pre>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[#E2E0D8] dark:border-[#242B27] bg-[#F4F3EE] dark:bg-[#111513] flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex items-center p-0.5 rounded-lg bg-[#E6E4DC] dark:bg-[#181E1B]"
            role="group"
            aria-label="Insert placement"
          >
            <button
              type="button"
              onClick={() => setPlacement('top')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                placement === 'top'
                  ? 'bg-[#FBFBF9] dark:bg-[#232C27] text-[#141413] dark:text-[#F4F6F4] shadow-xs'
                  : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
              }`}
            >
              Insert at Top
            </button>
            <button
              type="button"
              onClick={() => setPlacement('cursor')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                placement === 'cursor'
                  ? 'bg-[#FBFBF9] dark:bg-[#232C27] text-[#141413] dark:text-[#F4F6F4] shadow-xs'
                  : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
              }`}
            >
              Insert at Cursor
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!generatedMarkdown}
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md border border-[#D4D1C6] dark:border-[#2B3530] bg-[#FBFBF9] dark:bg-[#171C19] text-[#31302C] dark:text-[#D5DBD7] hover:bg-white dark:hover:bg-[#1E2521] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#164E3F] dark:text-[#6AB89A]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? 'Copied' : 'Copy Markdown'}</span>
            </button>

            <button
              type="button"
              disabled={!generatedMarkdown}
              onClick={handleInsert}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#164E3F] text-white hover:bg-[#113D31] dark:bg-[#2D6A4F] dark:hover:bg-[#388060] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
              <span>Insert into Folio</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
