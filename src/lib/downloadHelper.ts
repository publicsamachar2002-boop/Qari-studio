import { RecordingRecord } from '../types/studio';
import { getBackingTrack, getRecordingAudio } from './storage';
import { exportAudioFile, renderMasterAudioBuffer } from './dspEngine';
import { sanitizeFilename } from './formatters';

export interface DownloadResult {
  filename: string;
  sizeBytes: number;
  label: string;
}

/**
 * Triggers a reliable browser download for any Blob with a generous revoke delay
 * so mobile browsers never cancel the file save mid-transfer.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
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
    triggerBlobDownload(exported.blob, filename);

    return {
      filename,
      sizeBytes: exported.blob.size,
      label: exported.actualLabel,
    };
  } finally {
    ctx.close().catch(() => {});
  }
}
