import type { EvidenceFileMeta } from './types';

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_FILES = 10;

export function validateEvidenceFile(f: Pick<EvidenceFileMeta, 'name' | 'type' | 'sizeBytes'>): string | null {
  if (!ACCEPTED_IMAGE_TYPES.includes(f.type)) {
    return `"${f.name}" is not a photo. Please add a JPG, PNG, WEBP or HEIC image.`;
  }
  if (f.sizeBytes > MAX_FILE_BYTES) {
    return `"${f.name}" is larger than 10 MB. Please take the photo again or choose a smaller one.`;
  }
  if (f.sizeBytes <= 0) return `"${f.name}" looks empty. Please choose it again.`;
  return null;
}

export function validateEvidenceSet(files: EvidenceFileMeta[], expectedPages: number): string | null {
  if (files.length === 0) return 'Add at least one photo of the document.';
  if (files.length > MAX_FILES) return `You can send up to ${MAX_FILES} photos.`;
  for (const f of files) {
    const e = validateEvidenceFile(f);
    if (e) return e;
  }
  if (files.length < expectedPages) {
    return `This document has ${expectedPages} pages. Add a photo for each page (${files.length} of ${expectedPages} added).`;
  }
  return null;
}
