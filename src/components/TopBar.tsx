import type { Translations } from '../i18n/translations.ts';
import type { LanguageCode } from '../types/censorship.ts';

interface TopBarProps {
  t: Translations;
  lang: LanguageCode;
  onToggleLang: () => void;
}

export function TopBar({ t, lang, onToggleLang }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07060E]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#scanner"
          className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 neon-focus-ring rounded"
        >
          CleanSpin
        </a>

        {/* Zone 2: 4 clean single-line navigation links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#A9A4C4]"
        >
          <a
            href="#scanner"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#00F5D4] neon-focus-ring"
          >
            {t.nav.scanner}
          </a>
          <a
            href="#report"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#00F5D4] neon-focus-ring"
          >
            {t.nav.report}
          </a>
          <a
            href="#clean-album"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#00F5D4] neon-focus-ring"
          >
            {t.nav.album}
          </a>
          <a
            href="#history"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:border-[#00F5D4] neon-focus-ring"
          >
            {t.nav.history}
          </a>
        </nav>

        {/* Zone 3: 1 primary action (Language switcher) */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onToggleLang}
            className="px-4 py-2 text-xs font-semibold tracking-wide text-white bg-[#17132B] border border-white/15 rounded-lg hover:border-[#00F5D4] hover:text-[#00F5D4] transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer neon-focus-ring"
          >
            {lang === 'uk' ? 'Українська · EN' : 'English · UA'}
          </button>
        </div>
      </div>
    </header>
  );
}
