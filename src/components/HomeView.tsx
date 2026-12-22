import React, { useMemo, useRef, useState } from 'react';
import {
  Mic,
  Play,
  Pause,
  SlidersHorizontal,
  Trash2,
  Upload,
  Wand2,
  Search,
  Volume2,
  Download,
  Loader2,
  Check,
  Share2,
} from 'lucide-react';
import {
  HERO_BACKDROP_PATH,
  MIC_IMAGE_PATH,
  RecordingRecord,
  VOCAL_STYLE_PRESETS,
  VocalStyleId,
  getStylePreset,
} from '../types/studio';
import { formatFileSize, formatRelativeDate, formatTime } from '../lib/formatters';
import { downloadSavedRecording } from '../lib/downloadHelper';
import { AdConsentChoice, AdSlot } from './AdSlot';

interface HomeViewProps {
  recordings: RecordingRecord[];
  playingId: string | null;
  selectedStyleId: VocalStyleId;
  adConsent: AdConsentChoice;
  onOpenPrivacy: () => void;
  onOpenShare: () => void;
  onSelectStyle: (styleId: VocalStyleId) => void;
  onTogglePreview: (rec: RecordingRecord) => void;
  onOpenEditor: (rec: RecordingRecord, applyStudioMagic?: boolean) => void;
  onDelete: (id: string) => void;
  onStartRecord: (styleId?: VocalStyleId) => void;
  onImportAudio: (file: File, styleId?: VocalStyleId) => void;
  importing: boolean;
}

type FilterMode = 'all' | 'enhanced' | 'raw';

