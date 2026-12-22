import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_EFFECTS,
  RecordingRecord,
  StudioView,
  VocalStyleId,
  getStylePreset,
} from './types/studio';
import {
  clearAllRecordings,
  deleteRecording,
  getRecordingAudio,
  listRecordings,
  saveRecording,
} from './lib/storage';
import { encodeWavFromAudioBuffer, extractPeaks } from './lib/wavEncoder';
import { createVocalDspChain, LiveDspChain } from './lib/dspEngine';
import { clearAllLocalAuth, getCurrentUser, LocalUserProfile } from './lib/localAuth';
import { TopBar } from './components/TopBar';
import { BottomNav } from './components/BottomNav';
import { HomeView } from './components/HomeView';
import { RecorderView } from './components/RecorderView';
import { EditorView } from './components/EditorView';
import { EditorSandbox } from './components/EditorSandbox';
import { Footer } from './components/Footer';
import { AuthModal } from './components/AuthModal';
import { PrivacyModal } from './components/PrivacyModal';
import { ShareModal } from './components/ShareModal';
import { AdConsentChoice } from './components/AdSlot';

const AD_CONSENT_KEY = 'qari_studio_ad_consent_v1';

function readAdConsent(): AdConsentChoice {
  try {
    const val = localStorage.getItem(AD_CONSENT_KEY);
    if (val === 'personalized' || val === 'non_personalized' || val === 'disabled') {
      return val;
    }
    return 'unset';
  } catch {
    return 'unset';
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<StudioView>('home');
  const [recordings, setRecordings] = useState<RecordingRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedStyleId, setSelectedStyleId] = useState<VocalStyleId>('indian_naat');
  const [autoMagicNext, setAutoMagicNext] = useState(false);
  const [importing, setImporting] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);

  // Account & Privacy state
  const [user, setUser] = useState<LocalUserProfile | null>(() => getCurrentUser());
  const [authOpen, setAuthOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [adConsent, setAdConsent] = useState<AdConsentChoice>(() => readAdConsent());

  const previewCtxRef = useRef<AudioContext | null>(null);
  const previewSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const previewDspRef = useRef<LiveDspChain | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const stopPreview = useCallback(() => {
    if (previewSrcRef.current) {
      try {
        previewSrcRef.current.onended = null;
        previewSrcRef.current.stop();
        previewSrcRef.current.disconnect();
      } catch {
        // ignore
      }
      previewSrcRef.current = null;
    }
    if (previewDspRef.current) {
      previewDspRef.current.dispose();
      previewDspRef.current = null;
    }
    if (previewCtxRef.current) {
      previewCtxRef.current.close().catch(() => {});
      previewCtxRef.current = null;
    }
    setPlayingId(null);
  }, []);

  useEffect(() => {
    listRecordings()
      .then((list) => {
        setRecordings(list);
        if (list.length > 0 && !selectedId) {
          setSelectedId(list[0].id);
        }
      })
      .catch((err) => console.error('Failed to load offline library:', err));

    return () => {
      stopPreview();
    };
  }, []);

  const handleChangeAdConsent = (choice: AdConsentChoice) => {
    setAdConsent(choice);
    try {
      localStorage.setItem(AD_CONSENT_KEY, choice);
    } catch {
      // ignore
    }
  };

  const handleClearAllData = async () => {
    stopPreview();
    await clearAllRecordings();
    clearAllLocalAuth();
    setUser(null);
    setRecordings([]);
    setSelectedId(null);
    setActiveView('home');
  };

  const handleTogglePreview = async (rec: RecordingRecord) => {
    if (playingId === rec.id) {
      stopPreview();
      return;
    }
    stopPreview();
    try {
      const blob = await getRecordingAudio(rec.id);
      if (!blob) return;
      const ctx = new AudioContext();
      previewCtxRef.current = ctx;
      const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      src.detune.value = rec.enhanced ? rec.effects.pitchShiftCents : 0;

      const fx = {
        ...DEFAULT_EFFECTS,
        ...rec.effects,
        echoStereo: rec.effects.echoStereo ?? true,
        shimmerAmount: rec.effects.shimmerAmount ?? 0.3,
      };
      const dsp = createVocalDspChain(ctx, fx, !rec.enhanced);
      src.connect(dsp.input);
      dsp.output.connect(ctx.destination);

      previewSrcRef.current = src;
      previewDspRef.current = dsp;
      setPlayingId(rec.id);

      const start = Math.max(0, rec.trimStart || 0);
      const end = rec.trimEnd > start ? Math.min(decoded.duration, rec.trimEnd) : decoded.duration;
      src.onended = () => {
        if (previewSrcRef.current === src) {
          window.setTimeout(() => {
            if (previewSrcRef.current === src) stopPreview();
          }, 1200);
        }
      };
      src.start(0, start, Math.max(0.1, end - start));
    } catch (err) {
      console.error('Preview playback failed:', err);
      stopPreview();
    }
  };

  const handleSaveRecording = async (record: RecordingRecord, wavBlob: Blob) => {
    await saveRecording(record, wavBlob, wavBlob);
    setRecordings((prev) => [record, ...prev]);
    setSelectedId(record.id);
    setAutoMagicNext(false);
    setActiveView('editor');
  };

  const handleImportAudio = async (file: File, styleId?: VocalStyleId) => {
    setImporting(true);
    stopPreview();
    try {
      const ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
      const wavBlob = encodeWavFromAudioBuffer(decoded, 16);
      const peaks = extractPeaks(decoded, 160);
      await ctx.close();

      const chosenStyle = getStylePreset(styleId ?? selectedStyleId);
      const cleanTitle =
        file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported Naat / Tilawat';

      const record: RecordingRecord = {
        id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: cleanTitle,
        surahNote: chosenStyle.shortLabel,
        createdAt: Date.now(),
        duration: decoded.duration,
        sampleRate: decoded.sampleRate,
        channels: decoded.numberOfChannels,
        sizeBytes: wavBlob.size,
        mimeType: 'audio/wav',
        enhanced: chosenStyle.id !== 'dry',
        effects: {
          ...chosenStyle.effects,
          backingVolume: 0.26,
          backingMuted: false,
          ambientDroneEnabled: false,
          ambientDroneVolume: 0.12,
        },
        trimStart: 0,
        trimEnd: decoded.duration,
        peaks,
      };

      await saveRecording(record, wavBlob, wavBlob);
      setRecordings((prev) => [record, ...prev]);
      setSelectedId(record.id);
      setAutoMagicNext(false);
      setActiveView('editor');
    } catch (err) {
      console.error('Failed to import audio file:', err);
    } finally {
      setImporting(false);
    }
  };

  const handleOpenEditor = (rec: RecordingRecord, applyMagic = false) => {
    stopPreview();
    setSelectedId(rec.id);
    setAutoMagicNext(applyMagic);
    setActiveView('editor');
  };

  const handleDelete = async (id: string) => {
    if (playingId === id) stopPreview();
    await deleteRecording(id);
    setRecordings((prev) => {
      const next = prev.filter((r) => r.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id ?? null);
        if (activeView === 'editor') setActiveView('home');
      }
      return next;
    });
  };

  const handleRecordUpdated = useCallback((updated: RecordingRecord) => {
    setRecordings((prev) =>
      prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
    );
  }, []);

  const handleNavigate = (view: StudioView) => {
    if (view !== 'home') stopPreview();
    setActiveView(view);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  };

  const handleStartRecord = (styleId?: VocalStyleId) => {
    if (styleId) setSelectedStyleId(styleId);
    handleNavigate('recorder');
  };

  const activeRecording =
    recordings.find((r) => r.id === selectedId) ?? recordings[0] ?? null;

  return (
    <div className="h-dvh w-full overflow-hidden bg-[#080D18] text-[#F3F4F6] flex flex-col">
      <TopBar
        activeView={activeView}
        hasActiveRecording={Boolean(activeRecording)}
        user={user}
        onNavigate={handleNavigate}
        onStartRecord={() => handleStartRecord()}
        onOpenAuth={() => setAuthOpen(true)}
      />

      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain"
      >
        <div className="min-h-full flex flex-col">
          <main className="flex-1">
            {activeView === 'home' && (
              <HomeView
                recordings={recordings}
                playingId={playingId}
                selectedStyleId={selectedStyleId}
                adConsent={adConsent}
                onOpenPrivacy={() => setPrivacyOpen(true)}
                onOpenShare={() => setShareOpen(true)}
                onSelectStyle={setSelectedStyleId}
                onTogglePreview={handleTogglePreview}
                onOpenEditor={handleOpenEditor}
                onDelete={handleDelete}
                onStartRecord={handleStartRecord}
                onImportAudio={handleImportAudio}
                importing={importing}
              />
            )}

            {activeView === 'recorder' && (
              <RecorderView
                selectedStyleId={selectedStyleId}
                adConsent={adConsent}
                onOpenPrivacy={() => setPrivacyOpen(true)}
                onSelectStyle={setSelectedStyleId}
                onSaveRecording={handleSaveRecording}
                onImportAudio={handleImportAudio}
                importing={importing}
              />
            )}

            {activeView === 'editor' && activeRecording && (
              <EditorView
                recording={activeRecording}
                adConsent={adConsent}
                onOpenPrivacy={() => setPrivacyOpen(true)}
                autoApplyStudioMagic={autoMagicNext}
                onAutoApplied={() => setAutoMagicNext(false)}
                onBack={() => handleNavigate('home')}
                onRecordUpdated={handleRecordUpdated}
              />
            )}

            {activeView === 'editor' && !activeRecording && (
              <EditorSandbox
                selectedStyleId={selectedStyleId}
                adConsent={adConsent}
                importing={importing}
                onSelectStyle={setSelectedStyleId}
                onStartRecord={handleStartRecord}
                onImportAudio={handleImportAudio}
                onOpenPrivacy={() => setPrivacyOpen(true)}
              />
            )}
          </main>

          <Footer
            onOpenPrivacy={() => setPrivacyOpen(true)}
            onOpenAuth={() => setAuthOpen(true)}
            onOpenShare={() => setShareOpen(true)}
          />
        </div>
      </div>

      <BottomNav
        activeView={activeView}
        hasActiveRecording={Boolean(activeRecording)}
        user={user}
        onNavigate={handleNavigate}
        onOpenAuth={() => setAuthOpen(true)}
      />

      <AuthModal
        open={authOpen}
        user={user}
        onAuthChange={setUser}
        onOpenPrivacy={() => setPrivacyOpen(true)}
        onClose={() => setAuthOpen(false)}
      />

      <PrivacyModal
        open={privacyOpen}
        consent={adConsent}
        recordingCount={recordings.length}
        onChangeConsent={handleChangeAdConsent}
        onClearAllData={handleClearAllData}
        onClose={() => setPrivacyOpen(false)}
      />

      <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} />
    </div>
  );
}
