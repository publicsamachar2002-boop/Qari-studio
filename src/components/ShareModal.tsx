import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Send,
  Share2,
  X,
  Youtube,
} from 'lucide-react';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
}

const SHARE_TITLE = 'Qari Studio — Quran Tilawat & Naat Voice Studio';
const SHARE_MESSAGE =
  'Assalamu Alaikum! Try Qari Studio — record and beautify Quran Tilawat & Naat Sharif (Indian, Pakistani, Bangladeshi & Arabic styles) with studio Echo, Mosque Reverb, and AI vocal sweetening.';

function getAppShareUrl(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for restricted WebViews / iframes
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function ShareModal({ open, onClose }: ShareModalProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedYoutube, setCopiedYoutube] = useState(false);
  const [nativeError, setNativeError] = useState(false);

  const shareUrl = getAppShareUrl();
  const fullMessage = shareUrl ? `${SHARE_MESSAGE}\n\n${shareUrl}` : SHARE_MESSAGE;
  const youtubeCaption = `${SHARE_TITLE}\n\n${SHARE_MESSAGE}\n\nTry it here: ${shareUrl}\n\n#QariStudio #QuranTilawat #NaatSharif #IslamicApp`;

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(fullMessage)}`;
  const facebookHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
    shareUrl
  )}&quote=${encodeURIComponent(SHARE_MESSAGE)}`;
  const telegramHref = `https://t.me/share/url?url=${encodeURIComponent(
    shareUrl
  )}&text=${encodeURIComponent(SHARE_MESSAGE)}`;

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (!open) {
      setCopiedLink(false);
      setCopiedYoutube(false);
      setNativeError(false);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyLink = async () => {
    const ok = await copyTextSafe(shareUrl);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2400);
    }
  };

  const handleYoutubeCopy = async () => {
    const ok = await copyTextSafe(youtubeCaption);
    if (ok) {
      setCopiedYoutube(true);
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    setNativeError(false);
    try {
      await navigator.share({
        title: SHARE_TITLE,
        text: SHARE_MESSAGE,
        url: shareUrl,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setNativeError(true);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#080D18]/80 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#0F1726] border border-[#D4AF37]/20 p-6 space-y-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/Qari_Studio_Logo_2x_edfad233.png"
              alt="Qari Studio"
              className="w-11 h-11 rounded-xl object-cover border border-[#D4AF37]/30 shrink-0"
            />
            <div>
              <h2
                id="share-modal-title"
                className="font-display text-2xl font-semibold text-[#F3F4F6] leading-tight"
              >
                Share Qari Studio
              </h2>
              <p className="text-xs text-[#9CA8BC] mt-0.5">
                Invite friends to beautify Tilawat &amp; Naat
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="w-9 h-9 rounded-xl bg-[#162033] flex items-center justify-center text-[#9CA8BC] hover:text-[#F3F4F6] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Social Share Buttons Grid */}
        <div className="grid grid-cols-2 gap-3">
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2.5 px-4 py-3.5 min-h-[48px] rounded-2xl bg-[#25D366]/15 hover:bg-[#25D366]/25 border border-[#25D366]/35 text-[#4ADE80] text-sm font-semibold transition-colors"
          >
            <MessageCircle className="w-5 h-5 shrink-0" />
            <span>WhatsApp</span>
          </a>

          <a
            href={facebookHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2.5 px-4 py-3.5 min-h-[48px] rounded-2xl bg-[#1877F2]/15 hover:bg-[#1877F2]/25 border border-[#1877F2]/35 text-[#60A5FA] text-sm font-semibold transition-colors"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="w-5 h-5 shrink-0"
              aria-hidden="true"
            >
              <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c5.05-.5 9-4.76 9-9.95z" />
            </svg>
            <span>Facebook</span>
          </a>

          <button
            type="button"
            onClick={handleYoutubeCopy}
            className="flex items-center justify-center gap-2.5 px-4 py-3.5 min-h-[48px] rounded-2xl bg-[#FF0000]/15 hover:bg-[#FF0000]/25 border border-[#FF0000]/35 text-[#F87171] text-sm font-semibold transition-colors cursor-pointer"
          >
            {copiedYoutube ? (
              <Check className="w-5 h-5 shrink-0 text-[#4ADE80]" />
            ) : (
              <Youtube className="w-5 h-5 shrink-0" />
            )}
            <span>{copiedYoutube ? 'Copied!' : 'YouTube'}</span>
          </button>

          <a
            href={telegramHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2.5 px-4 py-3.5 min-h-[48px] rounded-2xl bg-[#229ED9]/15 hover:bg-[#229ED9]/25 border border-[#229ED9]/35 text-[#38BDF8] text-sm font-semibold transition-colors"
          >
            <Send className="w-5 h-5 shrink-0" />
            <span>Telegram</span>
          </a>
        </div>

        {/* Helpful YouTube caption confirmation */}
        {copiedYoutube && (
          <div className="rounded-2xl bg-[#080D18] border border-[#FF0000]/25 p-3.5 text-xs text-[#CBD5E1] space-y-2">
            <p className="leading-relaxed">
              YouTube caption with hashtags &amp; link copied! Paste it in your video description, Shorts caption, or Community post.
            </p>
            <a
              href="https://studio.youtube.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[#F87171] hover:text-[#FCA5A5] font-semibold"
            >
              <span>Open YouTube Studio</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {/* Copy App Link Row */}
        <div className="space-y-1.5">
          <label
            htmlFor="qari-share-url"
            className="text-xs font-medium text-[#9CA8BC]"
          >
            App link
          </label>
          <div className="flex items-center gap-2">
            <input
              id="qari-share-url"
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 px-3.5 py-2.5 min-h-[42px] rounded-xl bg-[#080D18] border border-[#94A3B8]/20 text-xs text-[#E5E7EB] font-mono-num focus:outline-none focus:border-[#D4AF37]/50"
            />
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C45E] text-[#080D18] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedLink ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Native Phone Share Sheet */}
        {canNativeShare && (
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={handleNativeShare}
              className="w-full inline-flex items-center justify-center gap-2 py-3 min-h-[44px] rounded-xl bg-[#162033] hover:bg-[#1E2B44] border border-[#D4AF37]/25 text-[#E5C45E] text-sm font-semibold transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>More Apps (Phone Share)</span>
            </button>
            {nativeError && (
              <p className="text-[11px] text-[#9CA8BC] text-center">
                Use the WhatsApp, Facebook, YouTube, or Copy buttons above.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
