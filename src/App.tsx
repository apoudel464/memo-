import { useLiveQuery } from 'dexie-react-hooks';
import { Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DateFolderView from './components/DateFolderView';
import EntryEditor from './components/EntryEditor';
import Header from './components/Header';
import ImportModal from './components/ImportModal';
import ShareModal from './components/ShareModal';
import { db } from './db';

type View =
  | { type: 'folders' }
  | { type: 'editor'; entryId?: number };

type Theme = 'light' | 'dark';

function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'dark';
  const stored = localStorage.getItem('memo:theme');
  if (stored === 'dark' || stored === 'light') return stored;
  return 'dark'; // VS Code dark default
}

export default function App() {
  const [view, setView] = useState<View>({ type: 'folders' });
  const [showShare, setShowShare] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [search, setSearch] = useState('');
  const [searchFocusKey, setSearchFocusKey] = useState(0);
  const [activeTags, setActiveTags] = useState<Set<string>>(new Set());
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [fabPressed, setFabPressed] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // ── Theme persistence ──────────────────────────────────────────────────────
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('memo:theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  const allEntries =
    useLiveQuery(() => db.entries.orderBy('updatedAt').reverse().toArray()) ?? [];

  // ── Tag aggregation for chip filters ───────────────────────────────────────
  const tagCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of allEntries) {
      for (const t of e.tags) {
        map.set(t, (map.get(t) ?? 0) + 1);
      }
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  }, [allEntries]);

  const entries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEntries.filter((e) => {
      // tag filter
      if (activeTags.size > 0) {
        const has = e.tags.some((t) => activeTags.has(t));
        if (!has) return false;
      }
      // search filter
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.blocks.some((b) => b.type === 'text' && b.content.toLowerCase().includes(q)) ||
        e.tags.some((t) => t.includes(q))
      );
    });
  }, [allEntries, search, activeTags]);

  function toggleTag(tag: string) {
    setActiveTags((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  }

  function clearTags() {
    setActiveTags(new Set());
  }

  // ── Keyboard shortcuts ─────────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Skip when typing
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      // Cmd/Ctrl+K → focus search
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchFocusKey((k) => k + 1);
        return;
      }

      // Escape → close modals / leave editor
      if (e.key === 'Escape') {
        if (showShare) return setShowShare(false);
        if (showImport) return setShowImport(false);
        if (view.type === 'editor') return setView({ type: 'folders' });
        if (search) return setSearch('');
        if (activeTags.size) return clearTags();
        return;
      }

      if (inEditable) return;
      if (view.type === 'editor') return;

      // N → new entry
      if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setView({ type: 'editor' });
      }
      // / → focus search
      if (e.key === '/') {
        e.preventDefault();
        setSearchFocusKey((k) => k + 1);
      }
      // D → toggle dark mode
      if (e.key.toLowerCase() === 'd' && e.shiftKey) {
        e.preventDefault();
        toggleTheme();
      }
    }

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, showShare, showImport, search, activeTags, toggleTheme]);

  if (view.type === 'editor') {
    return (
      <EntryEditor
        entryId={view.entryId}
        onBack={() => setView({ type: 'folders' })}
      />
    );
  }

  return (
    <div className="min-h-screen bg-ink-50 dark:bg-ink-950 text-gray-900 dark:text-gray-100 transition-colors">
      <Header
        search={search}
        onSearch={setSearch}
        onShare={() => setShowShare(true)}
        onImport={() => setShowImport(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
        focusSignal={searchFocusKey}
        searchInputRef={searchInputRef}
        tagCounts={tagCounts}
        activeTags={activeTags}
        onToggleTag={toggleTag}
        onClearTags={clearTags}
      />

      <DateFolderView
        entries={entries}
        searchQuery={search}
        onDeleteEntry={async (id) => { await db.entries.delete(id); }}
        onEntryClick={(id) => setView({ type: 'editor', entryId: id })}
        onNewEntry={() => setView({ type: 'editor' })}
      />

      {/* FAB */}
      <button
        onClick={() => setView({ type: 'editor' })}
        onPointerDown={() => setFabPressed(true)}
        onPointerUp={() => setFabPressed(false)}
        onPointerLeave={() => setFabPressed(false)}
        className={`fixed bottom-6 right-6 w-14 h-14 bg-accent-500 hover:bg-accent-600 text-white rounded-full shadow-ios-lg flex items-center justify-center z-20 transition-all duration-300 ease-out ${
          fabPressed ? 'scale-90' : 'scale-100 hover:scale-105'
        }`}
        aria-label="New entry"
        title="New entry (N)"
      >
        <Plus
          size={26}
          strokeWidth={2.4}
          className={`transition-transform duration-300 ${fabPressed ? 'rotate-45' : ''}`}
        />
      </button>

      {showShare && (
        <ShareModal entries={allEntries} onClose={() => setShowShare(false)} />
      )}
      {showImport && <ImportModal onClose={() => setShowImport(false)} />}
    </div>
  );
}
