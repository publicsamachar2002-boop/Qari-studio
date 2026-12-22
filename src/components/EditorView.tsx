import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Play,
  Pause,
  SkipBack,
  Sparkles,
  Scissors,
  Crop,
  Undo2,
  RotateCcw,
  Download,
  Volume2,
  VolumeX,
  Upload,
  Trash2,
  X,
  AlertCircle,
  Loader2,
  Check,
} from 'lucide-react';
import {
  AudioEffectsState,
  DRY_EFFECTS,
  MOSQUE_PRESETS,
  MosquePresetId,
  RecordingRecord,
  VOCAL_STYLE_PRESETS,
  VocalStyleId,
  getStylePreset,
} from '../types/studio';
import {
  deleteBackingTrack,
  getBackingTrack,
  getRecordingAudio,
  getRecordingRawAudio,
  saveBackingTrack,
  updateRecordingAudio,
  updateRecordingMeta,
} from '../lib/storage';
import {
  cutRangeFromAudioBuffer,
  encodeWavFromAudioBuffer,
  extractPeaks,
  renderAnalysisSnippetBase64,
  trimAudioBuffer,
} from '../lib/wavEncoder';
import {
  createVocalDspChain,
  exportAudioFile,
  LiveDspChain,
  renderMasterAudioBuffer,
  startAmbientSanctuaryDrone,
} from '../lib/dspEngine';
import { formatFileSize, formatTime, sanitizeFilename } from '../lib/formatters';
import { saveBlobReliably } from '../lib/downloadHelper';
import { AdConsentChoice, AdSlot } from './AdSlot';
import { WaveformTimeline } from './WaveformTimeline';

interface EditorViewProps {
  recording: RecordingRecord;
  adConsent: AdConsentChoice;
  onOpenPrivacy: () => void;
  autoApplyStudioMagic?: boolean;
  onAutoApplied?: () => void;
  onBack: () => void;
  onRecordUpdated: (updated: RecordingRecord) => void;
}

type FxTab = 'main' | 'spaces' | 'eq' | 'layers';

