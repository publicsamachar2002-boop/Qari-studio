import { useEffect, useRef } from 'react';
import { ShieldCheck } from 'lucide-react';

export type AdConsentChoice = 'unset' | 'personalized' | 'non_personalized' | 'disabled';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

interface AdSlotProps {
  slotId?: string;
  placement: 'home' | 'recorder' | 'editor';
  consent: AdConsentChoice;
  onOpenPrivacy: () => void;
}

const ADSENSE_SCRIPT_ID = 'qari-studio-adsense-script';

function ensureAdSenseScript(clientId: string) {
  if (typeof document === 'undefined' || !clientId) return;
  if (document.getElementById(ADSENSE_SCRIPT_ID)) return;
  const script = document.createElement('script');
  script.id = ADSENSE_SCRIPT_ID;
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
  document.head.appendChild(script);
}

export function AdSlot({ slotId, placement, consent, onOpenPrivacy }: AdSlotProps) {
  const insRef = useRef<HTMLModElement>(null);
  const pushedRef = useRef(false);

  const clientId = (import.meta.env.VITE_ADSENSE_CLIENT_ID as string | undefined)?.trim() || '';
  const envSlot =
    placement === 'home'
      ? (import.meta.env.VITE_ADSENSE_SLOT_HOME as string | undefined)?.trim()
      : placement === 'recorder'
        ? (import.meta.env.VITE_ADSENSE_SLOT_RECORDER as string | undefined)?.trim()
        : (import.meta.env.VITE_ADSENSE_SLOT_EDITOR as string | undefined)?.trim();

  const resolvedSlotId = slotId || envSlot || '';
  const liveReady =
    Boolean(clientId) &&
    Boolean(resolvedSlotId) &&
    consent !== 'disabled' &&
    consent !== 'unset';

  useEffect(() => {
    if (!liveReady || pushedRef.current) return;
    ensureAdSenseScript(clientId);

    try {
      window.adsbygoogle = window.adsbygoogle || [];
      if (consent === 'non_personalized') {
        window.adsbygoogle.push({ requestNonPersonalizedAds: 1 });
      }
      window.adsbygoogle.push({});
      pushedRef.current = true;
    } catch {
      // Ad blockers or offline state safely ignored
    }
  }, [liveReady, clientId, consent]);

  if (consent === 'disabled') {
    return null;
  }

  const sizeLabel =
    placement === 'home'
      ? 'Responsive Banner · 728 × 90'
      : placement === 'recorder'
        ? 'Horizontal Banner · 728 × 90'
        : 'Display Unit · 320 × 100 / Responsive';

  return (
    <aside
      aria-label="Advertisement"
      className="w-full rounded-2xl bg-[#0B1220] border border-[#94A3B8]/12 px-4 py-3 text-center"
    >
      <div className="flex items-center justify-between gap-2 text-[10px] tracking-wider uppercase text-[#6B7890] mb-2">
        <span>Advertisement</span>
        <button
          type="button"
          onClick={onOpenPrivacy}
          className="inline-flex items-center gap-1 normal-case tracking-normal text-[11px] text-[#6B7890] hover:text-[#CBD5E1] transition-colors cursor-pointer"
        >
          <ShieldCheck className="w-3 h-3" />
          <span>Ad privacy</span>
        </button>
      </div>

      {liveReady ? (
        <div className="min-h-[90px] flex items-center justify-center overflow-hidden rounded-lg">
          <ins
            ref={insRef}
            className="adsbygoogle block w-full"
            style={{ display: 'block', minHeight: '90px' }}
            data-ad-client={clientId}
            data-ad-slot={resolvedSlotId}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        </div>
      ) : (
        <div className="min-h-[76px] sm:min-h-[90px] rounded-xl border border-dashed border-[#D4AF37]/20 bg-[#0F1726]/60 flex flex-col items-center justify-center px-4 py-3">
          <p className="text-xs font-medium text-[#CBD5E1]">
            AdSense Ready Space
          </p>
          <p className="text-[11px] text-[#6B7890] mt-0.5 font-mono-num">
            {sizeLabel}
          </p>
        </div>
      )}
    </aside>
  );
}
