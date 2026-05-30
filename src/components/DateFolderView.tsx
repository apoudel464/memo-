import {
  ChevronDown,
  ChevronRight,
  FileText,
  Image,
  Layers,
  MapPin,
  Mic,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import type { ContentBlock, MemoEntry } from '../types';

interface DateFolderViewProps {
  entries: MemoEntry[];
  searchQuery: string;
  onDeleteEntry: (id: number) => Promise<void> | void;
  onEntryClick: (id: number) => void;
  onNewEntry: () => void;
}

// ─── helpers ─────────────────────────────────────────────────────────────────

function dateKey(d: Date): string {
  return d.toDateString();
}

function formatFolderLabel(key: string): string {
  const today = dateKey(new Date());
  const yesterday = dateKey(new Date(Date.now() - 864e5));
  if (key === today) return 'Today';
  if (key === yesterday) return 'Yesterday';
  const d = new Date(key);
  const thisYear = new Date().getFullYear();
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    ...(d.getFullYear() !== thisYear && { year: 'numeric' }),
  });
}

function formatTime(d: Date): string {
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function entryIcon(blocks: ContentBlock[]) {
  const types = [...new Set(blocks.map((b) => b.type))];
  if (types.length > 1) return <Layers size={15} className="text-violet-400" />;
  if (types[0] === 'image') return <Image size={15} className="text-emerald-400" />;
  if (types[0] === 'audio') return <Mic size={15} className="text-amber-400" />;
  return <FileText size={15} className="text-accent-500" />;
}

function entryPreview(blocks: ContentBlock[]): string {
  const textBlock = blocks.find((b) => b.type === 'text' && b.content.trim());
  if (textBlock) return textBlock.content.slice(0, 120);
  const parts: string[] = [];
  if (blocks.some((b) => b.type === 'image')) parts.push('Photo');
  if (blocks.some((b) => b.type === 'audio')) parts.push('Audio');
  return parts.join(' · ') || 'Empty entry';
}

// Render text with <mark> for query matches
function Highlighted({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>;
  const q = query.trim();
  const lower = text.toLowerCase();
  const qLower = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let i = 0;
  let idx = lower.indexOf(qLower, i);
  let key = 0;
  while (idx !== -1) {
    if (idx > i) parts.push(<span key={key++}>{text.slice(i, idx)}</span>);
    parts.push(
      <mark key={key++} className="hl">
        {text.slice(idx, idx + q.length)}
      </mark>,
    );
    i = idx + q.length;
    idx = lower.indexOf(qLower, i);
  }
  if (i < text.length) parts.push(<span key={key++}>{text.slice(i)}</span>);
  return <>{parts}</>;
}

// ─── EntryRow with swipe-to-delete ───────────────────────────────────────────

const SWIPE_THRESHOLD = 80;
const SWIPE_DELETE_THRESHOLD = 160;

function EntryRow({
  entry,
  query,
  onClick,
  onDelete,
}: {
  entry: MemoEntry;
  query: string;
  onClick: () => void;
  onDelete: () => Promise<void> | void;
}) {
  const preview = useMemo(() => entryPreview(entry.blocks), [entry.blocks]);
  const versionCount = entry.versions.length;
  const [dx, setDx] = useState(0);
  const [removing, setRemoving] = useState(false);
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const swiping = useRef(false);

  function handlePointerDown(e: React.PointerEvent) {
    startX.current = e.clientX;
    startY.current = e.clientY;
    swiping.current = false;
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (startX.current === null || startY.current === null) return;
    const deltaX = e.clientX - startX.current;
    const deltaY = e.clientY - startY.current;
    // Only register horizontal swipe if it dominates vertical movement
    if (!swiping.current) {
      if (Math.abs(deltaX) < 8) return;
      if (Math.abs(deltaY) > Math.abs(deltaX)) {
        startX.current = null;
        return;
      }
      swiping.current = true;
      (e.target as Element).setPointerCapture?.(e.pointerId);
    }
    setDx(Math.min(0, deltaX)); // allow only left swipe
  }

  async function handlePointerUp(e: React.PointerEvent) {
    if (!swiping.current) {
      startX.current = null;
      return;
    }
    const delta = e.clientX - (startX.current ?? 0);
    swiping.current = false;
    startX.current = null;
    if (delta <= -SWIPE_DELETE_THRESHOLD) {
      setDx(-window.innerWidth);
      setRemoving(true);
      // Wait for slide-out, then delete
      setTimeout(async () => {
        try {
          await onDelete();
          toast.success('Deleted');
        } catch {
          setRemoving(false);
          setDx(0);
          toast.error('Could not delete');
        }
      }, 200);
    } else if (delta <= -SWIPE_THRESHOLD) {
      // Hold open
      setDx(-SWIPE_THRESHOLD);
    } else {
      setDx(0);
    }
  }

  function handleClick(e: React.MouseEvent) {
    if (dx !== 0) {
      e.preventDefault();
      e.stopPropagation();
      setDx(0);
      return;
    }
    onClick();
  }

  async function handleDeleteTap() {
    setDx(-window.innerWidth);
    setRemoving(true);
    setTimeout(async () => {
      try {
        await onDelete();
        toast.success('Deleted');
      } catch {
        setRemoving(false);
        setDx(0);
        toast.error('Could not delete');
      }
    }, 180);
  }

  return (
    <div
      className={`relative overflow-hidden rounded-2xl transition-[max-height,opacity,margin] duration-200 ${
        removing ? 'max-h-0 opacity-0 my-0' : 'max-h-32 opacity-100'
      }`}
    >
      {/* Delete action revealed beneath */}
      <div className="absolute inset-0 flex items-center justify-end pr-4 bg-gradient-to-l from-red-500 to-red-400 rounded-2xl">
        <button
          onClick={handleDeleteTap}
          className="flex flex-col items-center justify-center text-white text-xs font-semibold gap-0.5 px-3"
          aria-label="Delete entry"
        >
          <Trash2 size={18} />
          Delete
        </button>
      </div>

      <button
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={handleClick}
        className="swipe-row relative w-full flex items-start gap-2.5 pl-3 pr-3 py-2 bg-paper-50 dark:bg-transparent hover:bg-paper-100 dark:hover:bg-[#2A2D2E] active:bg-paper-200 dark:active:bg-[#37373D] transition-colors text-left rounded-xl dark:rounded-none border border-ink-100/60 dark:border-transparent shadow-card dark:shadow-none"
        style={{
          transform: `translateX(${dx}px)`,
          transition: swiping.current ? 'none' : 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* type icon */}
        <div className="mt-0.5 flex-shrink-0 w-6 h-6 rounded dark:rounded-none bg-ink-100/70 dark:bg-transparent flex items-center justify-center">
          {entryIcon(entry.blocks)}
        </div>

        {/* content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-mono dark:font-mono font-semibold dark:font-normal text-ink-900 dark:text-[#D4D4D4] truncate leading-snug">
              {entry.title ? (
                <Highlighted text={entry.title} query={query} />
              ) : (
                <span className="font-display italic dark:not-italic dark:font-mono font-normal text-ink-300 dark:text-[#6B6B6B]">untitled</span>
              )}
            </span>
            {versionCount > 1 && (
              <span className="flex-shrink-0 text-[10px] font-mono text-ink-400 dark:text-[#858585] bg-ink-100 dark:bg-[#2D2D2D] px-1.5 py-0.5 rounded dark:rounded border border-ink-200/60 dark:border-[#3C3C3C]">
                v{versionCount}
              </span>
            )}
            <span className="ml-auto flex-shrink-0 text-[11px] font-mono text-ink-400 dark:text-[#6B6B6B]">
              {formatTime(entry.updatedAt)}
            </span>
          </div>
          <p className="text-[11.5px] font-mono dark:text-[11px] text-ink-500 dark:text-[#858585] truncate mt-0.5 leading-relaxed">
            <Highlighted text={preview} query={query} />
          </p>
          <div className="flex items-center gap-2 mt-0.5">
            {entry.location?.address && (
              <span className="flex items-center gap-1 text-[10px] font-mono text-ink-400 dark:text-[#6B6B6B] truncate max-w-[60%]">
                <MapPin size={9} className="flex-shrink-0" />
                {entry.location.address.split(',').slice(0, 2).join(',')}
              </span>
            )}
            {entry.tags.slice(0, 3).map((t) => (
              <span
                key={t}
                className="text-[10px] font-mono text-accent-600 dark:text-[#9CDCFE] bg-accent-50 dark:bg-transparent px-1 py-0.5 rounded dark:rounded-none border border-accent-100 dark:border-transparent"
              >
                #{t}
              </span>
            ))}
          </div>
        </div>
      </button>
    </div>
  );
}

// ─── DateFolder ───────────────────────────────────────────────────────────

function DateFolder({
  label,
  entries,
  query,
  isOpen,
  onToggle,
  onEntryClick,
  onDeleteEntry,
}: {
  label: string;
  entries: MemoEntry[];
  query: string;
  isOpen: boolean;
  onToggle: () => void;
  onEntryClick: (id: number) => void;
  onDeleteEntry: (id: number) => Promise<void> | void;
}) {
  return (
    <div className="mb-3">
      {/* Folder header */}
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-1.5 px-2 py-1.5 group hover:bg-paper-100 dark:hover:bg-[#2A2D2E] rounded-lg dark:rounded-none transition-colors"
      >
        <span className="text-ink-300 dark:text-[#858585] group-hover:text-ink-500 dark:group-hover:text-[#C6C6C6] transition-colors duration-150 flex-shrink-0">
          {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </span>
        <span className="font-display font-semibold dark:font-sans dark:font-bold text-ink-600 dark:text-[#BBBBBB] text-[0.85rem] dark:text-[11px] dark:uppercase dark:tracking-widest leading-none whitespace-nowrap">
          {label}
        </span>
        <div className="flex-1 h-px bg-ink-200/60 dark:bg-[#3C3C3C]/50 ml-1" />
        <span className="text-[11px] font-mono text-ink-400 dark:text-[#6B6B6B] tabular-nums">
          {entries.length}
        </span>
      </button>

      {/* Entries */}
      <div
        className={`grid transition-all duration-300 ease-out ${
          isOpen ? 'grid-rows-[1fr] opacity-100 mt-1' : 'grid-rows-[0fr] opacity-0 mt-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="space-y-1">
            {entries.map((entry) => (
              <EntryRow
                key={entry.id}
                entry={entry}
                query={query}
                onClick={() => onEntryClick(entry.id!)}
                onDelete={() => onDeleteEntry(entry.id!)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────

export default function DateFolderView({
  entries,
  searchQuery,
  onDeleteEntry,
  onEntryClick,
  onNewEntry,
}: DateFolderViewProps) {
  const todayKey = dateKey(new Date());
  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set([todayKey]));

  // Auto-open all folders when actively searching
  useEffect(() => {
    if (searchQuery.trim()) {
      const allKeys = new Set(entries.map((e) => dateKey(e.updatedAt)));
      setOpenFolders(allKeys);
    }
  }, [searchQuery, entries]);

  const groups = useMemo<[string, MemoEntry[]][]>(() => {
    const map = new Map<string, MemoEntry[]>();
    for (const e of entries) {
      const k = dateKey(e.updatedAt);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(e);
    }
    return [...map.entries()];
  }, [entries]);

  function toggleFolder(key: string) {
    setOpenFolders((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  if (entries.length === 0) {
    const emptyMsg = searchQuery.trim()
      ? 'No entries match your search'
      : 'Nothing here yet';
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-8 animate-fade-in-up">
        <div className="w-20 h-20 bg-ink-100/60 dark:bg-[#252526] rounded-3xl dark:rounded flex items-center justify-center mb-5 animate-pop shadow-warm dark:shadow-none dark:border dark:border-[#3C3C3C]">
          <Layers size={28} className="text-ink-400 dark:text-[#569CD6]" />
        </div>
        <h2 className="font-display font-semibold dark:font-mono dark:font-normal text-[1.2rem] dark:text-[1rem] text-ink-700 dark:text-[#D4D4D4] mb-2 tracking-[-0.01em] dark:tracking-normal">
          {emptyMsg}
        </h2>
        <p className="text-sm font-mono dark:text-[12px] text-ink-500 dark:text-[#858585] mb-6 max-w-xs leading-relaxed">
          {searchQuery.trim()
            ? 'Try a different keyword, or clear the search.'
            : (
              <>
                Tap <span className="font-semibold text-accent-500 dark:text-[#569CD6]">+</span> or press{' '}
                <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded dark:rounded-none bg-ink-100 dark:bg-[#3C3C3C] border border-ink-200 dark:border-[#4A4A4A] dark:text-[#D4D4D4]">
                  N
                </kbd>{' '}
                to create your first entry.
              </>
            )}
        </p>
        {!searchQuery.trim() && (
          <button
            onClick={onNewEntry}
            className="flex items-center gap-2 bg-accent-500 dark:bg-[#007ACC] text-white text-sm dark:text-[13px] font-semibold dark:font-mono dark:font-normal px-6 py-3 rounded-2xl dark:rounded hover:bg-accent-600 dark:hover:bg-[#1177BB] press shadow-ios dark:shadow-none"
          >
            <Plus size={16} /> New entry
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-3 py-5 pb-28">
      {groups.map(([key, dayEntries], idx) => (
        <div
          key={key}
          className="animate-fade-in-up"
          style={{ animationDelay: `${Math.min(idx * 40, 200)}ms`, animationFillMode: 'backwards' }}
        >
          <DateFolder
            label={formatFolderLabel(key)}
            entries={dayEntries}
            query={searchQuery}
            isOpen={openFolders.has(key)}
            onToggle={() => toggleFolder(key)}
            onEntryClick={onEntryClick}
            onDeleteEntry={onDeleteEntry}
          />
        </div>
      ))}
    </div>
  );
}
