import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type { Translations } from '../i18n/translations.ts';
import type { AlbumAuditResult, TrackAudit, TrackStatus } from '../types/censorship.ts';
import { formatDuration } from '../utils/censorshipEngine.ts';

interface AuditReportProps {
  t: Translations;
  audit: AlbumAuditResult | null;
  isScanning: boolean;
  onTrackOverride: (trackId: string, override: 'auto' | 'keep' | 'remove') => void;
  onSelectTrackForPlayer: (trackId: string) => void;
}

type FilterTab = 'all' | TrackStatus;

export function AuditReport({
  t,
  audit,
  isScanning,
  onTrackOverride,
  onSelectTrackForPlayer,
}: AuditReportProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const stats = useMemo(() => {
    if (!audit) {
      return { total: 0, clean: 0, masked: 0, removed: 0, findings: 0 };
    }
    const clean = audit.tracks.filter((tr) => tr.status === 'clean').length;
    const masked = audit.tracks.filter((tr) => tr.status === 'masked').length;
    const removed = audit.tracks.filter((tr) => tr.status === 'removed').length;
    const findings = audit.tracks.reduce(
      (sum, tr) => sum + tr.findings.length,
      0
    );
    return {
      total: audit.tracks.length,
      clean,
      masked,
      removed,
      findings,
    };
  }, [audit]);

  const filteredTracks = useMemo(() => {
    if (!audit) return [];
    const q = searchQuery.trim().toLowerCase();
    return audit.tracks.filter((track) => {
      if (filter !== 'all' && track.status !== filter) return false;
      if (!q) return true;
      return (
        track.title.toLowerCase().includes(q) ||
        track.artists.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [audit, filter, searchQuery]);

  if (isScanning && !audit) {
    return (
      <section
        id="report"
        className="rounded-xl border border-white/10 bg-[#100E1D] p-6 space-y-5"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <h2 className="font-display text-lg font-semibold text-white">
            {t.report.sectionTitle}
          </h2>
        </div>
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((row) => (
            <div
              key={row}
              className="h-12 w-full animate-pulse rounded-lg bg-white/5"
            />
          ))}
        </div>
      </section>
    );
  }

  if (!audit) {
    return (
      <section
        id="report"
        className="rounded-xl border border-white/10 bg-[#100E1D] p-8 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#161329] text-[#00F5D4]">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-lg font-semibold text-white">
          {t.report.emptyTitle}
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[#9D97BC]">
          {t.report.emptyBody}
        </p>
      </section>
    );
  }

  const renderStatus = (track: TrackAudit) => {
    if (track.status === 'clean') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00F5D4] whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          {t.report.statusClean}
        </span>
      );
    }
    if (track.status === 'masked') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FFB703] whitespace-nowrap">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          {t.report.statusMasked}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF3B6B] whitespace-nowrap">
        <Ban className="h-3.5 w-3.5" aria-hidden="true" />
        {t.report.statusRemoved}
      </span>
    );
  };

  return (
    <section
      id="report"
      className="rounded-xl border border-white/10 bg-[#100E1D] p-5 sm:p-6 space-y-6"
    >
      {/* Header & Album Meta */}
      <div className="flex flex-col gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#9D97BC]">
            <span>{audit.platform === 'spotify' ? 'Spotify' : 'YouTube Music'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{audit.releaseYear}</span>
            <span aria-hidden="true">·</span>
            <span>{audit.genre}</span>
          </div>
          <h2 className="mt-1 font-display text-xl font-bold text-white sm:text-2xl">
            {audit.albumTitle} — {audit.albumArtist}
          </h2>
          {audit.summaryNotes && (
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#B5B0D0]">
              {audit.summaryNotes}
            </p>
          )}
        </div>

        <a
          href={audit.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0A0916] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#00F5D4] hover:text-[#00F5D4] transition-colors whitespace-nowrap shrink-0 neon-focus-ring"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          {t.report.openOriginal}
        </a>
      </div>

      {/* 5-Metric Summary Strip separated by subtle hairlines */}
      <div className="grid grid-cols-2 gap-4 border-b border-white/10 pb-5 sm:grid-cols-5">
        <div>
          <div className="text-xs text-[#8D87AC]">{t.report.summaryTotal}</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-white">
            {stats.total}
          </div>
        </div>
        <div className="sm:border-l sm:border-white/10 sm:pl-4">
          <div className="text-xs text-[#8D87AC]">{t.report.summaryApproved}</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#00F5D4]">
            {stats.clean}
          </div>
        </div>
        <div className="sm:border-l sm:border-white/10 sm:pl-4">
          <div className="text-xs text-[#8D87AC]">{t.report.summaryMasked}</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#FFB703]">
            {stats.masked}
          </div>
        </div>
        <div className="sm:border-l sm:border-white/10 sm:pl-4">
          <div className="text-xs text-[#8D87AC]">{t.report.summaryRemoved}</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#FF3B6B]">
            {stats.removed}
          </div>
        </div>
        <div className="col-span-2 sm:col-span-1 sm:border-l sm:border-white/10 sm:pl-4">
          <div className="text-xs text-[#8D87AC]">{t.report.summaryFindings}</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#F72585]">
            {stats.findings}
          </div>
        </div>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#080712] p-1">
          {(
            [
              { id: 'all', label: `${t.report.filterAll} (${stats.total})` },
              { id: 'clean', label: `${t.report.filterClean} (${stats.clean})` },
              { id: 'masked', label: `${t.report.filterMasked} (${stats.masked})` },
              { id: 'removed', label: `${t.report.filterRemoved} (${stats.removed})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer neon-focus-ring ${
                filter === tab.id
                  ? 'bg-[#1B1733] text-white border border-white/15'
                  : 'text-[#8D87AC] hover:text-white border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7A749A]"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.report.searchPlaceholder}
            className="h-9 w-full rounded-lg border border-white/12 bg-[#080712] pl-8 pr-3 text-xs text-white placeholder-[#6D678F] focus:border-[#00F5D4] focus:outline-none"
          />
        </div>
      </div>

      {/* Track Audit Table / Accordion Rows */}
      <div className="divide-y divide-white/8 border-t border-b border-white/10">
        {filteredTracks.map((track) => {
          const isExpanded = Boolean(expandedIds[track.id]);
          const hasDetails =
            track.findings.length > 0 ||
            track.removalReasons.length > 0 ||
            track.userOverride === 'remove' ||
            track.userOverride === 'keep';

          return (
            <div key={track.id} className="transition-colors hover:bg-white/[0.02]">
              <div className="flex flex-wrap items-center justify-between gap-3 py-3 px-2 sm:flex-nowrap">
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <span className="w-6 shrink-0 text-right font-mono text-xs tabular-nums text-[#7A749A]">
                    {track.trackNumber.toString().padStart(2, '0')}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {track.status !== 'removed' ? (
                        <button
                          type="button"
                          onClick={() => onSelectTrackForPlayer(track.id)}
                          className="truncate text-left text-sm font-semibold text-white hover:text-[#00F5D4] transition-colors cursor-pointer neon-focus-ring"
                        >
                          {track.title}
                        </button>
                      ) : (
                        <span className="truncate text-sm font-semibold text-[#8D87AC] line-through">
                          {track.title}
                        </span>
                      )}
                      {track.userOverride && track.userOverride !== 'auto' && (
                        <span className="text-[11px] font-medium text-[#00F5D4] whitespace-nowrap">
                          · {t.report.manualOverrideTag}
                        </span>
                      )}
                    </div>

                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#8D87AC]">
                      <span className="truncate">{track.artists.join(', ')}</span>
                      {track.artistOrigins.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{track.artistOrigins.join(', ')}</span>
                        </>
                      )}
                      {track.detectedLanguages.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{track.detectedLanguages.join(', ')}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0 ml-auto">
                  {track.findings.length > 0 && (
                    <span className="font-mono text-xs tabular-nums text-[#FFB703] whitespace-nowrap">
                      {track.findings.length} {t.report.findingsCount}
                    </span>
                  )}

                  {renderStatus(track)}

                  <span className="w-10 text-right font-mono text-xs tabular-nums text-[#7A749A]">
                    {formatDuration(track.durationSec)}
                  </span>

                  <button
                    type="button"
                    onClick={() => toggleExpand(track.id)}
                    aria-expanded={isExpanded}
                    aria-label={track.title}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-[#0A0916] text-[#B5B0D0] hover:border-white/25 hover:text-white cursor-pointer neon-focus-ring"
                  >
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Expanded Violation Details & Manual Override */}
              {isExpanded && (
                <div className="border-t border-white/8 bg-[#0A0916] px-4 py-4 sm:pl-12 space-y-4">
                  {/* Removal reasons */}
                  {track.removalReasons.length > 0 && (
                    <div className="space-y-1">
                      {track.removalReasons.map((reason, idx) => (
                        <p key={idx} className="text-xs font-medium text-[#FF6B8E]">
                          × {reason}
                        </p>
                      ))}
                    </div>
                  )}

                  {/* Findings list */}
                  {track.findings.length > 0 ? (
                    <div className="space-y-2.5">
                      {track.findings.map((finding) => (
                        <div
                          key={finding.id}
                          className="rounded-lg border border-white/8 bg-[#121022] p-3 text-xs space-y-1"
                        >
                          <div className="flex flex-wrap items-center gap-x-2 text-[#FFB703]">
                            <span className="font-semibold">
                              {finding.category === 'customWord'
                                ? t.rules.customWordsTitle
                                : finding.category === 'customArtist'
                                  ? t.rules.customArtistsTitle
                                  : t.ruleLabels[finding.category]?.title ??
                                    finding.category}
                            </span>
                            <span aria-hidden="true" className="text-[#5F5980]">
                              ·
                            </span>
                            <span className="font-mono text-white">
                              “{finding.matchedText}”
                            </span>
                          </div>
                          {finding.contextLine && (
                            <p className="font-mono text-[11px] text-[#A9A4C4]">
                              {finding.contextLine}
                            </p>
                          )}
                          <p className="text-[#8D87AC]">{finding.explanation}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    !hasDetails && (
                      <p className="text-xs text-[#8D87AC]">{t.report.noFindings}</p>
                    )
                  )}

                  {/* Manual Override Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {track.status === 'removed' ? (
                      <button
                        type="button"
                        onClick={() => onTrackOverride(track.id, 'keep')}
                        className="rounded-md border border-[#00F5D4]/40 bg-[#00F5D4]/10 px-3 py-1.5 text-xs font-semibold text-[#00F5D4] hover:bg-[#00F5D4]/20 cursor-pointer"
                      >
                        {t.report.overrideKeep}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onTrackOverride(track.id, 'remove')}
                        className="rounded-md border border-[#FF3B6B]/40 bg-[#FF3B6B]/10 px-3 py-1.5 text-xs font-semibold text-[#FF6B8E] hover:bg-[#FF3B6B]/20 cursor-pointer"
                      >
                        {t.report.overrideRemove}
                      </button>
                    )}

                    {track.userOverride && track.userOverride !== 'auto' && (
                      <button
                        type="button"
                        onClick={() => onTrackOverride(track.id, 'auto')}
                        className="rounded-md border border-white/15 px-3 py-1.5 text-xs text-[#B5B0D0] hover:text-white cursor-pointer"
                      >
                        {t.report.overrideReset}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Grounding Sources */}
      {audit.sources.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="text-xs font-medium text-[#8D87AC]">
            {t.report.sourcesTitle}
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {audit.sources.map((src) => (
              <a
                key={src.url}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-[#00F5D4] hover:underline max-w-[260px] truncate"
              >
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{src.title || src.url}</span>
              </a>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
