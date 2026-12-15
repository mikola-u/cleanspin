import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Disc3,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GENERATED_ASSETS } from '../data/presets.ts';
import type { Translations } from '../i18n/translations.ts';
import type { AlbumAuditResult, LanguageCode } from '../types/censorship.ts';
import {
  exportAsM3U,
  exportAsTxt,
  exportStreamSummary,
  formatDuration,
} from '../utils/censorshipEngine.ts';

interface CleanAlbumPlayerProps {
  t: Translations;
  lang: LanguageCode;
  audit: AlbumAuditResult | null;
  selectedTrackId: string | null;
  onSelectTrack: (id: string) => void;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function CleanAlbumPlayer({
  t,
  lang,
  audit,
  selectedTrackId,
  onSelectTrack,
}: CleanAlbumPlayerProps) {
  const approvedTracks = useMemo(
    () => (audit ? audit.tracks.filter((tr) => tr.status !== 'removed') : []),
    [audit]
  );

  const activeTrack = useMemo(() => {
    if (approvedTracks.length === 0) return null;
    if (selectedTrackId) {
      const found = approvedTracks.find((tr) => tr.id === selectedTrackId);
      if (found) return found;
    }
    return approvedTracks[0];
  }, [approvedTracks, selectedTrackId]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [bleepEnabled, setBleepEnabled] = useState(true);
  const [showOriginal, setShowOriginal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [coverFallback, setCoverFallback] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  const lastBleepLineRef = useRef<number>(-1);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const beatStepRef = useRef(0);

  // Reset playback position when track or album changes
  useEffect(() => {
    setCurrentTime(0);
    lastBleepLineRef.current = -1;
    if (audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current.currentTime = 0;
    }
  }, [activeTrack?.id, audit?.id]);

  useEffect(() => {
    setCoverFallback(false);
  }, [audit?.coverUrl]);

  // Stop playing if no active track
  useEffect(() => {
    if (!activeTrack) {
      setIsPlaying(false);
    }
  }, [activeTrack]);

  // Manage real audio preview element when track has previewAudioUrl
  useEffect(() => {
    const audioEl = audioElementRef.current;
    if (!audioEl) return;
    if (isPlaying && activeTrack?.previewAudioUrl) {
      audioEl.volume = 0.75;
      void audioEl.play().catch(() => {
        // Fallback smoothly to Web Audio disco groove if blocked
      });
    } else {
      audioEl.pause();
    }
  }, [isPlaying, activeTrack?.id, activeTrack?.previewAudioUrl]);

  const ensureAudioContext = () => {
    if (!audioCtxRef.current && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        audioCtxRef.current = new AudioCtx();
      }
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  };

  const triggerCensorBleep = () => {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    const audioEl = audioElementRef.current;
    if (audioEl && !audioEl.paused) {
      audioEl.volume = 0.05;
      window.setTimeout(() => {
        if (audioElementRef.current) {
          audioElementRef.current.volume = 0.75;
        }
      }, 220);
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1000, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  };

  const triggerDiscoPulse = (step: number) => {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Soft sub-bass disco kick on quarter beats
    if (step % 2 === 0) {
      const kick = ctx.createOscillator();
      const gain = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(115, now);
      kick.frequency.exponentialRampToValueAtTime(42, now + 0.11);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      kick.connect(gain);
      gain.connect(ctx.destination);
      kick.start(now);
      kick.stop(now + 0.15);
    }

    // Subtle synth chord pluck on off-beats
    if (step % 4 === 2) {
      const notes = [261.63, 311.13, 392.0, 466.16];
      const freq = notes[(step / 4) % notes.length | 0] ?? 261.63;
      const synth = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      synth.type = 'triangle';
      synth.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);
      gain.gain.setValueAtTime(0.025, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      synth.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      synth.start(now);
      synth.stop(now + 0.19);
    }
  };

  // Playback timer + synced lyrics bleep
  useEffect(() => {
    if (!isPlaying || !activeTrack) return;

    const timer = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + 0.25;
        if (next >= activeTrack.durationSec) {
          const idx = approvedTracks.findIndex((tr) => tr.id === activeTrack.id);
          if (idx >= 0 && idx < approvedTracks.length - 1) {
            onSelectTrack(approvedTracks[idx + 1].id);
          } else {
            setIsPlaying(false);
          }
          return 0;
        }
        return next;
      });
    }, 250);

    const hasLivePreview = Boolean(activeTrack.previewAudioUrl);
    const beatTimer = hasLivePreview
      ? null
      : window.setInterval(() => {
          beatStepRef.current += 1;
          triggerDiscoPulse(beatStepRef.current);
        }, 260);

    return () => {
      window.clearInterval(timer);
      if (beatTimer !== null) window.clearInterval(beatTimer);
    };
  }, [isPlaying, activeTrack, approvedTracks, onSelectTrack]);

