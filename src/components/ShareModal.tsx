import { Download, Eye, EyeOff, FileText, Image, Layers, Lock, Mic, Shield, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { downloadMemoFile, encryptBundle } from '../crypto';
import type { MemoEntry } from '../types';

interface ShareModalProps {
  entries: MemoEntry[];
  onClose: () => void;
}

function entryTypeIcon(entry: MemoEntry) {
  const types = [...new Set(entry.blocks.map((b) => b.type))];
  if (types.length > 1) return <Layers size={13} className="text-violet-400" />;
  if (types[0] === 'image') return <Image size={13} className="text-emerald-400" />;
  if (types[0] === 'audio') return <Mic size={13} className="text-amber-400" />;
  return <FileText size={13} className="text-blue-400" />;
}

function estimateSize(entries: MemoEntry[]): string {
  const bytes = entries.reduce((acc, e) => {
    const blockBytes = e.blocks.reduce((s, b) => s + b.content.length, 0);
    return acc + blockBytes + 512;
  }, 0);
  if (bytes < 1024) return `~${bytes} B`;
  if (bytes < 1024 * 1024) return `~${(bytes / 1024).toFixed(1)} KB`;
  return `~${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function ShareModal({ entries, onClose }: ShareModalProps) {
  const [selected, setSelected] = useState<Set<number>>(
    new Set(entries.map((e) => e.id!)),
  );
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [exporting, setExporting] = useState(false);

  const selectedEntries = useMemo(
    () => entries.filter((e) => selected.has(e.id!)),
    [entries, selected],
  );

  function toggleEntry(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  async function handleExport() {
    if (selected.size === 0) return toast.error('Select at least one entry.');
    if (!password.trim()) return toast.error('Enter a password to encrypt the file.');
    setExporting(true);
    try {
      const encrypted = await encryptBundle(selectedEntries, password);
      downloadMemoFile(encrypted);
      toast.success(`Exported ${selectedEntries.length} entr${selectedEntries.length === 1 ? 'y' : 'ies'}`);
      onClose();
    } catch {
      toast.error('Export failed.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 animate-fade-in"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white w-full sm:max-w-lg sm:rounded-2xl rounded-t-2xl shadow-2xl max-h-[90dvh] flex flex-col animate-slide-up">
        <div className="flex items-center gap-3 px-4 pt-4 pb-3 border-b border-stone-100">
          <Shield size={18} className="text-blue-600" />
          <h2 className="flex-1 font-semibold text-gray-900">Export encrypted .memo</h2>
          <button onClick={onClose} className="p-1.5 rounded-full text-gray-400 hover:bg-stone-100">
            <X size={18} />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 px-4 py-4 space-y-4">
          {/* Entry list */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest">
                Select entries
              </p>
              <button
                onClick={() =>
                  selected.size === entries.length
                    ? setSelected(new Set())
                    : setSelected(new Set(entries.map((e) => e.id!)))
                }
                className="text-xs text-blue-600 hover:underline"
              >
                {selected.size === entries.length ? 'Deselect all' : 'Select all'}
              </button>
            </div>
            <div className="space-y-1 max-h-52 overflow-y-auto pr-1">
              {entries.length === 0 && (
                <p className="text-sm text-gray-400 italic text-center py-6">No entries yet.</p>
              )}
              {entries.map((entry) => (
                <label
                  key={entry.id}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition ${
                    selected.has(entry.id!)
                      ? 'bg-blue-50 border border-blue-200'
                      : 'bg-stone-50 border border-transparent hover:bg-stone-100'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selected.has(entry.id!)}
                    onChange={() => toggleEntry(entry.id!)}
                    className="accent-blue-600"
                  />
                  {entryTypeIcon(entry)}
                  <span className="flex-1 text-sm text-gray-800 truncate">
                    {entry.title || 'Untitled'}
                  </span>
                  <span className="text-xs text-gray-400">
                    {entry.updatedAt.toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Password */}
          <div>
            <label className="text-xs font-semibold text-gray-500 uppercase tracking-widest block mb-2">
              Encryption password <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Set a strong password…"
                className="w-full pl-8 pr-10 py-2.5 text-sm border border-stone-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-200"
              />
              <button
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
              >
                {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-1.5">
              The recipient needs this password to open the .memo file.
            </p>
          </div>

          {/* Summary */}
          {selectedEntries.length > 0 && (
            <div className="bg-stone-50 rounded-xl p-3 text-xs text-gray-500 space-y-1">
              <div className="flex justify-between">
                <span>Entries</span>
                <span className="font-medium text-gray-700">{selectedEntries.length}</span>
              </div>
              <div className="flex justify-between">
                <span>Est. file size</span>
                <span className="font-medium text-gray-700">{estimateSize(selectedEntries)}</span>
              </div>
              <div className="flex justify-between">
                <span>Encryption</span>
                <span className="font-medium text-gray-700">AES-256-GCM · PBKDF2</span>
              </div>
            </div>
          )}
        </div>

        <div className="px-4 pb-4 pt-2 border-t border-stone-100">
          <button
            onClick={handleExport}
            disabled={exporting || selected.size === 0}
            className="w-full flex items-center justify-center gap-2 text-sm font-semibold bg-blue-600 text-white py-3 rounded-xl hover:bg-blue-700 disabled:opacity-50 transition"
          >
            {exporting ? 'Encrypting…' : <><Download size={16} /> Download .memo ({selected.size})</>}
          </button>
        </div>
      </div>
    </div>
  );
}
