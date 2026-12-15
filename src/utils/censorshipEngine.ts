import type {
  AlbumAuditResult,
  CensorshipConfig,
  CensorshipRuleKey,
  LanguageCode,
  MaskingStyle,
  Platform,
  TrackAudit,
  TrackStatus,
} from '../types/censorship.ts';

export const DEFAULT_CENSORSHIP_CONFIG: CensorshipConfig = {
  rules: {
    profanity: true,
    russianLanguage: true,
    russianArtist: true,
    hateSpeech: true,
    drugsAlcohol: false,
    violence: false,
    sexualContent: false,
  },
  customBlockedWords: [],
  customBlockedArtists: [],
  maskingStyle: 'asterisks',
};

export function detectPlatform(rawUrl: string): Platform {
  const normalized = rawUrl.trim().toLowerCase();
  if (
    normalized.includes('spotify.com') ||
    normalized.includes('spotify.link') ||
    normalized.startsWith('spotify:')
  ) {
    return 'spotify';
  }
  if (
    normalized.includes('music.youtube.com') ||
    normalized.includes('youtube.com') ||
    normalized.includes('youtu.be')
  ) {
    return 'youtube_music';
  }
  return 'unknown';
}

export function isValidAlbumUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const platform = detectPlatform(trimmed);
    return platform === 'spotify' || platform === 'youtube_music';
  } catch {
    return false;
  }
}