  // Active lyric line index
  const activeLineIndex = useMemo(() => {
    if (!activeTrack || activeTrack.lyricsLines.length === 0) return -1;
    let found = 0;
    for (let i = 0; i < activeTrack.lyricsLines.length; i++) {
      if (currentTime >= activeTrack.lyricsLines[i].timeSec) {
        found = i;
      }
    }
    return found;
  }, [activeTrack, currentTime]);

  // Trigger 1 kHz censor bleep when entering a censored lyric line
  useEffect(() => {
    if (!isPlaying || !bleepEnabled || !activeTrack) return;
    if (activeLineIndex < 0) return;
    if (lastBleepLineRef.current !== activeLineIndex) {
      lastBleepLineRef.current = activeLineIndex;
      const line = activeTrack.lyricsLines[activeLineIndex];
      if (line?.hasCensoredWords) {
        triggerCensorBleep();
      }
    }
  }, [isPlaying, bleepEnabled, activeLineIndex, activeTrack]);

  // Neon Disco Canvas Equalizer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const bars = 28;
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    const draw = (time: number) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const barGap = 4;
      const barWidth = (w - barGap * (bars - 1)) / bars;

      for (let i = 0; i < bars; i++) {
        const phase = isPlaying && !reducedMotion ? time * 0.006 + i * 0.45 : i * 0.5;
        const amp = isPlaying
          ? 0.28 + 0.65 * Math.abs(Math.sin(phase) * Math.cos(phase * 0.5))
          : 0.16 + 0.14 * Math.abs(Math.sin(i * 0.6));
        const barH = Math.max(4, Math.round(amp * h));
        const x = i * (barWidth + barGap);
        const y = h - barH;

        ctx.fillStyle = i % 2 === 0 ? '#F72585' : '#00F5D4';
        ctx.fillRect(x, y, barWidth, barH);
      }

