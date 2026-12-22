import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Pause,
  Play,
  RotateCcw,
  Upload,
  Check,
  Volume2,
  VolumeX,
  AlertCircle,
  Headphones,
  Download,
  Loader2,
} from 'lucide-react';
import {
  AudioEffectsState,
  PASSAGE_SUGGESTIONS,
  RecordingRecord,
  VOCAL_STYLE_PRESETS,
  VocalStyleId,
  getStylePreset,
} from '../types/studio';
import {
  encodeWavFromChannels,
  extractPeaks,
  mergeFloat32Chunks,
} from '../lib/wavEncoder';
import {
  createVocalDspChain,
  exportAudioFile,
  LiveDspChain,
  renderMasterAudioBuffer,
} from '../lib/dspEngine';
import { formatFileSize, formatTime, sanitizeFilename } from '../lib/formatters';
import { saveBlobReliably } from '../lib/downloadHelper';
import { AdConsentChoice, AdSlot } from './AdSlot';

interface RecorderViewProps {
  selectedStyleId: VocalStyleId;
  adConsent: AdConsentChoice;
  onOpenPrivacy: () => void;
  onSelectStyle: (styleId: VocalStyleId) => void;
  onSaveRecording: (record: RecordingRecord, wavBlob: Blob) => Promise<void>;
  onImportAudio: (file: File, styleId?: VocalStyleId) => void;
  importing: boolean;
}

type RecordStatus = 'idle' | 'recording' | 'paused' | 'review';

