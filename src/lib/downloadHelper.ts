import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { RecordingRecord } from '../types/studio';
import { getBackingTrack, getRecordingAudio } from './storage';
import { exportAudioFile, renderMasterAudioBuffer } from './dspEngine';
import { sanitizeFilename } from './formatters';

export interface SaveOutcome {
  filename: string;
  sizeBytes: number;
  method: 'native' | 'download';
  locationText: string;
}

export interface DownloadResult extends SaveOutcome {
  label: string;
}

/**
 * Safely encodes any Blob (even large 48kHz WAV files) to raw Base64
 * without overflowing the JS call stack.
 */
async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Saves an audio Blob reliably everywhere:
 * - Inside the Android / iOS Capacitor APK: writes natively via Filesystem to
 *   Documents/QariStudio/ (or Cache fallback) and opens the native Share/Save sheet.
 * - On desktop & mobile web browsers: triggers a standard <a download> with a 60s
 *   revoke window so slow mobile transfers never get canceled.
 */
export async function saveBlobReliably(blob: Blob, filename: string): Promise<SaveOutcome> {
  if (Capacitor.isNativePlatform()) {
    const base64 = await blobToBase64(blob);
    let savedUri: string | null = null;
    let locationText = `Documents/QariStudio/${filename}`;

    try {
      const writeRes = await Filesystem.writeFile({
        path: `QariStudio/${filename}`,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      });
      savedUri = writeRes.uri;
    } catch {
      const cacheRes = await Filesystem.writeFile({
        path: filename,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });
      savedUri = cacheRes.uri;
      locationText = filename;
    }

    if (savedUri) {
      try {
        await Share.share({
          title: filename,
          text: 'Qari Studio audio recording',
          files: [savedUri],
          dialogTitle: 'Save or share audio',
        });
      } catch {
        // User may dismiss the share dialog; file is already saved locally
      }
    }

    return {
      filename,
      sizeBytes: blob.size,
      method: 'native',
      locationText,
    };
  }

  // Web browser download (with generous 60s revoke delay for mobile browsers)
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);

  return {
    filename,
    sizeBytes: blob.size,
    method: 'download',
    locationText: `Downloads/${filename}`,
  };
}

/**
 * Legacy helper kept compatible for existing callers.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  void saveBlobReliably(blob, filename);
}

/**
 * Shares an audio file on supported mobile browsers via Web Share API
 * (gives iOS/Android web users an extra guaranteed Save-to-Files option).
 */
export async function canShareAudioFile(filename: string, mimeType: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) return true;
  if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false;
  try {
    const testFile = new File([new Uint8Array([0])], filename, { type: mimeType || 'audio/wav' });
    return navigator.canShare({ files: [testFile] });
  } catch {
    return false;
  }
}

export async function shareAudioBlob(blob: Blob, filename: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await saveBlobReliably(blob, filename);
    return;
  }
  const file = new File([blob], filename, { type: blob.type || 'audio/wav' });
  await navigator.share({
    title: filename,
    text: 'Qari Studio audio recording',
    files: [file],
  });
}

/**
 * Masters and downloads a saved recording directly from IndexedDB
 * including its Echo, Mosque Reverb, Shimmer, EQ, Warmth, and Backing Track.
 */
export async function downloadSavedRecording(
  record: RecordingRecord,
  format: 'wav16' | 'wav24' | 'm4a' = 'wav16'
): Promise<DownloadResult> {
  const blob = await getRecordingAudio(record.id);
  if (!blob) {
    throw new Error('Recording audio could not be found on this device.');
  }

  const ctx = new AudioContext();
  try {
    const vocalBuffer = await ctx.decodeAudioData(await blob.arrayBuffer());
    let backingBuffer: AudioBuffer | null = null;
    const bgBlob = await getBackingTrack(record.id);
    if (bgBlob) {
      backingBuffer = await ctx.decodeAudioData(await bgBlob.arrayBuffer());
    }

    const trimStart = Math.max(0, record.trimStart || 0);
    const trimEnd =
      record.trimEnd > trimStart ? Math.min(vocalBuffer.duration, record.trimEnd) : vocalBuffer.duration;

    const rendered = await renderMasterAudioBuffer(
      vocalBuffer,
      record.effects,
      trimStart,
      trimEnd,
      backingBuffer
    );

    const exported = await exportAudioFile(rendered, format);
    const filename = `${sanitizeFilename(record.title)}.${exported.ext}`;
    const outcome = await saveBlobReliably(exported.blob, filename);

    return {
      ...outcome,
      label: exported.actualLabel,
    };
  } finally {
    ctx.close().catch(() => {});
  }
}
