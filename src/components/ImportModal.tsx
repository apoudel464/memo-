import { Eye, EyeOff, FileText, FileUp, Image, Layers, Lock, Mic, Shield, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { decryptBundle } from '../crypto';
import { db } from '../db';
import type { EncryptedMemoFile, MemoEntry, ShareBundle } from '../types';

interface ImportModalProps {
  onClose: () => void;
}

function entryTypeLabel(entry: MemoEntry) {
  const types = [...new Set(entry.blocks.map((b) => b.type))];
  if (types.length > 1) return <Layers size={12} className="text-violet-400" />;
  if (types[0] === 'image') return <Image size={12} className="text-emerald-400" />;
  if (types[0] === 'audio') return <Mic size={12} className="text-amber-400" />;
  return <FileText size={12} className="text-blue-400" />;
}

export default function ImportModal({ onClose }: ImportModalProps) {
  const [file, setFile] = useState<EncryptedMemoFile | null>(null);
  const [fileName, setFileName] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [preview, setPreview] = useState<ShareBundle | null>(null);
  const [step, setStep] = useState<'upload' | 'password' | 'preview'>('upload');
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFileChange(f: File | null) {
    if (!f) return;
    setFileName(f.name);
    const reader = new FileReader();
    reader.onloadend = () => {
      try {
        const parsed = JSON.parse(reader.result as string) as EncryptedMemoFile;
        if (parsed.version !== '1.0') return toast.error('Unsupported .memo version.');
        setFile(parsed);
        setStep('password');
      } catch {
        toast.error('Not a valid .memo file.');
      }
    };
    reader.readAsText(f);
  }

  async function handleDecrypt() {
    if (!file) return;
    if (!password.trim()) return toast.error('Enter the password.');
    setLoading(true);
    try {
      const bundle = await decryptBundle(file, password);
      setPreview(bundle);
      setStep('preview');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Wrong password.');
    } finally {
      setLoading(false);
    }
  }

  async function handleImport() {
    if (!preview) return;
    setImporting(true);
    try {
      const now = new Date();
      await db.entries.bulkAdd(
        preview.entries.map((e) => ({
          ...e,
          id: undefined,
          createdAt: e.createdAt ? new Date(e.createdAt) : now,
          updatedAt: now,
        })) as MemoEntry[],
      );
      toast.success(`Imported ${preview.entries.length} entr${preview.entries.length === 1 ? 'y' : 'ies'}`);
      onClose();
    } catch {
      toast.error('Import failed.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 animate-fade-in"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white w-full sm:max-w-lg sm:rounded-2xl rounded-t-2xl shadow-2xl animate-slide-up">
        <div className="flex items-center gap-3 px-4 pt-4 pb-3 border-b border-stone-100">
          <Shield size={18} className="text-blue-600" />
          <h2 className="flex-1 font-semibold text-gray-900">Import .memo file</h2>
          <button onClick={onClose} className="p-1.5 rounded-full text-gray-400 hover:bg-stone-100">
            <X size={18} />
          </button>
        </div>

        <div className="px-4 py-5 space-y-4">
          {step === 'upload' && (
            <div
              className="border-2 border-dashed border-stone-300 rounded-xl p-10 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); handleFileChange(e.dataTransfer.files[0] ?? null); }}
            >
              <div className="w-14 h-14 bg-stone-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
                <FileUp size={24} className="text-stone-400" />
              </div>
              <p className="text-sm font-medium text-gray-700 mb-1">Drop .memo file here</p>
              <p className="text-xs text-gray-400">or click to browse</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".memo,application/json"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
              />
            </div>
          )}

          {step === 'password' && file && (
            <div className="space-y-4">
              <div className="bg-stone-50 rounded-xl p-3">
                <p className="text-xs text-gray-400">File</p>
                <p className="text-sm font-medium text-gray-800 truncate">{fileName}</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {file.entryCount} entr{file.entryCount === 1 ? 'y' : 'ies'} · exported{' '}
                  {new Date(file.sharedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </p>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-widest block mb-2">
                  Password
                </label>
                <div className="relative">
                  <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleDecrypt()}
                    placeholder="Enter the file password…"
                    autoFocus
                    className="w-full pl-8 pr-10 py-2.5 text-sm border border-stone-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-200"
                  />
                  <button
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                  >
                    {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>
              <button
                onClick={handleDecrypt}
                disabled={loading}
                className="w-full text-sm font-semibold bg-blue-600 text-white py-2.5 rounded-xl hover:bg-blue-700 disabled:opacity-60 transition"
              >
                {loading ? 'Decrypting…' : 'Unlock file'}
              </button>
              <button
                onClick={() => { setStep('upload'); setFile(null); setPassword(''); }}
                className="w-full text-xs text-gray-400 hover:underline"
              >
                Choose a different file
              </button>
            </div>
          )}

          {step === 'preview' && preview && (
            <div className="space-y-4">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2 text-sm">
                <Shield size={14} className="text-emerald-500" />
                <p className="text-emerald-700 font-medium">
                  Decrypted — {preview.entries.length} entr{preview.entries.length === 1 ? 'y' : 'ies'} ready to import
                </p>
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                {preview.entries.map((e, i) => (
                  <div key={i} className="flex items-center gap-3 px-3 py-2 bg-stone-50 rounded-xl">
                    <span className="text-xs text-gray-300 w-4 text-right">{i + 1}</span>
                    {entryTypeLabel(e)}
                    <span className="flex-1 text-sm text-gray-700 truncate">{e.title || 'Untitled'}</span>
                    <span className="text-xs text-gray-400">{e.versions.length > 0 ? `v${e.versions.length}` : ''}</span>
                  </div>
                ))}
              </div>
              <button
                onClick={handleImport}
                disabled={importing}
                className="w-full flex items-center justify-center gap-2 text-sm font-semibold bg-blue-600 text-white py-3 rounded-xl hover:bg-blue-700 disabled:opacity-60 transition"
              >
                {importing ? 'Importing…' : <><Upload size={16} /> Import all entries</>}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
