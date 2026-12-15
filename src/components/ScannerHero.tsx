import { Disc3, Link2, Search, X } from 'lucide-react';
import { EXAMPLE_ALBUMS, GENERATED_ASSETS } from '../data/presets.ts';
import type { Translations } from '../i18n/translations.ts';
import { detectPlatform } from '../utils/censorshipEngine.ts';

interface ScannerHeroProps {
  t: Translations;
  url: string;
  onUrlChange: (value: string) => void;
  onScan: () => void;
  onCancel: () => void;
  isScanning: boolean;
  progressStage: 'metadata' | 'grounding' | 'auditing' | null;
  progressMessage: string;
  errorMessage: string | null;
  onDismissError: () => void;
}

export function ScannerHero({
  t,
  url,
  onUrlChange,
  onScan,
  onCancel,
  isScanning,
  progressStage,
  progressMessage,
  errorMessage,
  onDismissError,
}: ScannerHeroProps) {
  const detected = detectPlatform(url);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onScan();
  };

  const stageStep =
    progressStage === 'metadata'
      ? 1
      : progressStage === 'grounding'
        ? 2
        : progressStage === 'auditing'
          ? 3
          : 0;

  return (
    <section id="scanner" className="border-b border-white/10 bg-[#07060E]">
      <div className="mx-auto max-w-[1360px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-stretch">
          {/* Left column: Focal Headline & URL Input */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-6 rounded-xl border border-white/10 bg-[#100E1D] p-6 sm:p-8">
            <div className="space-y-4">
              <h1
                className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[2.65rem] lg:leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                {t.hero.title}
              </h1>
              <p className="max-w-2xl text-[15px] leading-relaxed text-[#B5B0D0]">
                {t.hero.subtitle}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="album-url-input"
                  className="mb-2 block text-xs font-medium text-[#9D97BC]"
                >
                  {t.hero.urlLabel}
                </label>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <div className="relative flex-1">
                    <Link2
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#867FAA]"
                    />
                    <input
                      id="album-url-input"
                      type="url"
                      value={url}
                      onChange={(e) => onUrlChange(e.target.value)}
                      placeholder={t.hero.urlPlaceholder}
                      disabled={isScanning}
                      className="h-12 w-full rounded-lg border border-white/15 bg-[#080712] pl-10 pr-24 text-sm text-white placeholder-[#6D678F] transition-colors focus:border-[#00F5D4] focus:outline-none disabled:opacity-60"
                    />
                    {detected !== 'unknown' && (
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] font-medium text-[#00F5D4]">
                        {detected === 'spotify' ? 'Spotify' : 'YT Music'}
                      </span>
                    )}
                  </div>

                  {isScanning ? (
                    <button
                      type="button"
                      onClick={onCancel}
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-[#FF3B6B]/60 bg-[#FF3B6B]/15 px-5 text-sm font-semibold text-[#FF6B8E] transition-colors hover:bg-[#FF3B6B]/25 whitespace-nowrap shrink-0 cursor-pointer neon-focus-ring"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      {t.hero.cancelButton}
                    </button>
                  ) : (
                    <button
                      type="submit"
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-[#F72585] px-6 text-sm font-semibold text-white transition-transform duration-150 hover:bg-[#FF3693] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer neon-focus-ring"
                    >
                      <Search className="h-4 w-4" aria-hidden="true" />
                      {t.hero.scanButton}
                    </button>
                  )}
                </div>
                <p className="mt-2 text-xs text-[#7E78A1]">{t.hero.supportedHint}</p>
              </div>

              {/* Quick-test album links */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs">
                <span className="text-[#8E88B0]">{t.hero.examplesLabel}</span>
                {EXAMPLE_ALBUMS.map((ex) => (
                  <button
                    key={ex.url}
                    type="button"
                    disabled={isScanning}
                    onClick={() => onUrlChange(ex.url)}
                    className="text-left font-medium text-[#00F5D4] underline decoration-[#00F5D4]/30 underline-offset-4 transition-colors hover:text-white hover:decoration-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer neon-focus-ring"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </form>

            {/* Live progress bar during active SSE scan */}
            {isScanning && (
              <div
                aria-live="polite"
                className="rounded-lg border border-[#00F5D4]/30 bg-[#0A0916] p-4"
              >
                <div className="mb-2 flex items-center justify-between gap-4 text-xs">
                  <span className="font-medium text-white">
                    {progressMessage || t.progress.metadata}
                  </span>
                  <span className="font-mono tabular-nums text-[#00F5D4]">
                    {stageStep}/3
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[1, 2, 3].map((step) => (
                    <div
                      key={step}
                      className={`h-1.5 rounded-sm transition-colors duration-200 ${
                        stageStep >= step ? 'bg-[#00F5D4]' : 'bg-white/10'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Error display */}
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start justify-between gap-4 rounded-lg border border-[#FF3B6B]/40 bg-[#FF3B6B]/10 p-3.5 text-sm text-[#FFD6DF]"
              >
                <span>{errorMessage}</span>
                <button
                  type="button"
                  onClick={onDismissError}
                  className="text-xs font-semibold text-white underline underline-offset-2 shrink-0 cursor-pointer"
                >
                  {t.errors.dismiss}
                </button>
              </div>
            )}
          </div>

          {/* Right column: Neon Disco Studio Visual */}
          <div className="lg:col-span-5 relative min-h-[240px] overflow-hidden rounded-xl border border-white/10 bg-[#120F24]">
            <img
              src={GENERATED_ASSETS.heroBooth}
              alt="CleanSpin Neon Disco Mastering Console"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover lg:absolute lg:inset-0"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            {/* Measured gradient scrim for clean contrast */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07060E]/90 via-[#07060E]/25 to-transparent" />
            <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between gap-4 p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#0C0A18]/85 text-[#F72585]">
                  <Disc3 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="font-display text-sm font-semibold text-white">
                    Spotify · YouTube Music
                  </p>
                  <p className="text-xs text-[#B5B0D0] tabular-nums">
                    UA · EN · Custom Filter Engine
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
