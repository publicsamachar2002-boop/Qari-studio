/**
 * Lossless WAV encoder (16-bit & 24-bit PCM) and audio buffer utilities.
 */

export function encodeWavFromChannels(
  channels: Float32Array[],
  sampleRate: number,
  bitDepth: 16 | 24 = 16
): Blob {
  const numChannels = channels.length;
  const numFrames = channels[0]?.length ?? 0;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true); // linear PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] ?? 0));
      if (bitDepth === 16) {
        const s16 = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
        view.setInt16(offset, s16, true);
        offset += 2;
      } else {
        const s24 = sample < 0 ? Math.round(sample * 0x800000) : Math.round(sample * 0x7fffff);
        view.setUint8(offset, s24 & 0xff);
        view.setUint8(offset + 1, (s24 >> 8) & 0xff);
        view.setUint8(offset + 2, (s24 >> 16) & 0xff);
        offset += 3;
      }
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export function encodeWavFromAudioBuffer(audioBuffer: AudioBuffer, bitDepth: 16 | 24 = 16): Blob {
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
    channels.push(audioBuffer.getChannelData(ch));
  }
  return encodeWavFromChannels(channels, audioBuffer.sampleRate, bitDepth);
}

export function mergeFloat32Chunks(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const merged = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

export function extractPeaks(audioBuffer: AudioBuffer, barCount = 160): number[] {
  const data = audioBuffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(data.length / barCount));
  const peaks: number[] = [];
  let maxPeak = 0.01;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(data.length, start + blockSize);
    let peak = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(data[j]);
      if (abs > peak) peak = abs;
    }
    peaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => Number((p / maxPeak).toFixed(3)));
}

export function trimAudioBuffer(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  startSec: number,
  endSec: number
): AudioBuffer {
  const clampedStart = Math.max(0, Math.min(source.duration, startSec));
  const clampedEnd = Math.max(clampedStart + 0.05, Math.min(source.duration, endSec));
  const startFrame = Math.floor(clampedStart * source.sampleRate);
  const endFrame = Math.min(source.length, Math.floor(clampedEnd * source.sampleRate));
  const frameCount = Math.max(1, endFrame - startFrame);

  const result = ctx.createBuffer(source.numberOfChannels, frameCount, source.sampleRate);
  const fadeFrames = Math.min(Math.floor(0.01 * source.sampleRate), Math.floor(frameCount / 4));

  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const srcData = source.getChannelData(ch);
    const dstData = result.getChannelData(ch);
    dstData.set(srcData.subarray(startFrame, startFrame + frameCount));
    // Subtle 10ms micro-fade to prevent clicks at edit points
    for (let i = 0; i < fadeFrames; i++) {
      const gain = i / fadeFrames;
      dstData[i] *= gain;
      dstData[frameCount - 1 - i] *= gain;
    }
  }

  return result;
}

export function cutRangeFromAudioBuffer(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  cutStartSec: number,
  cutEndSec: number
): AudioBuffer {
  const clampedStart = Math.max(0, Math.min(source.duration, cutStartSec));
  const clampedEnd = Math.max(clampedStart, Math.min(source.duration, cutEndSec));
  const startFrame = Math.floor(clampedStart * source.sampleRate);
  const endFrame = Math.min(source.length, Math.floor(clampedEnd * source.sampleRate));

  const remainingFrames = Math.max(1, source.length - (endFrame - startFrame));
  const result = ctx.createBuffer(source.numberOfChannels, remainingFrames, source.sampleRate);
  const xfade = Math.min(Math.floor(0.012 * source.sampleRate), startFrame, source.length - endFrame);

  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const src = source.getChannelData(ch);
    const dst = result.getChannelData(ch);
    dst.set(src.subarray(0, startFrame), 0);
    dst.set(src.subarray(endFrame), startFrame);
    // Tiny cross-smooth at splice seam to eliminate pops
    if (xfade > 2 && startFrame > xfade) {
      for (let i = 0; i < xfade; i++) {
        const t = i / xfade;
        const leftIdx = startFrame - xfade + i;
        dst[leftIdx] = dst[leftIdx] * (1 - t) + src[endFrame + i] * t;
      }
    }
  }

  return result;
}

/**
 * Downsamples an AudioBuffer to compact 16kHz mono WAV (up to 45s) for fast Gemini API analysis.
 */
export async function renderAnalysisSnippetBase64(
  source: AudioBuffer,
  maxSeconds = 45
): Promise<{ base64: string; mimeType: string }> {
  const targetRate = 16000;
  const clipDuration = Math.min(source.duration, maxSeconds);
  const targetFrames = Math.max(1, Math.ceil(clipDuration * targetRate));

  const offline = new OfflineAudioContext(1, targetFrames, targetRate);
  const srcNode = offline.createBufferSource();
  srcNode.buffer = source;
  srcNode.connect(offline.destination);
  srcNode.start(0, 0, clipDuration);

  const rendered = await offline.startRendering();
  const wavBlob = encodeWavFromAudioBuffer(rendered, 16);
  const base64 = await blobToBase64(wavBlob);
  return { base64, mimeType: 'audio/wav' };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to encode audio.'));
    reader.readAsDataURL(blob);
  });
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}
