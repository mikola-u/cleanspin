import { Trash2 } from 'lucide-react';
import { GENERATED_ASSETS } from '../data/presets.ts';
import type { Translations } from '../i18n/translations.ts';
import type { AlbumAuditResult } from '../types/censorship.ts';

interface HistorySectionProps {
  t: Translations;
  history: AlbumAuditResult[];
  activeAuditId: string | null;
  onSelect: (audit: AlbumAuditResult) => void;
  onClear: () => void;
}

export function HistorySection({
  t,
  history,
  activeAuditId,
  onSelect,
  onClear,
}: HistorySectionProps) {
  return (
    <section
      id="history"
      className="mx-auto max-w-[1360px] px-4 pb-14 pt-4 sm:px-6 lg:px-8"
    >
      <div className="rounded-xl border border-white/10 bg-[#100E1D] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3.5">
          <h2 className="font-display text-lg font-semibold text-white">
            {t.history.sectionTitle}
          </h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9D97BC] hover:text-[#FF6B8E] transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t.history.clearButton}
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <p className="text-sm text-[#8D87AC]">{t.history.emptyText}</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {history.map((item) => {
              const approved = item.tracks.filter(
                (tr) => tr.status !== 'removed'
              ).length;
              const isCurrent = item.id === activeAuditId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item)}
                  className={`flex items-center gap-3.5 rounded-lg border p-3 text-left transition-colors cursor-pointer neon-focus-ring ${
                    isCurrent
                      ? 'border-[#00F5D4]/60 bg-[#16132B]'
                      : 'border-white/10 bg-[#0A0916] hover:border-white/25'
                  }`}
                >
                  <img
                    src={item.coverUrl || GENERATED_ASSETS.coverPartyWave}
                    alt={item.albumTitle}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.src = GENERATED_ASSETS.coverPartyWave;
                    }}
                    className="h-12 w-12 shrink-0 rounded-md object-cover border border-white/10"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-white">
                      {item.albumTitle}
                    </div>
                    <div className="truncate text-xs text-[#9D97BC]">
                      {item.albumArtist}
                    </div>
                    <div className="mt-1 font-mono text-[11px] tabular-nums text-[#00F5D4]">
                      {approved}/{item.tracks.length} {t.history.tracksUnit}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
