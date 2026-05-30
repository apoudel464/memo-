import {
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  Clock,
  FileText,
  History,
  Image,
  MapPin,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import toast from 'react-hot-toast';
import { db, newId } from '../db';
import type {
  ContentBlock,
  GeoLocation,
  MemoEntry,
  VersionBlockRecord,
  VersionSnapshot,
} from '../types';

// ─── Geo ─────────────────────────────────────────────────────────────────────

async function captureLocation(): Promise<GeoLocation | undefined> {
  if (!navigator.geolocation) return undefined;
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const loc: GeoLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${loc.lat}&lon=${loc.lng}&format=json`,
          );
          if (res.ok) {
            const data = (await res.json()) as { display_name?: string };
            if (data.display_name) loc.address = data.display_name;
          }
        } catch {}
        resolve(loc);
      },
      () => resolve(undefined),
      { timeout: 6000, maximumAge: 120_000 },
    );
  });
}

// ─── Version helpers ──────────────────────────────────────────────────────────

const MAX_VERSIONS = 15;

function makeBlockRecords(blocks: ContentBlock[]): VersionBlockRecord[] {
  return blocks.map((b) => ({
    id: b.id,
    type: b.type,
    textContent: b.type === 'text' ? b.content : '',
  }));
}

function detectNote(oldBlocks: ContentBlock[], newBlocks: ContentBlock[]): string {
  const added = newBlocks.filter((nb) => !oldBlocks.find((ob) => ob.id === nb.id));
  const removed = oldBlocks.filter((ob) => !newBlocks.find((nb) => nb.id === ob.id));
  const textEdited = newBlocks.some((nb) => {
    const ob = oldBlocks.find((o) => o.id === nb.id);
    return ob && nb.type === 'text' && ob.content !== nb.content;
  });

  const parts: string[] = [];
  if (added.length) {
    const byType: Record<string, number> = {};
    added.forEach((b) => (byType[b.type] = (byType[b.type] ?? 0) + 1));
    parts.push(
      ...Object.entries(byType).map(([t, n]) => {
        const label = t === 'image' ? 'photo' : t === 'audio' ? 'audio clip' : 'text block';
        return `Added ${n > 1 ? `${n} ${label}s` : label}`;
      }),
    );
  }
  if (removed.length) parts.push(`Removed ${removed.length} block${removed.length > 1 ? 's' : ''}`);
  if (textEdited && !added.length) parts.push('Updated text');
  return parts.length ? parts.join('; ') : 'Minor changes';
}

function relTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ─── BlockTimestamp ───────────────────────────────────────────────────────────

function BlockTimestamp({ createdAt }: { createdAt: string }) {
  const d = new Date(createdAt);
  const time = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
  const date = d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return (
    <div className="flex items-center gap-1.5 mb-1.5 font-mono text-[11px] select-none
      text-ink-300 dark:text-[#6A9955]">
      <span className="opacity-70">//</span>
      <span>{time}</span>
      <span className="opacity-40">·</span>
      <span className="opacity-80">{date}</span>
    </div>
  );
}

// ─── AutoTextarea ────────────────────────────────────────────────────────────

function AutoTextarea({
  value,
  onChange,
  placeholder,
  autoFocus,
  className = '',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      autoFocus={autoFocus}
      rows={1}
      style={{ resize: 'none', overflow: 'hidden' }}
      className={`w-full outline-none bg-transparent leading-relaxed ${className}`}
    />
  );
}

// ─── TextBlock ───────────────────────────────────────────────────────────────

function TextBlock({
  block,
  onChange,
  onDelete,
  autoFocus,
  readOnly,
}: {
  block: ContentBlock;
  onChange: (content: string) => void;
  onDelete: () => void;
  autoFocus?: boolean;
  readOnly?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <div
      className="relative group"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {readOnly ? (
        <p className="text-[14px] font-mono text-ink-700 dark:text-[#D4D4D4] leading-[1.65] whitespace-pre-wrap min-h-[1.5rem]">
          {block.content || <span className="text-ink-200 dark:text-[#6B6B6B] italic">Empty</span>}
        </p>
      ) : (
        <AutoTextarea
          value={block.content}
          onChange={onChange}
          placeholder="Write something…"
          autoFocus={autoFocus}
          className="text-[14px] font-mono text-ink-800 dark:text-[#D4D4D4] placeholder:text-ink-200 dark:placeholder:text-[#6B6B6B] min-h-[1.5rem] leading-[1.65]"
        />
      )}
      {!readOnly && hovered && (
        <button
          onClick={onDelete}
          className="absolute -right-7 top-0 p-1 text-gray-300 dark:text-gray-600 hover:text-red-400 transition opacity-0 group-hover:opacity-100"
          aria-label="Delete text block"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

// ─── ImageBlock ───────────────────────────────────────────────────────────────

function ImageBlock({
  block,
  onChange,
  onDelete,
  readOnly,
}: {
  block: ContentBlock;
  onChange: (content: string, mimeType: string) => void;
  onDelete: () => void;
  readOnly?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  function handleFile(f: File | null) {
    if (!f) return;
    const reader = new FileReader();
    reader.onloadend = () => onChange(reader.result as string, f.type);
    reader.readAsDataURL(f);
  }

  return (
    <div className="relative group animate-fade-in-up">
      {block.content ? (
        <div className="rounded-2xl overflow-hidden bg-stone-100 dark:bg-white/5 shadow-ios">
          <img src={block.content} alt="" className="w-full max-h-80 object-contain" />
          {!readOnly && (
            <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition">
              <button
                onClick={() => fileRef.current?.click()}
                className="bg-black/60 backdrop-blur text-white p-2 rounded-full press"
                title="Replace"
              >
                <Upload size={12} />
              </button>
              <button
                onClick={onDelete}
                className="bg-black/60 backdrop-blur text-white p-2 rounded-full press"
                title="Delete"
              >
                <X size={12} />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="border-2 border-dashed border-stone-200 dark:border-white/10 rounded-2xl p-6 flex gap-4 justify-center bg-stone-50/50 dark:bg-white/[0.02]">
          <button
            onClick={() => cameraRef.current?.click()}
            className="flex flex-col items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 hover:text-accent-500 press transition"
          >
            <div className="w-11 h-11 rounded-full bg-stone-100 dark:bg-white/5 flex items-center justify-center">
              <Camera size={18} />
            </div>
            Camera
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className="flex flex-col items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 hover:text-accent-500 press transition"
          >
            <div className="w-11 h-11 rounded-full bg-stone-100 dark:bg-white/5 flex items-center justify-center">
              <Upload size={18} />
            </div>
            Upload
          </button>
          <button
            onClick={onDelete}
            className="flex flex-col items-center gap-1.5 text-xs text-red-400 hover:text-red-500 press transition"
          >
            <div className="w-11 h-11 rounded-full bg-stone-100 dark:bg-white/5 flex items-center justify-center">
              <Trash2 size={18} />
            </div>
            Remove
          </button>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
      />
    </div>
  );
}

// ─── AudioBlock ───────────────────────────────────────────────────────────────

function formatDur(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function AudioBlock({
  block,
  onChange,
  onDelete,
  readOnly,
}: {
  block: ContentBlock;
  onChange: (content: string, mimeType: string) => void;
  onDelete: () => void;
  readOnly?: boolean;
}) {
  const [recState, setRecState] = useState<'idle' | 'recording' | 'done'>(
    block.content ? 'done' : 'idle',
  );
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startRef = useRef(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animRef = useRef<number>(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioBlobURLRef = useRef<string | null>(null);

  // keep src from block.content for existing recordings
  useEffect(() => {
    if (block.content && audioRef.current && !audioRef.current.src) {
      audioRef.current.src = block.content;
    }
  }, [block.content]);

  function drawWaveform() {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;
    const ctx = canvas.getContext('2d')!;
    const bufLen = analyser.frequencyBinCount;
    const data = new Uint8Array(bufLen);
    const draw = () => {
      animRef.current = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(data);
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#fefce8';
      ctx.fillRect(0, 0, W, H);
      const barW = (W / bufLen) * 2.5;
      let x = 0;
      for (let i = 0; i < bufLen; i++) {
        const h = (data[i] / 255) * H * 0.9;
        ctx.fillStyle = `rgba(217, 119, 6, ${0.4 + (data[i] / 255) * 0.6})`;
        ctx.beginPath();
        (ctx as CanvasRenderingContext2D).roundRect
          ? (ctx as CanvasRenderingContext2D).roundRect(x, H - h, barW, h, 2)
          : ctx.rect(x, H - h, barW, h);
        ctx.fill();
        x += barW + 1;
      }
    };
    draw();
  }

  async function startRecording() {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      toast.error('Microphone access denied');
      return;
    }

    const mimeType =
      ['audio/webm', 'audio/mp4', 'audio/ogg'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      ) ?? '';

    const audioCtx = new AudioContext();
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 128;
    audioCtx.createMediaStreamSource(stream).connect(analyser);
    analyserRef.current = analyser;

    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    recorderRef.current = recorder;
    chunksRef.current = [];

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeType || 'audio/webm' });
      const url = URL.createObjectURL(blob);
      if (audioBlobURLRef.current) URL.revokeObjectURL(audioBlobURLRef.current);
      audioBlobURLRef.current = url;
      if (audioRef.current) audioRef.current.src = url;
      stream.getTracks().forEach((t) => t.stop());
      audioCtx.close();
      cancelAnimationFrame(animRef.current);

      const reader = new FileReader();
      reader.onloadend = () => onChange(reader.result as string, mimeType || 'audio/webm');
      reader.readAsDataURL(blob);
    };

    recorder.start(100);
    startRef.current = Date.now();
    setDuration(0);
    timerRef.current = setInterval(
      () => setDuration(Math.floor((Date.now() - startRef.current) / 1000)),
      500,
    );
    setRecState('recording');
    drawWaveform();
  }

  function stopRecording() {
    recorderRef.current?.stop();
    if (timerRef.current) clearInterval(timerRef.current);
    setRecState('done');
  }

  function resetRecording() {
    setRecState('idle');
    setDuration(0);
    setPlaying(false);
    setProgress(0);
    if (audioBlobURLRef.current) {
      URL.revokeObjectURL(audioBlobURLRef.current);
      audioBlobURLRef.current = null;
    }
    if (audioRef.current) audioRef.current.src = '';
    onChange('', '');
  }

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.play();
      setPlaying(true);
    }
  }

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onEnded = () => { setPlaying(false); setProgress(0); };
    const onTime = () => {
      if (el.duration) setProgress((el.currentTime / el.duration) * 100);
    };
    el.addEventListener('ended', onEnded);
    el.addEventListener('timeupdate', onTime);
    return () => {
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('timeupdate', onTime);
    };
  }, []);

  useEffect(() => () => cancelAnimationFrame(animRef.current), []);

  return (
    <div className="rounded-xl border border-amber-100 overflow-hidden">
      <audio ref={audioRef} className="hidden" />

      {recState === 'idle' && (
        <div className="bg-amber-50 p-6 flex flex-col items-center gap-2">
          {!readOnly ? (
            <>
              <button
                onClick={startRecording}
                className="w-14 h-14 rounded-full bg-red-500 text-white flex items-center justify-center hover:bg-red-600 transition shadow-md"
              >
                <Mic size={24} />
              </button>
              <p className="text-xs text-amber-700">Tap to record</p>
              <button onClick={onDelete} className="text-xs text-red-400 hover:underline mt-1">
                Remove block
              </button>
            </>
          ) : (
            <p className="text-xs text-amber-500 italic">Audio unavailable</p>
          )}
        </div>
      )}

      {recState === 'recording' && (
        <div className="bg-amber-50 p-4 space-y-3">
          <canvas ref={canvasRef} width={360} height={72} className="waveform w-full h-18 rounded-lg" />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span className="text-sm font-mono font-medium text-gray-700">{formatDur(duration)}</span>
            </div>
            <button
              onClick={stopRecording}
              className="flex items-center gap-1.5 text-sm font-medium bg-red-500 text-white px-4 py-1.5 rounded-full hover:bg-red-600 transition"
            >
              <Square size={12} /> Stop
            </button>
          </div>
        </div>
      )}

      {recState === 'done' && (
        <div className="bg-amber-50 p-4">
          <div className="flex items-center gap-3">
            <button
              onClick={togglePlay}
              className="w-10 h-10 rounded-full bg-amber-500 text-white flex items-center justify-center hover:bg-amber-600 transition flex-shrink-0"
            >
              {playing ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <div className="flex-1 space-y-1">
              <input
                type="range"
                className="audio-seek w-full"
                min={0}
                max={100}
                value={progress}
                onChange={(e) => {
                  const el = audioRef.current;
                  if (el?.duration) el.currentTime = (Number(e.target.value) / 100) * el.duration;
                }}
              />
              <p className="text-xs text-amber-700">{formatDur(duration)} recorded</p>
            </div>
            {!readOnly && (
              <button
                onClick={resetRecording}
                className="p-1.5 text-amber-500 hover:bg-amber-100 rounded-full transition"
                title="Re-record"
              >
                <RotateCcw size={14} />
              </button>
            )}
            {!readOnly && (
              <button
                onClick={onDelete}
                className="p-1.5 text-red-400 hover:bg-red-50 rounded-full transition"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── VersionHistorySheet ──────────────────────────────────────────────────────

function VersionHistorySheet({
  versions,
  currentBlocks,
  onClose,
  onRestore,
}: {
  versions: VersionSnapshot[];
  currentBlocks: ContentBlock[];
  onClose: () => void;
  onRestore: (v: VersionSnapshot) => void;
}) {
  const [preview, setPreview] = useState<VersionSnapshot | null>(null);

  const blockMap = Object.fromEntries(currentBlocks.map((b) => [b.id, b]));

  if (preview) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex items-center gap-2 px-4 pt-4 pb-3 border-b border-ink-200/50 dark:border-white/[0.07]">
          <button onClick={() => setPreview(null)} className="p-1 text-ink-400 hover:text-ink-700 dark:text-gray-400 dark:hover:text-gray-200 transition">
            <ArrowLeft size={16} />
          </button>
          <div>
            <p className="text-sm font-semibold text-ink-900 dark:text-gray-100">v{preview.versionNum}</p>
            <p className="text-xs text-ink-400 dark:text-gray-500">{preview.note} · {relTime(preview.savedAt)}</p>
          </div>
          <div className="flex-1" />
          <button
            onClick={() => { onRestore(preview); onClose(); }}
            className="flex items-center gap-1 text-xs font-semibold text-accent-600 dark:text-accent-400 bg-accent-50 dark:bg-accent-500/10 px-3 py-1.5 rounded-xl hover:bg-accent-100 dark:hover:bg-accent-500/20 transition border border-accent-100 dark:border-accent-500/20"
          >
            <RotateCcw size={11} /> Restore
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {preview.blockRecords.map((rec) => {
            const current = blockMap[rec.id];
            return (
              <div key={rec.id} className="space-y-1">
                {rec.type === 'text' && (
                  <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                    {rec.textContent || <span className="text-gray-300 italic">Empty</span>}
                  </p>
                )}
                {rec.type === 'image' && (
                  current?.content ? (
                    <div className="rounded-xl overflow-hidden bg-stone-100">
                      <img src={current.content} alt="" className="w-full max-h-48 object-contain" />
                      <p className="text-xs text-stone-400 text-center py-1">Photo (current version shown)</p>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-stone-50 border border-stone-200 p-4 text-center text-xs text-stone-400">
                      Photo removed
                    </div>
                  )
                )}
                {rec.type === 'audio' && (
                  current?.content ? (
                    <div className="rounded-xl bg-amber-50 border border-amber-100 p-3 text-xs text-amber-700">
                      Audio clip (current version shown)
                    </div>
                  ) : (
                    <div className="rounded-xl bg-stone-50 border border-stone-200 p-4 text-center text-xs text-stone-400">
                      Audio removed
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 px-4 pt-4 pb-3 border-b border-ink-200/50 dark:border-white/[0.07]">
        <History size={15} className="text-accent-500 dark:text-accent-400" />
        <h3 className="flex-1 font-display font-semibold text-ink-900 dark:text-gray-100 text-[0.9rem]">Version history</h3>
        <button onClick={onClose} className="p-1 text-ink-400 hover:text-ink-700 dark:text-gray-400 dark:hover:text-gray-200 transition">
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-2">
        {/* Current (top) */}
        <div className="px-5 py-3 border-l-2 border-accent-400 ml-4 mb-1">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-accent-400 flex-shrink-0 -ml-[5px] mr-1" />
            <span className="text-xs font-semibold text-accent-600 dark:text-accent-400">Current</span>
            <span className="text-xs text-ink-400 dark:text-gray-500 ml-auto">v{versions.length > 0 ? versions[versions.length - 1].versionNum + 1 : 1} · unsaved</span>
          </div>
        </div>

        {[...versions].reverse().map((v, i) => (
          <button
            key={v.versionNum}
            onClick={() => setPreview(v)}
            className={`w-full px-5 py-3 text-left hover:bg-ink-100/50 dark:hover:bg-white/[0.04] transition flex items-start gap-3 ${i < versions.length - 1 ? 'border-l-2 border-ink-200 dark:border-white/10 ml-4' : ''}`}
          >
            <span className="w-2 h-2 rounded-full bg-ink-300 dark:bg-ink-500 flex-shrink-0 mt-1 -ml-[5px] mr-1" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-ink-600 dark:text-gray-300">v{v.versionNum}</span>
                <span className="text-xs text-ink-400 dark:text-gray-500">{relTime(v.savedAt)}</span>
              </div>
              <p className="text-xs text-ink-500 dark:text-gray-400 mt-0.5 truncate">{v.note}</p>
            </div>
            <ChevronRight size={13} className="text-ink-300 dark:text-gray-600 mt-0.5 flex-shrink-0" />
          </button>
        ))}

        {versions.length === 0 && (
          <p className="px-4 py-8 text-center text-xs text-gray-400">No saved versions yet.</p>
        )}
      </div>
    </div>
  );
}

// ─── EntryEditor (main) ───────────────────────────────────────────────────────

interface EntryEditorProps {
  entryId?: number;
  onBack: () => void;
}

type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved';

export default function EntryEditor({ entryId, onBack }: EntryEditorProps) {
  const isNew = entryId === undefined;

  const [loadedEntry, setLoadedEntry] = useState<MemoEntry | null>(null);
  const [localId, setLocalId] = useState<number | undefined>(entryId);
  const [title, setTitle] = useState('');
  const [blocks, setBlocks] = useState<ContentBlock[]>([]);
  const [tags, setTags] = useState('');
  const [location, setLocation] = useState<GeoLocation | undefined>();
  const [locLoading, setLocLoading] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [lastSaveTime, setLastSaveTime] = useState<Date | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [editingTags, setEditingTags] = useState(false);

  // Refs to avoid stale closures in the debounced save
  const stateRef = useRef({ title, blocks, tags, location, localId, loadedEntry });
  stateRef.current = { title, blocks, tags, location, localId, loadedEntry };

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Load entry ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (entryId === undefined) {
      // New entry starts with one empty text block
      const firstBlock: ContentBlock = {
        id: newId(),
        type: 'text',
        content: '',
        createdAt: new Date().toISOString(),
      };
      setBlocks([firstBlock]);
      setTitle('');
      // Capture location for new entries
      setLocLoading(true);
      captureLocation()
        .then((loc) => setLocation(loc))
        .finally(() => setLocLoading(false));
    } else {
      db.entries.get(entryId).then((e) => {
        if (!e) return;
        setLoadedEntry(e);
        setTitle(e.title === 'Untitled' ? '' : e.title);
        setBlocks(e.blocks);
        setTags(e.tags.join(', '));
        setLocation(e.location);
        setSaveStatus('saved');
        setLastSaveTime(e.updatedAt);
      });
    }
  }, [entryId]);

  // ── Save function ───────────────────────────────────────────────────────────
  const performSave = useCallback(async () => {
    const { title: t, blocks: b, tags: tg, location: loc, localId: id, loadedEntry: le } = stateRef.current;

    const parsedTags = tg
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const finalTitle = t.trim() || 'Untitled';
    const now = new Date();
    const isCreating = id === undefined;

    const newVersionNote = isCreating
      ? 'Created'
      : detectNote(le?.blocks ?? [], b);

    const newVersion: VersionSnapshot = {
      versionNum: isCreating ? 1 : (le?.versions.length ?? 0) + 1,
      savedAt: now.toISOString(),
      note: newVersionNote,
      blockRecords: makeBlockRecords(b),
    };

    const versions = isCreating
      ? [newVersion]
      : [...(le?.versions ?? []), newVersion].slice(-MAX_VERSIONS);

    const entryData: Omit<MemoEntry, 'id'> = {
      title: finalTitle,
      blocks: b,
      versions,
      location: loc,
      tags: parsedTags,
      createdAt: isCreating ? now : (le?.createdAt ?? now),
      updatedAt: now,
    };

    setSaveStatus('saving');
    let savedId = id;
    try {
      if (isCreating) {
        savedId = (await db.entries.add(entryData as MemoEntry)) as number;
        setLocalId(savedId);
      } else {
        await db.entries.put({ ...entryData, id });
      }
      // Update the loadedEntry reference so next diff is against current save
      setLoadedEntry({ ...entryData, id: savedId });
      setSaveStatus('saved');
      setLastSaveTime(now);
    } catch {
      setSaveStatus('unsaved');
      toast.error('Save failed');
    }
  }, []);

  function scheduleSave() {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setSaveStatus('unsaved');
    saveTimerRef.current = setTimeout(performSave, 1500);
  }

  // ── Block mutations ─────────────────────────────────────────────────────────
  function updateBlock(id: string, content: string, mimeType?: string) {
    setBlocks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, content, ...(mimeType ? { mimeType } : {}) } : b)),
    );
    scheduleSave();
  }

  function deleteBlock(id: string) {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
    scheduleSave();
  }

  function addBlock(type: 'text' | 'image' | 'audio') {
    const block: ContentBlock = {
      id: newId(),
      type,
      content: '',
      createdAt: new Date().toISOString(),
    };
    setBlocks((prev) => [...prev, block]);
    if (type !== 'text') scheduleSave(); // text blocks save on content change
  }

  function handleTitleChange(val: string) {
    setTitle(val);
    scheduleSave();
  }

  function handleTagsBlur() {
    setEditingTags(false);
    scheduleSave();
  }

  // ── Version restore ─────────────────────────────────────────────────────────
  function restoreVersion(v: VersionSnapshot) {
    const currentMap = Object.fromEntries(blocks.map((b) => [b.id, b]));
    const restoredBlocks: ContentBlock[] = v.blockRecords.map((rec) => {
      if (rec.type === 'text') {
        return {
          id: rec.id,
          type: 'text' as const,
          content: rec.textContent,
          createdAt: new Date().toISOString(),
        };
      }
      // For media, use current block content if available
      const current = currentMap[rec.id];
      return current ?? {
        id: rec.id,
        type: rec.type,
        content: '',
        createdAt: new Date().toISOString(),
      };
    });
    setBlocks(restoredBlocks);
    scheduleSave();
    toast.success(`Restored to v${v.versionNum}`);
  }

  // ── Cleanup ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        // flush any pending save immediately on unmount
        performSave();
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Save status label ───────────────────────────────────────────────────────
  const statusLabel =
    saveStatus === 'saving' ? 'Saving…' :
    saveStatus === 'saved' && lastSaveTime ?
      `Saved ${lastSaveTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}` :
    saveStatus === 'unsaved' ? 'Unsaved' : '';

  const versionCount = loadedEntry?.versions.length ?? 0;

  return (
    <div className="fixed inset-0 z-40 bg-paper-50 dark:bg-[#1E1E1E] flex flex-col animate-fade-in">
      {/* ── Editor Header (VS Code tab bar style) ── */}
      <div className="flex items-center gap-2 px-3 pt-safe-top pt-2 pb-2 border-b border-ink-200/50 dark:border-[#3C3C3C] flex-shrink-0 bg-transparent dark:bg-[#252526]">
        <button
          onClick={() => {
            if (saveTimerRef.current) {
              clearTimeout(saveTimerRef.current);
              performSave();
            }
            onBack();
          }}
          className="p-1.5 -ml-0.5 rounded-lg dark:rounded text-ink-500 dark:text-[#858585] hover:bg-ink-100/70 dark:hover:bg-[#37373D] hover:dark:text-[#D4D4D4] transition"
        >
          <ArrowLeft size={18} />
        </button>

        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-mono text-ink-400 dark:text-[#6B6B6B] truncate">{statusLabel}</p>
        </div>

        <button
          onClick={() => setShowHistory(true)}
          className="flex items-center gap-1.5 p-1.5 rounded-lg dark:rounded text-ink-500 dark:text-[#858585] hover:bg-ink-100/70 dark:hover:bg-[#37373D] hover:dark:text-[#D4D4D4] transition"
          title="Version history"
        >
          <Clock size={15} />
          {versionCount > 0 && (
            <span className="text-[10px] font-mono text-accent-600 dark:text-[#9CDCFE] bg-accent-50 dark:bg-[#2D2D2D] px-1.5 py-0.5 rounded dark:rounded border border-accent-100 dark:border-[#3C3C3C]">
              {versionCount}
            </span>
          )}
        </button>

        <button
          onClick={performSave}
          disabled={saveStatus === 'saving' || saveStatus === 'saved'}
          className="p-1.5 rounded-lg dark:rounded text-ink-500 dark:text-[#858585] hover:bg-ink-100/70 dark:hover:bg-[#37373D] disabled:opacity-30 transition"
          title="Save now"
        >
          <Check size={15} className={saveStatus === 'saved' ? 'text-emerald-500 dark:text-[#4EC9B0]' : ''} />
        </button>
      </div>

      {/* ── Scrollable content ── */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-5 py-5 space-y-1">
          {/* Title */}
          <AutoTextarea
            value={title}
            onChange={handleTitleChange}
            placeholder="Title…"
            autoFocus={isNew}
            className="font-display font-semibold dark:font-mono dark:font-normal text-[1.75rem] dark:text-[1.3rem] text-ink-900 dark:text-[#D4D4D4] placeholder:text-ink-200 dark:placeholder:text-[#6B6B6B] mb-2 leading-snug tracking-[-0.02em] dark:tracking-normal"
          />

          {/* Metadata strip */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-3 border-b border-ink-200/50 dark:border-[#3C3C3C]">
            {loadedEntry && (
              <span className="text-[11px] font-mono text-ink-400 dark:text-[#6B6B6B] flex items-center gap-1">
                <Clock size={10} />
                {loadedEntry.createdAt.toLocaleDateString('en-US', {
                  month: 'short', day: 'numeric', year: 'numeric',
                })}
                {' '}
                {loadedEntry.createdAt.toLocaleTimeString('en-US', {
                  hour: 'numeric', minute: '2-digit',
                })}
              </span>
            )}
            {locLoading && (
              <span className="text-[11px] font-mono text-ink-300 dark:text-[#6B6B6B] animate-pulse flex items-center gap-1">
                <MapPin size={10} /> detecting location…
              </span>
            )}
            {location && (
              <span className="text-[11px] font-mono text-ink-400 dark:text-[#6B6B6B] flex items-center gap-1">
                <MapPin size={10} />
                {location.address
                  ? location.address.split(',').slice(0, 2).join(',')
                  : `${location.lat.toFixed(3)}, ${location.lng.toFixed(3)}`}
              </span>
            )}
            {editingTags ? (
              <input
                autoFocus
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                onBlur={handleTagsBlur}
                placeholder="tag1, tag2…"
                className="text-[11px] font-mono outline-none border-b border-accent-300 dark:border-[#569CD6] text-ink-600 dark:text-[#9CDCFE] bg-transparent pb-0.5"
              />
            ) : (
              <button
                onClick={() => setEditingTags(true)}
                className="flex items-center gap-1 text-[11px] font-mono text-ink-300 dark:text-[#6B6B6B] hover:text-ink-500 dark:hover:text-[#858585] transition"
              >
                <Tag size={10} />
                {tags ? (
                  <span className="text-ink-500 dark:text-[#9CDCFE]">{tags}</span>
                ) : (
                  'add tags'
                )}
              </button>
            )}
          </div>

          {/* Content blocks with VS Code-style gutter */}
          <div className="py-2">
            {blocks.map((block, i) => (
              <div key={block.id} className="flex group/block hover:bg-transparent dark:hover:bg-[#2A2D2E]/30 transition-colors">
                {/* Gutter: block number */}
                <div className="w-10 flex-shrink-0 flex items-start justify-end pr-3 pt-[14px] select-none">
                  <span className="font-mono text-[11px] text-ink-200 dark:text-[#858585]/50 group-hover/block:dark:text-[#858585]">
                    {i + 1}
                  </span>
                </div>
                {/* Vertical divider */}
                <div className="w-px flex-shrink-0 mr-4 bg-ink-100/50 dark:bg-[#3C3C3C]" />
                {/* Block content */}
                <div className="flex-1 min-w-0 pr-6 pt-3 pb-4">
                  <BlockTimestamp createdAt={block.createdAt} />
                  {block.type === 'text' && (
                    <TextBlock
                      block={block}
                      onChange={(content) => updateBlock(block.id, content)}
                      onDelete={() => deleteBlock(block.id)}
                      autoFocus={isNew && i === 0}
                    />
                  )}
                  {block.type === 'image' && (
                    <ImageBlock
                      block={block}
                      onChange={(content, mime) => updateBlock(block.id, content, mime)}
                      onDelete={() => deleteBlock(block.id)}
                    />
                  )}
                  {block.type === 'audio' && (
                    <AudioBlock
                      block={block}
                      onChange={(content, mime) => updateBlock(block.id, content, mime)}
                      onDelete={() => deleteBlock(block.id)}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Add block toolbar (VS Code status-bar style) ── */}
      <div className="flex-shrink-0 border-t border-ink-200/50 dark:border-[#3C3C3C] bg-paper-50/90 dark:bg-[#252526] px-4 py-2 pb-safe-bottom">
        <div className="max-w-2xl mx-auto flex items-center gap-1.5">
          <span className="text-[10px] font-mono text-ink-300 dark:text-[#6B6B6B] uppercase tracking-widest mr-1">add</span>
          <button
            onClick={() => addBlock('text')}
            className="flex items-center gap-1 text-[11px] font-mono text-ink-600 dark:text-[#D4D4D4] bg-ink-100/80 dark:bg-[#2D2D2D] hover:bg-ink-200/80 dark:hover:bg-[#37373D] px-2.5 py-1 rounded dark:rounded transition border border-ink-200/50 dark:border-[#3C3C3C]"
          >
            <FileText size={11} /> text
          </button>
          <button
            onClick={() => addBlock('image')}
            className="flex items-center gap-1 text-[11px] font-mono text-emerald-700 dark:text-[#4EC9B0] bg-emerald-50 dark:bg-[#2D2D2D] hover:bg-emerald-100 dark:hover:bg-[#37373D] px-2.5 py-1 rounded dark:rounded transition border border-emerald-100 dark:border-[#3C3C3C]"
          >
            <Image size={11} /> photo
          </button>
          <button
            onClick={() => addBlock('audio')}
            className="flex items-center gap-1 text-[11px] font-mono text-amber-700 dark:text-[#CE9178] bg-amber-50 dark:bg-[#2D2D2D] hover:bg-amber-100 dark:hover:bg-[#37373D] px-2.5 py-1 rounded dark:rounded transition border border-amber-100 dark:border-[#3C3C3C]"
          >
            <Mic size={11} /> audio
          </button>
          <div className="flex-1" />
          <button
            onClick={() => addBlock('text')}
            className="p-1.5 rounded dark:rounded text-ink-500 dark:text-[#858585] hover:bg-ink-100/70 dark:hover:bg-[#37373D] hover:dark:text-[#D4D4D4] transition"
          >
            <Plus size={15} />
          </button>
        </div>
      </div>

      {/* ── Version history bottom sheet ── */}
      {showHistory && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 animate-fade-in"
          onClick={(e) => e.target === e.currentTarget && setShowHistory(false)}
        >
          <div className="bg-paper-50 dark:bg-ink-900 w-full sm:max-w-lg sm:rounded-t-2xl rounded-t-2xl shadow-ios-lg max-h-[70dvh] flex flex-col animate-slide-up border border-ink-200/40 dark:border-white/[0.07]">
            <VersionHistorySheet
              versions={loadedEntry?.versions ?? []}
              currentBlocks={blocks}
              onClose={() => setShowHistory(false)}
              onRestore={restoreVersion}
            />
          </div>
        </div>
      )}
    </div>
  );
}