export function HomeView({
  recordings,
  playingId,
  selectedStyleId,
  adConsent,
  onOpenPrivacy,
  onOpenShare,
  onSelectStyle,
  onTogglePreview,
  onOpenEditor,
  onDelete,
  onStartRecord,
  onImportAudio,
  importing,
}: HomeViewProps) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadMsg, setDownloadMsg] = useState<string | null>(null);
  const [heroImgError, setHeroImgError] = useState(false);
  const [micImgError, setMicImgError] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleQuickDownload = async (rec: RecordingRecord) => {
    setDownloadingId(rec.id);
    setDownloadMsg(null);
    try {
      const result = await downloadSavedRecording(rec, 'wav16');
      setDownloadMsg(`Downloaded ${result.filename} (${formatFileSize(result.sizeBytes)})`);
      window.setTimeout(() => setDownloadMsg(null), 4000);
    } catch (err) {
      setDownloadMsg(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingId(null);
    }
  };

  const filteredRecordings = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recordings.filter((rec) => {
      if (filter === 'enhanced' && !rec.enhanced) return false;
      if (filter === 'raw' && rec.enhanced) return false;
      if (!q) return true;
      return (
        rec.title.toLowerCase().includes(q) ||
        rec.surahNote.toLowerCase().includes(q)
      );
    });
  }, [recordings, filter, query]);

  const totalDuration = useMemo(
    () => recordings.reduce((acc, r) => acc + (r.duration || 0), 0),
    [recordings]
  );
  const enhancedCount = useMemo(
    () => recordings.filter((r) => r.enhanced).length,
    [recordings]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportAudio(file, selectedStyleId);
    }
    e.target.value = '';
  };

  const featuredStyles = VOCAL_STYLE_PRESETS.filter((p) => p.id !== 'dry' && p.id !== 'studio_magic');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-10 md:pb-12">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {recordings.length === 0 ? (
        /* Serene Empty State with Regional Naat & Tilawat Style Picker */
        <section className="space-y-8">
          <div className="relative overflow-hidden rounded-3xl border border-[#D4AF37]/20 bg-[#0F1726]">
            {!heroImgError ? (
              <img
                src={HERO_BACKDROP_PATH}
                alt="Serene modern mosque sanctuary interior with midnight navy stone arches and warm golden filigree light"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgError(true)}
                className="absolute inset-0 w-full h-full object-cover object-center opacity-70"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-[#0B1528] via-[#0F1726] to-[#0A1D24] sanctuary-grid" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#080D18] via-[#080D18]/72 to-[#080D18]/35" />

            <div className="relative px-6 py-10 sm:px-10 sm:py-14 lg:px-14 lg:py-18 max-w-2xl">
              <div className="mb-5 flex items-center gap-3.5">
                <img
                  src="/assets/aistudio/Qari_Studio_Logo_2x_edfad233.png"
                  alt="Qari Studio emblem"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-[#D4AF37]/35 shadow-lg shadow-black/40"
                />
                <p className="text-xs font-medium tracking-wider text-[#E5C45E]">
                  Quran Tilawat & Naat Voice Studio
                </p>
              </div>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-semibold text-[#F3F4F6] leading-[1.08] tracking-tight">
                Sweet echo, warm mosque reverb, and melodious voice
              </h1>
              <p className="mt-5 text-[15px] sm:text-base text-[#CBD5E1] leading-relaxed max-w-xl">
                Built for Indian, Pakistani, Bangladeshi, and Arabic Naat, Gojol, and Quran Tilawat. Every recording opens with stereo echo, shimmer sweetness, noise cleanup, and Haram-style reverb ready to hear instantly.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onStartRecord(selectedStyleId)}
                  className="inline-flex items-center gap-2.5 px-6 py-3 min-h-[48px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C45E] active:scale-[0.98] text-[#080D18] text-sm font-semibold transition-all cursor-pointer whitespace-nowrap"
                >
                  <Mic className="w-4 h-4" />
                  <span>Start Recording</span>
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-5 py-3 min-h-[48px] rounded-xl bg-[#0F1726]/85 hover:bg-[#162033] text-[#F3F4F6] border border-[#94A3B8]/25 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <Upload className="w-4 h-4" />
                  <span>{importing ? 'Importing...' : 'Import Audio'}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenShare}
                  className="inline-flex items-center gap-2 px-5 py-3 min-h-[48px] rounded-xl bg-[#0F1726]/85 hover:bg-[#162033] text-[#3BC0BD] border border-[#2CA6A4]/30 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share App</span>
                </button>
              </div>
            </div>
          </div>

          {/* Ready-to-Use Regional Vocal Styles */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#F3F4F6]">
                Choose Your Voice Style
              </h2>
              <p className="text-xs text-[#9CA8BC]">
                Tap a style to open the recorder with Echo, Reverb & Sweetness pre-loaded
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {featuredStyles.map((style) => {
                const active = selectedStyleId === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => {
                      onSelectStyle(style.id);
                      onStartRecord(style.id);
                    }}
                    className={`group rounded-2xl p-5 text-left border transition-all cursor-pointer ${
                      active
                        ? 'bg-[#162033] border-[#D4AF37]/60'
                        : 'bg-[#0F1726] border-[#94A3B8]/12 hover:border-[#D4AF37]/35'
                    }`}
                  >
                    <p className="text-[11px] font-medium text-[#3BC0BD]">{style.region}</p>
                    <h3 className="font-display text-2xl font-semibold text-[#F3F4F6] group-hover:text-[#E5C45E] transition-colors mt-0.5">
                      {style.label}
                    </h3>
                    <p className="mt-2 text-xs text-[#9CA8BC] leading-relaxed">
                      {style.description}
                    </p>
                    <p className="mt-3 text-[11px] font-mono-num text-[#CBD5E1]">
                      Echo {Math.round(style.effects.echoMix * 100)}% ({style.effects.echoDelayMs}ms) · Reverb{' '}
                      {style.effects.reverbDecay.toFixed(1)}s
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2">
            <AdSlot placement="home" consent={adConsent} onOpenPrivacy={onOpenPrivacy} />
          </div>
        </section>
      ) : (
        /* Active Library View */
        <section className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-8 flex flex-col justify-between bg-[#0F1726] rounded-2xl border border-[#94A3B8]/12 p-6 sm:p-8">
              <div>
                <p className="text-xs font-medium text-[#E5C45E] mb-2">Tilawat & Naat Library</p>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#F3F4F6] tracking-tight">
                  Your Recordings
                </h1>
                <p className="mt-2 text-sm text-[#9CA8BC] max-w-xl">
                  Tap any take to dial in Stereo Echo, Mosque Reverb, Shimmer Sweetness, 5-Band EQ, regional presets (Indian, Pakistani, Bangladeshi, Arabic), and Gemini AI sweetening.
                </p>
              </div>

              <div className="mt-6 pt-5 border-t border-[#94A3B8]/12 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#9CA8BC]">
                  <span>
                    <strong className="font-mono-num text-sm font-semibold text-[#F3F4F6] mr-1.5">
                      {recordings.length}
                    </strong>
                    {recordings.length === 1 ? 'recording' : 'recordings'}
                  </span>
                  <span aria-hidden="true" className="text-[#6B7890]">·</span>
                  <span>
                    <strong className="font-mono-num text-sm font-semibold text-[#F3F4F6] mr-1.5">
                      {enhancedCount}
                    </strong>
                    enhanced
                  </span>
                  <span aria-hidden="true" className="text-[#6B7890]">·</span>
                  <span>
                    <strong className="font-mono-num text-sm font-semibold text-[#F3F4F6] mr-1.5">
                      {formatTime(totalDuration)}
                    </strong>
                    total audio
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onOpenShare}
                    className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#162033] hover:bg-[#1E2B44] border border-[#2CA6A4]/25 text-[#3BC0BD] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share</span>
                  </button>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl bg-[#162033] hover:bg-[#1E2B44] text-[#F3F4F6] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{importing ? 'Importing...' : 'Import Audio'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartRecord(selectedStyleId)}
                    className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C45E] text-[#080D18] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>New Take</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="hidden lg:block lg:col-span-4 relative overflow-hidden rounded-2xl border border-[#94A3B8]/12 bg-[#0F1726]">
              {!micImgError ? (
                <img
                  src={MIC_IMAGE_PATH}
                  alt="Condenser studio microphone with warm brass acoustic diffusers"
                  referrerPolicy="no-referrer"
                  onError={() => setMicImgError(true)}
                  className="w-full h-full object-cover object-center opacity-85"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#0F1726] to-[#0A1A22] flex items-center justify-center">
                  <Mic className="w-12 h-12 text-[#D4AF37]/40" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#080D18]/90 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-5 right-5">
                <p className="font-display text-xl text-[#F3F4F6]">Stereo Echo & Haram Reverb</p>
                <p className="text-xs text-[#CBD5E1] mt-0.5">
                  Indian · Pakistani · Bangladeshi · Arabic
                </p>
              </div>
            </div>
          </div>

          {/* Search & Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="inline-flex items-center p-1 rounded-xl bg-[#0F1726] border border-[#94A3B8]/12 self-start">
              {(['all', 'enhanced', 'raw'] as FilterMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFilter(mode)}
                  className={`px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                    filter === mode
                      ? 'bg-[#162033] text-[#E5C45E]'
                      : 'text-[#9CA8BC] hover:text-[#F3F4F6]'
                  }`}
                >
                  {mode === 'all' ? 'All Takes' : mode}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#6B7890] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, naat, or surah..."
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#0F1726] border border-[#94A3B8]/15 text-sm text-[#F3F4F6] placeholder:text-[#6B7890] focus:outline-none focus:border-[#D4AF37]/60 transition-colors"
              />
            </div>
          </div>

          {downloadMsg && (
            <div className="flex items-center gap-2 rounded-xl bg-[#2CA6A4]/15 border border-[#2CA6A4]/30 px-4 py-2.5 text-xs text-[#A7F3D0]">
              <Check className="w-3.5 h-3.5 shrink-0 text-[#3BC0BD]" />
              <span>{downloadMsg}</span>
            </div>
          )}

          {/* List */}
          {filteredRecordings.length === 0 ? (
            <div className="rounded-2xl bg-[#0F1726] border border-[#94A3B8]/12 py-12 px-6 text-center">
              <p className="text-sm text-[#9CA8BC]">No recordings match this filter.</p>
              <button
                type="button"
                onClick={() => {
                  setFilter('all');
                  setQuery('');
                }}
                className="mt-3 text-xs font-medium text-[#E5C45E] hover:underline cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#94A3B8]/12 border-t border-b border-[#94A3B8]/12">
              {filteredRecordings.map((rec) => {
                const isPlaying = playingId === rec.id;
                const isDeleting = confirmDeleteId === rec.id;
                const styleLabel = getStylePreset(rec.effects.styleId ?? 'indian_naat').shortLabel;
                const echoActive = rec.effects.echoEnabled && rec.effects.echoMix > 0.02;

                return (
                  <article
                    key={rec.id}
                    className="py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center gap-4 hover:bg-[#0F1726]/55 px-2 sm:px-3 -mx-2 sm:-mx-3 rounded-xl transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <button
                        type="button"
                        aria-label={isPlaying ? `Pause ${rec.title}` : `Play ${rec.title}`}
                        onClick={() => onTogglePreview(rec)}
                        className={`w-11 h-11 shrink-0 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                          isPlaying
                            ? 'bg-[#2CA6A4] text-[#080D18]'
                            : 'bg-[#162033] text-[#E5C45E] hover:bg-[#D4AF37] hover:text-[#080D18]'
                        }`}
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4 fill-current" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenEditor(rec)}
                            className="font-medium text-[15px] text-[#F3F4F6] hover:text-[#E5C45E] truncate transition-colors cursor-pointer text-left"
                          >
                            {rec.title}
                          </button>
                          {isPlaying && (
                            <Volume2 className="w-3.5 h-3.5 text-[#3BC0BD] shrink-0" />
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9CA8BC]">
                          {rec.surahNote && (
                            <>
                              <span className="text-[#CBD5E1]">{rec.surahNote}</span>
                              <span aria-hidden="true" className="text-[#6B7890]">·</span>
                            </>
                          )}
                          <span className="font-mono-num">{formatTime(rec.duration)}</span>
                          <span aria-hidden="true" className="text-[#6B7890]">·</span>
                          <span>{formatFileSize(rec.sizeBytes)}</span>
                          <span aria-hidden="true" className="text-[#6B7890]">·</span>
                          <span className={rec.enhanced ? 'text-[#3BC0BD]' : 'text-[#9CA8BC]'}>
                            {rec.enhanced
                              ? `${styleLabel}${echoActive ? ` · Echo ${Math.round(rec.effects.echoMix * 100)}%` : ''}`
                              : 'Raw take'}
                          </span>
                          <span aria-hidden="true" className="hidden md:inline text-[#6B7890]">·</span>
                          <span className="hidden md:inline text-[#6B7890]">
                            {formatRelativeDate(rec.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      aria-hidden="true"
                      className="hidden xl:flex items-center gap-[2px] h-8 w-36 shrink-0"
                    >
                      {(rec.peaks.length > 0 ? rec.peaks : Array(32).fill(0.2))
                        .filter((_, idx) => idx % Math.max(1, Math.floor(rec.peaks.length / 32)) === 0)
                        .slice(0, 32)
                        .map((peak, i) => (
                          <div
                            key={i}
                            className={`flex-1 rounded-full ${
                              rec.enhanced ? 'bg-[#3BC0BD]/55' : 'bg-[#D4AF37]/40'
                            }`}
                            style={{ height: `${Math.max(12, Math.round(peak * 100))}%` }}
                          />
                        ))}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 justify-end">
                      {!isDeleting ? (
                        <>
                          <button
                            type="button"
                            disabled={downloadingId === rec.id}
                            onClick={() => handleQuickDownload(rec)}
                            aria-label={`Download ${rec.title}`}
                            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-[#2CA6A4]/15 hover:bg-[#2CA6A4] text-[#3BC0BD] hover:text-[#080D18] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                          >
                            {downloadingId === rec.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                            <span className="hidden sm:inline">
                              {downloadingId === rec.id ? 'Saving...' : 'Download'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenEditor(rec, true)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37] text-[#E5C45E] hover:text-[#080D18] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Wand2 className="w-3.5 h-3.5" />
                            <span>Sweeten</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenEditor(rec, false)}
                            aria-label={`Edit ${rec.title}`}
                            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl bg-[#162033] hover:bg-[#1E2B44] text-[#F3F4F6] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span className="hidden md:inline">FX</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${rec.title}`}
                            onClick={() => setConfirmDeleteId(rec.id)}
                            className="w-10 h-10 rounded-xl flex items-center justify-center text-[#9CA8BC] hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-rose-300">Delete?</span>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDelete(rec.id);
                            }}
                            className="px-3 py-1.5 min-h-[36px] rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-3 py-1.5 min-h-[36px] rounded-lg bg-[#162033] text-[#CBD5E1] text-xs font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <div className="pt-4">
            <AdSlot placement="home" consent={adConsent} onOpenPrivacy={onOpenPrivacy} />
          </div>
        </section>
      )}
    </div>
  );
}