export function maskToken(
  token: string,
  style: MaskingStyle,
  lang: LanguageCode
): string {
  const clean = token.trim();
  if (!clean) return token;

  if (style === 'bleep') {
    return lang === 'uk' ? '[ПІК]' : '[BLEEP]';
  }
  if (style === 'redacted') {
    return lang === 'uk' ? '[вилучено]' : '[redacted]';
  }
  // asterisks style: keep first character if length >= 3, mask remainder
  const chars = Array.from(clean);
  if (chars.length <= 2) {
    return '*'.repeat(chars.length);
  }
  return chars[0] + '*'.repeat(chars.length - 1);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsRussianLanguage(languages: string[]): boolean {
  return languages.some((l) => {
    const lower = l.toLowerCase();
    return (
      lower === 'ru' ||
      lower.includes('russian') ||
      lower.includes('російськ') ||
      lower.includes('русск')
    );
  });
}

function containsRussianOrigin(origins: string[]): boolean {
  return origins.some((o) => {
    const lower = o.toLowerCase();
    return (
      lower === 'ru' ||
      lower.includes('russia') ||
      lower.includes('росія') ||
      lower.includes('росій') ||
      lower.includes('рф') ||
      lower.includes('moscow') ||
      lower.includes('москва')
    );
  });
}

export function reevaluateTrackWithConfig(
  track: TrackAudit,
  config: CensorshipConfig,
  lang: LanguageCode
): TrackAudit {
  const removalReasons: string[] = [];

  if (config.rules.russianLanguage && containsRussianLanguage(track.detectedLanguages)) {
    removalReasons.push(
      lang === 'uk'
        ? 'Виявлено російську мову виконання'
        : 'Russian language detected in track'
    );
  }

  if (config.rules.russianArtist && containsRussianOrigin(track.artistOrigins)) {
    removalReasons.push(
      lang === 'uk'
        ? 'Виконавець або фіт пов’язаний із рф'
        : 'Artist or featured collaborator originates from Russia'
    );
  }

  const blockedArtistsLower = config.customBlockedArtists
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean);

  for (const artist of track.artists) {
    const artistLower = artist.toLowerCase();
    const matchedBlocked = blockedArtistsLower.find((b) => artistLower.includes(b));
    if (matchedBlocked) {
      removalReasons.push(
        lang === 'uk'
          ? `Виконавець «${artist}» у чорному списку`
          : `Artist "${artist}" is on your blocklist`
      );
    }
  }

  // Re-evaluate findings active under current rules
  const activeFindings = track.findings.filter((f) => {
    if (f.category === 'customWord') {
      return config.customBlockedWords.some(
        (w) => w.trim().toLowerCase() === f.matchedText.toLowerCase()
      );
    }
    if (f.category === 'customArtist') {
      return blockedArtistsLower.length > 0;
    }
    return Boolean(config.rules[f.category as CensorshipRuleKey]);
  });

  // Also check customBlockedWords deterministically across lyricsLines
  const customWords = config.customBlockedWords
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);

  const updatedFindings = [...activeFindings];
  const existingMatchedLower = new Set(
    updatedFindings.map((f) => `${f.category}:${f.matchedText.toLowerCase()}`)
  );

  const updatedLyrics = track.lyricsLines.map((line) => {
    // Start from original if we need to re-mask cleanly
    let text = line.original;
    const tokensMasked: string[] = [];

    // Re-apply AI-identified censoredTokens only if corresponding finding categories are still active
    const activeTokenSet = new Set(
      activeFindings.map((f) => f.matchedText.toLowerCase())
    );

    for (const token of line.censoredTokens) {
      const tokenLower = token.toLowerCase();
      // Check if token belongs to an active rule or if findings list isn't empty
      const isCustom = customWords.some((w) => w.toLowerCase() === tokenLower);
      const shouldKeepMask =
        isCustom ||
        activeTokenSet.has(tokenLower) ||
        (activeFindings.length > 0 &&
          activeFindings.some(
            (f) =>
              f.contextLine.toLowerCase().includes(tokenLower) ||
              tokenLower.includes(f.matchedText.toLowerCase())
          ));

      if (shouldKeepMask) {
        const regex = new RegExp(`(^|[^\\p{L}\\p{N}])(${escapeRegExp(token)})(?=$|[^\\p{L}\\p{N}])`, 'giu');
        text = text.replace(regex, (_, prefix: string, match: string) => {
          tokensMasked.push(match);
          return `${prefix}${maskToken(match, config.maskingStyle, lang)}`;
        });
      }
    }

    // Apply custom blocked words
    for (const word of customWords) {
      const regex = new RegExp(`(^|[^\\p{L}\\p{N}])(${escapeRegExp(word)})(?=$|[^\\p{L}\\p{N}])`, 'giu');
      if (regex.test(text)) {
        text = text.replace(regex, (_, prefix: string, match: string) => {
          if (!tokensMasked.includes(match)) {
            tokensMasked.push(match);
          }
          return `${prefix}${maskToken(match, config.maskingStyle, lang)}`;
        });

        const key = `customWord:${word.toLowerCase()}`;
        if (!existingMatchedLower.has(key)) {
          existingMatchedLower.add(key);
          updatedFindings.push({
            id: `cw-${track.trackNumber}-${existingMatchedLower.size}`,
            category: 'customWord',
            matchedText: word,
            contextLine: line.original,
            explanation:
              lang === 'uk'
                ? `Знайдено власне стоп-слово «${word}»`
                : `Matched custom blocked keyword "${word}"`,
            severity: 'medium',
          });
        }
      }
    }

    return {
      ...line,
      censored: text,
      hasCensoredWords: tokensMasked.length > 0,
      censoredTokens: Array.from(new Set(tokensMasked)),
    };
  });

  const hasMaskedLines = updatedLyrics.some((l) => l.hasCensoredWords);

  let computedStatus: TrackStatus = 'clean';
  if (removalReasons.length > 0) {
    computedStatus = 'removed';
  } else if (hasMaskedLines || updatedFindings.length > 0) {
    computedStatus = 'masked';
  }

  // Respect manual user override if set
  let finalStatus: TrackStatus = computedStatus;
  if (track.userOverride === 'remove') {
    finalStatus = 'removed';
  } else if (track.userOverride === 'keep') {
    finalStatus = hasMaskedLines || updatedFindings.length > 0 ? 'masked' : 'clean';
  }

  return {
    ...track,
    status: finalStatus,
    removalReasons,
    findings: updatedFindings,
    lyricsLines: updatedLyrics,
  };
}

