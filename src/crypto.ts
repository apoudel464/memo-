import type { EncryptedMemoFile, MemoEntry, ShareBundle } from './types';

const ALGO = 'AES-GCM';
const ITERATIONS = 100_000;
const DEFAULT_PASS = 'memo-open-share-v1';

function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return btoa(String.fromCharCode(...bytes));
}

function fromB64(b64: string): ArrayBuffer {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  // Slice to ensure we get a plain ArrayBuffer (not SharedArrayBuffer)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function deriveKey(password: string, salt: ArrayBuffer): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const raw = await crypto.subtle.importKey('raw', enc.encode(password) as unknown as BufferSource, 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: ITERATIONS, hash: 'SHA-256' },
    raw,
    { name: ALGO, length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// Date ISO strings → Date objects when parsing JSON
function dateReviver(_key: string, value: unknown): unknown {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value)) {
    return new Date(value);
  }
  return value;
}

export async function encryptBundle(
  entries: MemoEntry[],
  password?: string,
): Promise<EncryptedMemoFile> {
  const pass = password?.trim() || DEFAULT_PASS;
  const saltArr = crypto.getRandomValues(new Uint8Array(16));
  const ivArr = crypto.getRandomValues(new Uint8Array(12));
  const salt = saltArr.buffer.slice(0, 16) as ArrayBuffer;
  const iv = ivArr.buffer.slice(0, 12) as ArrayBuffer;
  const key = await deriveKey(pass, salt);

  const bundle: ShareBundle = { entries, exportedAt: new Date().toISOString() };
  const plaintext = new TextEncoder().encode(JSON.stringify(bundle));
  const ciphertext = await crypto.subtle.encrypt({ name: ALGO, iv: iv as BufferSource }, key, plaintext as unknown as BufferSource);

  return {
    version: '1.0',
    iv: toB64(iv),
    salt: toB64(salt),
    data: toB64(ciphertext),
    entryCount: entries.length,
    sharedAt: new Date().toISOString(),
  };
}

export async function decryptBundle(
  file: EncryptedMemoFile,
  password?: string,
): Promise<ShareBundle> {
  const pass = password?.trim() || DEFAULT_PASS;
  const saltBuf = fromB64(file.salt);
  const iv = fromB64(file.iv);
  const ciphertext = fromB64(file.data);
  const key = await deriveKey(pass, saltBuf);

  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: ALGO, iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
  } catch {
    throw new Error('Decryption failed — wrong password or corrupted file.');
  }

  return JSON.parse(new TextDecoder().decode(plaintext), dateReviver) as ShareBundle;
}

export function downloadMemoFile(file: EncryptedMemoFile): void {
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const ts = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
  a.href = url;
  a.download = `memo-${ts}-${file.entryCount}entries.memo`;
  a.click();
  URL.revokeObjectURL(url);
}
