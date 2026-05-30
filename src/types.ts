export type BlockType = 'text' | 'image' | 'audio';

export interface ContentBlock {
  id: string;
  type: BlockType;
  content: string;   // plaintext, or data-URL for image/audio
  mimeType?: string;
  createdAt: string; // ISO
}

// Lightweight version record — text stored in full, media referenced by ID only
export interface VersionBlockRecord {
  id: string;
  type: BlockType;
  textContent: string; // full text for 'text', empty string for media
}

export interface VersionSnapshot {
  versionNum: number;
  savedAt: string; // ISO
  note: string;    // "Added photo", "Updated text", "Restored to v2", …
  blockRecords: VersionBlockRecord[];
}

export interface GeoLocation {
  lat: number;
  lng: number;
  address?: string;
}

export interface MemoEntry {
  id?: number;
  title: string;
  blocks: ContentBlock[];      // current content
  versions: VersionSnapshot[]; // history — max 15 kept
  location?: GeoLocation;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}

// Encrypted .memo share file
export interface EncryptedMemoFile {
  version: '1.0';
  iv: string;
  salt: string;
  data: string;
  entryCount: number;
  sharedAt: string;
}

export interface ShareBundle {
  entries: MemoEntry[];
  exportedAt: string;
}
