/**
 * Real device capture: browser camera (getUserMedia) and one-shot Geolocation.
 *
 * - Camera only: there is no file input, gallery picker or drag-and-drop anywhere in this flow.
 * - No microphone: audio is always false.
 * - Location is read once per proof, only when the capture screen asks for it. No watchPosition,
 *   no background tracking.
 * - Nothing here is tamper-proof. A modified browser can fake both camera frames and location.
 *   Production needs server-side checks (see ARTH_VENDOR_FIELD_VERIFICATION_HANDOFF.md).
 */
import type { RawLocationResult } from '@/domain/types';

export type CameraFailure = 'denied' | 'unavailable' | 'unsupported' | 'in_use' | 'insecure' | 'interrupted';

export class CameraError extends Error {
  constructor(public kind: CameraFailure, message?: string) {
    super(message ?? kind);
    this.name = 'CameraError';
  }
}

export function cameraSupported(): CameraFailure | null {
  if (typeof window === 'undefined') return 'unsupported';
  if (window.isSecureContext === false) return 'insecure';
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
  return null;
}

/** Opens the rear camera when the device has one; falls back to any camera. Video only. */
export async function openRearCamera(): Promise<MediaStream> {
  const unsupported = cameraSupported();
  if (unsupported) throw new CameraError(unsupported);
  const tryOpen = (video: MediaTrackConstraints | boolean) => navigator.mediaDevices.getUserMedia({ video, audio: false });
  try {
    return await tryOpen({ facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } });
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === 'OverconstrainedError') {
      try {
        return await tryOpen(true);
      } catch (e2) {
        throw toCameraError(e2);
      }
    }
    throw toCameraError(e);
  }
}

function toCameraError(e: unknown): CameraError {
  const name = (e as DOMException)?.name;
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return new CameraError('denied');
    case 'NotFoundError':
    case 'OverconstrainedError':
      return new CameraError('unavailable');
    case 'NotReadableError':
    case 'AbortError':
      return new CameraError('in_use');
    default:
      return new CameraError('unavailable');
  }
}

/** Stops every track so the camera light turns off. Safe to call twice. */
export function stopStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((t) => {
    try {
      t.stop();
    } catch {
      /* already stopped */
    }
  });
}

/** Grabs the current video frame as a JPEG. */
export async function grabFrame(video: HTMLVideoElement): Promise<{ blob: Blob; width: number; height: number }> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) throw new CameraError('interrupted', 'Camera is not ready yet.');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new CameraError('unsupported');
  ctx.drawImage(video, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
  if (!blob) throw new CameraError('interrupted', 'Could not save the photo.');
  return { blob, width, height };
}

/**
 * One fresh reading. maximumAge 0 refuses cached fixes, so the reading is taken now,
 * close to the photo time. The caller shows why location is needed before calling.
 */
export function readFreshLocation(timeoutMs = 15_000): Promise<RawLocationResult> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve({ failure: 'unavailable' });
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          reading: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: Math.round(pos.coords.accuracy),
            readAt: new Date(pos.timestamp || Date.now()).toISOString(),
          },
        }),
      (err) => resolve({ failure: err.code === 1 ? 'denied' : err.code === 3 ? 'timeout' : 'unavailable' }),
      { enableHighAccuracy: true, maximumAge: 0, timeout: timeoutMs },
    );
  });
}

export type PermissionGuess = 'granted' | 'denied' | 'prompt' | 'unknown';

/** Best-effort. Safari does not support querying "camera"; that returns 'unknown'. */
export async function permissionState(name: 'camera' | 'geolocation'): Promise<PermissionGuess> {
  try {
    if (!navigator.permissions?.query) return 'unknown';
    const r = await navigator.permissions.query({ name: name as PermissionName });
    return r.state as PermissionGuess;
  } catch {
    return 'unknown';
  }
}
