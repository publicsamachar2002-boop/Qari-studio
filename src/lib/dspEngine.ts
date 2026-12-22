import { AudioEffectsState, MOSQUE_PRESETS } from '../types/studio';
import { encodeWavFromAudioBuffer } from './wavEncoder';

/**
 * Generates a realistic stereo algorithmic Mosque / Mehfil Impulse Response buffer
 * with subtle early marble reflections and smoothly damped exponential tail.
 */
export function createMosqueImpulseResponse(
  ctx: BaseAudioContext,
  roomSize: number,
  decaySeconds: number,
  dampingHz: number,
  preDelayMs: number
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const clampedDecay = Math.max(0.4, Math.min(5.5, decaySeconds));
  const clampedRoom = Math.max(0.2, Math.min(1.0, roomSize));
  const length = Math.max(Math.floor(sampleRate * 0.4), Math.floor(sampleRate * clampedDecay));
  const impulse = ctx.createBuffer(2, length, sampleRate);
  const preDelaySamples = Math.floor((preDelayMs / 1000) * sampleRate);

  // Seeded pseudo-random generator for stable, musical reflections
  let seed = Math.floor(clampedRoom * 10000) + Math.floor(clampedDecay * 1000);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  const rc = 1 / (2 * Math.PI * Math.max(900, dampingHz));
  const dt = 1 / sampleRate;
  const alpha = dt / (rc + dt);

  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    let lpState = 0;

    // Early specular reflections mimicking dome arches & courtyard columns
    const reflections = [
      { delayMs: 14 + ch * 4, amp: 0.48 },
      { delayMs: 28 + ch * 6, amp: 0.38 },
      { delayMs: 46 + ch * 8, amp: 0.3 },
      { delayMs: 69 + ch * 10, amp: 0.24 },
      { delayMs: 96 + ch * 7, amp: 0.19 },
      { delayMs: 132 + ch * 12, amp: 0.14 },
    ];
    for (const r of reflections) {
      const idx = preDelaySamples + Math.floor((r.delayMs * clampedRoom * sampleRate) / 1000);
      if (idx >= 0 && idx < length) {
        channelData[idx] += r.amp * (ch === 0 ? 1 : -0.92);
      }
    }

    // Lush diffuse exponential tail
    for (let i = preDelaySamples; i < length; i++) {
      const t = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
      const attackEnv = Math.min(1, (i - preDelaySamples) / (sampleRate * 0.03));
      const decayCurve = Math.pow(1 - t, 2.0 + (1 - clampedRoom) * 1.2);
      const rawNoise = rand();
      lpState = lpState + alpha * (rawNoise - lpState);
      channelData[i] += lpState * decayCurve * attackEnv * 0.56;
    }
  }

  return impulse;
}

/**
 * Generates a subtle warm harmonic tube-style waveshaper curve for vocal sweetness & chest warmth.
 */
function createWarmthCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const arrayBuffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(arrayBuffer);
  const drive = Math.max(0.01, amount * 2.2);
  const norm = Math.tanh(drive);

  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    const shaped = Math.tanh(drive * (x + 0.045 * amount * x * x)) / norm;
    curve[i] = shaped;
  }
  return curve;
}

export interface LiveDspChain {
  input: AudioNode;
  output: AudioNode;
  applyEffects: (effects: AudioEffectsState, bypassed: boolean) => void;
  updateReverbBuffer: (effects: AudioEffectsState) => void;
  dispose: () => void;
}

/**
 * Builds the complete Qari Studio vocal beautification graph:
 * De-Noise -> De-Reverb/Clarity -> Warmth -> 5-Band EQ -> Sweet Stereo Shimmer Doubler
 * -> Parallel Haram/Mosque Convolution Reverb + Stereo Ping-Pong Naat Echo -> Master Limiter.
 */
