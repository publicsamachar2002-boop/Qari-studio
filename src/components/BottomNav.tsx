import { Library, Mic, SlidersHorizontal, User } from 'lucide-react';
import { StudioView } from '../types/studio';
import { LocalUserProfile } from '../lib/localAuth';

interface BottomNavProps {
  activeView: StudioView;
  hasActiveRecording: boolean;
  user: LocalUserProfile | null;
  onNavigate: (view: StudioView) => void;
  onOpenAuth: () => void;
}

export function BottomNav({
  activeView,
  hasActiveRecording,
  user,
  onNavigate,
  onOpenAuth,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden shrink-0 relative z-40 safe-bottom-nav bg-[#080D18]/95 backdrop-blur-md border-t border-[#D4AF37]/15 shadow-[0_-4px_20px_rgba(0,0,0,0.35)]"
    >
      <div className="grid grid-cols-4 h-16 max-w-md mx-auto">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
            activeView === 'home' ? 'text-[#E5C45E]' : 'text-[#9CA8BC] hover:text-[#F3F4F6]'
          }`}
        >
          <Library className="w-5 h-5" />
          <span className="text-[11px] font-medium">Library</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('recorder')}
          className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
            activeView === 'recorder' ? 'text-[#E5C45E]' : 'text-[#D4AF37] hover:text-[#E5C45E]'
          }`}
        >
          <Mic className="w-5 h-5" />
          <span className="text-[11px] font-semibold">Record</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('editor')}
          className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
            activeView === 'editor'
              ? 'text-[#E5C45E]'
              : 'text-[#9CA8BC] hover:text-[#F3F4F6]'
          }`}
        >
          <SlidersHorizontal className="w-5 h-5" />
          <span className="text-[11px] font-medium">Editor</span>
        </button>

        <button
          type="button"
          onClick={onOpenAuth}
          className="flex flex-col items-center justify-center gap-1 min-h-[44px] text-[#9CA8BC] hover:text-[#E5C45E] transition-colors cursor-pointer"
        >
          <User className="w-5 h-5" />
          <span className="text-[11px] font-medium truncate max-w-[70px]">
            {user ? user.name.split(' ')[0] : 'Sign Up'}
          </span>
        </button>
      </div>
    </nav>
  );
}
