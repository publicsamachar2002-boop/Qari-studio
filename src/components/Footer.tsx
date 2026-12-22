import { ShieldCheck } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface FooterProps {
  onOpenPrivacy: () => void;
  onOpenAuth: () => void;
}

export function Footer({ onOpenPrivacy, onOpenAuth }: FooterProps) {
  return (
    <footer className="border-t border-[#94A3B8]/10 bg-[#080D18] pb-6">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6B7890]">
        <div className="flex items-center gap-2.5">
          <img
            src="/assets/aistudio/Qari_Studio_Logo_2x_edfad233.png"
            alt="Qari Studio"
            className="w-6 h-6 rounded-md object-cover border border-[#D4AF37]/20"
          />
          <p>© {new Date().getFullYear()} Qari Studio · Private browser audio processing</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="inline-flex items-center gap-1.5 hover:text-[#CBD5E1] transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Privacy & Ad Settings</span>
          </button>
          <button
            type="button"
            onClick={onOpenAuth}
            className="hover:text-[#CBD5E1] transition-colors cursor-pointer"
          >
            Account
          </button>
        </div>
      </div>
    </footer>
  );
}
