import { Download, Moon, Search, Sun, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface HeaderProps {
  search: string;
  onSearch: (q: string) => void;
  onShare: () => void;
  onImport: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  focusSignal: number;
  searchInputRef: React.RefObject<HTMLInputElement>;
  tagCounts: [string, number][];
  activeTags: Set<string>;
  onToggleTag: (t: string) => void;
  onClearTags: () => void;
}

export default function Header({
  search,
  onSearch,
  onShare,
  onImport,
  theme,
  onToggleTheme,
  focusSignal,
  searchInputRef,
  tagCounts,
  activeTags,
  onToggleTag,
  onClearTags,
}: HeaderProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const localRef = useRef<HTMLInputElement>(null);
  const inputRef = searchInputRef ?? localRef;

  // Compact / large title transition on scroll
  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 12);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // External focus signal (Cmd+K, /)
  useEffect(() => {
    if (focusSignal === 0) return;
    setSearchOpen(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [focusSignal, inputRef]);

  function clearSearch() {
    onSearch('');
    setSearchOpen(false);
  }

  return (
    <header className="sticky top-0 z-30 glass border-b border-ink-200/50 dark:border-[#3C3C3C] transition-shadow">
      <div className="max-w-2xl mx-auto px-4 pt-safe-top">
        <div className="flex items-center gap-2 h-11">
          {searchOpen ? (
            <div className="flex-1 flex items-center gap-2 animate-fade-in bg-transparent dark:bg-[#3C3C3C] rounded px-2 py-1">
              <Search size={14} className="text-ink-400 dark:text-[#858585] flex-shrink-0" />
              <input
                ref={inputRef}
                autoFocus
                value={search}
                onChange={(e) => onSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') clearSearch();
                }}
                placeholder="Search entries…"
                className="flex-1 text-[13px] font-mono outline-none bg-transparent text-ink-900 dark:text-[#D4D4D4] placeholder:text-ink-300 dark:placeholder:text-[#6B6B6B]"
              />
              <button
                onClick={clearSearch}
                className="p-0.5 text-ink-400 dark:text-[#858585] hover:text-ink-700 dark:hover:text-[#D4D4D4] press"
                aria-label="Close search"
              >
                <X size={14} />
              </button>
            </div>
          ) : (
            <>
              <span
                className={`font-display italic font-semibold tracking-tight text-ink-900 dark:not-italic dark:font-mono dark:font-normal dark:tracking-normal dark:text-[#569CD6] select-none transition-all duration-300 ${
                  scrolled ? 'text-lg' : 'text-[1.4rem] dark:text-[1.1rem]'
                }`}
              >
                memo
              </span>
              <div className="flex-1" />
              <IconBtn label="Search (⌘K)" onClick={() => setSearchOpen(true)}>
                <Search size={16} />
              </IconBtn>
              <IconBtn label="Import .memo file" onClick={onImport}>
                <Upload size={16} />
              </IconBtn>
              <IconBtn label="Export .memo file" onClick={onShare}>
                <Download size={16} />
              </IconBtn>
              <IconBtn
                label={theme === 'dark' ? 'Light mode' : 'Dark mode'}
                onClick={onToggleTheme}
              >
                <span className="relative inline-flex items-center justify-center w-[16px] h-[16px]">
                  <Sun
                    size={16}
                    className={`absolute transition-all duration-300 ${
                      theme === 'dark'
                        ? 'opacity-0 -rotate-90 scale-50'
                        : 'opacity-100 rotate-0 scale-100'
                    }`}
                  />
                  <Moon
                    size={16}
                    className={`absolute transition-all duration-300 ${
                      theme === 'dark'
                        ? 'opacity-100 rotate-0 scale-100'
                        : 'opacity-0 rotate-90 scale-50'
                    }`}
                  />
                </span>
              </IconBtn>
            </>
          )}
        </div>

        {/* Tag chip rail */}
        {!searchOpen && tagCounts.length > 0 && (
          <div className="-mx-4 px-4 pb-2 overflow-x-auto scrollbar-hide">
            <div className="flex items-center gap-1 min-w-max">
              {activeTags.size > 0 && (
                <button
                  onClick={onClearTags}
                  className="flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-ink-200/70 dark:bg-[#3C3C3C] text-ink-600 dark:text-[#858585] hover:dark:bg-[#4A4A4A] press"
                >
                  <X size={10} /> clear
                </button>
              )}
              {tagCounts.map(([tag, count]) => {
                const active = activeTags.has(tag);
                return (
                  <button
                    key={tag}
                    onClick={() => onToggleTag(tag)}
                    className={`text-[11px] font-mono px-2.5 py-0.5 rounded whitespace-nowrap press transition-colors ${
                      active
                        ? 'bg-[#007ACC] text-white dark:bg-[#007ACC] dark:text-white'
                        : 'bg-ink-100/80 dark:bg-[#2D2D2D] text-ink-600 dark:text-[#9CDCFE] hover:bg-ink-200 dark:hover:bg-[#3C3C3C] border border-ink-200/50 dark:border-[#3C3C3C]'
                    }`}
                  >
                    #{tag}
                    <span className={`ml-1 ${active ? 'opacity-80' : 'opacity-40'}`}>{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

function IconBtn({
  children,
  onClick,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className="p-1.5 rounded text-ink-500 dark:text-[#858585] hover:bg-ink-100/70 dark:hover:bg-[#37373D] hover:dark:text-[#D4D4D4] press transition-colors"
    >
      {children}
    </button>
  );
}
