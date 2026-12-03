/**
 * In-memory photo previews (object URLs) and per-job evidence drafts.
 * Nothing here leaves the device or survives a reload. URLs are revoked on
 * remove/replace/reset.
 */
import type { EvidenceFileMeta } from '@/domain/types';

const urls = new Map<string, string>();
const drafts = new Map<string, EvidenceFileMeta[]>();
let seq = 0;

export function registerFile(file: File): EvidenceFileMeta {
  seq += 1;
  const id = `local-${Date.now().toString(36)}-${seq}`;
  try {
    urls.set(id, URL.createObjectURL(file));
  } catch {
    /* jsdom or unsupported: preview falls back to placeholder */
  }
  return { id, name: file.name, type: file.type, sizeBytes: file.size, source: 'device' };
}

/** A frame captured from the live camera. Kept as an in-memory object URL only. */
export function registerCameraBlob(blob: Blob, meta: { label?: string; capturedAt: string; width: number; height: number }): EvidenceFileMeta {
  seq += 1;
  const id = `cam-${Date.now().toString(36)}-${seq}`;
  try {
    urls.set(id, URL.createObjectURL(blob));
  } catch {
    /* jsdom or unsupported: preview falls back to placeholder */
  }
  return { id, name: `camera-${seq}.jpg`, type: blob.type || 'image/jpeg', sizeBytes: blob.size, source: 'camera', ...meta };
}

export const previewUrl = (id: string) => urls.get(id);

export function revokeFile(id: string) {
  const u = urls.get(id);
  if (u) {
    try {
      URL.revokeObjectURL(u);
    } catch {
      /* ignore */
    }
  }
  urls.delete(id);
}

export const getDraft = (key: string) => drafts.get(key) ?? [];
export const setDraft = (key: string, files: EvidenceFileMeta[]) => drafts.set(key, files);
export const clearDraft = (key: string) => drafts.delete(key);

export function clearAllPreviews() {
  for (const id of [...urls.keys()]) revokeFile(id);
  drafts.clear();
}