      if (isPlaying && !reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, activeTrack?.id]);

  if (!audit) {
    return (
      <section
        id="clean-album"
        className="rounded-xl border border-white/10 bg-[#100E1D] p-8 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#161329] text-[#F72585]">
          <Disc3 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-lg font-semibold text-white">
          {t.player.emptyTitle}
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[#9D97BC]">
          {t.player.emptyBody}
        </p>
      </section>
    );
  }

  const totalApprovedDuration = approvedTracks.reduce(
    (sum, tr) => sum + tr.durationSec,
    0
  );

  const safeSlug = audit.albumTitle
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}]+/giu, '-')
    .replace(/^-|-$/g, '') || 'cleanspin-album';

  const handleTogglePlay = () => {
    if (!activeTrack) return;
    ensureAudioContext();
    setIsPlaying((p) => !p);
  };

  const handlePrev = () => {
    if (!activeTrack) return;
    const idx = approvedTracks.findIndex((tr) => tr.id === activeTrack.id);
    if (idx > 0) {
      onSelectTrack(approvedTracks[idx - 1].id);
    } else {
      setCurrentTime(0);
    }
  };

  const handleNext = () => {
    if (!activeTrack) return;
    const idx = approvedTracks.findIndex((tr) => tr.id === activeTrack.id);
    if (idx >= 0 && idx < approvedTracks.length - 1) {
      onSelectTrack(approvedTracks[idx + 1].id);
    }
  };

  const handleCopySummary = async () => {
    const summary = exportStreamSummary(audit, lang);
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      triggerDownload(`${safeSlug}-summary.txt`, summary, 'text/plain;charset=utf-8');
    }
  };

  const coverSrc =
    !coverFallback && audit.coverUrl
      ? audit.coverUrl
      : GENERATED_ASSETS.coverNeonVinyl;

  return (
    <section
      id="clean-album"
      className="rounded-xl border border-white/10 bg-[#100E1D] p-5 sm:p-6 space-y-6"
    >
      {/* Album Header + Cover */}
      <div className="flex flex-col gap-5 border-b border-white/10 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4 min-w-0">
          <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-[#0A0916]">
            <img
              src={coverSrc}
              alt={`${audit.albumTitle} cover`}
              referrerPolicy="no-referrer"
              onError={() => setCoverFallback(true)}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#00F5D4]">
              {t.player.cleanAlbumBadge}
            </div>
            <h2 className="mt-0.5 truncate font-display text-xl font-bold text-white sm:text-2xl">
              {audit.albumTitle}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#9D97BC]">
              <span>{audit.albumArtist}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {approvedTracks.length} {t.player.tracksIncluded}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatDuration(totalApprovedDuration)}
              </span>
            </div>
          </div>
        </div>

        {/* Visualizer Canvas */}
        <div className="flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-[#080712] px-4 py-2.5 sm:w-64 shrink-0">
          <canvas
            ref={canvasRef}
            width={196}
            height={40}
            aria-hidden="true"
            className="h-10 w-full"
          />
        </div>
      </div>

      {approvedTracks.length === 0 ? (
        <div className="rounded-lg border border-[#FF3B6B]/30 bg-[#FF3B6B]/10 p-6 text-center text-sm text-[#FFD6DF]">
          {t.report.filterRemoved}: {audit.tracks.length} / {audit.tracks.length}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Clean Queue */}
          <div className="lg:col-span-5 space-y-2">
            <div className="divide-y divide-white/8 rounded-lg border border-white/10 bg-[#0A0916]">
              {approvedTracks.map((track, idx) => {
                const isSelected = activeTrack?.id === track.id;
                return (
                  <div
                    key={track.id}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                      isSelected ? 'bg-[#1A1533]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTrack(track.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer neon-focus-ring"
                    >
                      <span
                        className={`w-5 shrink-0 font-mono text-xs tabular-nums ${
                          isSelected ? 'text-[#F72585] font-bold' : 'text-[#7A749A]'
                        }`}
                      >
                        {(idx + 1).toString().padStart(2, '0')}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`truncate text-sm font-medium ${
                            isSelected ? 'text-white' : 'text-[#D6D2EC]'
                          }`}
                        >
                          {track.title}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-[#8D87AC]">
                          <span className="truncate">{track.artists.join(', ')}</span>
                          {track.status === 'masked' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#FFB703] shrink-0">
                                {t.report.statusMasked}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono text-xs tabular-nums text-[#7A749A]">
                        {formatDuration(track.durationSec)}
                      </span>
                      <a
                        href={track.platformSearchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={t.player.openOnPlatform}
                        aria-label={`${t.player.openOnPlatform}: ${track.title}`}
                        className="text-[#8D87AC] hover:text-[#00F5D4] transition-colors"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Active Track Controls & Synchronized Censored Lyrics */}
          {activeTrack && (
            <div className="lg:col-span-7 flex flex-col justify-between gap-5 rounded-lg border border-white/10 bg-[#0A0916] p-5">
              <audio
                ref={audioElementRef}
                src={activeTrack.previewAudioUrl}
                loop
                preload="none"
              />
              {/* Transport Bar */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-lg font-semibold text-white">
                      {activeTrack.title}
                    </h3>
                    <p className="truncate text-xs text-[#9D97BC]">
                      {activeTrack.artists.join(', ')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setBleepEnabled((b) => !b)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer neon-focus-ring ${
                        bleepEnabled
                          ? 'border-[#00F5D4]/50 bg-[#00F5D4]/12 text-[#00F5D4]'
                          : 'border-white/15 bg-[#121022] text-[#9D97BC]'
                      }`}
                    >
                      {bleepEnabled ? (
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {bleepEnabled ? t.player.bleepToggleOn : t.player.bleepToggleOff}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowOriginal((s) => !s)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#121022] px-3 py-1.5 text-xs font-medium text-[#D6D2EC] hover:border-white/30 hover:text-white whitespace-nowrap shrink-0 cursor-pointer neon-focus-ring"
                    >
                      {showOriginal ? (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {showOriginal ? t.player.showCensored : t.player.showOriginal}
                    </button>
                  </div>
                </div>

                {/* Scrubber + Play Controls */}
                <div className="space-y-2">
                  <input
                    type="range"
                    min={0}
                    max={activeTrack.durationSec}
                    value={Math.min(currentTime, activeTrack.durationSec)}
                    onChange={(e) => setCurrentTime(Number(e.target.value))}
                    aria-label="Track progress"
                    className="w-full accent-[#F72585] cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#8D87AC]">
                    <span>{formatDuration(currentTime)}</span>
                    <span>{formatDuration(activeTrack.durationSec)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePrev}
                      aria-label={t.player.prev}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#141126] text-white hover:border-[#00F5D4] cursor-pointer neon-focus-ring"
                    >
                      <SkipBack className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#F72585] px-5 text-sm font-semibold text-white hover:bg-[#FF3693] transition-colors cursor-pointer neon-focus-ring"
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="h-4 w-4" aria-hidden="true" />
                          {t.player.pause}
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4" aria-hidden="true" />
                          {t.player.play}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      aria-label={t.player.next}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#141126] text-white hover:border-[#00F5D4] cursor-pointer neon-focus-ring"
                    >
                      <SkipForward className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <a
                    href={activeTrack.platformSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00F5D4] hover:underline whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.player.openOnPlatform}
                  </a>
                </div>
              </div>

              {/* Synchronized Lyrics */}
              <div className="space-y-2 border-t border-white/10 pt-4">
                <p className="text-xs font-medium text-[#9D97BC]">
                  {t.player.lyricsTitle}
                </p>
                {activeTrack.lyricsLines.length === 0 ? (
                  <p className="text-xs text-[#7A749A]">{t.player.noLyrics}</p>
                ) : (
                  <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                    {activeTrack.lyricsLines.map((line, idx) => {
                      const isActive = idx === activeLineIndex;
                      const displayLine = showOriginal ? line.original : line.censored;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setCurrentTime(line.timeSec)}
                          className={`flex w-full items-start gap-3 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#1D1838] text-white'
                              : 'text-[#9D97BC] hover:bg-white/[0.03] hover:text-white'
                          }`}
                        >
                          <span className="mt-0.5 w-10 shrink-0 font-mono text-[11px] tabular-nums text-[#6E6891]">
                            {formatDuration(line.timeSec)}
                          </span>
                          <span
                            className={`flex-1 leading-snug ${
                              line.hasCensoredWords && !showOriginal
                                ? 'text-[#FFE29A]'
                                : ''
                            }`}
                          >
                            {displayLine}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
                <p className="pt-2 text-[11px] leading-snug text-[#6E6891]">
                  {t.player.audioNotice}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Export Bar */}
      <div className="flex flex-col gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-xs font-medium text-[#9D97BC]">
          {t.player.exportTitle}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                `${safeSlug}-clean.m3u`,
                exportAsM3U(audit),
                'audio/x-mpegurl;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0A0916] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#00F5D4] hover:text-[#00F5D4] transition-colors whitespace-nowrap cursor-pointer neon-focus-ring"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t.player.exportM3U}
          </button>

          <button
            type="button"
            onClick={() =>
              triggerDownload(
                `${safeSlug}-report.txt`,
                exportAsTxt(audit, lang),
                'text/plain;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0A0916] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#00F5D4] hover:text-[#00F5D4] transition-colors whitespace-nowrap cursor-pointer neon-focus-ring"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t.player.exportTXT}
          </button>

          <button
            type="button"
            onClick={() =>
              triggerDownload(
                `${safeSlug}-audit.json`,
                JSON.stringify(audit, null, 2),
                'application/json;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0A0916] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#00F5D4] hover:text-[#00F5D4] transition-colors whitespace-nowrap cursor-pointer neon-focus-ring"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t.player.exportJSON}
          </button>

          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#00F5D4]/15 border border-[#00F5D4]/45 px-3.5 py-2 text-xs font-semibold text-[#00F5D4] hover:bg-[#00F5D4]/25 transition-colors whitespace-nowrap cursor-pointer neon-focus-ring"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {t.player.copiedToast}
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {t.player.copySummary}
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
