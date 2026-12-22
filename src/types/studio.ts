export type StudioView = 'home' | 'recorder' | 'editor';

export type MosquePresetId = 'dry' | 'prayer_hall' | 'courtyard' | 'grand_dome';

export type VocalStyleId =
  | 'indian_naat'
  | 'pakistani_naat'
  | 'bangladeshi_gojol'
  | 'arabic_tilawat'
  | 'heavy_echo'
  | 'studio_magic'
  | 'dry';

export interface EqBands {
  hz80: number;
  hz250: number;
  hz1000: number;
  hz3500: number;
  hz10000: number;
}

export interface AudioEffectsState {
  studioMagic: boolean;
  styleId: VocalStyleId;
  deNoiseAmount: number; // 0..1
  deReverbAmount: number; // 0..1
  warmthGain: number; // 0..1
  shimmerAmount: number; // 0..1 (gentle vocal doubler / sweetness)
  mosquePreset: MosquePresetId;
  reverbRoomSize: number; // 0.2..1
  reverbDecay: number; // 0.6..5.5 seconds
  reverbMix: number; // 0..0.75
  echoEnabled: boolean;
  echoDelayMs: number; // 100..750
  echoFeedback: number; // 0..0.72
  echoMix: number; // 0..0.65
  echoStereo: boolean; // lush ping-pong stereo echo
  pitchShiftCents: number; // -100..100
  eq: EqBands;
  vocalVolume: number; // 0..1.6
  backingVolume: number; // 0..1
  backingMuted: boolean;
  ambientDroneEnabled: boolean;
  ambientDroneVolume: number; // 0..0.4
}

export interface AiEnhancementReport {
  title: string;
  sweeteningSummary: string;
  acousticDiagnosis: string;
  vocalFeedback: string;
  tarteelNotes: string;
  appliedAt: number;
  recommendedPreset: Partial<AudioEffectsState>;
}

export interface BackingTrackMeta {
  name: string;
  duration: number;
  mimeType: string;
}

export interface RecordingRecord {
  id: string;
  title: string;
  surahNote: string;
  createdAt: number;
  duration: number;
  sampleRate: number;
  channels: number;
  sizeBytes: number;
  mimeType: string;
  enhanced: boolean;
  effects: AudioEffectsState;
  trimStart: number;
  trimEnd: number;
  aiReport?: AiEnhancementReport;
  backingTrack?: BackingTrackMeta;
  peaks: number[];
}

export interface MosquePresetDefinition {
  id: MosquePresetId;
  label: string;
  description: string;
  roomSize: number;
  decay: number;
  mix: number;
  preDelayMs: number;
  dampingHz: number;
}

export interface VocalStylePreset {
  id: VocalStyleId;
  label: string;
  shortLabel: string;
  region: string;
  description: string;
  effects: Omit<
    AudioEffectsState,
    'backingVolume' | 'backingMuted' | 'ambientDroneEnabled' | 'ambientDroneVolume'
  >;
}

export const MOSQUE_PRESETS: MosquePresetDefinition[] = [
  {
    id: 'dry',
    label: 'Dry Studio',
    description: 'Clean intimate voice with zero room reflection.',
    roomSize: 0.25,
    decay: 0.6,
    mix: 0,
    preDelayMs: 5,
    dampingHz: 6000,
  },
  {
    id: 'prayer_hall',
    label: 'Warm Hall',
    description: 'Sweet intimate prayer hall or studio room ambience.',
    roomSize: 0.62,
    decay: 2.0,
    mix: 0.28,
    preDelayMs: 20,
    dampingHz: 4400,
  },
  {
    id: 'courtyard',
    label: 'Mehfil / Courtyard',
    description: 'Expansive live marble shimmer for Naat & Hamd.',
    roomSize: 0.82,
    decay: 3.1,
    mix: 0.35,
    preDelayMs: 34,
    dampingHz: 3600,
  },
  {
    id: 'grand_dome',
    label: 'Haram Grand Dome',
    description: 'Majestic soaring stone dome reverb for Tilawat.',
    roomSize: 0.96,
    decay: 4.6,
    mix: 0.44,
    preDelayMs: 48,
    dampingHz: 3100,
  },
];

