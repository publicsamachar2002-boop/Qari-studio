import React, { useRef, useState } from 'react';
import { Mic, Upload, Volume2, SlidersHorizontal, Loader2 } from 'lucide-react';
import {
  AudioEffectsState,
  MOSQUE_PRESETS,
  VOCAL_STYLE_PRESETS,
  VocalStyleId,
  getStylePreset,
} from '../types/studio';
import { createVocalDspChain } from '../lib/dspEngine';
import { AdConsentChoice, AdSlot } from './AdSlot';

interface EditorSandboxProps {
  selectedStyleId: VocalStyleId;
  adConsent: AdConsentChoice;
  importing: boolean;
  onSelectStyle: (styleId: VocalStyleId) => void;
  onStartRecord: (styleId?: VocalStyleId) => void;
  onImportAudio: (file: File, styleId?: VocalStyleId) => void;
  onOpenPrivacy: () => void;
}

/**
 * Interactive Studio Editor opened whenever the user taps "Editor" with no recording yet.
 * Lets visitors freely explore Indian/Pakistani/Bangladeshi/Arabic presets, Echo, Mosque Reverb,
 * Shimmer, and 5-Band EQ, and hear an instant acoustic echo/reverb test tone before recording!
 */
export function EditorSandbox({
  selectedStyleId,
  adConsent,
  importing,
  onSelectStyle,
  onStartRecord,
  onImportAudio,
  onOpenPrivacy,
}: EditorSandboxProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [testingSound, setTestingSound] = useState(false);

  const activeStyle = getStylePreset(selectedStyleId);
  const [fx, setFx] = useState<AudioEffectsState>({
    ...activeStyle.effects,
    backingVolume: 0.26,
    backingMuted: false,
    ambientDroneEnabled: false,
    ambientDroneVolume: 0.12,
  });

  const handleStylePick = (styleId: VocalStyleId) => {
    onSelectStyle(styleId);
    const preset = getStylePreset(styleId);
    setFx((prev) => ({ ...prev, ...preset.effects }));
  };

  // Play a clean soft vocal-range acoustic test chime through the REAL Echo + Mosque Reverb DSP chain!
  const handleTestEchoAndReverb = async () => {
    if (testingSound) return;
    setTestingSound(true);
    try {
      const ctx = new AudioContext();
      if (ctx.state === 'suspended') await ctx.resume();

      const dsp = createVocalDspChain(ctx, fx, fx.styleId === 'dry');
      dsp.output.connect(ctx.destination);

      // Gentle 3-note warm acoustic phrase (D4 -> F#4 -> A4) mimicking a vocal melody line
      const notes = [
        { freq: 293.66, start: 0, dur: 0.28 },
        { freq: 369.99, start: 0.32, dur: 0.26 },
        { freq: 440.0, start: 0.62, dur: 0.42 },
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, ctx.currentTime + n.start);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, ctx.currentTime + n.start);
        env.gain.linearRampToValueAtTime(0.28, ctx.currentTime + n.start + 0.04);
        env.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + n.start + n.dur);
        osc.connect(env);
        env.connect(dsp.input);
        osc.start(ctx.currentTime + n.start);
        osc.stop(ctx.currentTime + n.start + n.dur + 0.05);
      }

      const tailMs = Math.min(3600, Math.max(1600, fx.reverbDecay * 800 + fx.echoDelayMs * 3));
      window.setTimeout(() => {
        dsp.dispose();
        ctx.close().catch(() => {});
        setTestingSound(false);
      }, tailMs);
    } catch {
      setTestingSound(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onImportAudio(file, fx.styleId);
    e.target.value = '';
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-10 md:pb-12 space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        onChange={handleFileChange}
        className="hidden"
      />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#E5C45E]">Interactive Studio Console</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F3F4F6] mt-1">
            Tilawat & Naat Audio Editor
          </h1>
          <p className="text-sm text-[#9CA8BC] mt-1 max-w-2xl">
            Customize your Echo, Mosque Reverb, Shimmer Sweetness, and regional style below — then test the acoustic tail live, record your voice, or import any audio file.
          </p>
        </div>

        <button
          type="button"
          onClick={handleTestEchoAndReverb}
          disabled={testingSound}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-[#2CA6A4]/20 hover:bg-[#2CA6A4] text-[#3BC0BD] hover:text-[#080D18] border border-[#2CA6A4]/40 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
        >
          {testingSound ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
          <span>{testingSound ? 'Playing Echo Test...' : 'Hear Echo & Reverb Test'}</span>
        </button>
      </div>

      {/* Style Preset Bar */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {VOCAL_STYLE_PRESETS.map((preset) => {
          const active = fx.styleId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleStylePick(preset.id)}
              className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-medium border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#D4AF37] border-[#D4AF37] text-[#080D18] font-semibold'
                  : 'bg-[#0F1726] border-[#94A3B8]/15 text-[#CBD5E1] hover:border-[#D4AF37]/40'
              }`}
            >
              {preset.shortLabel}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Timeline Canvas Ready State */}
        <section className="lg:col-span-7 bg-[#0F1726] rounded-3xl border border-[#94A3B8]/12 p-6 sm:p-8 space-y-6">
          <div className="rounded-2xl bg-[#080D18] border border-dashed border-[#D4AF37]/25 px-6 py-12 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#162033] flex items-center justify-center">
              <SlidersHorizontal className="w-6 h-6 text-[#E5C45E]" />
            </div>
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F3F4F6]">
                Load your audio to begin editing
              </h2>
              <p className="text-xs sm:text-sm text-[#9CA8BC] mt-1.5 max-w-md mx-auto">
                Your selected style (<strong className="text-[#E5C45E]">{activeStyle.label}</strong>) with Echo, Mosque Reverb, and Sweetness will apply automatically.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onStartRecord(fx.styleId)}
                className="inline-flex items-center gap-2 px-6 py-3 min-h-[46px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C45E] text-[#080D18] text-sm font-semibold transition-colors cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>Record Voice</span>
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-5 py-3 min-h-[46px] rounded-xl bg-[#162033] hover:bg-[#1E2B44] text-[#F3F4F6] text-sm font-medium transition-colors cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-4 h-4" />
                <span>{importing ? 'Importing...' : 'Import MP3 / WAV'}</span>
              </button>
            </div>
          </div>

          {/* Mosque Space Cards */}
          <div>
            <p className="text-xs font-semibold text-[#CBD5E1] mb-2.5">Mosque & Mehfil Acoustic Spaces</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {MOSQUE_PRESETS.map((space) => {
                const active = fx.mosquePreset === space.id;
                return (
                  <button
                    key={space.id}
                    type="button"
                    onClick={() =>
                      setFx((p) => ({
                        ...p,
                        mosquePreset: space.id,
                        reverbRoomSize: space.roomSize,
                        reverbDecay: space.decay,
                        reverbMix: space.mix,
                      }))
                    }
                    className={`p-3 rounded-xl text-left border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#162033] border-[#2CA6A4] text-[#F3F4F6]'
                        : 'bg-[#080D18]/70 border-[#94A3B8]/12 text-[#CBD5E1] hover:border-[#94A3B8]/30'
                    }`}
                  >
                    <p className="text-xs font-semibold">{space.label}</p>
                    <p className="text-[11px] text-[#6B7890] mt-0.5 font-mono-num">
                      {space.id === 'dry' ? 'Dry' : `${space.decay.toFixed(1)}s tail`}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Interactive Echo, Reverb & Sweetness Rack */}
        <aside className="lg:col-span-5 bg-[#0F1726] rounded-3xl border border-[#D4AF37]/15 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F3F4F6]">Live FX Rack</h2>
            <span className="text-xs font-mono-num text-[#3BC0BD]">
              {activeStyle.shortLabel}
            </span>
          </div>

          {[
            {
              label: 'Stereo Echo Mix',
              value: fx.echoEnabled ? fx.echoMix : 0,
              min: 0,
              max: 0.65,
              step: 0.01,
              display: `${Math.round((fx.echoEnabled ? fx.echoMix : 0) * 100)}%`,
              teal: true,
              onChange: (v: number) => setFx((p) => ({ ...p, echoEnabled: v > 0.01, echoMix: v })),
            },
            {
              label: 'Echo Delay Speed',
              value: fx.echoDelayMs,
              min: 120,
              max: 680,
              step: 10,
              display: `${fx.echoDelayMs} ms`,
              teal: true,
              onChange: (v: number) => setFx((p) => ({ ...p, echoEnabled: true, echoDelayMs: v })),
            },
            {
              label: 'Mosque Reverb Mix',
              value: fx.reverbMix,
              min: 0,
              max: 0.72,
              step: 0.01,
              display: `${Math.round(fx.reverbMix * 100)}%`,
              teal: false,
              onChange: (v: number) =>
                setFx((p) => ({
                  ...p,
                  mosquePreset: v > 0.01 && p.mosquePreset === 'dry' ? 'prayer_hall' : p.mosquePreset,
                  reverbMix: v,
                })),
            },
            {
              label: 'Voice Sweetness (Shimmer)',
              value: fx.shimmerAmount,
              min: 0,
              max: 1,
              step: 0.01,
              display: `${Math.round(fx.shimmerAmount * 100)}%`,
              teal: false,
              onChange: (v: number) => setFx((p) => ({ ...p, shimmerAmount: v })),
            },
            {
              label: 'Vocal Warmth',
              value: fx.warmthGain,
              min: 0,
              max: 1,
              step: 0.01,
              display: `${Math.round(fx.warmthGain * 100)}%`,
              teal: false,
              onChange: (v: number) => setFx((p) => ({ ...p, warmthGain: v })),
            },
            {
              label: 'De-Noise Cleanup',
              value: fx.deNoiseAmount,
              min: 0,
              max: 1,
              step: 0.01,
              display: `${Math.round(fx.deNoiseAmount * 100)}%`,
              teal: false,
              onChange: (v: number) => setFx((p) => ({ ...p, deNoiseAmount: v })),
            },
          ].map((ctrl) => (
            <div key={ctrl.label} className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-[#CBD5E1]">{ctrl.label}</span>
                <span className="font-mono-num text-[#F3F4F6]">{ctrl.display}</span>
              </div>
              <input
                type="range"
                min={ctrl.min}
                max={ctrl.max}
                step={ctrl.step}
                value={ctrl.value}
                onChange={(e) => ctrl.onChange(Number(e.target.value))}
                className={`studio-slider ${ctrl.teal ? 'studio-slider-teal' : ''}`}
              />
            </div>
          ))}
        </aside>
      </div>

      <AdSlot placement="editor" consent={adConsent} onOpenPrivacy={onOpenPrivacy} />
    </div>
  );
}