export function applyConfigToAlbumResult(
  result: AlbumAuditResult,
  config: CensorshipConfig,
  lang: LanguageCode
): AlbumAuditResult {
  return {
    ...result,
    configSnapshot: config,
    tracks: result.tracks.map((t) => reevaluateTrackWithConfig(t, config, lang)),
  };
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function exportAsM3U(result: AlbumAuditResult): string {
  const allowed = result.tracks.filter((t) => t.status !== 'removed');
  const lines = [
    '#EXTM3U',
    `#PLAYLIST:${result.albumTitle} (CleanSpin Censored Edition)`,
  ];
  for (const track of allowed) {
    lines.push(
      `#EXTINF:${Math.round(track.durationSec)},${track.artists.join(', ')} - ${track.title}`
    );
    lines.push(track.platformSearchUrl);
  }
  return lines.join('\n');
}

export function exportAsTxt(result: AlbumAuditResult, lang: LanguageCode): string {
  const allowed = result.tracks.filter((t) => t.status !== 'removed');
  const removed = result.tracks.filter((t) => t.status === 'removed');
  const header =
    lang === 'uk'
      ? `ВІДЦЕНЗУРОВАНИЙ АЛЬБОМ: ${result.albumTitle} — ${result.albumArtist}\nДжерело: ${result.sourceUrl}\nДопущено треків: ${allowed.length} з ${result.tracks.length}\n`
      : `CENSORED ALBUM: ${result.albumTitle} — ${result.albumArtist}\nSource: ${result.sourceUrl}\nApproved tracks: ${allowed.length} of ${result.tracks.length}\n`;

  const trackRows = allowed
    .map(
      (t, idx) =>
        `${(idx + 1).toString().padStart(2, '0')}. ${t.title} — ${t.artists.join(', ')} [${formatDuration(t.durationSec)}] ${
          t.status === 'masked'
            ? lang === 'uk'
              ? '(Текст замасковано)'
              : '(Lyrics masked)'
            : lang === 'uk'
              ? '(Чистий)'
              : '(Clean)'
        }`
    )
    .join('\n');

  const removedSection =
    removed.length > 0
      ? `\n\n${lang === 'uk' ? 'ВИКЛЮЧЕНІ ТРЕКИ:' : 'REMOVED TRACKS:'}\n` +
        removed
          .map(
            (t) =>
              `× ${t.trackNumber}. ${t.title} — ${t.artists.join(', ')} (${t.removalReasons.join('; ') || (lang === 'uk' ? 'Виключено вручну' : 'Manually removed')})`
          )
          .join('\n')
      : '';

  return `${header}\n${trackRows}${removedSection}`;
}

export function exportStreamSummary(
  result: AlbumAuditResult,
  lang: LanguageCode
): string {
  const allowed = result.tracks.filter((t) => t.status !== 'removed');
  const masked = allowed.filter((t) => t.status === 'masked');
  const removed = result.tracks.filter((t) => t.status === 'removed');
  const totalFindings = result.tracks.reduce((sum, t) => sum + t.findings.length, 0);

  if (lang === 'uk') {
    return [
      `CleanSpin Звіт: ${result.albumTitle} — ${result.albumArtist}`,
      `Чистих: ${allowed.length - masked.length} · Замасковано: ${masked.length} · Вилучено: ${removed.length} · Знайдено фрагментів: ${totalFindings}`,
      ``,
      `Очищений треклист:`,
      ...allowed.map(
        (t, idx) => `${idx + 1}. ${t.title} — ${t.artists.join(', ')}`
      ),
    ].join('\n');
  }

  return [
    `CleanSpin Report: ${result.albumTitle} — ${result.albumArtist}`,
    `Clean: ${allowed.length - masked.length} · Masked: ${masked.length} · Removed: ${removed.length} · Flagged items: ${totalFindings}`,
    ``,
    `Approved Tracklist:`,
    ...allowed.map(
      (t, idx) => `${idx + 1}. ${t.title} — ${t.artists.join(', ')}`
    ),
  ].join('\n');
}