export const VOCAL_STYLE_PRESETS: VocalStylePreset[] = [
  {
    id: 'indian_naat',
    label: 'Indian Naat (Sweet)',
    shortLabel: 'Indian Naat',
    region: 'India · Studio Sweet',
    description: 'Velvety sweetness with rhythmic stereo echo, silky highs, and warm hall reverb.',
    effects: {
      studioMagic: true,
      styleId: 'indian_naat',
      deNoiseAmount: 0.68,
      deReverbAmount: 0.55,
      warmthGain: 0.72,
      shimmerAmount: 0.36,
      mosquePreset: 'prayer_hall',
      reverbRoomSize: 0.68,
      reverbDecay: 2.3,
      reverbMix: 0.3,
      echoEnabled: true,
      echoDelayMs: 280,
      echoFeedback: 0.42,
      echoMix: 0.36,
      echoStereo: true,
      pitchShiftCents: 0,
      eq: { hz80: -2.5, hz250: 2.8, hz1000: -0.8, hz3500: 3.0, hz10000: 3.4 },
      vocalVolume: 1.12,
    },
  },
  {
    id: 'pakistani_naat',
    label: 'Pakistani Mehfil Naat',
    shortLabel: 'Pakistani Naat',
    region: 'Pakistan · Live Mehfil',
    description: 'Iconic soaring live Mehfil echo, rich chest warmth, and bright expressive clarity.',
    effects: {
      studioMagic: true,
      styleId: 'pakistani_naat',
      deNoiseAmount: 0.65,
      deReverbAmount: 0.58,
      warmthGain: 0.78,
      shimmerAmount: 0.4,
      mosquePreset: 'courtyard',
      reverbRoomSize: 0.84,
      reverbDecay: 3.2,
      reverbMix: 0.34,
      echoEnabled: true,
      echoDelayMs: 340,
      echoFeedback: 0.52,
      echoMix: 0.44,
      echoStereo: true,
      pitchShiftCents: 0,
      eq: { hz80: -2.0, hz250: 3.2, hz1000: -1.0, hz3500: 3.4, hz10000: 3.2 },
      vocalVolume: 1.14,
    },
  },
  {
    id: 'bangladeshi_gojol',
    label: 'Bangladeshi Gojol & Tilawat',
    shortLabel: 'Bangladeshi',
    region: 'Bangladesh · Emotive',
    description: 'Tender, soulful voice balance with soothing rounded echo and warm sanctuary reverb.',
    effects: {
      studioMagic: true,
      styleId: 'bangladeshi_gojol',
      deNoiseAmount: 0.72,
      deReverbAmount: 0.52,
      warmthGain: 0.74,
      shimmerAmount: 0.3,
      mosquePreset: 'prayer_hall',
      reverbRoomSize: 0.72,
      reverbDecay: 2.6,
      reverbMix: 0.32,
      echoEnabled: true,
      echoDelayMs: 300,
      echoFeedback: 0.44,
      echoMix: 0.34,
      echoStereo: true,
      pitchShiftCents: 0,
      eq: { hz80: -2.8, hz250: 2.6, hz1000: 0.4, hz3500: 2.2, hz10000: 2.6 },
      vocalVolume: 1.1,
    },
  },
  {
    id: 'arabic_tilawat',
    label: 'Arabic Tilawat (Haram)',
    shortLabel: 'Arabic Tilawat',
    region: 'Arabian · Grand Mosque',
    description: 'Majestic Haram dome reverb with deep vocal resonance, gentle echo, and crisp Tajweed.',
    effects: {
      studioMagic: true,
      styleId: 'arabic_tilawat',
      deNoiseAmount: 0.74,
      deReverbAmount: 0.62,
      warmthGain: 0.76,
      shimmerAmount: 0.24,
      mosquePreset: 'grand_dome',
      reverbRoomSize: 0.96,
      reverbDecay: 4.5,
      reverbMix: 0.44,
      echoEnabled: true,
      echoDelayMs: 390,
      echoFeedback: 0.38,
      echoMix: 0.28,
      echoStereo: true,
      pitchShiftCents: 0,
      eq: { hz80: -2.0, hz250: 3.4, hz1000: -1.2, hz3500: 2.8, hz10000: 2.8 },
      vocalVolume: 1.14,
    },
  },
  {
    id: 'heavy_echo',
    label: 'Classic Heavy Echo',
    shortLabel: 'Heavy Echo',
    region: 'Deep Repeat',
    description: 'Rich, unmistakable repeating echo tails layered over warm dome ambience.',
    effects: {
      studioMagic: true,
      styleId: 'heavy_echo',
      deNoiseAmount: 0.65,
      deReverbAmount: 0.5,
      warmthGain: 0.68,
      shimmerAmount: 0.38,
      mosquePreset: 'courtyard',
      reverbRoomSize: 0.86,
      reverbDecay: 3.4,
      reverbMix: 0.36,
      echoEnabled: true,
      echoDelayMs: 330,
      echoFeedback: 0.6,
      echoMix: 0.52,
      echoStereo: true,
      pitchShiftCents: 0,
      eq: { hz80: -2.5, hz250: 2.6, hz1000: -1.0, hz3500: 3.0, hz10000: 3.2 },
      vocalVolume: 1.12,
    },
  },
  {
    id: 'studio_magic',
    label: 'Studio Clean',
    shortLabel: 'Studio Clean',
    region: 'Balanced Clarity',
    description: 'Clean noise-free voice with warm clarity, subtle sweet echo, and light hall space.',
    effects: {
      studioMagic: true,
      styleId: 'studio_magic',
      deNoiseAmount: 0.78,
      deReverbAmount: 0.68,
      warmthGain: 0.62,
      shimmerAmount: 0.2,
      mosquePreset: 'prayer_hall',
      reverbRoomSize: 0.58,
      reverbDecay: 1.8,
      reverbMix: 0.22,
      echoEnabled: true,
      echoDelayMs: 240,
      echoFeedback: 0.26,
      echoMix: 0.2,
      echoStereo: true,
      pitchShiftCents: 0,
      eq: { hz80: -3.5, hz250: 2.2, hz1000: -1.2, hz3500: 2.8, hz10000: 2.4 },
      vocalVolume: 1.1,
    },
  },
  {
    id: 'dry',
    label: 'Original Raw',
    shortLabel: 'Raw',
    region: 'No Effects',
    description: 'Unprocessed dry microphone recording.',
    effects: {
      studioMagic: false,
      styleId: 'dry',
      deNoiseAmount: 0,
      deReverbAmount: 0,
      warmthGain: 0,
      shimmerAmount: 0,
      mosquePreset: 'dry',
      reverbRoomSize: 0.5,
      reverbDecay: 1.2,
      reverbMix: 0,
      echoEnabled: false,
      echoDelayMs: 280,
      echoFeedback: 0.3,
      echoMix: 0,
      echoStereo: true,
      pitchShiftCents: 0,
      eq: { hz80: 0, hz250: 0, hz1000: 0, hz3500: 0, hz10000: 0 },
      vocalVolume: 1.0,
    },
  },
];

