import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  Bold,
  Italic,
  Strikethrough,
  Code,
  FileCode,
  Link2,
  Quote,
  List,
  ListOrdered,
  CheckSquare,
  Table,
  Minus,
  Heading1,
  Heading2,
  Pin,
  Trash2,
  Plus,
  X,
  Folder as FolderIcon,
  ArrowUpRight,
} from 'lucide-react';
import { BLUEPRINT_LIMITS, type Folder, type Note } from '../types';
import { FOLIO_ROLES, getDocumentStats, getFolioRole, type FolioRole } from '../lib/markdown';

interface FolderOption {
  id: string;
  label: string;
}

interface EditorPaneProps {
  note: Note;
  folioCode: string;
  folders: Folder[];
  focusMode: boolean;
  onUpdateTitle: (title: string) => void;
  onUpdateContent: (content: string) => void;
  onUpdateFolder: (folderId: string) => void;
  onUpdateTags: (tags: string[]) => void;
  onTogglePin: () => void;
  onDeleteNote: () => void;
  onScrollSync?: (scrollRatio: number) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

function buildFolderOptions(folders: Folder[]): FolderOption[] {
  const byParent = new Map<string, Folder[]>();
  for (const folder of folders) {
    const list = byParent.get(folder.parentId || '') || [];
    list.push(folder);
    byParent.set(folder.parentId || '', list);
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  }

  const options: FolderOption[] = [];
  const walk = (parentId: string, prefix: string) => {
    const children = byParent.get(parentId) || [];
    for (const child of children) {
      const label = prefix ? `${prefix} / ${child.name}` : child.name;
      options.push({ id: child.id, label });
      walk(child.id, label);
    }
  };
  walk('', '');
  return options;
}

export function EditorPane({
  note,
  folioCode,
  folders,
  focusMode,
  onUpdateTitle,
  onUpdateContent,
  onUpdateFolder,
  onUpdateTags,
  onTogglePin,
  onDeleteNote,
  onScrollSync,
  textareaRef,
}: EditorPaneProps) {
  const [tagInput, setTagInput] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const tagInputRef = useRef<HTMLInputElement | null>(null);

  const folderOptions = useMemo(() => buildFolderOptions(folders), [folders]);
  const stats = useMemo(() => getDocumentStats(note.content), [note.content]);
  const activeRole = useMemo(() => getFolioRole(note.tags), [note.tags]);
  const roleTagSet = useMemo(() => new Set(FOLIO_ROLES.map((r) => r.tag)), []);
  const customTags = useMemo(
    () => note.tags.filter((t) => !roleTagSet.has(t)),
    [note.tags, roleTagSet]
  );

  const handleSelectRole = (roleId: FolioRole) => {
    const chosen = FOLIO_ROLES.find((r) => r.id === roleId);
    if (!chosen) return;
    const withoutRoles = note.tags.filter((t) => !roleTagSet.has(t));
    if (activeRole === roleId) {
      onUpdateTags(withoutRoles);
    } else {
      onUpdateTags([chosen.tag, ...withoutRoles].slice(0, BLUEPRINT_LIMITS.NOTE_TAGS_MAX_COUNT));
    }
  };

  const applySelectionTransform = (
    transform: (
      selected: string,
      before: string,
      after: string
    ) => { nextText: string; selectStart: number; selectEnd: number }
  ) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const value = note.content;
    const before = value.slice(0, start);
    const selected = value.slice(start, end);
    const after = value.slice(end);

    const { nextText, selectStart, selectEnd } = transform(selected, before, after);
    onUpdateContent(nextText.slice(0, BLUEPRINT_LIMITS.NOTE_CONTENT_MAX_LENGTH));

    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(selectStart, selectEnd);
    });
  };

  const wrapInline = (prefix: string, suffix: string, placeholder: string) => {
    applySelectionTransform((selected, before, after) => {
      const content = selected || placeholder;
      const nextText = `${before}${prefix}${content}${suffix}${after}`;
      const selectStart = before.length + prefix.length;
      const selectEnd = selectStart + content.length;
      return { nextText, selectStart, selectEnd };
    });
  };

  const prefixLine = (linePrefix: string, placeholder: string) => {
    applySelectionTransform((selected, before, after) => {
      const lastNewline = before.lastIndexOf('\n');
      const lineStart = lastNewline === -1 ? 0 : lastNewline + 1;
      const head = before.slice(0, lineStart);
      const currentLinePrefix = before.slice(lineStart);
      const target = selected || placeholder;
      const insertion = `${linePrefix}${currentLinePrefix}${target}`;
      const nextText = `${head}${insertion}${after}`;
      const selectStart = head.length + linePrefix.length + currentLinePrefix.length;
      const selectEnd = selectStart + target.length;
      return { nextText, selectStart, selectEnd };
    });
  };

  const insertBlock = (snippet: string, cursorOffsetFromEnd = 0) => {
    applySelectionTransform((_selected, before, after) => {
      const needsLeadingNewline = before.length > 0 && !before.endsWith('\n\n');
      const lead = before.length === 0 ? '' : before.endsWith('\n') ? '\n' : '\n\n';
      const trail = after.length === 0 || after.startsWith('\n') ? '' : '\n\n';
      const prefix = needsLeadingNewline ? lead : '';
      const nextText = `${before}${prefix}${snippet}${trail}${after}`;
      const pos = before.length + prefix.length + snippet.length - cursorOffsetFromEnd;
      return { nextText, selectStart: pos, selectEnd: pos };
    });
  };

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = e.metaKey || e.ctrlKey;

    if (mod && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      wrapInline('**', '**', 'bold text');
      return;
    }

    if (mod && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      wrapInline('*', '*', 'italic text');
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      applySelectionTransform((selected, before, after) => {
        if (selected.includes('\n')) {
          const indented = selected
            .split('\n')
            .map((line) => `  ${line}`)
            .join('\n');
          return {
            nextText: `${before}${indented}${after}`,
            selectStart: before.length,
            selectEnd: before.length + indented.length,
          };
        }
        const nextText = `${before}  ${selected}${after}`;
        const pos = before.length + 2;
        return { nextText, selectStart: pos, selectEnd: pos };
      });
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      const el = textareaRef.current;
      if (!el) return;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      if (start !== end) return;

      const before = note.content.slice(0, start);
      const after = note.content.slice(end);
      const lineStart = before.lastIndexOf('\n') + 1;
      const currentLine = before.slice(lineStart);

      const checklistMatch = /^(\s*-\s\[[ xX]\]\s)(.*)$/.exec(currentLine);
      const bulletMatch = /^(\s*[-*]\s)(.*)$/.exec(currentLine);
      const orderedMatch = /^(\s*)(\d+)\.\s(.*)$/.exec(currentLine);

      if (checklistMatch) {
        e.preventDefault();
        if (!checklistMatch[2].trim()) {
          const nextText = `${before.slice(0, lineStart)}${after}`;
          onUpdateContent(nextText);
          requestAnimationFrame(() => textareaRef.current?.setSelectionRange(lineStart, lineStart));
        } else {
          const prefix = `\n${checklistMatch[1].replace(/\[[xX]\]/, '[ ]')}`;
          onUpdateContent(`${before}${prefix}${after}`);
          const pos = before.length + prefix.length;
          requestAnimationFrame(() => textareaRef.current?.setSelectionRange(pos, pos));
        }
        return;
      }

      if (bulletMatch) {
        e.preventDefault();
        if (!bulletMatch[2].trim()) {
          const nextText = `${before.slice(0, lineStart)}${after}`;
          onUpdateContent(nextText);
          requestAnimationFrame(() => textareaRef.current?.setSelectionRange(lineStart, lineStart));
        } else {
          const prefix = `\n${bulletMatch[1]}`;
          onUpdateContent(`${before}${prefix}${after}`);
          const pos = before.length + prefix.length;
          requestAnimationFrame(() => textareaRef.current?.setSelectionRange(pos, pos));
        }
        return;
      }

      if (orderedMatch) {
        e.preventDefault();
        if (!orderedMatch[3].trim()) {
          const nextText = `${before.slice(0, lineStart)}${after}`;
          onUpdateContent(nextText);
          requestAnimationFrame(() => textareaRef.current?.setSelectionRange(lineStart, lineStart));
        } else {
          const nextNum = parseInt(orderedMatch[2], 10) + 1;
          const prefix = `\n${orderedMatch[1]}${nextNum}. `;
          onUpdateContent(`${before}${prefix}${after}`);
          const pos = before.length + prefix.length;
          requestAnimationFrame(() => textareaRef.current?.setSelectionRange(pos, pos));
        }
      }
    }
  };

  const commitTag = () => {
    const cleaned = tagInput
      .trim()
      .toLowerCase()
      .replace(/^#+/, '')
      .replace(/,/g, '')
      .slice(0, BLUEPRINT_LIMITS.TAG_MAX_LENGTH);
    if (
      cleaned.length >= BLUEPRINT_LIMITS.TAG_MIN_LENGTH &&
      !note.tags.includes(cleaned) &&
      note.tags.length < BLUEPRINT_LIMITS.NOTE_TAGS_MAX_COUNT
    ) {
      onUpdateTags([...note.tags, cleaned]);
    }
    setTagInput('');
    setAddingTag(false);
  };

  const removeTag = (tagToRemove: string) => {
    onUpdateTags(note.tags.filter((t) => t !== tagToRemove));
  };

  const handleScroll = () => {
    if (!onScrollSync || !textareaRef.current) return;
    const el = textareaRef.current;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll > 0) {
      onScrollSync(el.scrollTop / maxScroll);
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#F7F7F4] dark:bg-[#0D100F]">
      {/* Folio Manuscript Header */}
      <div
        className={`shrink-0 px-6 sm:px-8 pt-6 pb-3.5 border-b border-[#E2E0D8] dark:border-[#242B27] ${
          focusMode ? 'max-w-[74ch] w-full mx-auto border-b-0 pt-10' : ''
        }`}
      >
        {!focusMode && (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] tracking-wider text-[#6B6A64] dark:text-[#8E9690]">
              {folioCode}
            </span>
            {/* Epistemic Folio Role Selector */}
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#ECEBE4] dark:bg-[#171D1A]"
              role="group"
              aria-label="Folio document role"
            >
              {FOLIO_ROLES.map((role) => {
                const isSelected = activeRole === role.id;
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => handleSelectRole(role.id)}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-[#164E3F] text-white dark:bg-[#2D6A4F]'
                        : 'text-[#6B6A64] dark:text-[#8E9690] hover:text-[#141413] dark:hover:text-[#F4F6F4]'
                    }`}
                  >
                    {role.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <input
          type="text"
          value={note.title}
          onChange={(e) => onUpdateTitle(e.target.value)}
          maxLength={BLUEPRINT_LIMITS.NOTE_TITLE_MAX_LENGTH}
          placeholder="Untitled Folio"
          aria-label="Document title"
          className="w-full bg-transparent font-display text-2xl sm:text-[1.8rem] font-bold tracking-tight text-[#141413] dark:text-[#F4F6F4] placeholder:text-[#C5C2B7] dark:placeholder:text-[#3A443E] focus:outline-none"
        />

        {!focusMode && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <label className="inline-flex items-center gap-1.5 text-xs text-[#6B6A64] dark:text-[#8E9690]">
                <FolderIcon className="w-3.5 h-3.5 text-[#8C8A82] shrink-0" />
                <select
                  value={note.folderId}
                  onChange={(e) => onUpdateFolder(e.target.value)}
                  aria-label="Folio folder"
                  className="bg-[#FBFBF9] dark:bg-[#151A17] border border-[#DDDAD0] dark:border-[#28312C] rounded-md px-2 py-1 text-xs text-[#31302C] dark:text-[#D5DBD7] focus:outline-none focus:ring-1 focus:ring-[#164E3F] dark:focus:ring-[#52B788] max-w-[180px] truncate cursor-pointer"
                >
                  <option value="">Unfiled</option>
                  {folderOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                {customTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-md bg-[#EAE9E3] dark:bg-[#19201D] text-[#3E3D38] dark:text-[#C5CBC7] border border-[#DBD8CE] dark:border-[#28312C]"
                  >
                    <span>#{tag}</span>
                    <button
                      type="button"
                      onClick={() => removeTag(tag)}
                      aria-label={`Remove tag ${tag}`}
                      className="text-[#8C8A82] hover:text-[#141413] dark:hover:text-[#F4F6F4] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}

                {note.tags.length < BLUEPRINT_LIMITS.NOTE_TAGS_MAX_COUNT && (
                  addingTag ? (
                    <input
                      ref={tagInputRef}
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          commitTag();
                        } else if (e.key === 'Escape') {
                          setTagInput('');
                          setAddingTag(false);
                        }
                      }}
                      onBlur={commitTag}
                      maxLength={BLUEPRINT_LIMITS.TAG_MAX_LENGTH}
                      placeholder="tag name"
                      autoFocus
                      className="w-24 px-2 py-0.5 text-xs rounded-md bg-white dark:bg-[#151A17] border border-[#164E3F] dark:border-[#52B788] text-[#141413] dark:text-[#F4F6F4] focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setAddingTag(true);
                        setTimeout(() => tagInputRef.current?.focus(), 0);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-md text-[#6B6A64] hover:text-[#141413] dark:text-[#8E9690] dark:hover:text-[#F4F6F4] hover:bg-[#EAE9E3] dark:hover:bg-[#19201D] transition-colors cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Tag</span>
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-[#6B6A64] dark:text-[#8E9690] shrink-0">
              <span className="font-mono text-[11px] tabular-nums hidden sm:inline">
                {stats.words.toLocaleString()} w · {stats.readingMinutes}m
              </span>

              <button
                type="button"
                onClick={onTogglePin}
                title={note.isPinned ? 'Unpin folio' : 'Pin folio'}
                aria-label={note.isPinned ? 'Unpin folio' : 'Pin folio'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  note.isPinned
                    ? 'text-[#164E3F] dark:text-[#6AB89A] bg-[#E6EFEA] dark:bg-[#1C2D25]'
                    : 'text-[#8C8A82] hover:text-[#141413] dark:hover:text-[#F4F6F4] hover:bg-[#EAE9E3] dark:hover:bg-[#19201D]'
                }`}
              >
                <Pin className="w-3.5 h-3.5" />
              </button>

              {confirmDelete ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      onDeleteNote();
                    }}
                    className="px-2 py-1 text-xs font-medium rounded-md bg-red-700 text-white hover:bg-red-800 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2 py-1 text-xs font-medium rounded-md text-[#4A4944] dark:text-[#C5CBC7] hover:bg-[#EAE9E3] dark:hover:bg-[#19201D] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  title="Delete folio"
                  aria-label="Delete folio"
                  className="p-1.5 rounded-md text-[#8C8A82] hover:text-red-700 dark:hover:text-red-400 hover:bg-[#EAE9E3] dark:hover:bg-[#19201D] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Slim Editorial Formatting Bar */}
      {!focusMode && (
        <div className="shrink-0 px-5 sm:px-7 py-1.5 border-b border-[#E2E0D8] dark:border-[#242B27] flex items-center gap-0.5 overflow-x-auto bg-[#FBFBF9]/85 dark:bg-[#111513]/85">
          <ToolbarIconButton
            title="Heading 1"
            onClick={() => prefixLine('# ', 'Heading 1')}
            icon={<Heading1 className="w-3.5 h-3.5" />}
          />
          <ToolbarIconButton
            title="Heading 2"
            onClick={() => prefixLine('## ', 'Heading 2')}
            icon={<Heading2 className="w-3.5 h-3.5" />}
          />
          <span className="w-px h-4 bg-[#E2E0D8] dark:bg-[#242B27] mx-1 shrink-0" />
          <ToolbarIconButton
            title="Bold (Cmd/Ctrl+B)"
            onClick={() => wrapInline('**', '**', 'bold text')}
            icon={<Bold className="w-3.5 h-3.5" />}
          />
          <ToolbarIconButton
            title="Italic (Cmd/Ctrl+I)"
            onClick={() => wrapInline('*', '*', 'italic text')}
            icon={<Italic className="w-3.5 h-3.5" />}
          />
          <ToolbarIconButton
            title="Strikethrough"
            onClick={() => wrapInline('~~', '~~', 'strikethrough')}
            icon={<Strikethrough className="w-3.5 h-3.5" />}
          />
          <ToolbarIconButton
            title="Inline Code"
            onClick={() => wrapInline('`', '`', 'code')}
            icon={<Code className="w-3.5 h-3.5" />}
          />
          <span className="w-px h-4 bg-[#E2E0D8] dark:bg-[#242B27] mx-1 shrink-0" />
          <ToolbarIconButton
            title="Link Folio [[Title]]"
            onClick={() => wrapInline('[[', ']]', 'Folio Title')}
            icon={<ArrowUpRight className="w-3.5 h-3.5" />}
          />
          <ToolbarIconButton
            title="External Link"
            onClick={() => wrapInline('[', '](https://example.com)', 'link text')}
            icon={<Link2 className="w-3.5 h-3.5" />}
          />
          <ToolbarIconButton
            title="Margin Quote"
            onClick={() => prefixLine('> ', 'Margin note or quotation')}
            icon={<Quote className="w-3.5 h-3.5" />}
          />
          <ToolbarIconButton
            title="Bullet List"
            onClick={() => prefixLine('- ', 'List item')}
            icon={<List className="w-3.5 h-3.5" />}
          />
          <ToolbarIconButton
            title="Numbered List"
            onClick={() => prefixLine('1. ', 'List item')}
            icon={<ListOrdered className="w-3.5 h-3.5" />}
          />
          <ToolbarIconButton
            title="Checklist"
            onClick={() => prefixLine('- [ ] ', 'Action item')}
            icon={<CheckSquare className="w-3.5 h-3.5" />}
          />
          <span className="w-px h-4 bg-[#E2E0D8] dark:bg-[#242B27] mx-1 shrink-0" />
          <ToolbarIconButton
            title="Code Block"
            onClick={() => insertBlock('```typescript\n// code here\n```', 4)}
            icon={<FileCode className="w-3.5 h-3.5" />}
          />
          <ToolbarIconButton
            title="Table"
            onClick={() =>
              insertBlock('| Column A | Column B |\n| :--- | :--- |\n| Value 1 | Value 2 |')
            }
            icon={<Table className="w-3.5 h-3.5" />}
          />
          <ToolbarIconButton
            title="Horizontal Rule"
            onClick={() => insertBlock('---')}
            icon={<Minus className="w-3.5 h-3.5" />}
          />
        </div>
      )}

      {/* Markdown Source Textarea */}
      <div className="flex-1 min-h-0 flex justify-center overflow-hidden">
        <textarea
          ref={textareaRef}
          value={note.content}
          onChange={(e) =>
            onUpdateContent(e.target.value.slice(0, BLUEPRINT_LIMITS.NOTE_CONTENT_MAX_LENGTH))
          }
          onKeyDown={handleTextareaKeyDown}
          onScroll={handleScroll}
          placeholder="Compose your folio in Markdown… Use [[Title]] to link across documents or > for margin notes."
          spellCheck={true}
          aria-label="Markdown editor"
          className={`w-full h-full resize-none bg-transparent font-mono text-[13.5px] sm:text-[14px] leading-[1.78] text-[#262623] dark:text-[#D9DFDB] placeholder:text-[#A3A096] dark:placeholder:text-[#4F5A53] focus:outline-none px-6 sm:px-8 py-6 overflow-y-auto ${
            focusMode ? 'max-w-[74ch]' : ''
          }`}
        />
      </div>
    </div>
  );
}

function ToolbarIconButton({
  title,
  icon,
  onClick,
}: {
  title: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className="p-1.5 rounded-md text-[#6B6A64] hover:text-[#141413] hover:bg-[#EAE9E3] dark:text-[#8E9690] dark:hover:text-[#F4F6F4] dark:hover:bg-[#19201D] transition-colors shrink-0 cursor-pointer"
    >
      {icon}
    </button>
  );
}
