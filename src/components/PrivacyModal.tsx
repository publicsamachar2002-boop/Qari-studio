import { useState } from 'react';
import { ShieldCheck, Trash2, X, Lock, Mic, Cookie } from 'lucide-react';
import { AdConsentChoice } from './AdSlot';

interface PrivacyModalProps {
  open: boolean;
  consent: AdConsentChoice;
  recordingCount: number;
  onChangeConsent: (choice: AdConsentChoice) => void;
  onClearAllData: () => Promise<void>;
  onClose: () => void;
}

export function PrivacyModal({
  open,
  consent,
  recordingCount,
  onChangeConsent,
  onClearAllData,
  onClose,
}: PrivacyModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  if (!open) return null;

  const handleConfirmClear = async () => {
    setClearing(true);
    try {
      await onClearAllData();
      setConfirmClear(false);
      onClose();
    } finally {
      setClearing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#080D18]/80 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#0F1726] border border-[#D4AF37]/20 shadow-2xl overflow-hidden">
        <div className="px-6 pt-5 pb-4 border-b border-[#94A3B8]/12 flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#3BC0BD] shrink-0" />
            <div>
              <h2 id="privacy-modal-title" className="font-display text-2xl font-semibold text-[#F3F4F6]">
                Privacy & Ad Settings
              </h2>
              <p className="text-xs text-[#9CA8BC]">Your voice and data stay under your control</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close privacy dialog"
            className="w-9 h-9 rounded-xl bg-[#162033] flex items-center justify-center text-[#9CA8BC] hover:text-[#F3F4F6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto text-sm">
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <Mic className="w-4 h-4 text-[#E5C45E] shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-[#F3F4F6] text-xs">Local-First Audio Privacy</p>
                <p className="text-xs text-[#9CA8BC] mt-0.5 leading-relaxed">
                  All Quran Tilawat, Naat, and Gojol recordings are stored exclusively inside your browser on this device. No audio is uploaded or shared publicly.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Lock className="w-4 h-4 text-[#3BC0BD] shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-[#F3F4F6] text-xs">AI Voice Sweetening Protection</p>
                <p className="text-xs text-[#9CA8BC] mt-0.5 leading-relaxed">
                  When you tap AI Sweeten, a short snippet is processed temporarily with storage disabled (<span className="font-mono-num">store: false</span>) solely to recommend Echo, Reverb, and EQ settings.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Cookie className="w-4 h-4 text-[#E5C45E] shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-[#F3F4F6] text-xs">Google AdSense & Cookies</p>
                <p className="text-xs text-[#9CA8BC] mt-0.5 leading-relaxed">
                  Dedicated ad spaces help keep Qari Studio free for everyone. Choose how advertisements may appear below:
                </p>
              </div>
            </div>
          </div>

          {/* Ad Consent Controls */}
          <div className="space-y-2 pt-2 border-t border-[#94A3B8]/12">
            {(
              [
                {
                  id: 'personalized',
                  label: 'Allow Personalized Ads',
                  desc: 'Supports the app with relevant Google AdSense units.',
                },
                {
                  id: 'non_personalized',
                  label: 'Non-Personalized Ads Only',
                  desc: 'Shows ads without personal browsing profile targeting.',
                },
                {
                  id: 'disabled',
                  label: 'Hide Ad Spaces',
                  desc: 'Turns off optional ad placements on this device.',
                },
              ] as { id: AdConsentChoice; label: string; desc: string }[]
            ).map((opt) => {
              const active = consent === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeConsent(opt.id)}
                  className={`w-full p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#162033] border-[#3BC0BD] text-[#F3F4F6]'
                      : 'bg-[#080D18]/70 border-[#94A3B8]/12 text-[#CBD5E1] hover:border-[#94A3B8]/30'
                  }`}
                >
                  <p className="text-xs font-semibold">{opt.label}</p>
                  <p className="text-[11px] text-[#6B7890] mt-0.5">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          {/* Data Deletion Control */}
          <div className="pt-3 border-t border-[#94A3B8]/12">
            {!confirmClear ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#F3F4F6]">Delete All Local Data</p>
                  <p className="text-[11px] text-[#6B7890]">
                    Removes {recordingCount} {recordingCount === 1 ? 'recording' : 'recordings'} and local accounts from this browser.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-medium cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Data</span>
                </button>
              </div>
            ) : (
              <div className="rounded-xl bg-rose-500/10 border border-rose-400/25 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-rose-200">
                  Permanently erase all recordings & profile on this device?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={clearing}
                    onClick={handleConfirmClear}
                    className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold cursor-pointer"
                  >
                    {clearing ? 'Erasing...' : 'Erase All'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-3 py-1.5 rounded-lg bg-[#162033] text-[#CBD5E1] text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-[#94A3B8]/12 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 min-h-[40px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C45E] text-[#080D18] text-xs font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