export function EditorView({
  recording,
  adConsent,
  onOpenPrivacy,
  autoApplyStudioMagic,
  onAutoApplied,
  onBack,
  onRecordUpdated,
}: EditorViewProps) {
  const [title, setTitle] = useState(recording.title);
  const [effects, setEffects] = useState<AudioEffectsState>({
    ...getStylePreset(recording.effects.styleId ?? 'indian_naat').effects,
    ...recording.effects,
    echoStereo: recording.effects.echoStereo ?? true,
    shimmerAmount: recording.effects.shimmerAmount ?? 0.3,
  });
  const [bypassed, setBypassed] = useState(false);
  const [trimStart, setTrimStart] = useState(recording.trimStart);
  const [trimEnd, setTrimEnd] = useState(recording.trimEnd || recording.duration);
  const [peaks, setPeaks] = useState<number[]>(recording.peaks);
  const [duration, setDuration] = useState(recording.duration);
  const [aiReport, setAiReport] = useState(recording.aiReport ?? null);

  const [fxTab, setFxTab] = useState<FxTab>('main');
  const [loadingAudio, setLoadingAudio] = useState(true);
  const [audioError, setAudioError] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const [cutMode, setCutMode] = useState(false);
  const [cutRange, setCutRange] = useState<{ start: number; end: number } | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  const undoStackRef = useRef<AudioBuffer[]>([]);

  const [backingName, setBackingName] = useState<string | null>(
    recording.backingTrack?.name ?? null
  );
  const [backingPeaks, setBackingPeaks] = useState<number[]>([]);
  const backingInputRef = useRef<HTMLInputElement>(null);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'wav16' | 'wav24' | 'm4a'>('wav16');
  const [exporting, setExporting] = useState(false);
  const [exportDoneMsg, setExportDoneMsg] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const vocalBufferRef = useRef<AudioBuffer | null>(null);
  const backingBufferRef = useRef<AudioBuffer | null>(null);
  const vocalSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const backingSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const backingGainRef = useRef<GainNode | null>(null);
  const dspChainRef = useRef<LiveDspChain | null>(null);
  const droneCtrlRef = useRef<{ setVolume: (v: number) => void; stop: () => void } | null>(null);
  const playStartCtxTimeRef = useRef(0);
  const playOffsetRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const effectsRef = useRef(effects);
  const bypassedRef = useRef(bypassed);
  effectsRef.current = effects;
  bypassedRef.current = bypassed;

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  useEffect(() => {
    let cancelled = false;
    setLoadingAudio(true);
    setAudioError(null);
    stopPlayback();

    const load = async () => {
      try {
        const blob = await getRecordingAudio(recording.id);
        if (!blob) throw new Error('Could not find audio data for this recording.');
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
        if (cancelled) {
          ctx.close().catch(() => {});
          return;
        }
        vocalBufferRef.current = decoded;
        const actualPeaks =
          recording.peaks.length > 0 ? recording.peaks : extractPeaks(decoded, 160);
        setPeaks(actualPeaks);
        setDuration(decoded.duration);
        setTrimStart(Math.max(0, Math.min(decoded.duration - 0.1, recording.trimStart)));
        setTrimEnd(
          recording.trimEnd > 0.1 && recording.trimEnd <= decoded.duration
            ? recording.trimEnd
            : decoded.duration
        );
        setTitle(recording.title);
        setAiReport(recording.aiReport ?? null);
        undoStackRef.current = [];
        setUndoCount(0);

        const bgBlob = await getBackingTrack(recording.id);
        if (bgBlob && !cancelled) {
          const bgBuf = await ctx.decodeAudioData(await bgBlob.arrayBuffer());
          backingBufferRef.current = bgBuf;
          setBackingPeaks(extractPeaks(bgBuf, 100));
          setBackingName(recording.backingTrack?.name ?? 'Backing Track');
        } else {
          backingBufferRef.current = null;
          setBackingPeaks([]);
          setBackingName(null);
        }

        if (autoApplyStudioMagic && !cancelled) {
          const preset = getStylePreset('pakistani_naat');
          const magicFx: AudioEffectsState = {
            ...preset.effects,
            backingVolume: recording.effects.backingVolume,
            backingMuted: recording.effects.backingMuted,
            ambientDroneEnabled: recording.effects.ambientDroneEnabled,
            ambientDroneVolume: recording.effects.ambientDroneVolume,
          };
          setEffects(magicFx);
          setBypassed(false);
          const updated: RecordingRecord = {
            ...recording,
            enhanced: true,
            effects: magicFx,
            duration: decoded.duration,
            peaks: actualPeaks,
          };
          await updateRecordingMeta(updated);
          onRecordUpdated(updated);
          showNotice('Sweet Echo, Reverb, Shimmer & Warmth applied.');
          onAutoApplied?.();
        }
      } catch (err: unknown) {
        if (!cancelled) setAudioError(err instanceof Error ? err.message : 'Unable to load audio.');
      } finally {
        if (!cancelled) setLoadingAudio(false);
      }
    };

    load();
    return () => {
      cancelled = true;
      stopPlayback();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [recording.id]);

  // Persist FX changes
  useEffect(() => {
    if (loadingAudio || !vocalBufferRef.current) return;
    const isEnhanced =
      effects.styleId !== 'dry' ||
      effects.echoEnabled ||
      effects.mosquePreset !== 'dry' ||
      effects.shimmerAmount > 0.04 ||
      effects.deNoiseAmount > 0.05 ||
      effects.warmthGain > 0.05 ||
      Object.values(effects.eq).some((v) => Math.abs(v) > 0.1);

    const timer = window.setTimeout(() => {
      const updated: RecordingRecord = {
        ...recording,
        title: title.trim() || recording.title,
        effects,
        trimStart,
        trimEnd,
        duration,
        peaks,
        enhanced: isEnhanced,
        aiReport: aiReport ?? undefined,
      };
      updateRecordingMeta(updated).catch(() => {});
      onRecordUpdated(updated);
    }, 350);

    return () => window.clearTimeout(timer);
  }, [effects, trimStart, trimEnd, title, duration, peaks, aiReport, loadingAudio]);

  // Live real-time DSP parameter sync
  useEffect(() => {
    if (dspChainRef.current) {
      dspChainRef.current.applyEffects(effects, bypassed);
    }
    if (vocalSrcRef.current) {
      vocalSrcRef.current.detune.value = bypassed ? 0 : effects.pitchShiftCents;
    }
    if (backingGainRef.current && audioCtxRef.current) {
      const gain = effects.backingMuted ? 0 : effects.backingVolume * 0.7;
      backingGainRef.current.gain.setTargetAtTime(gain, audioCtxRef.current.currentTime, 0.03);
    }
    if (droneCtrlRef.current) {
      droneCtrlRef.current.setVolume(
        effects.ambientDroneEnabled && !effects.backingMuted
          ? effects.ambientDroneVolume * 0.55
          : 0
      );
    }
  }, [effects, bypassed]);

  function stopPlayback() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (vocalSrcRef.current) {
      try {
        vocalSrcRef.current.onended = null;
        vocalSrcRef.current.stop();
        vocalSrcRef.current.disconnect();
      } catch {
        // ignore
      }
      vocalSrcRef.current = null;
    }
    if (backingSrcRef.current) {
      try {
        backingSrcRef.current.stop();
        backingSrcRef.current.disconnect();
      } catch {
        // ignore
      }
      backingSrcRef.current = null;
    }
    if (droneCtrlRef.current) {
      droneCtrlRef.current.stop();
      droneCtrlRef.current = null;
    }
    if (dspChainRef.current) {
      dspChainRef.current.dispose();
      dspChainRef.current = null;
    }
    backingGainRef.current = null;
    setIsPlaying(false);
  }

  const startPlaybackAt = async (offsetSec: number) => {
    const ctx = audioCtxRef.current;
    const buffer = vocalBufferRef.current;
    if (!ctx || !buffer) return;

    stopPlayback();
    if (ctx.state === 'suspended') await ctx.resume();

    const startOffset = Math.max(trimStart, Math.min(trimEnd - 0.05, offsetSec));
    const playLen = Math.max(0.05, trimEnd - startOffset);

    const vocalSrc = ctx.createBufferSource();
    vocalSrc.buffer = buffer;
    vocalSrc.detune.value = bypassedRef.current ? 0 : effectsRef.current.pitchShiftCents;

    const dsp = createVocalDspChain(ctx, effectsRef.current, bypassedRef.current);
    vocalSrc.connect(dsp.input);
    dsp.output.connect(ctx.destination);

    dspChainRef.current = dsp;
    vocalSrcRef.current = vocalSrc;

    if (backingBufferRef.current) {
      const bgSrc = ctx.createBufferSource();
      bgSrc.buffer = backingBufferRef.current;
      bgSrc.loop = true;
      const bgFilter = ctx.createBiquadFilter();
      bgFilter.type = 'lowpass';
      bgFilter.frequency.value = 3800;
      const bgGain = ctx.createGain();
      bgGain.gain.value = effectsRef.current.backingMuted
        ? 0
        : effectsRef.current.backingVolume * 0.7;

      bgSrc.connect(bgFilter);
      bgFilter.connect(bgGain);
      bgGain.connect(ctx.destination);
      bgSrc.start(ctx.currentTime, startOffset % backingBufferRef.current.duration);
      backingSrcRef.current = bgSrc;
      backingGainRef.current = bgGain;
    }

    if (effectsRef.current.ambientDroneEnabled && !effectsRef.current.backingMuted) {
      droneCtrlRef.current = startAmbientSanctuaryDrone(
        ctx,
        ctx.destination,
        effectsRef.current.ambientDroneVolume * 0.55,
        ctx.currentTime
      );
    }

    playStartCtxTimeRef.current = ctx.currentTime;
    playOffsetRef.current = startOffset;
    setCurrentTime(startOffset);
    setIsPlaying(true);

    vocalSrc.onended = () => {
      if (vocalSrcRef.current === vocalSrc) {
        // Keep playing briefly for Echo & Reverb tail!
        const tailMs = Math.min(2400, effectsRef.current.echoEnabled ? effectsRef.current.echoDelayMs * 3 : 700);
        window.setTimeout(() => {
          if (vocalSrcRef.current === vocalSrc) {
            stopPlayback();
            setCurrentTime(trimStart);
          }
        }, tailMs);
      }
    };

    vocalSrc.start(ctx.currentTime, startOffset, playLen);

    const tick = () => {
      if (!audioCtxRef.current || !vocalSrcRef.current) return;
      const elapsed = audioCtxRef.current.currentTime - playStartCtxTimeRef.current;
      const pos = Math.min(trimEnd, playOffsetRef.current + elapsed);
      setCurrentTime(pos);
      if (pos < trimEnd) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopPlayback();
    } else {
      const startAt = currentTime >= trimEnd - 0.1 || currentTime < trimStart ? trimStart : currentTime;
      startPlaybackAt(startAt);
    }
  };

  const handleSeek = (t: number) => {
    const clamped = Math.max(0, Math.min(duration, t));
    setCurrentTime(clamped);
    if (isPlaying) startPlaybackAt(clamped);
  };

  const handleApplyStyle = (styleId: VocalStyleId) => {
    const preset = getStylePreset(styleId);
    setBypassed(styleId === 'dry');
    setEffects((prev) => ({
      ...prev,
      ...preset.effects,
    }));
    showNotice(`${preset.label} applied — press Play or hear live!`);
  };

  const handleSelectMosquePreset = (presetId: MosquePresetId) => {
    const def = MOSQUE_PRESETS.find((p) => p.id === presetId);
    if (!def) return;
    setBypassed(false);
    setEffects((prev) => ({
      ...prev,
      mosquePreset: presetId,
      reverbRoomSize: def.roomSize,
      reverbDecay: def.decay,
      reverbMix: def.mix,
    }));
  };

  const handleAiSweeten = async () => {
    const buffer = vocalBufferRef.current;
    if (!buffer) return;
    setAiLoading(true);
    setAiError(null);

    const currentStyle = getStylePreset(effects.styleId ?? 'indian_naat');

    try {
      const snippet = await renderAnalysisSnippetBase64(buffer, 45);
      const response = await fetch('/api/enhance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: snippet.base64,
          mimeType: snippet.mimeType,
          title,
          durationSeconds: buffer.duration,
          styleId: currentStyle.id,
          styleLabel: currentStyle.label,
          intent: `Transform this recitation into a sweet, gentle, and melodious ${currentStyle.label} voice with authentic stereo echo, resonant mosque acoustics, and rich vocal warmth without altering any words.`,
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'AI voice analysis could not complete.');

      const rec = data.recommendedPreset as Partial<AudioEffectsState>;
      setEffects((prev) => ({
        ...prev,
        ...rec,
        eq: rec.eq ? { ...prev.eq, ...rec.eq } : prev.eq,
      }));
      setBypassed(false);
      setAiReport({
        title: data.title,
        sweeteningSummary: data.sweeteningSummary,
        acousticDiagnosis: data.acousticDiagnosis,
        vocalFeedback: data.vocalFeedback,
        tarteelNotes: data.tarteelNotes,
        appliedAt: Date.now(),
        recommendedPreset: rec,
      });
      showNotice(`AI tuned Echo, Reverb & Sweetness for ${currentStyle.shortLabel}.`);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'AI vocal sweetening failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const commitEditedBuffer = async (newBuffer: AudioBuffer, msg: string) => {
    const wavBlob = encodeWavFromAudioBuffer(newBuffer, 16);
    const newPeaks = extractPeaks(newBuffer, 160);
    vocalBufferRef.current = newBuffer;
    setPeaks(newPeaks);
    setDuration(newBuffer.duration);
    setTrimStart(0);
    setTrimEnd(newBuffer.duration);
    setCurrentTime(0);
    setCutRange(null);
    setCutMode(false);

    const updated: RecordingRecord = {
      ...recording,
      title,
      duration: newBuffer.duration,
      sampleRate: newBuffer.sampleRate,
      channels: newBuffer.numberOfChannels,
      sizeBytes: wavBlob.size,
      trimStart: 0,
      trimEnd: newBuffer.duration,
      peaks: newPeaks,
      effects,
    };
    await updateRecordingAudio(updated, wavBlob);
    onRecordUpdated(updated);
    showNotice(msg);
  };

  const handleApplyTrim = async () => {
    const ctx = audioCtxRef.current;
    const buffer = vocalBufferRef.current;
    if (!ctx || !buffer) return;
    if (trimStart <= 0.05 && trimEnd >= buffer.duration - 0.05) {
      showNotice('Drag the gold trim handles inward first.');
      return;
    }
    stopPlayback();
    undoStackRef.current.push(buffer);
    setUndoCount(undoStackRef.current.length);
    await commitEditedBuffer(trimAudioBuffer(ctx, buffer, trimStart, trimEnd), 'Recording trimmed.');
  };

  const handleApplyCut = async () => {
    const ctx = audioCtxRef.current;
    const buffer = vocalBufferRef.current;
    if (!ctx || !buffer || !cutRange) return;
    if (cutRange.end - cutRange.start < 0.15) {
      showNotice('Select a wider region to cut.');
      return;
    }
    stopPlayback();
    undoStackRef.current.push(buffer);
    setUndoCount(undoStackRef.current.length);
    await commitEditedBuffer(
      cutRangeFromAudioBuffer(ctx, buffer, cutRange.start, cutRange.end),
      'Selected section removed.'
    );
  };

  const handleUndo = async () => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    stopPlayback();
    setUndoCount(undoStackRef.current.length);
    await commitEditedBuffer(prev, 'Reverted last edit.');
  };

  const handleRevertRaw = async () => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const rawBlob = await getRecordingRawAudio(recording.id);
    if (!rawBlob) {
      showNotice('No original backup available.');
      return;
    }
    stopPlayback();
    const decoded = await ctx.decodeAudioData(await rawBlob.arrayBuffer());
    undoStackRef.current = [];
    setUndoCount(0);
    await commitEditedBuffer(decoded, 'Restored original unedited recording.');
  };

  const handleImportBacking = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const ctx = audioCtxRef.current;
    if (!file || !ctx) return;
    try {
      stopPlayback();
      const buf = await ctx.decodeAudioData(await file.arrayBuffer());
      backingBufferRef.current = buf;
      setBackingPeaks(extractPeaks(buf, 100));
      setBackingName(file.name.replace(/\.[^/.]+$/, ''));
      await saveBackingTrack(recording.id, file);
      const updated: RecordingRecord = {
        ...recording,
        backingTrack: {
          name: file.name.replace(/\.[^/.]+$/, ''),
          duration: buf.duration,
          mimeType: file.type || 'audio/mpeg',
        },
      };
      await updateRecordingMeta(updated);
      onRecordUpdated(updated);
      showNotice('Background layer added on Track 2.');
    } catch {
      showNotice('Could not decode that audio file.');
    }
  };

  const handleRemoveBacking = async () => {
    stopPlayback();
    backingBufferRef.current = null;
    setBackingName(null);
    setBackingPeaks([]);
    await deleteBackingTrack(recording.id);
    const updated: RecordingRecord = { ...recording, backingTrack: undefined };
    await updateRecordingMeta(updated);
    onRecordUpdated(updated);
    showNotice('Background track removed.');
  };

  const handleExport = async () => {
    const buffer = vocalBufferRef.current;
    if (!buffer) return;
    setExporting(true);
    setExportDoneMsg(null);
    try {
      const rendered = await renderMasterAudioBuffer(
        buffer,
        effects,
        trimStart,
        trimEnd,
        backingBufferRef.current
      );
      const { blob, ext, actualLabel } = await exportAudioFile(rendered, exportFormat);
      const outcome = await saveBlobReliably(blob, `${sanitizeFilename(title)}.${ext}`);
      setExportDoneMsg(`Saved ${actualLabel}: ${outcome.locationText} (${formatFileSize(blob.size)})`);
    } catch (err: unknown) {
      setExportDoneMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const eqItems: { key: keyof AudioEffectsState['eq']; label: string; role: string }[] = [
    { key: 'hz80', label: '80 Hz', role: 'Rumble' },
    { key: 'hz250', label: '250 Hz', role: 'Warmth' },
    { key: 'hz1000', label: '1 kHz', role: 'Body' },
    { key: 'hz3500', label: '3.5 kHz', role: 'Sweetness' },
    { key: 'hz10000', label: '10 kHz', role: 'Silk Air' },
  ];

  const activeStyle = getStylePreset(effects.styleId ?? 'indian_naat');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-10 md:pb-12 space-y-5">
      <input
        ref={backingInputRef}
        type="file"
        accept="audio/*"
        onChange={handleImportBacking}
        className="hidden"
      />

      {/* Contextual Editor Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              stopPlayback();
              onBack();
            }}
            aria-label="Back to library"
            className="w-10 h-10 shrink-0 rounded-xl bg-[#0F1726] border border-[#94A3B8]/15 flex items-center justify-center text-[#CBD5E1] hover:text-[#E5C45E] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Recording title"
            className="font-display text-2xl sm:text-3xl font-semibold text-[#F3F4F6] bg-transparent border-b border-transparent focus:border-[#D4AF37]/60 focus:outline-none truncate min-w-0 flex-1"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* A/B Bypass */}
          <div className="inline-flex items-center p-0.5 rounded-xl bg-[#0F1726] border border-[#94A3B8]/15">
            <button
              type="button"
              onClick={() => setBypassed(true)}
              className={`px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                bypassed ? 'bg-[#162033] text-[#F3F4F6]' : 'text-[#9CA8BC] hover:text-[#F3F4F6]'
              }`}
            >
              Raw Voice
            </button>
            <button
              type="button"
              onClick={() => setBypassed(false)}
              className={`px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                !bypassed ? 'bg-[#D4AF37] text-[#080D18] font-semibold' : 'text-[#9CA8BC] hover:text-[#F3F4F6]'
              }`}
            >
              Enhanced
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setExportDoneMsg(null);
              setExportOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C45E] text-[#080D18] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>
        </div>
      </div>

      {/* Regional Naat & Tilawat Style Strip — ONE TAP instant transformation! */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {VOCAL_STYLE_PRESETS.map((preset) => {
          const isActive = !bypassed && effects.styleId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleApplyStyle(preset.id)}
              className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-medium border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#D4AF37] border-[#D4AF37] text-[#080D18] font-semibold'
                  : 'bg-[#0F1726] border-[#94A3B8]/15 text-[#CBD5E1] hover:border-[#D4AF37]/40 hover:text-[#E5C45E]'
              }`}
            >
              {preset.shortLabel}
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl bg-[#2CA6A4]/15 border border-[#2CA6A4]/30 px-4 py-2.5 text-xs text-[#A7F3D0]">
          <Check className="w-3.5 h-3.5 shrink-0 text-[#3BC0BD]" />
          <span>{notice}</span>
        </div>
      )}

      {audioError ? (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-400/25 p-6 text-sm text-rose-200 flex items-center gap-3">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
          <span>{audioError}</span>
        </div>
      ) : loadingAudio ? (
        <div className="rounded-2xl bg-[#0F1726] border border-[#94A3B8]/12 py-20 flex flex-col items-center justify-center gap-3 text-sm text-[#9CA8BC]">
          <Loader2 className="w-6 h-6 animate-spin text-[#E5C45E]" />
          <span>Loading studio audio engine...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Workspace: Multi-track Timeline + Transport + AI Feedback */}
          <div className="lg:col-span-7 space-y-5">
            <section className="bg-[#0F1726] rounded-3xl border border-[#94A3B8]/12 p-5 sm:p-6 space-y-5">
              <WaveformTimeline
                peaks={peaks}
                duration={duration}
                currentTime={currentTime}
                trimStart={trimStart}
                trimEnd={trimEnd}
                cutMode={cutMode}
                cutRange={cutRange}
                backingName={backingName}
                backingPeaks={backingPeaks}
                ambientDroneEnabled={effects.ambientDroneEnabled}
                backingMuted={effects.backingMuted}
                onSeek={handleSeek}
                onTrimChange={(s, e) => {
                  setTrimStart(s);
                  setTrimEnd(e);
                }}
                onCutRangeChange={setCutRange}
              />

              {/* Active FX Summary line */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9CA8BC]">
                <span className="text-[#E5C45E] font-medium">
                  {bypassed ? 'Bypassed (Raw)' : activeStyle.label}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Echo:{' '}
                  <strong className="font-mono-num text-[#3BC0BD]">
                    {effects.echoEnabled && !bypassed ? `${Math.round(effects.echoMix * 100)}% (${effects.echoDelayMs}ms)` : 'Off'}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Reverb:{' '}
                  <strong className="font-mono-num text-[#F3F4F6]">
                    {effects.mosquePreset !== 'dry' && !bypassed ? `${Math.round(effects.reverbMix * 100)}% (${effects.reverbDecay.toFixed(1)}s)` : 'Off'}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Shimmer:{' '}
                  <strong className="font-mono-num text-[#F3F4F6]">
                    {!bypassed ? `${Math.round(effects.shimmerAmount * 100)}%` : 'Off'}
                  </strong>
                </span>
              </div>

              {/* Transport & Trim/Cut Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#94A3B8]/12">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSeek(trimStart)}
                    aria-label="Jump to start"
                    className="w-10 h-10 rounded-full bg-[#162033] hover:bg-[#1E2B44] text-[#CBD5E1] flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    aria-label={isPlaying ? 'Pause playback' : 'Play recitation'}
                    className="w-12 h-12 rounded-full bg-[#D4AF37] hover:bg-[#E5C45E] text-[#080D18] flex items-center justify-center shadow-md cursor-pointer transition-all active:scale-95"
                  >
                    {isPlaying ? (
                      <Pause className="w-5 h-5 fill-current" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    )}
                  </button>
                  <div className="ml-1 font-mono-num text-sm">
                    <span className="text-[#F3F4F6] font-medium">
                      {formatTime(currentTime, true)}
                    </span>
                    <span className="text-[#6B7890] mx-1">/</span>
                    <span className="text-[#9CA8BC]">{formatTime(duration, true)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!cutMode ? (
                    <>
                      <button
                        type="button"
                        onClick={handleApplyTrim}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/35 text-[#E5C45E] text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Crop className="w-3.5 h-3.5" />
                        <span>Trim Audio</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const start = Math.max(0, Math.min(currentTime, Math.max(0, duration - 0.5)));
                          const end = Math.min(duration, start + Math.max(0.5, Math.min(3, duration * 0.25)));
                          setCutMode(true);
                          setCutRange({ start, end });
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/30 text-rose-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Scissors className="w-3.5 h-3.5" />
                        <span>Cut Middle</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={!cutRange || cutRange.end - cutRange.start < 0.15}
                        onClick={handleApplyCut}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <Scissors className="w-3.5 h-3.5" />
                        <span>Cut Out Selected</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCutMode(false);
                          setCutRange(null);
                        }}
                        className="px-3 py-2 min-h-[38px] rounded-xl bg-[#162033] text-[#CBD5E1] text-xs font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  )}

                  {undoCount > 0 && (
                    <button
                      type="button"
                      onClick={handleUndo}
                      aria-label="Undo last edit"
                      title="Undo"
                      className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[38px] rounded-xl bg-[#162033] hover:bg-[#1E2B44] text-[#E5C45E] text-xs cursor-pointer"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleRevertRaw}
                    title="Restore original recording"
                    aria-label="Restore original recording"
                    className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[38px] rounded-xl bg-[#162033] hover:bg-[#1E2B44] text-[#9CA8BC] hover:text-[#F3F4F6] text-xs cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Precision Trim & Cut Slider Controls (Mobile & Touch Friendly) */}
              <div className="rounded-2xl bg-[#080D18]/80 border border-[#94A3B8]/12 p-4 space-y-3">
                {!cutMode ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#E5C45E] inline-flex items-center gap-1.5">
                        <Crop className="w-3.5 h-3.5" />
                        <span>Trim Audio (Keep Selection)</span>
                      </span>
                      <span className="font-mono-num text-[#CBD5E1]">
                        Kept: {formatTime(Math.max(0, trimEnd - trimStart), true)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#9CA8BC]">Start Time</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setTrimStart(Math.min(currentTime, Math.max(0, trimEnd - 0.2)))
                              }
                              className="text-[10px] text-[#3BC0BD] hover:text-[#5EEAD4] font-medium cursor-pointer"
                            >
                              Use Playhead
                            </button>
                            <span className="font-mono-num text-[#E5C45E] font-medium">
                              {formatTime(trimStart, true)}
                            </span>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0.2, duration)}
                          step={0.05}
                          value={trimStart}
                          onChange={(e) => {
                            const next = Math.min(Number(e.target.value), trimEnd - 0.2);
                            setTrimStart(Math.max(0, next));
                          }}
                          className="studio-slider"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#9CA8BC]">End Time</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setTrimEnd(Math.max(currentTime, Math.min(duration, trimStart + 0.2)))
                              }
                              className="text-[10px] text-[#3BC0BD] hover:text-[#5EEAD4] font-medium cursor-pointer"
                            >
                              Use Playhead
                            </button>
                            <span className="font-mono-num text-[#E5C45E] font-medium">
                              {formatTime(trimEnd, true)}
                            </span>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0.2, duration)}
                          step={0.05}
                          value={trimEnd}
                          onChange={(e) => {
                            const next = Math.max(Number(e.target.value), trimStart + 0.2);
                            setTrimEnd(Math.min(duration, next));
                          }}
                          className="studio-slider"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-rose-300 inline-flex items-center gap-1.5">
                        <Scissors className="w-3.5 h-3.5" />
                        <span>Select Part to Remove (Cut Out)</span>
                      </span>
                      <span className="font-mono-num text-rose-200">
                        Removing: {formatTime(cutRange ? Math.max(0, cutRange.end - cutRange.start) : 0, true)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#9CA8BC]">Cut From</span>
                          <span className="font-mono-num text-rose-300 font-medium">
                            {formatTime(cutRange?.start ?? 0, true)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0.2, duration)}
                          step={0.05}
                          value={cutRange?.start ?? 0}
                          onChange={(e) => {
                            const curEnd = cutRange?.end ?? duration;
                            const next = Math.min(Number(e.target.value), curEnd - 0.15);
                            setCutRange({ start: Math.max(0, next), end: curEnd });
                          }}
                          className="studio-slider"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#9CA8BC]">Cut To</span>
                          <span className="font-mono-num text-rose-300 font-medium">
                            {formatTime(cutRange?.end ?? 0, true)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0.2, duration)}
                          step={0.05}
                          value={cutRange?.end ?? 0}
                          onChange={(e) => {
                            const curStart = cutRange?.start ?? 0;
                            const next = Math.max(Number(e.target.value), curStart + 0.15);
                            setCutRange({ start: curStart, end: Math.min(duration, next) });
                          }}
                          className="studio-slider"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* AI Feedback Card */}
            {aiReport && (
              <section className="bg-[#0F1726] rounded-2xl border border-[#2CA6A4]/25 p-5 sm:p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[#3BC0BD]">
                      AI Voice Sweetening Report
                    </p>
                    <h2 className="font-display text-2xl font-semibold text-[#F3F4F6] mt-0.5">
                      {aiReport.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAiReport(null)}
                    aria-label="Dismiss report"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6B7890] hover:text-[#F3F4F6] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-sm text-[#CBD5E1] leading-relaxed">
                  {aiReport.sweeteningSummary}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#94A3B8]/12 text-xs">
                  <div>
                    <p className="font-semibold text-[#E5C45E] mb-1">Acoustics</p>
                    <p className="text-[#9CA8BC] leading-relaxed">{aiReport.acousticDiagnosis}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#3BC0BD] mb-1">Vocal Tone</p>
                    <p className="text-[#9CA8BC] leading-relaxed">{aiReport.vocalFeedback}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#E5C45E] mb-1">Flow & Melody</p>
                    <p className="text-[#9CA8BC] leading-relaxed">{aiReport.tarteelNotes}</p>
                  </div>
                </div>
              </section>
            )}

            {aiError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-400/25 px-4 py-3 text-sm text-rose-200"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{aiError}</span>
              </div>
            )}
          </div>

          {/* Right Workspace: ECHO, REVERB, SHIMMER & ALL FX UPFRONT */}
          <aside className="lg:col-span-5 bg-[#0F1726] rounded-3xl border border-[#D4AF37]/15 p-5 sm:p-6 space-y-5">
            {/* AI Sweeten Button */}
            <button
              type="button"
              disabled={aiLoading}
              onClick={handleAiSweeten}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 min-h-[48px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C45E] active:scale-[0.98] text-[#080D18] text-sm font-semibold transition-all cursor-pointer disabled:opacity-60"
            >
              {aiLoading ? (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0" />
              )}
              <span>
                {aiLoading
                  ? `Analyzing for ${activeStyle.shortLabel}...`
                  : `AI Sweeten for ${activeStyle.shortLabel}`}
              </span>
            </button>

            {/* FX Navigation Tabs */}
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#080D18]">
              {(
                [
                  { id: 'main', label: 'Echo & FX' },
                  { id: 'spaces', label: 'Mosque' },
                  { id: 'eq', label: '5-Band EQ' },
                  { id: 'layers', label: 'Layers' },
                ] as { id: FxTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFxTab(tab.id)}
                  className={`py-2 min-h-[36px] rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    fxTab === tab.id
                      ? 'bg-[#162033] text-[#E5C45E]'
                      : 'text-[#9CA8BC] hover:text-[#F3F4F6]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="space-y-5 pt-1">
              {/* TAB 1: ECHO + REVERB + SHIMMER + DE-NOISE + WARMTH ALL RIGHT HERE! */}
              {fxTab === 'main' && (
                <>
                  {/* Stereo Naat/Tilawat Echo Block */}
                  <div className="rounded-2xl bg-[#080D18]/80 border border-[#2CA6A4]/25 p-4 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-semibold text-[#3BC0BD]">
                          Stereo Naat & Tilawat Echo
                        </p>
                        <p className="text-[11px] text-[#6B7890]">
                          Classic ping-pong repeat delay
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={effects.echoEnabled}
                        onClick={() => {
                          setBypassed(false);
                          setEffects((p) => ({
                            ...p,
                            echoEnabled: !p.echoEnabled,
                            echoMix: !p.echoEnabled && p.echoMix < 0.08 ? 0.36 : p.echoMix,
                          }));
                        }}
                        className={`relative w-10 h-6 rounded-full transition-colors cursor-pointer ${
                          effects.echoEnabled ? 'bg-[#2CA6A4]' : 'bg-[#162033]'
                        }`}
                      >
                        <span
                          className={`block w-4 h-4 rounded-full bg-[#F3F4F6] transform transition-transform ${
                            effects.echoEnabled ? 'translate-x-5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    <SliderRow
                      label="Echo Level"
                      value={effects.echoEnabled ? effects.echoMix : 0}
                      min={0}
                      max={0.65}
                      step={0.01}
                      teal
                      display={`${Math.round((effects.echoEnabled ? effects.echoMix : 0) * 100)}%`}
                      onChange={(v) => {
                        setBypassed(false);
                        setEffects((p) => ({ ...p, echoEnabled: v > 0.01, echoMix: v }));
                      }}
                    />
                    <SliderRow
                      label="Echo Delay (Speed)"
                      value={effects.echoDelayMs}
                      min={120}
                      max={680}
                      step={10}
                      teal
                      display={`${effects.echoDelayMs} ms`}
                      onChange={(v) => {
                        setBypassed(false);
                        setEffects((p) => ({ ...p, echoEnabled: true, echoDelayMs: v }));
                      }}
                    />
                    <SliderRow
                      label="Echo Repeat (Tail)"
                      value={effects.echoFeedback}
                      min={0}
                      max={0.7}
                      step={0.01}
                      teal
                      display={`${Math.round(effects.echoFeedback * 100)}%`}
                      onChange={(v) => {
                        setBypassed(false);
                        setEffects((p) => ({ ...p, echoEnabled: true, echoFeedback: v }));
                      }}
                    />
                  </div>

                  {/* Quick Reverb + Sweetener + Cleanup */}
                  <SliderRow
                    label="Mosque Reverb Mix"
                    sublabel="Warm sanctuary hall & Haram dome tail"
                    value={effects.reverbMix}
                    min={0}
                    max={0.72}
                    step={0.01}
                    display={`${Math.round(effects.reverbMix * 100)}%`}
                    onChange={(v) => {
                      setBypassed(false);
                      setEffects((p) => ({
                        ...p,
                        mosquePreset: v > 0.01 && p.mosquePreset === 'dry' ? 'prayer_hall' : p.mosquePreset,
                        reverbMix: v,
                      }));
                    }}
                  />
                  <SliderRow
                    label="Voice Sweetness (Shimmer)"
                    sublabel="Velvety stereo doubler for melodious tone"
                    value={effects.shimmerAmount}
                    min={0}
                    max={1}
                    step={0.01}
                    display={`${Math.round(effects.shimmerAmount * 100)}%`}
                    onChange={(v) => {
                      setBypassed(false);
                      setEffects((p) => ({ ...p, shimmerAmount: v }));
                    }}
                  />
                  <SliderRow
                    label="Vocal Warmth"
                    sublabel="Rich chest fullness & soft glow"
                    value={effects.warmthGain}
                    min={0}
                    max={1}
                    step={0.01}
                    display={`${Math.round(effects.warmthGain * 100)}%`}
                    onChange={(v) => {
                      setBypassed(false);
                      setEffects((p) => ({ ...p, warmthGain: v }));
                    }}
                  />
                  <SliderRow
                    label="De-Noise & Room Cleanup"
                    sublabel="Removes fan hum, hiss & boxy room echo"
                    value={effects.deNoiseAmount}
                    min={0}
                    max={1}
                    step={0.01}
                    display={`${Math.round(effects.deNoiseAmount * 100)}%`}
                    onChange={(v) => {
                      setBypassed(false);
                      setEffects((p) => ({ ...p, deNoiseAmount: v, deReverbAmount: Math.min(1, v * 0.85) }));
                    }}
                  />

                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setEffects((p) => ({
                          ...DRY_EFFECTS,
                          backingVolume: p.backingVolume,
                          backingMuted: p.backingMuted,
                          ambientDroneEnabled: p.ambientDroneEnabled,
                          ambientDroneVolume: p.ambientDroneVolume,
                        }));
                        setBypassed(false);
                        showNotice('Reset to dry raw audio.');
                      }}
                      className="text-xs text-[#9CA8BC] hover:text-[#E5C45E] transition-colors cursor-pointer"
                    >
                      Reset to dry
                    </button>
                  </div>
                </>
              )}

              {/* TAB 2: MOSQUE SPACES */}
              {fxTab === 'spaces' && (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    {MOSQUE_PRESETS.map((preset) => {
                      const active = effects.mosquePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleSelectMosquePreset(preset.id)}
                          className={`p-3 rounded-xl text-left border transition-all cursor-pointer ${
                            active
                              ? 'bg-[#162033] border-[#2CA6A4] text-[#F3F4F6]'
                              : 'bg-[#080D18]/70 border-[#94A3B8]/12 text-[#CBD5E1] hover:border-[#94A3B8]/30'
                          }`}
                        >
                          <p className="text-xs font-semibold">{preset.label}</p>
                          <p className="text-[11px] text-[#6B7890] mt-0.5 leading-snug">
                            {preset.id === 'dry' ? 'Zero reflection' : `${preset.decay.toFixed(1)}s tail`}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <SliderRow
                    label="Mosque Reverb Mix"
                    value={effects.reverbMix}
                    min={0}
                    max={0.72}
                    step={0.01}
                    teal
                    display={`${Math.round(effects.reverbMix * 100)}%`}
                    onChange={(v) => {
                      setBypassed(false);
                      setEffects((p) => ({
                        ...p,
                        mosquePreset: v > 0.01 && p.mosquePreset === 'dry' ? 'prayer_hall' : p.mosquePreset,
                        reverbMix: v,
                      }));
                    }}
                  />
                  <SliderRow
                    label="Room / Dome Size"
                    value={effects.reverbRoomSize}
                    min={0.2}
                    max={1}
                    step={0.01}
                    teal
                    display={`${Math.round(effects.reverbRoomSize * 100)}%`}
                    onChange={(v) => setEffects((p) => ({ ...p, reverbRoomSize: v }))}
                  />
                  <SliderRow
                    label="Decay Time"
                    value={effects.reverbDecay}
                    min={0.6}
                    max={5.5}
                    step={0.1}
                    teal
                    display={`${effects.reverbDecay.toFixed(1)}s`}
                    onChange={(v) => setEffects((p) => ({ ...p, reverbDecay: v }))}
                  />
                  <SliderRow
                    label="Echo Width"
                    sublabel="Ping-pong stereo echo spread"
                    value={effects.echoStereo ? 1 : 0}
                    min={0}
                    max={1}
                    step={1}
                    display={effects.echoStereo ? 'Wide Stereo' : 'Center Mono'}
                    onChange={(v) => setEffects((p) => ({ ...p, echoStereo: v === 1 }))}
                  />
                </>
              )}

              {/* TAB 3: 5-BAND EQ */}
              {fxTab === 'eq' && (
                <div className="space-y-4">
                  <p className="text-xs font-semibold text-[#F3F4F6]">
                    Manual 5-Band Tone Sculptor
                  </p>
                  <div className="space-y-3.5">
                    {eqItems.map((band) => {
                      const val = effects.eq[band.key];
                      return (
                        <div key={band.key} className="flex items-center gap-3">
                          <div className="w-16 shrink-0">
                            <p className="text-[11px] font-mono-num text-[#F3F4F6]">{band.label}</p>
                            <p className="text-[10px] text-[#6B7890]">{band.role}</p>
                          </div>
                          <input
                            type="range"
                            min={-8}
                            max={8}
                            step={0.5}
                            value={val}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              setBypassed(false);
                              setEffects((p) => ({
                                ...p,
                                eq: { ...p.eq, [band.key]: next },
                              }));
                            }}
                            className="studio-slider flex-1"
                          />
                          <span className="w-13 text-right font-mono-num text-[11px] text-[#CBD5E1] shrink-0">
                            {val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)} dB
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="pt-3 border-t border-[#94A3B8]/12">
                    <SliderRow
                      label="Master Vocal Level"
                      value={effects.vocalVolume}
                      min={0.3}
                      max={1.6}
                      step={0.01}
                      display={`${Math.round(effects.vocalVolume * 100)}%`}
                      onChange={(v) => setEffects((p) => ({ ...p, vocalVolume: v }))}
                    />
                  </div>
                </div>
              )}

              {/* TAB 4: MULTI-TRACK LAYERS & PITCH */}
              {fxTab === 'layers' && (
                <>
                  <div className="space-y-2 pb-4 border-b border-[#94A3B8]/12">
                    <SliderRow
                      label="Pitch Fine-Tune"
                      sublabel="Subtle natural drift correction (cents)"
                      value={effects.pitchShiftCents}
                      min={-60}
                      max={60}
                      step={1}
                      display={`${effects.pitchShiftCents > 0 ? '+' : ''}${effects.pitchShiftCents}¢`}
                      onChange={(v) => {
                        setBypassed(false);
                        setEffects((p) => ({ ...p, pitchShiftCents: v }));
                      }}
                    />
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#F3F4F6]">Background Nasheed / Track</p>
                        <p className="text-[11px] text-[#6B7890]">Layer ambience or gentle vocal hum</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEffects((p) => ({ ...p, backingMuted: !p.backingMuted }))}
                        aria-label={effects.backingMuted ? 'Unmute background' : 'Mute background'}
                        className="w-9 h-9 rounded-lg bg-[#162033] flex items-center justify-center text-[#CBD5E1] hover:text-[#3BC0BD] cursor-pointer"
                      >
                        {effects.backingMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>
                    </div>

                    {backingName ? (
                      <div className="rounded-xl bg-[#080D18] border border-[#94A3B8]/12 p-3 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-[#CBD5E1] truncate">{backingName}</span>
                          <button
                            type="button"
                            onClick={handleRemoveBacking}
                            aria-label="Remove background track"
                            className="text-[#9CA8BC] hover:text-rose-400 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <SliderRow
                          label="Track Level"
                          value={effects.backingVolume}
                          min={0}
                          max={0.8}
                          step={0.01}
                          teal
                          display={`${Math.round(effects.backingVolume * 100)}%`}
                          onChange={(v) => setEffects((p) => ({ ...p, backingVolume: v }))}
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => backingInputRef.current?.click()}
                        className="w-full py-3 px-4 rounded-xl border border-dashed border-[#94A3B8]/25 hover:border-[#3BC0BD]/50 bg-[#080D18]/50 text-xs font-medium text-[#CBD5E1] hover:text-[#3BC0BD] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Upload className="w-4 h-4" />
                        <span>Add Backing Audio (MP3 / WAV / M4A)</span>
                      </button>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[#94A3B8]/12 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-[#F3F4F6]">Sanctuary Ambient Drone</p>
                        <p className="text-[11px] text-[#6B7890]">Soft warm harmonic bed under recitation</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={effects.ambientDroneEnabled}
                        onClick={() =>
                          setEffects((p) => ({ ...p, ambientDroneEnabled: !p.ambientDroneEnabled }))
                        }
                        className={`relative w-10 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                          effects.ambientDroneEnabled ? 'bg-[#2CA6A4]' : 'bg-[#162033]'
                        }`}
                      >
                        <span
                          className={`block w-4 h-4 rounded-full bg-[#F3F4F6] transform transition-transform ${
                            effects.ambientDroneEnabled ? 'translate-x-5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    {effects.ambientDroneEnabled && (
                      <SliderRow
                        label="Drone Level"
                        value={effects.ambientDroneVolume}
                        min={0.02}
                        max={0.35}
                        step={0.01}
                        teal
                        display={`${Math.round(effects.ambientDroneVolume * 100)}%`}
                        onChange={(v) => setEffects((p) => ({ ...p, ambientDroneVolume: v }))}
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      <div className="pt-4">
        <AdSlot placement="editor" consent={adConsent} onOpenPrivacy={onOpenPrivacy} />
      </div>

      {/* Export Dialog */}
      {exportOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="export-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#080D18]/75 backdrop-blur-sm p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#0F1726] border border-[#D4AF37]/20 p-6 space-y-5 shadow-2xl">
            <div className="w-10 h-1 rounded-full bg-[#94A3B8]/30 mx-auto sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="export-title" className="font-display text-2xl font-semibold text-[#F3F4F6]">
                  Export Master Audio
                </h2>
                <p className="text-xs text-[#9CA8BC] mt-0.5">
                  Includes full Echo tail, Mosque Reverb, Shimmer, EQ, and layers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExportOpen(false)}
                aria-label="Close export modal"
                className="w-9 h-9 rounded-xl bg-[#162033] flex items-center justify-center text-[#9CA8BC] hover:text-[#F3F4F6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {(
                [
                  { id: 'wav16', label: 'WAV · 48 kHz Lossless (16-bit)', desc: 'Universal crystal-clear quality for WhatsApp, YouTube, and archives.' },
                  { id: 'wav24', label: 'WAV · 48 kHz Studio Master (24-bit)', desc: 'Maximum dynamic range for studio production.' },
                  { id: 'm4a', label: 'M4A / WebM · Compressed', desc: 'Smaller file size encoded by your browser.' },
                ] as { id: 'wav16' | 'wav24' | 'm4a'; label: string; desc: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExportFormat(opt.id)}
                  className={`w-full p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    exportFormat === opt.id
                      ? 'bg-[#162033] border-[#D4AF37] text-[#F3F4F6]'
                      : 'bg-[#080D18]/70 border-[#94A3B8]/15 text-[#CBD5E1] hover:border-[#94A3B8]/30'
                  }`}
                >
                  <p className="text-sm font-medium">{opt.label}</p>
                  <p className="text-xs text-[#6B7890] mt-0.5">{opt.desc}</p>
                </button>
              ))}
            </div>

            {exportDoneMsg && (
              <p className="text-xs text-[#3BC0BD] bg-[#2CA6A4]/12 rounded-xl px-3.5 py-2.5">
                {exportDoneMsg}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setExportOpen(false)}
                className="px-4 py-2.5 min-h-[44px] rounded-xl bg-[#162033] text-[#CBD5E1] text-sm font-medium cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={handleExport}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C45E] text-[#080D18] text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span>{exporting ? 'Mastering...' : 'Download File'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface SliderRowProps {
  label: string;
  sublabel?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  teal?: boolean;
  onChange: (value: number) => void;
}

function SliderRow({
  label,
  sublabel,
  value,
  min,
  max,
  step,
  display,
  teal,
  onChange,
}: SliderRowProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <span className="text-xs font-medium text-[#F3F4F6]">{label}</span>
          {sublabel && <p className="text-[11px] text-[#6B7890]">{sublabel}</p>}
        </div>
        <span className="font-mono-num text-xs text-[#CBD5E1] shrink-0">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`studio-slider ${teal ? 'studio-slider-teal' : ''}`}
      />
    </div>
  );
}