export function getStylePreset(id: VocalStyleId): VocalStylePreset {
  return VOCAL_STYLE_PRESETS.find((p) => p.id === id) ?? VOCAL_STYLE_PRESETS[0];
}

export const DEFAULT_EFFECTS: AudioEffectsState = {
  ...VOCAL_STYLE_PRESETS[0].effects, // Default to sweet Indian Naat with Echo + Reverb ON!
  backingVolume: 0.26,
  backingMuted: false,
  ambientDroneEnabled: false,
  ambientDroneVolume: 0.12,
};

export const DRY_EFFECTS: AudioEffectsState = {
  ...VOCAL_STYLE_PRESETS[6].effects,
  backingVolume: 0.26,
  backingMuted: false,
  ambientDroneEnabled: false,
  ambientDroneVolume: 0.12,
};

export const STUDIO_MAGIC_EFFECTS: AudioEffectsState = {
  ...VOCAL_STYLE_PRESETS[1].effects, // Pakistani Mehfil / rich sweet echo & reverb
  backingVolume: 0.26,
  backingMuted: false,
  ambientDroneEnabled: false,
  ambientDroneVolume: 0.12,
};

export const PASSAGE_SUGGESTIONS = [
  'Surah Al-Fatihah',
  'Surah Ar-Rahman',
  'Surah Yasin',
  'Naat Sharif',
  'Hamd-e-Bari Taala',
  'Bangla Gojol',
  'Arabic Nasheed',
  'Durood Sharif',
];

export const HERO_BACKDROP_PATH = '/src/assets/images/sanctuary_hero_backdrop_1797944208060.jpg';
export const MIC_IMAGE_PATH = '/src/assets/images/studio_mic_sanctuary_1797944209197.jpg';
