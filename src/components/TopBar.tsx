import { Mic, User } from 'lucide-react';
import { StudioView } from '../types/studio';
import { LocalUserProfile } from '../lib/localAuth';

interface TopBarProps {
  activeView: StudioView;
  hasActiveRecording: boolean;
  user: LocalUserProfile | null;
  onNavigate: (view: StudioView) => void;
  onStartRecord: () => void;
  onOpenAuth: () => void;
}

export function TopBar({
  activeView,
  hasActiveRecording,
  user,
  onNavigate,
  onStartRecord,
  onOpenAuth,
}: TopBarProps) {
  const navItems: { id: StudioView; label: string }[] = [
    { id: 'home', label: 'Library' },
    { id: 'recorder', label: 'Recorder' },
    { id: 'editor', label: 'Editor' },
  ];

  return (
    <header className="shrink-0 relative z-30 safe-top-header bg-[#080D18]/95 backdrop-blur-md border-b border-[#D4AF37]/15 shadow-[0_4px_20px_rgba(0,0,0,0.35)]">
      <div className="max-w-7xl mx-auto h-14 md:h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand mark with custom Qari Studio logo */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-2.5 font-display text-xl sm:text-2xl font-semibold tracking-wide text-[#F3F4F6] hover:text-[#E5C45E] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]/60 rounded"
        >
          <img
            src="/assets/aistudio/Qari_Studio_Logo_2x_edfad233.png"
            alt="Qari Studio logo"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-cover border border-[#D4AF37]/25 shrink-0"
          />
          <span>Qari Studio</span>
        </button>

        {/* Zone 2: Clean single-line text navigation (desktop) */}
        <nav className="hidden md:flex items-center gap-8" aria-label="Primary navigation">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]/60 rounded-sm ${
                  isActive
                    ? 'text-[#E5C45E] border-[#E5C45E]'
                    : 'text-[#9CA8BC] border-transparent hover:text-[#F3F4F6] hover:border-[#9CA8BC]/40'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Sign Up (visible on mobile & desktop!) + Primary Record button */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-[#162033] hover:bg-[#1E2B44] border border-[#94A3B8]/20 text-[#F3F4F6] hover:text-[#E5C45E] text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]/60"
          >
            <User className="w-3.5 h-3.5 shrink-0 text-[#E5C45E]" />
            <span>{user ? user.name.split(' ')[0] : 'Sign Up'}</span>
          </button>

          <button
            type="button"
            onClick={onStartRecord}
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 min-h-[38px] rounded-xl bg-[#D4AF37] hover:bg-[#E5C45E] active:scale-[0.98] text-[#080D18] text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5C45E]"
          >
            <Mic className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Record</span>
          </button>
        </div>
      </div>
    </header>
  );
}