export function createVocalDspChain(
  ctx: BaseAudioContext,
  initialEffects: AudioEffectsState,
  bypassed = false
): LiveDspChain {
  const input = ctx.createGain();
  const bypassGain = ctx.createGain();
  const processedIn = ctx.createGain();

  // 1. De-Noise stage: Rumble HPF + 60Hz hum peaking cut + hiss LPF
  const hpf = ctx.createBiquadFilter();
  hpf.type = 'highpass';
  hpf.Q.value = 0.707;

  const humNotch = ctx.createBiquadFilter();
  humNotch.type = 'peaking';
  humNotch.frequency.value = 60;
  humNotch.Q.value = 4.0;
  humNotch.gain.value = 0;

  const hissLpf = ctx.createBiquadFilter();
  hissLpf.type = 'lowpass';
  hissLpf.Q.value = 0.55;

  // 2. De-Reverb / Clarity + gentle broadcast leveling
  const deReverbMudCut = ctx.createBiquadFilter();
  deReverbMudCut.type = 'peaking';
  deReverbMudCut.frequency.value = 340;
  deReverbMudCut.Q.value = 1.5;

  const compressor = ctx.createDynamicsCompressor();
  compressor.attack.value = 0.008;
  compressor.release.value = 0.14;
  compressor.knee.value = 18;

  // 3. Vocal Warmth subtle saturation (wet/dry parallel blend)
  const warmthDry = ctx.createGain();
  const warmthWet = ctx.createGain();
  const warmthShaper = ctx.createWaveShaper();
  warmthShaper.oversample = '2x';
  const warmthSum = ctx.createGain();

  // 4. 5-Band Studio EQ
  const eq80 = ctx.createBiquadFilter();
  eq80.type = 'lowshelf';
  eq80.frequency.value = 80;

  const eq250 = ctx.createBiquadFilter();
  eq250.type = 'peaking';
  eq250.frequency.value = 250;
  eq250.Q.value = 0.9;

  const eq1000 = ctx.createBiquadFilter();
  eq1000.type = 'peaking';
  eq1000.frequency.value = 1000;
  eq1000.Q.value = 1.0;

  const eq3500 = ctx.createBiquadFilter();
  eq3500.type = 'peaking';
  eq3500.frequency.value = 3500;
  eq3500.Q.value = 1.05;

  const eq10000 = ctx.createBiquadFilter();
  eq10000.type = 'highshelf';
  eq10000.frequency.value = 10000;

  // 5. Sweet Stereo Vocal Shimmer / Doubler (makes raw vocals sound velvety & rich)
  const shimmerDelayL = ctx.createDelay(0.1);
  const shimmerDelayR = ctx.createDelay(0.1);
  shimmerDelayL.delayTime.value = 0.017;
  shimmerDelayR.delayTime.value = 0.025;

  const shimmerLfoL = ctx.createOscillator();
  const shimmerLfoR = ctx.createOscillator();
  shimmerLfoL.type = 'sine';
  shimmerLfoR.type = 'sine';
  shimmerLfoL.frequency.value = 0.72;
  shimmerLfoR.frequency.value = 0.94;

  const shimmerDepthL = ctx.createGain();
  const shimmerDepthR = ctx.createGain();
  shimmerDepthL.gain.value = 0.0022;
  shimmerDepthR.gain.value = 0.0026;

  shimmerLfoL.connect(shimmerDepthL);
  shimmerDepthL.connect(shimmerDelayL.delayTime);
  shimmerLfoR.connect(shimmerDepthR);
  shimmerDepthR.connect(shimmerDelayR.delayTime);
  shimmerLfoL.start();
  shimmerLfoR.start();

  const shimmerFilter = ctx.createBiquadFilter();
  shimmerFilter.type = 'highpass';
  shimmerFilter.frequency.value = 320;
  const shimmerMerger = ctx.createChannelMerger(2);
  const shimmerGain = ctx.createGain();

  // 6. Dry / Mosque Reverb / Stereo Ping-Pong Echo buses
  const vocalDryGain = ctx.createGain();

  const reverbSend = ctx.createGain();
  const convolver = ctx.createConvolver();
  const reverbReturnFilter = ctx.createBiquadFilter();
  reverbReturnFilter.type = 'highpass';
  reverbReturnFilter.frequency.value = 170;
  const reverbReturn = ctx.createGain();

  // Stereo Ping-Pong Naat/Tilawat Echo
  const echoSend = ctx.createGain();
  const echoDelayL = ctx.createDelay(1.4);
  const echoDelayR = ctx.createDelay(1.4);
  const echoFilterL = ctx.createBiquadFilter();
  const echoFilterR = ctx.createBiquadFilter();
  echoFilterL.type = 'lowpass';
  echoFilterR.type = 'lowpass';
  echoFilterL.frequency.value = 3900;
  echoFilterR.frequency.value = 3400;
  const echoFeedbackL = ctx.createGain();
  const echoFeedbackR = ctx.createGain();
  const echoMerger = ctx.createChannelMerger(2);
  const echoReturn = ctx.createGain();

  // 7. Master Gain & Soft Limiter
  const masterGain = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -1.2;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.09;

  const output = ctx.createGain();

  // Wire graph
  input.connect(bypassGain);
  bypassGain.connect(masterGain);

  input.connect(processedIn);
  processedIn.connect(hpf);
  hpf.connect(humNotch);
  humNotch.connect(hissLpf);
  hissLpf.connect(deReverbMudCut);
  deReverbMudCut.connect(compressor);

  // Warmth split
  compressor.connect(warmthDry);
  warmthDry.connect(warmthSum);
  compressor.connect(warmthShaper);
  warmthShaper.connect(warmthWet);
  warmthWet.connect(warmthSum);

  // 5-band EQ chain
  warmthSum.connect(eq80);
  eq80.connect(eq250);
  eq250.connect(eq1000);
  eq1000.connect(eq3500);
  eq3500.connect(eq10000);

  // Dry vocal
  eq10000.connect(vocalDryGain);
  vocalDryGain.connect(masterGain);

  // Stereo vocal shimmer doubler
  eq10000.connect(shimmerFilter);
  shimmerFilter.connect(shimmerDelayL);
  shimmerFilter.connect(shimmerDelayR);
  shimmerDelayL.connect(shimmerMerger, 0, 0);
  shimmerDelayR.connect(shimmerMerger, 0, 1);
  shimmerMerger.connect(shimmerGain);
  shimmerGain.connect(masterGain);

  // Mosque Reverb path
  eq10000.connect(reverbSend);
  reverbSend.connect(convolver);
  convolver.connect(reverbReturnFilter);
  reverbReturnFilter.connect(reverbReturn);
  reverbReturn.connect(masterGain);

  // Lush Stereo Ping-Pong Echo path (L feeds into R, R feeds into L)
  eq10000.connect(echoSend);
  echoSend.connect(echoDelayL);
  echoDelayL.connect(echoFilterL);
  echoFilterL.connect(echoFeedbackL);
  echoFeedbackL.connect(echoDelayR); // ping -> pong

  echoDelayR.connect(echoFilterR);
  echoFilterR.connect(echoFeedbackR);
  echoFeedbackR.connect(echoDelayL); // pong -> ping

  echoFilterL.connect(echoMerger, 0, 0);
  echoFilterR.connect(echoMerger, 0, 1);
  echoMerger.connect(echoReturn);
  echoReturn.connect(masterGain);

  masterGain.connect(limiter);
  limiter.connect(output);

  let lastIrKey = '';

  const updateReverbBuffer = (fx: AudioEffectsState) => {
    const presetDef =
      MOSQUE_PRESETS.find((p) => p.id === fx.mosquePreset) ?? MOSQUE_PRESETS[1];
    const key = `${fx.mosquePreset}:${fx.reverbRoomSize.toFixed(2)}:${fx.reverbDecay.toFixed(2)}`;
    if (key === lastIrKey) return;
    lastIrKey = key;

    convolver.buffer = createMosqueImpulseResponse(
      ctx,
      fx.reverbRoomSize,
      fx.reverbDecay,
      presetDef.dampingHz,
      presetDef.preDelayMs
    );
  };

  const applyEffects = (fx: AudioEffectsState, isBypassed: boolean) => {
    const now = ctx.currentTime;
    const ramp = (param: AudioParam, value: number) => {
      if (ctx instanceof OfflineAudioContext) {
        param.setValueAtTime(value, now);
      } else {
        param.setTargetAtTime(value, now, 0.02);
      }
    };

    ramp(bypassGain.gain, isBypassed ? 1 : 0);
    ramp(processedIn.gain, isBypassed ? 0 : 1);
    ramp(masterGain.gain, fx.vocalVolume);

    // De-Noise
    const dn = Math.max(0, Math.min(1, fx.deNoiseAmount));
    ramp(hpf.frequency, 28 + dn * 82);
    ramp(hissLpf.frequency, 19500 - dn * 6800);
    ramp(humNotch.gain, -dn * 10);

    // De-Reverb / Clarity
    const dr = Math.max(0, Math.min(1, fx.deReverbAmount));
    ramp(deReverbMudCut.gain, -dr * 4.5);
    ramp(compressor.threshold, -12 - dr * 16);
    ramp(compressor.ratio, 1.6 + dr * 3.0);

    // Warmth
    const w = Math.max(0, Math.min(1, fx.warmthGain));
    warmthShaper.curve = createWarmthCurve(0.2 + w * 0.85);
    ramp(warmthDry.gain, 1 - w * 0.35);
    ramp(warmthWet.gain, w * 0.45);

    // 5-band EQ
    ramp(eq80.gain, fx.eq.hz80);
    ramp(eq250.gain, fx.eq.hz250 + w * 1.3);
    ramp(eq1000.gain, fx.eq.hz1000);
    ramp(eq3500.gain, fx.eq.hz3500 + dr * 0.8);
    ramp(eq10000.gain, fx.eq.hz10000);

    // Sweet Stereo Vocal Shimmer / Doubler
    const shimmer = Math.max(0, Math.min(1, fx.shimmerAmount ?? 0));
    ramp(shimmerGain.gain, shimmer * 0.34);

    // Mosque Reverb
    const revMix =
      fx.mosquePreset === 'dry' ? 0 : Math.max(0, Math.min(0.75, fx.reverbMix));
    ramp(reverbSend.gain, revMix > 0.005 ? 1 : 0);
    ramp(reverbReturn.gain, revMix * 1.15);
    updateReverbBuffer(fx);

    // Stereo Ping-Pong Echo (clearly audible & silky for Naat / Tilawat!)
    const echoMix = fx.echoEnabled ? Math.max(0, Math.min(0.65, fx.echoMix)) : 0;
    const baseDelaySec = Math.max(0.08, Math.min(0.9, fx.echoDelayMs / 1000));
    const rightDelaySec = fx.echoStereo ? baseDelaySec * 1.08 : baseDelaySec;
    const fb = Math.max(0, Math.min(0.72, fx.echoFeedback));

    ramp(echoSend.gain, echoMix > 0.005 ? 1 : 0);
    ramp(echoDelayL.delayTime, baseDelaySec);
    ramp(echoDelayR.delayTime, rightDelaySec);
    ramp(echoFeedbackL.gain, fb);
    ramp(echoFeedbackR.gain, fb * 0.92);
    ramp(echoReturn.gain, echoMix * 1.2);

    // Preserve clear upfront lead vocal while blending lush ambience
    ramp(vocalDryGain.gain, 1 - Math.min(0.22, revMix * 0.25));
  };

  updateReverbBuffer(initialEffects);
  applyEffects(initialEffects, bypassed);

  return {
    input,
    output,
    applyEffects,
    updateReverbBuffer,
    dispose: () => {
      try {
        shimmerLfoL.stop();
        shimmerLfoR.stop();
        shimmerLfoL.disconnect();
        shimmerLfoR.disconnect();
      } catch {
        // ignore
      }
      try {
        input.disconnect();
        output.disconnect();
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Starts a calm, spiritual ambient drone (warm fifth chord: D2 + A2 + D3 soft shimmer).
 */
export function startAmbientSanctuaryDrone(
  ctx: BaseAudioContext,
  destination: AudioNode,
  volume: number,
  startTime = 0,
  duration?: number
): { setVolume: (v: number) => void; stop: () => void } {
  const droneBus = ctx.createGain();
  droneBus.gain.setValueAtTime(0, startTime);
  droneBus.gain.linearRampToValueAtTime(Math.max(0, volume), startTime + 1.2);

  const lpf = ctx.createBiquadFilter();
  lpf.type = 'lowpass';
  lpf.frequency.value = 380;
  lpf.Q.value = 0.7;

  const freqs = [
    { hz: 73.42, gain: 0.38, type: 'sine' as OscillatorType },
    { hz: 110.0, gain: 0.28, type: 'triangle' as OscillatorType },
    { hz: 146.83, gain: 0.22, type: 'sine' as OscillatorType },
    { hz: 220.0, gain: 0.08, type: 'sine' as OscillatorType },
  ];

  const oscillators: OscillatorNode[] = [];
  for (const f of freqs) {
    const osc = ctx.createOscillator();
    osc.type = f.type;
    osc.frequency.value = f.hz;
    const g = ctx.createGain();
    g.gain.value = f.gain;
    osc.connect(g);
    g.connect(lpf);
    osc.start(startTime);
    if (duration !== undefined) {
      osc.stop(startTime + duration + 0.2);
    }
    oscillators.push(osc);
  }

  lpf.connect(droneBus);
  droneBus.connect(destination);

  return {
    setVolume: (v: number) => {
      const now = ctx.currentTime;
      droneBus.gain.setTargetAtTime(Math.max(0, Math.min(0.45, v)), now, 0.08);
    },
    stop: () => {
      for (const osc of oscillators) {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // ignore
        }
      }
      try {
        droneBus.disconnect();
      } catch {
        // ignore
      }
    },
  };
}

/**
 * Offline renders the complete vocal recitation + DSP chain + optional backing track / ambient drone
 * at 48 kHz stereo with generous tail so Echo repeats & Mosque reverb decay naturally.
 */
export async function renderMasterAudioBuffer(
  vocalBuffer: AudioBuffer,
  effects: AudioEffectsState,
  trimStart: number,
  trimEnd: number,
  backingBuffer?: AudioBuffer | null
): Promise<AudioBuffer> {
  const sampleRate = 48000;
  const start = Math.max(0, Math.min(vocalBuffer.duration, trimStart));
  const end = Math.max(start + 0.1, Math.min(vocalBuffer.duration, trimEnd));
  const activeDuration = end - start;

  const reverbTail =
    effects.mosquePreset === 'dry' ? 0.3 : Math.min(4.2, Math.max(1.0, effects.reverbDecay * 0.85));
  const echoTail =
    effects.echoEnabled && effects.echoMix > 0.02
      ? Math.min(4.5, (effects.echoDelayMs / 1000) * (3 + effects.echoFeedback * 5))
      : 0;
  const tailSeconds = Math.max(0.4, Math.max(reverbTail, echoTail));
  const totalDuration = activeDuration + tailSeconds;
  const totalFrames = Math.ceil(totalDuration * sampleRate);

  const offline = new OfflineAudioContext(2, totalFrames, sampleRate);

  const vocalSrc = offline.createBufferSource();
  vocalSrc.buffer = vocalBuffer;
  vocalSrc.detune.value = effects.pitchShiftCents;

  const dsp = createVocalDspChain(offline, effects, false);
  vocalSrc.connect(dsp.input);
  dsp.output.connect(offline.destination);
  vocalSrc.start(0, start, activeDuration);

  if (backingBuffer && !effects.backingMuted && effects.backingVolume > 0.005) {
    const bgSrc = offline.createBufferSource();
    bgSrc.buffer = backingBuffer;
    bgSrc.loop = backingBuffer.duration < totalDuration;
    const bgFilter = offline.createBiquadFilter();
    bgFilter.type = 'lowpass';
    bgFilter.frequency.value = 3800;
    const bgGain = offline.createGain();
    bgGain.gain.setValueAtTime(effects.backingVolume * 0.7, 0);
    bgGain.gain.setValueAtTime(effects.backingVolume * 0.7, Math.max(0, totalDuration - 1.8));
    bgGain.gain.linearRampToValueAtTime(0, totalDuration);

    bgSrc.connect(bgFilter);
    bgFilter.connect(bgGain);
    bgGain.connect(offline.destination);
    bgSrc.start(0);
    bgSrc.stop(totalDuration);
  }

  if (effects.ambientDroneEnabled && effects.ambientDroneVolume > 0.005) {
    startAmbientSanctuaryDrone(
      offline,
      offline.destination,
      effects.ambientDroneVolume * 0.55,
      0,
      totalDuration
    );
  }

  return offline.startRendering();
}

export async function exportAudioFile(
  rendered: AudioBuffer,
  format: 'wav16' | 'wav24' | 'm4a'
): Promise<{ blob: Blob; ext: string; actualLabel: string }> {
  if (format === 'wav16') {
    return {
      blob: encodeWavFromAudioBuffer(rendered, 16),
      ext: 'wav',
      actualLabel: 'WAV 48 kHz · 16-bit Lossless',
    };
  }
  if (format === 'wav24') {
    return {
      blob: encodeWavFromAudioBuffer(rendered, 24),
      ext: 'wav',
      actualLabel: 'WAV 48 kHz · 24-bit Studio Master',
    };
  }

  const preferredTypes = [
    { mime: 'audio/mp4', ext: 'm4a', label: 'M4A (AAC)' },
    { mime: 'audio/webm;codecs=opus', ext: 'webm', label: 'WebM (Opus)' },
    { mime: 'audio/webm', ext: 'webm', label: 'WebM Audio' },
  ];
  const chosen = preferredTypes.find(
    (t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t.mime)
  );

  if (!chosen) {
    return {
      blob: encodeWavFromAudioBuffer(rendered, 16),
      ext: 'wav',
      actualLabel: 'WAV 48 kHz (fallback)',
    };
  }

  const audioCtx = new AudioContext({ sampleRate: rendered.sampleRate });
  const dest = audioCtx.createMediaStreamDestination();
  const src = audioCtx.createBufferSource();
  src.buffer = rendered;
  src.connect(dest);

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(dest.stream, { mimeType: chosen.mime });
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: chosen.mime }));
    recorder.onerror = () => reject(new Error('Compressed encoding failed in this browser.'));
  });

  recorder.start();
  src.start();

  await new Promise<void>((resolve) => {
    src.onended = () => {
      setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop();
        resolve();
      }, 120);
    };
  });

  const blob = await done;
  await audioCtx.close();

  return {
    blob,
    ext: chosen.ext,
    actualLabel: chosen.label,
  };
}
