import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-1.5 rounded-xl bg-[#162033] hover:bg-[#1E2B44] border border-[#D4AF37]/30 text-[#E5C45E] transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-3 py-1.5 text-xs font-medium' : 'px-4 py-2.5 min-h-[42px] text-xs font-semibold'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center gap-1.5 rounded-xl bg-[#162033] hover:bg-[#1E2B44] border border-[#94A3B8]/20 text-[#CBD5E1] hover:text-[#E5C45E] transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-3 py-1.5 text-xs font-medium' : 'px-4 py-2.5 min-h-[42px] text-xs font-medium'
        }`}
      >
        <Smartphone className="w-3.5 h-3.5 text-[#E5C45E]" />
        <span>{isIOS ? 'Install on iOS' : 'Get Android App'}</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#080D18]/80 backdrop-blur-sm p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#0F1726] border border-[#D4AF37]/20 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="install-guide-title" className="font-display text-2xl font-semibold text-[#F3F4F6]">
                  {isIOS ? 'Install on iPhone / iPad' : 'Install or Create APK'}
                </h2>
                <p className="text-xs text-[#9CA8BC] mt-0.5">
                  Qari Studio is ready as an installable app & Android APK
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="w-9 h-9 rounded-xl bg-[#162033] flex items-center justify-center text-[#9CA8BC] hover:text-[#F3F4F6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="text-xs text-[#CBD5E1] leading-relaxed space-y-2 bg-[#080D18] rounded-2xl p-4 border border-[#94A3B8]/12">
                <p>1. Tap the <strong>Share</strong> icon in Safari toolbar.</p>
                <p>2. Scroll down and tap <strong>Add to Home Screen</strong>.</p>
                <p>3. Tap <strong>Add</strong> — Qari Studio opens full screen like a native app.</p>
              </div>
            ) : (
              <div className="text-xs text-[#CBD5E1] leading-relaxed space-y-3 bg-[#080D18] rounded-2xl p-4 border border-[#94A3B8]/12">
                <div>
                  <p className="font-semibold text-[#E5C45E] mb-1">Instant Phone Install</p>
                  <p>Open Chrome menu (⋮) → tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
                </div>
                <div className="pt-2 border-t border-[#94A3B8]/12">
                  <p className="font-semibold text-[#3BC0BD] mb-1">Easy Android APK File</p>
                  <p>
                    1. Publish/deploy this app URL.<br />
                    2. Visit <strong>pwabuilder.com</strong>, paste your app URL, and click <strong>Package for Stores → Android</strong> to download a ready-made signed <strong>.apk / .aab</strong> file.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 min-h-[42px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C45E] text-[#080D18] text-xs font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