export function RecorderView({
  selectedStyleId,
  adConsent,
  onOpenPrivacy,
  onSelectStyle,
  onSaveRecording,
  onImportAudio,
  importing,
}: RecorderViewProps) {
  const [status, setStatus] = useState<RecordStatus>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levelDb, setLevelDb] = useState(-60);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);

  // Live Echo & Reverb Settings right inside Recorder!
  const activeStylePreset = getStylePreset(selectedStyleId);
  const [liveEffects, setLiveEffects] = useState<AudioEffectsState>({
    ...activeStylePreset.effects,
    backingVolume: 0.26,
    backingMuted: false,
    ambientDroneEnabled: false,
    ambientDroneVolume: 0.12,
  });
  const [monitorLive, setMonitorLive] = useState(false);

  // Noise-robust microphone settings
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [echoCancellation, setEchoCancellation] = useState(false); // off by default for richer singing tone
  const [autoGainControl, setAutoGainControl] = useState(false);

  // Smart Tarteel Metronome
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [bpm, setBpm] = useState(56);
  const [beatsPerMeasure, setBeatsPerMeasure] = useState(4);
  const [metronomeSound, setMetronomeSound] = useState(false);
  const [currentBeat, setCurrentBeat] = useState(0);

  // Review metadata
  const [title, setTitle] = useState('');
  const [surahNote, setSurahNote] = useState('');
  const [pendingBlob, setPendingBlob] = useState<Blob | null>(null);
  const [pendingBuffer, setPendingBuffer] = useState<AudioBuffer | null>(null);
  const [pendingPeaks, setPendingPeaks] = useState<number[]>([]);
  const [pendingDuration, setPendingDuration] = useState(0);
  const [pendingSampleRate, setPendingSampleRate] = useState(48000);
  const [reviewPlaying, setReviewPlaying] = useState(false);
  const [reviewBypassed, setReviewBypassed] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Capture refs
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const liveDspRef = useRef<LiveDspChain | null>(null);
  const monitorGainRef = useRef<GainNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const waveformHistoryRef = useRef<number[]>(new Array(120).fill(0.02));
  const pausedRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const accumulatedSecRef = useRef<number>(0);
  const sampleRateRef = useRef<number>(48000);
  const metroCtxRef = useRef<AudioContext | null>(null);

  // Review playback refs (so user hears ECHO + REVERB right on the review screen!)
  const reviewCtxRef = useRef<AudioContext | null>(null);
  const reviewSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const reviewDspRef = useRef<LiveDspChain | null>(null);

  const applyStyle = (styleId: VocalStyleId) => {
    onSelectStyle(styleId);
    const preset = getStylePreset(styleId);
    setLiveEffects((prev) => ({
      ...prev,
      ...preset.effects,
    }));
  };

  // Sync live effects when prop changes
  useEffect(() => {
    const preset = getStylePreset(selectedStyleId);
    setLiveEffects((prev) => ({
      ...prev,
      ...preset.effects,
    }));
  }, [selectedStyleId]);

  // Update live monitor DSP chain in real time
  useEffect(() => {
    if (liveDspRef.current) {
      liveDspRef.current.applyEffects(liveEffects, liveEffects.styleId === 'dry');
    }
    if (monitorGainRef.current && audioCtxRef.current) {
      monitorGainRef.current.gain.setTargetAtTime(
        monitorLive ? 0.85 : 0,
        audioCtxRef.current.currentTime,
        0.03
      );
    }
    if (reviewDspRef.current) {
      reviewDspRef.current.applyEffects(liveEffects, reviewBypassed || liveEffects.styleId === 'dry');
    }
  }, [liveEffects, monitorLive, reviewBypassed]);

  useEffect(() => {
    return () => {
      cleanupAudioCapture();
      stopReviewPlayback();
      if (metroCtxRef.current) {
        metroCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Tarteel Metronome
  useEffect(() => {
    if (!metronomeOn) {
      setCurrentBeat(0);
      return;
    }
    const intervalMs = Math.max(400, Math.round((60 / bpm) * 1000));
    let beatIdx = 0;
    const triggerTick = () => {
      const isDownbeat = beatIdx % beatsPerMeasure === 0;
      setCurrentBeat((beatIdx % beatsPerMeasure) + 1);
      if (metronomeSound) {
        try {
          if (!metroCtxRef.current) metroCtxRef.current = new AudioContext();
          const ctx = metroCtxRef.current;
          if (ctx.state === 'suspended') ctx.resume().catch(() => {});
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(isDownbeat ? 520 : 390, ctx.currentTime);
          gain.gain.setValueAtTime(0.001, ctx.currentTime);
          gain.gain.linearRampToValueAtTime(isDownbeat ? 0.08 : 0.04, ctx.currentTime + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.09);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.1);
        } catch {
          // ignore
        }
      }
      beatIdx += 1;
    };
    triggerTick();
    const id = window.setInterval(triggerTick, intervalMs);
    return () => window.clearInterval(id);
  }, [metronomeOn, bpm, beatsPerMeasure, metronomeSound]);

  function stopReviewPlayback() {
    if (reviewSrcRef.current) {
      try {
        reviewSrcRef.current.onended = null;
        reviewSrcRef.current.stop();
        reviewSrcRef.current.disconnect();
      } catch {
        // ignore
      }
      reviewSrcRef.current = null;
    }
    if (reviewDspRef.current) {
      reviewDspRef.current.dispose();
      reviewDspRef.current = null;
    }
    if (reviewCtxRef.current) {
      reviewCtxRef.current.close().catch(() => {});
      reviewCtxRef.current = null;
    }
    setReviewPlaying(false);
  }

  function cleanupAudioCapture() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (liveDspRef.current) {
      liveDspRef.current.dispose();
      liveDspRef.current = null;
    }
    if (monitorGainRef.current) {
      monitorGainRef.current.disconnect();
      monitorGainRef.current = null;
    }
    if (sourceRef.current) {
      sourceRef.current.disconnect();
      sourceRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  }

  const drawWaveform = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const analyser = analyserRef.current;
    if (analyser && !pausedRef.current) {
      const data = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(data);
      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < data.length; i++) {
        const sample = (data[i] - 128) / 128;
        sumSq += sample * sample;
        const abs = Math.abs(sample);
        if (abs > peak) peak = abs;
      }
      const rms = Math.sqrt(sumSq / data.length);
      const db = rms > 0.0001 ? Math.max(-60, Math.round(20 * Math.log10(rms))) : -60;
      setLevelDb(db);

      const barAmp = Math.min(1, Math.max(0.03, peak * 1.5));
      waveformHistoryRef.current.push(barAmp);
      if (waveformHistoryRef.current.length > 120) {
        waveformHistoryRef.current.shift();
      }

      const elapsed = accumulatedSecRef.current + (performance.now() - startTimeRef.current) / 1000;
      setElapsedSec(elapsed);
    }

    const history = waveformHistoryRef.current;
    const barCount = history.length;
    const step = w / barCount;
    const barWidth = Math.max(2, step * 0.6);

    for (let i = 0; i < barCount; i++) {
      const amp = history[i];
      const barHeight = Math.max(3, amp * (h * 0.82));
      const x = i * step + (step - barWidth) / 2;
      const y = (h - barHeight) / 2;
      const isRecent = i > barCount - 16;

      if (pausedRef.current) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
      } else if (amp > 0.72) {
        ctx.fillStyle = '#E5C45E';
      } else if (isRecent) {
        ctx.fillStyle = '#3BC0BD';
      } else {
        ctx.fillStyle = 'rgba(212, 175, 55, 0.58)';
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, 2);
      ctx.fill();
    }

    rafRef.current = requestAnimationFrame(drawWaveform);
  };

  const handleStart = async () => {
    setErrorMsg(null);
    stopReviewPlayback();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Microphone recording is not available in this browser. You can import an audio file instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: { ideal: 48000 },
          channelCount: 1,
          noiseSuppression,
          echoCancellation,
          autoGainControl,
        },
      });
      streamRef.current = stream;

      const audioCtx = new AudioContext({ sampleRate: 48000 });
      audioCtxRef.current = audioCtx;
      sampleRateRef.current = audioCtx.sampleRate;
      setPendingSampleRate(audioCtx.sampleRate);

      const source = audioCtx.createMediaStreamSource(stream);
      sourceRef.current = source;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyserRef.current = analyser;

      // Capture raw PCM cleanly so effects remain non-destructive & adjustable in Editor
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      chunksRef.current = [];
      waveformHistoryRef.current = new Array(120).fill(0.02);
      pausedRef.current = false;
      accumulatedSecRef.current = 0;
      startTimeRef.current = performance.now();
      setElapsedSec(0);

      const silentSink = audioCtx.createGain();
      silentSink.gain.value = 0;

      processor.onaudioprocess = (event) => {
        if (pausedRef.current) return;
        chunksRef.current.push(new Float32Array(event.inputBuffer.getChannelData(0)));
      };

      // Live Echo + Reverb Headphone Monitor Chain (optional toggle!)
      const liveDsp = createVocalDspChain(audioCtx, liveEffects, liveEffects.styleId === 'dry');
      const monitorGain = audioCtx.createGain();
      monitorGain.gain.value = monitorLive ? 0.85 : 0;
      liveDspRef.current = liveDsp;
      monitorGainRef.current = monitorGain;

      source.connect(analyser);
      analyser.connect(processor);
      processor.connect(silentSink);
      silentSink.connect(audioCtx.destination);

      source.connect(liveDsp.input);
      liveDsp.output.connect(monitorGain);
      monitorGain.connect(audioCtx.destination);

      setStatus('recording');
      rafRef.current = requestAnimationFrame(drawWaveform);
    } catch (err: unknown) {
      cleanupAudioCapture();
      setErrorMsg(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Please allow access or import an audio file.'
          : 'Could not access your microphone. Please check your device or import an audio file.'
      );
    }
  };

  const handleTogglePause = () => {
    if (status === 'recording') {
      pausedRef.current = true;
      accumulatedSecRef.current += (performance.now() - startTimeRef.current) / 1000;
      setStatus('paused');
    } else if (status === 'paused') {
      pausedRef.current = false;
      startTimeRef.current = performance.now();
      setStatus('recording');
    }
  };

  const handleStop = () => {
    if (!pausedRef.current) {
      accumulatedSecRef.current += (performance.now() - startTimeRef.current) / 1000;
    }
    const merged = mergeFloat32Chunks(chunksRef.current);
    const sr = sampleRateRef.current;
    cleanupAudioCapture();

    if (merged.length < sr * 0.25) {
      setStatus('idle');
      setElapsedSec(0);
      setErrorMsg('Recording was too short. Please record for at least a second.');
      return;
    }

    const wavBlob = encodeWavFromChannels([merged], sr, 16);
    const tempCtx = new AudioContext({ sampleRate: sr });
    const tempBuf = tempCtx.createBuffer(1, merged.length, sr);
    tempBuf.getChannelData(0).set(merged);
    const peaks = extractPeaks(tempBuf, 160);
    tempCtx.close().catch(() => {});

    setPendingBlob(wavBlob);
    setPendingBuffer(tempBuf);
    setPendingPeaks(peaks);
    setPendingDuration(merged.length / sr);
    setTitle(`${activeStylePreset.shortLabel} · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    setSurahNote('');
    setReviewBypassed(false);
    setStatus('review');
  };

  const handleToggleReviewPlay = async () => {
    if (reviewPlaying) {
      stopReviewPlayback();
      return;
    }
    if (!pendingBuffer) return;

    const ctx = new AudioContext({ sampleRate: pendingBuffer.sampleRate });
    reviewCtxRef.current = ctx;
    if (ctx.state === 'suspended') await ctx.resume();

    const src = ctx.createBufferSource();
    src.buffer = pendingBuffer;
    const dsp = createVocalDspChain(ctx, liveEffects, reviewBypassed || liveEffects.styleId === 'dry');
    src.connect(dsp.input);
    dsp.output.connect(ctx.destination);

    reviewSrcRef.current = src;
    reviewDspRef.current = dsp;
    setReviewPlaying(true);
    src.onended = () => {
      if (reviewSrcRef.current === src) stopReviewPlayback();
    };
    src.start(0);
  };

  const handleDiscard = () => {
    cleanupAudioCapture();
    stopReviewPlayback();
    chunksRef.current = [];
    waveformHistoryRef.current = new Array(120).fill(0.02);
    setPendingBlob(null);
    setPendingBuffer(null);
    setPendingPeaks([]);
    setPendingDuration(0);
    setElapsedSec(0);
    setLevelDb(-60);
    setDownloadMsg(null);
    setStatus('idle');
  };

  const handleDirectDownload = async () => {
    if (!pendingBuffer) return;
    setDownloading(true);
    setErrorMsg(null);
    setDownloadMsg(null);
    try {
      const fx = reviewBypassed
        ? {
            ...liveEffects,
            styleId: 'dry' as VocalStyleId,
            echoEnabled: false,
            mosquePreset: 'dry' as const,
            reverbMix: 0,
            shimmerAmount: 0,
          }
        : liveEffects;
      const rendered = await renderMasterAudioBuffer(
        pendingBuffer,
        fx,
        0,
        pendingBuffer.duration,
        null
      );
      const { blob, ext } = await exportAudioFile(rendered, 'wav16');
      const outcome = await saveBlobReliably(
        blob,
        `${sanitizeFilename(title || 'qari-recitation')}.${ext}`
      );
      setDownloadMsg(
        `Saved audio: ${outcome.locationText} (${formatFileSize(outcome.sizeBytes)})`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloading(false);
    }
  };

  const handleSaveAndOpen = async () => {
    if (!pendingBlob) return;
    stopReviewPlayback();
    setSaving(true);
    setErrorMsg(null);
    try {
      const id = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const isEnhanced = liveEffects.styleId !== 'dry';
      const record: RecordingRecord = {
        id,
        title: title.trim() || 'Untitled Recitation',
        surahNote: surahNote.trim(),
        createdAt: Date.now(),
        duration: pendingDuration,
        sampleRate: pendingSampleRate,
        channels: 1,
        sizeBytes: pendingBlob.size,
        mimeType: 'audio/wav',
        enhanced: isEnhanced,
        effects: { ...liveEffects },
        trimStart: 0,
        trimEnd: pendingDuration,
        peaks: pendingPeaks,
      };
      await onSaveRecording(record, pendingBlob);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save recording.');
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onImportAudio(file, liveEffects.styleId);
    e.target.value = '';
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-10 md:pb-12">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        onChange={handleFileChange}
        className="hidden"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Recording Stage */}
        <section className="lg:col-span-8 bg-[#0F1726] rounded-3xl border border-[#D4AF37]/15 p-6 sm:p-8 flex flex-col">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#E5C45E]">
                {status === 'recording'
                  ? `Recording · ${activeStylePreset.shortLabel} Ready`
                  : status === 'paused'
                    ? 'Recording Paused'
                    : status === 'review'
                      ? 'Preview With Echo & Reverb'
                      : 'Tilawat & Naat Recorder'}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F3F4F6] mt-1">
                {status === 'review' ? 'Listen to Your Voice' : 'Studio Microphone'}
              </h1>
            </div>

            {status !== 'review' && (
              <div className="text-right shrink-0">
                <p className="font-mono-num text-2xl sm:text-3xl font-medium text-[#F3F4F6] tracking-tight">
                  {formatTime(elapsedSec, true)}
                </p>
                <p className="text-[11px] font-mono-num text-[#9CA8BC] mt-0.5">
                  {pendingSampleRate / 1000} kHz · {levelDb} dB
                </p>
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-400/25 px-4 py-3 text-sm text-rose-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Voice Style Selector — always visible right in Recorder! */}
          <div className="mt-5">
            <p className="text-[11px] font-medium text-[#9CA8BC] mb-2">
              Voice Style (Echo & Reverb auto-applied on playback & editor)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {VOCAL_STYLE_PRESETS.map((style) => {
                const active = liveEffects.styleId === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => applyStyle(style.id)}
                    className={`px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#D4AF37] text-[#080D18] font-semibold'
                        : 'bg-[#162033] text-[#CBD5E1] hover:bg-[#1E2B44]'
                    }`}
                  >
                    {style.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {status !== 'review' ? (
            <>
              {/* Live Waveform Canvas */}
              <div className="mt-6 relative h-44 sm:h-48 w-full rounded-2xl bg-[#080D18] border border-[#94A3B8]/12 overflow-hidden">
                <canvas
                  ref={canvasRef}
                  className="w-full h-full block"
                  aria-label="Live audio waveform visualizer"
                />
                {status === 'idle' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
                    <p className="font-display text-xl text-[#CBD5E1]">
                      {activeStylePreset.label}
                    </p>
                    <p className="text-xs text-[#6B7890] mt-1 max-w-md">
                      {activeStylePreset.id === 'dry'
                        ? 'Dry raw recording with no effects.'
                        : `Echo ${Math.round(liveEffects.echoMix * 100)}% (${liveEffects.echoDelayMs}ms) · Reverb ${Math.round(liveEffects.reverbMix * 100)}% (${liveEffects.reverbDecay.toFixed(1)}s) · Shimmer ${Math.round(liveEffects.shimmerAmount * 100)}%`}
                    </p>
                  </div>
                )}
              </div>

              {/* Input Level Bar + Live Echo Monitor Toggle */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1 min-w-[200px]">
                  <span className="text-[11px] text-[#9CA8BC] w-10 shrink-0">Mic</span>
                  <div className="flex-1 h-1.5 rounded-full bg-[#080D18] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-transform duration-75 origin-left bg-gradient-to-r from-[#2CA6A4] via-[#D4AF37] to-[#E5C45E]"
                      style={{
                        transform: `scaleX(${Math.max(0.02, Math.min(1, (levelDb + 60) / 54))})`,
                      }}
                    />
                  </div>
                  <span className="font-mono-num text-[11px] text-[#9CA8BC] w-11 text-right shrink-0">
                    {levelDb} dB
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setMonitorLive((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    monitorLive
                      ? 'bg-[#2CA6A4] text-[#080D18] font-semibold'
                      : 'bg-[#162033] text-[#CBD5E1] hover:bg-[#1E2B44]'
                  }`}
                >
                  <Headphones className="w-3.5 h-3.5" />
                  <span>{monitorLive ? 'Live Echo Monitor: ON' : 'Hear Echo Live (Headphones)'}</span>
                </button>
              </div>

              {/* Primary Recording Controls */}
              <div className="mt-7 flex items-center justify-center gap-5 sm:gap-7">
                {status === 'idle' ? (
                  <>
                    <button
                      type="button"
                      disabled={importing}
                      onClick={() => fileInputRef.current?.click()}
                      className="h-12 px-4 rounded-xl bg-[#162033] hover:bg-[#1E2B44] text-[#CBD5E1] text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Import Audio</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleStart}
                      aria-label="Start recording"
                      className="relative w-20 h-20 rounded-full bg-[#D4AF37] hover:bg-[#E5C45E] active:scale-[0.96] text-[#080D18] flex items-center justify-center shadow-lg shadow-[#D4AF37]/20 transition-all cursor-pointer"
                    >
                      <Mic className="w-8 h-8" />
                    </button>

                    <div className="w-[116px] hidden sm:block" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleDiscard}
                      aria-label="Discard take"
                      className="w-13 h-13 rounded-full bg-[#162033] hover:bg-[#1E2B44] text-[#9CA8BC] hover:text-rose-300 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-5 h-5" />
                    </button>

                    <button
                      type="button"
                      onClick={handleStop}
                      aria-label="Stop and preview recording"
                      className="w-20 h-20 rounded-full bg-rose-500 hover:bg-rose-400 active:scale-[0.96] text-white flex items-center justify-center shadow-lg shadow-rose-500/25 transition-all cursor-pointer"
                    >
                      <Square className="w-7 h-7 fill-current" />
                    </button>

                    <button
                      type="button"
                      onClick={handleTogglePause}
                      aria-label={status === 'paused' ? 'Resume recording' : 'Pause recording'}
                      className="w-13 h-13 rounded-full bg-[#162033] hover:bg-[#1E2B44] text-[#E5C45E] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      {status === 'paused' ? (
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      ) : (
                        <Pause className="w-5 h-5 fill-current" />
                      )}
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            /* Live DSP Review Screen — Hear ECHO & REVERB instantly before saving! */
            <div className="mt-6 space-y-5">
              <div className="rounded-2xl bg-[#080D18] border border-[#2CA6A4]/25 p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <button
                    type="button"
                    onClick={handleToggleReviewPlay}
                    className="w-12 h-12 rounded-full bg-[#D4AF37] hover:bg-[#E5C45E] text-[#080D18] flex items-center justify-center cursor-pointer transition-all"
                  >
                    {reviewPlaying ? (
                      <Pause className="w-5 h-5 fill-current" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    )}
                  </button>
                  <div>
                    <p className="text-sm font-medium text-[#F3F4F6]">
                      {reviewBypassed ? 'Original Raw Voice' : `Enhanced · ${activeStylePreset.shortLabel}`}
                    </p>
                    <p className="text-xs font-mono-num text-[#9CA8BC]">
                      {formatTime(pendingDuration, true)} · Tap styles above to compare live
                    </p>
                  </div>
                </div>

                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#0F1726]">
                  <button
                    type="button"
                    onClick={() => setReviewBypassed(true)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                      reviewBypassed ? 'bg-[#162033] text-[#F3F4F6]' : 'text-[#9CA8BC]'
                    }`}
                  >
                    Raw
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewBypassed(false)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      !reviewBypassed ? 'bg-[#D4AF37] text-[#080D18]' : 'text-[#9CA8BC]'
                    }`}
                  >
                    Echo + Sweet
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="rec-title" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                    Title
                  </label>
                  <input
                    id="rec-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Naat Sharif / Surah Ar-Rahman"
                    className="w-full h-11 px-4 rounded-xl bg-[#080D18] border border-[#94A3B8]/20 text-sm text-[#F3F4F6] placeholder:text-[#6B7890] focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div>
                  <label htmlFor="rec-surah" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                    Category or Surah (optional)
                  </label>
                  <input
                    id="rec-surah"
                    type="text"
                    value={surahNote}
                    onChange={(e) => setSurahNote(e.target.value)}
                    placeholder="e.g. Naat Sharif / Bangla Gojol / Tilawat"
                    className="w-full h-11 px-4 rounded-xl bg-[#080D18] border border-[#94A3B8]/20 text-sm text-[#F3F4F6] placeholder:text-[#6B7890] focus:outline-none focus:border-[#D4AF37]"
                  />
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {PASSAGE_SUGGESTIONS.slice(0, 6).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setSurahNote(s);
                          setTitle(s);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#162033] hover:bg-[#1E2B44] text-[11px] text-[#CBD5E1] transition-colors cursor-pointer"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {downloadMsg && (
                <div className="flex items-center gap-2 rounded-xl bg-[#2CA6A4]/15 border border-[#2CA6A4]/35 px-4 py-2.5 text-xs text-[#A7F3D0]">
                  <Check className="w-4 h-4 shrink-0 text-[#3BC0BD]" />
                  <span>{downloadMsg}</span>
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={handleDiscard}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#162033] hover:bg-[#1E2B44] text-[#CBD5E1] text-sm font-medium transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Again</span>
                </button>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={handleDirectDownload}
                    className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#2CA6A4] hover:bg-[#3BC0BD] text-[#080D18] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    <span>{downloading ? 'Preparing...' : 'Download Audio'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveAndOpen}
                    className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C45E] text-[#080D18] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-4 h-4" />
                    <span>{saving ? 'Saving...' : 'Save & Edit FX'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right Side: Live Echo/Reverb Quick Adjust + Tarteel Guide */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Quick Echo & Reverb Controls right in Recorder! */}
          <div className="bg-[#0F1726] rounded-2xl border border-[#2CA6A4]/20 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#F3F4F6]">Live Echo & Sweetness</h2>
                <p className="text-[11px] text-[#9CA8BC]">Adjust before or while listening</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={liveEffects.echoEnabled}
                onClick={() =>
                  setLiveEffects((p) => ({
                    ...p,
                    echoEnabled: !p.echoEnabled,
                    echoMix: !p.echoEnabled && p.echoMix < 0.1 ? 0.36 : p.echoMix,
                  }))
                }
                className={`relative w-10 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                  liveEffects.echoEnabled ? 'bg-[#2CA6A4]' : 'bg-[#162033]'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-[#F3F4F6] transform transition-transform ${
                    liveEffects.echoEnabled ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#CBD5E1]">Echo Level</span>
                  <span className="font-mono-num text-[#3BC0BD]">
                    {liveEffects.echoEnabled ? `${Math.round(liveEffects.echoMix * 100)}%` : 'Off'}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.65}
                  step={0.01}
                  value={liveEffects.echoEnabled ? liveEffects.echoMix : 0}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setLiveEffects((p) => ({ ...p, echoEnabled: v > 0.01, echoMix: v }));
                  }}
                  className="studio-slider studio-slider-teal"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#CBD5E1]">Mosque Reverb</span>
                  <span className="font-mono-num text-[#E5C45E]">
                    {Math.round(liveEffects.reverbMix * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.7}
                  step={0.01}
                  value={liveEffects.reverbMix}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setLiveEffects((p) => ({
                      ...p,
                      mosquePreset: v > 0.01 && p.mosquePreset === 'dry' ? 'prayer_hall' : p.mosquePreset,
                      reverbMix: v,
                    }));
                  }}
                  className="studio-slider"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#CBD5E1]">Voice Sweetness (Shimmer)</span>
                  <span className="font-mono-num text-[#E5C45E]">
                    {Math.round(liveEffects.shimmerAmount * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={liveEffects.shimmerAmount}
                  onChange={(e) =>
                    setLiveEffects((p) => ({ ...p, shimmerAmount: Number(e.target.value) }))
                  }
                  className="studio-slider"
                />
              </div>
            </div>
          </div>

          {/* Tarteel Beat Guide */}
          <div className="bg-[#0F1726] rounded-2xl border border-[#94A3B8]/12 p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#F3F4F6]">Tarteel Beat Guide</h2>
                <p className="text-[11px] text-[#9CA8BC]">Steady tempo for recitation & Naat</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={metronomeOn}
                onClick={() => setMetronomeOn((v) => !v)}
                className={`relative w-10 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                  metronomeOn ? 'bg-[#2CA6A4]' : 'bg-[#162033]'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-[#F3F4F6] transform transition-transform ${
                    metronomeOn ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="mt-3.5 flex items-center gap-2">
              {Array.from({ length: beatsPerMeasure }).map((_, i) => {
                const active = metronomeOn && currentBeat === i + 1;
                return (
                  <div
                    key={i}
                    className={`flex-1 h-2 rounded-full transition-all duration-150 ${
                      active ? (i === 0 ? 'bg-[#E5C45E]' : 'bg-[#3BC0BD]') : 'bg-[#162033]'
                    }`}
                  />
                );
              })}
            </div>

            <div className="mt-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#9CA8BC]">Pace</span>
                <span className="font-mono-num text-[#F3F4F6]">{bpm} BPM</span>
              </div>
              <input
                type="range"
                min={40}
                max={100}
                step={2}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="studio-slider studio-slider-teal"
              />
              <div className="flex items-center justify-between pt-1">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-[#080D18]">
                  {[2, 3, 4].map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBeatsPerMeasure(b)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono-num cursor-pointer ${
                        beatsPerMeasure === b ? 'bg-[#162033] text-[#E5C45E]' : 'text-[#9CA8BC]'
                      }`}
                    >
                      {b}/4
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setMetronomeSound((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                    metronomeSound
                      ? 'bg-[#2CA6A4]/20 text-[#3BC0BD]'
                      : 'bg-[#162033] text-[#9CA8BC]'
                  }`}
                >
                  {metronomeSound ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  <span>{metronomeSound ? 'Click On' : 'Visual'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Mic Noise Cleanup */}
          <div className="bg-[#0F1726] rounded-2xl border border-[#94A3B8]/12 p-5">
            <h2 className="text-sm font-semibold text-[#F3F4F6]">Mic Input Protection</h2>
            <div className="mt-3 divide-y divide-[#94A3B8]/10">
              {[
                { label: 'Fan / Traffic Suppression', value: noiseSuppression, toggle: () => setNoiseSuppression((v) => !v) },
                { label: 'Browser Echo Cancel', value: echoCancellation, toggle: () => setEchoCancellation((v) => !v) },
                { label: 'Auto Gain Control', value: autoGainControl, toggle: () => setAutoGainControl((v) => !v) },
              ].map((item) => (
                <div key={item.label} className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs text-[#CBD5E1]">{item.label}</span>
                  <button
                    type="button"
                    disabled={status !== 'idle'}
                    role="switch"
                    aria-checked={item.value}
                    onClick={item.toggle}
                    className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${
                      status !== 'idle' ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                    } ${item.value ? 'bg-[#D4AF37]' : 'bg-[#162033]'}`}
                  >
                    <span
                      className={`block w-3.5 h-3.5 rounded-full bg-[#080D18] transform transition-transform ${
                        item.value ? 'translate-x-4.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      <div className="mt-8">
        <AdSlot placement="recorder" consent={adConsent} onOpenPrivacy={onOpenPrivacy} />
      </div>
    </div>
  );
}
