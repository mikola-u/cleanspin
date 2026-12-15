import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import type {
  AlbumAuditResult,
  CensorshipConfig,
  LanguageCode,
  Platform,
  TrackAudit,
} from './src/types/censorship.ts';
import {
  applyConfigToAlbumResult,
  detectPlatform,
  isValidAlbumUrl,
} from './src/utils/censorshipEngine.ts';
import {
  auditLyricsDeterministically,
  detectLanguagesFromText,
} from './src/utils/lexiconAudit.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

interface ResolvedTrackHint {
  trackNumber: number;
  title: string;
  artists: string[];
  durationSec: number;
  explicit: boolean;
  previewAudioUrl?: string;
}

interface UrlMetadata {
  platform: Platform;
  albumTitle: string;
  artistHint: string;
  releaseYear: string;
  genre: string;
  thumbnailUrl: string;
  descriptionHint: string;
  resolvedTracks: ResolvedTrackHint[];
}

const albumResultCache = new Map<string, AlbumAuditResult>();

const YT_CONSENT_COOKIE =
  'SOCS=CAISNQgDEitib3FfaWRlbnRpdHlfZnJvbnRlZHVpc2VydmVyXzIwMjMwODI5LjA3X3AxGgJlbiACGgYIgJnPpwY';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function parseDurationText(text: string | undefined): number {
  if (!text) return 195;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 195;
  if (parts.length === 2) return Math.max(30, parts[0] * 60 + parts[1]);
  if (parts.length === 3) {
    return Math.max(30, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  return 195;
}

function splitArtists(rawArtist: string, trackTitle = ''): string[] {
  const combined = [rawArtist];
  const featMatch = trackTitle.match(
    /(?:\(|\[)?\b(?:feat\.?|ft\.?|featuring)\s+([^)\]]+)/i
  );
  if (featMatch?.[1]) {
    combined.push(featMatch[1]);
  }
  const tokens = combined
    .join(', ')
    .split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bx\b)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return Array.from(new Set(tokens));
}

function cleanYouTubeTrackTitle(
  rawTitle: string,
  fallbackArtist: string
): { title: string; artists: string[] } {
  const stripped = rawTitle
    .replace(
      /\s*[\(\[]\s*(?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|lyrics|audio|hd|4k|visualizer|explicit)\s*[\)\]]/gi,
      ''
    )
    .trim();

  const dashMatch = stripped.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dashMatch) {
    const leftArtists = splitArtists(dashMatch[1], dashMatch[2]);
    return {
      title: dashMatch[2].trim(),
      artists: leftArtists.length > 0 ? leftArtists : [fallbackArtist],
    };
  }
  return {
    title: stripped || rawTitle,
    artists: splitArtists(fallbackArtist, stripped),
  };
}

function parseSpotifyTitleAndArtist(
  ogTitle: string,
  ogDescription: string,
  oembedTitle: string
): { albumTitle: string; artistHint: string; releaseYear: string } {
  let albumTitle = oembedTitle;
  let artistHint = '';
  let releaseYear = '';

  const cleanTitle = ogTitle
    .replace(/^Listen to\s+/i, '')
    .replace(/\s*\|\s*Spotify$/i, '')
    .trim();

  const byMatch = cleanTitle.match(
    /^(.+?)\s+(?:-\s+(?:Album|EP|Single)\s+)?by\s+(.+)$/i
  );
  if (byMatch) {
    if (!albumTitle) albumTitle = byMatch[1].trim();
    artistHint = byMatch[2].trim();
  } else if (!albumTitle && cleanTitle && !/^page not found$/i.test(cleanTitle)) {
    albumTitle = cleanTitle;
  }

  if (ogDescription) {
    const parts = ogDescription.split('·').map((p) => p.trim());
    if (!artistHint && parts[0]) {
      artistHint = parts[0];
    }
    const yearPart = parts.find((p) => /^\d{4}$/.test(p));
    if (yearPart) {
      releaseYear = yearPart;
    }
  }

  return { albumTitle, artistHint, releaseYear };
}

async function resolveFinalUrl(rawUrl: string): Promise<string> {
  try {
    if (rawUrl.toLowerCase().includes('spotify.link')) {
      const res = await fetch(rawUrl, {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(4500),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CleanSpin/1.0)' },
      });
      if (res.url) return res.url;
    }
  } catch {
    // Keep original URL
  }
  return rawUrl;
}

let cachedSpotifyToken: { token: string; expiresAt: number } | null = null;

async function getSpotifyClientToken(): Promise<string | null> {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  if (cachedSpotifyToken && Date.now() < cachedSpotifyToken.expiresAt) {
    return cachedSpotifyToken.token;
  }

  try {
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!data.access_token) return null;
    cachedSpotifyToken = {
      token: data.access_token,
      expiresAt: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 60) * 1000,
    };
    return data.access_token;
  } catch {
    return null;
  }
}

async function fetchSpotifyApiEntity(spotifyUrl: string): Promise<{
  albumTitle: string;
  artistHint: string;
  releaseYear: string;
  thumbnailUrl: string;
  tracks: ResolvedTrackHint[];
} | null> {
  const match = spotifyUrl.match(
    /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(album|playlist|track)\/([A-Za-z0-9]+)/i
  );
  if (!match) return null;
  const kind = match[1].toLowerCase();
  const id = match[2];

  const token = await getSpotifyClientToken();
  if (!token) return null;

  const headers = { Authorization: `Bearer ${token}` };

  try {
    if (kind === 'album') {
      const res = await fetch(`https://api.spotify.com/v1/albums/${id}`, {
        headers,
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        name?: string;
        release_date?: string;
        images?: Array<{ url?: string }>;
        artists?: Array<{ name?: string }>;
        tracks?: {
          items?: Array<{
            name?: string;
            duration_ms?: number;
            explicit?: boolean;
            preview_url?: string | null;
            artists?: Array<{ name?: string }>;
          }>;
          next?: string | null;
        };
      };

      const tracks: ResolvedTrackHint[] = [];
      let items = data.tracks?.items ?? [];
      let nextUrl = data.tracks?.next ?? null;

      while (items.length > 0 && tracks.length < 200) {
        for (const tr of items) {
          if (tracks.length >= 200) break;
          tracks.push({
            trackNumber: tracks.length + 1,
            title: tr.name || `Track ${tracks.length + 1}`,
            artists:
              tr.artists?.map((a) => a.name ?? '').filter(Boolean) ??
              data.artists?.map((a) => a.name ?? '').filter(Boolean) ??
              ['Unknown Artist'],
            durationSec: Math.max(
              30,
              Math.round((Number(tr.duration_ms) || 190000) / 1000)
            ),
            explicit: Boolean(tr.explicit),
            previewAudioUrl: tr.preview_url || undefined,
          });
        }
        if (!nextUrl || tracks.length >= 200) break;
        const pageRes = await fetch(nextUrl, {
          headers,
          signal: AbortSignal.timeout(4500),
        });
        if (!pageRes.ok) break;
        const pageData = (await pageRes.json()) as {
          items?: typeof items;
          next?: string | null;
        };
        items = pageData.items ?? [];
        nextUrl = pageData.next ?? null;
      }

      if (tracks.length === 0) return null;
      return {
        albumTitle: data.name || 'Unknown Album',
        artistHint:
          data.artists?.map((a) => a.name).filter(Boolean).join(', ') ||
          tracks[0]?.artists[0] ||
          'Unknown Artist',
        releaseYear: data.release_date?.slice(0, 4) || '',
        thumbnailUrl: data.images?.[0]?.url || '',
        tracks,
      };
    }

    if (kind === 'playlist') {
      const res = await fetch(`https://api.spotify.com/v1/playlists/${id}`, {
        headers,
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        name?: string;
        owner?: { display_name?: string };
        images?: Array<{ url?: string }>;
        tracks?: {
          items?: Array<{
            track?: {
              name?: string;
              duration_ms?: number;
              explicit?: boolean;
              preview_url?: string | null;
              artists?: Array<{ name?: string }>;
            } | null;
          }>;
          next?: string | null;
        };
      };

      const tracks: ResolvedTrackHint[] = [];
      let items = data.tracks?.items ?? [];
      let nextUrl = data.tracks?.next ?? null;

      while (items.length > 0 && tracks.length < 200) {
        for (const row of items) {
          if (tracks.length >= 200) break;
          const tr = row.track;
          if (!tr?.name) continue;
          tracks.push({
            trackNumber: tracks.length + 1,
            title: tr.name,
            artists: tr.artists?.map((a) => a.name ?? '').filter(Boolean) ?? [
              'Unknown Artist',
            ],
            durationSec: Math.max(
              30,
              Math.round((Number(tr.duration_ms) || 190000) / 1000)
            ),
            explicit: Boolean(tr.explicit),
            previewAudioUrl: tr.preview_url || undefined,
          });
        }
        if (!nextUrl || tracks.length >= 200) break;
        const pageRes = await fetch(nextUrl, {
          headers,
          signal: AbortSignal.timeout(4500),
        });
        if (!pageRes.ok) break;
        const pageData = (await pageRes.json()) as {
          items?: typeof items;
          next?: string | null;
        };
        items = pageData.items ?? [];
        nextUrl = pageData.next ?? null;
      }

      if (tracks.length === 0) return null;
      return {
        albumTitle: data.name || 'Spotify Playlist',
        artistHint:
          data.owner?.display_name || tracks[0]?.artists[0] || 'Various Artists',
        releaseYear: '',
        thumbnailUrl: data.images?.[0]?.url || '',
        tracks,
      };
    }
  } catch {
    return null;
  }

  return null;
}

async function fetchSpotifyEmbedEntity(
  spotifyUrl: string
): Promise<{
  albumTitle: string;
  artistHint: string;
  thumbnailUrl: string;
  tracks: ResolvedTrackHint[];
} | null> {
  const match = spotifyUrl.match(
    /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(album|playlist|track)\/([A-Za-z0-9]+)/i
  );
  if (!match) return null;
  const kind = match[1].toLowerCase();
  const id = match[2];

  try {
    const embedRes = await fetch(
      `https://open.spotify.com/embed/${kind}/${id}`,
      {
        signal: AbortSignal.timeout(5500),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
      }
    );
    if (!embedRes.ok) return null;
    const html = await embedRes.text();
    const nextDataMatch = html.match(
      /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/
    );
    if (!nextDataMatch?.[1]) return null;

    const json = JSON.parse(nextDataMatch[1]) as {
      props?: {
        pageProps?: {
          state?: {
            data?: {
              entity?: {
                name?: string;
                title?: string;
                subtitle?: string;
                coverArt?: { sources?: Array<{ url?: string }> };
                trackList?: Array<{
                  title?: string;
                  subtitle?: string;
                  isExplicit?: boolean;
                  duration?: number;
                  audioPreview?: { url?: string };
                }>;
              };
            };
          };
        };
      };
    };

    const entity = json.props?.pageProps?.state?.data?.entity;
    if (!entity) return null;

    const albumTitle = entity.name || entity.title || '';
    const artistHint = entity.subtitle || '';
    const coverSources = entity.coverArt?.sources ?? [];
    const thumbnailUrl =
      coverSources[0]?.url || coverSources[coverSources.length - 1]?.url || '';

    const tracks: ResolvedTrackHint[] = (entity.trackList ?? [])
      .slice(0, 200)
      .map((tr, idx) => {
        const title = tr.title || `Track ${idx + 1}`;
        const artistStr = tr.subtitle || artistHint || 'Unknown Artist';
        return {
          trackNumber: idx + 1,
          title,
          artists: splitArtists(artistStr, title),
          durationSec: Math.max(
            30,
            Math.round((Number(tr.duration) || 190000) / 1000)
          ),
          explicit: Boolean(tr.isExplicit),
          previewAudioUrl: tr.audioPreview?.url || undefined,
        };
      });

    if (tracks.length === 0 && kind === 'track' && albumTitle) {
      tracks.push({
        trackNumber: 1,
        title: albumTitle,
        artists: splitArtists(artistHint || 'Unknown Artist', albumTitle),
        durationSec: 195,
        explicit: false,
      });
    }

    return { albumTitle, artistHint, thumbnailUrl, tracks };
  } catch {
    return null;
  }
}

function walkJsonNodes(
  root: unknown,
  visitor: (node: Record<string, unknown>) => void
) {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const cur = stack.pop();
    if (!cur || typeof cur !== 'object') continue;
    if (Array.isArray(cur)) {
      for (let i = cur.length - 1; i >= 0; i--) {
        stack.push(cur[i]);
      }
      continue;
    }
    const obj = cur as Record<string, unknown>;
    visitor(obj);
    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') {
        stack.push(val);
      }
    }
  }
}

function extractYouTubeTracksAndToken(
  data: Record<string, unknown>,
  tracks: ResolvedTrackHint[],
  seenTitles: Set<string>,
  fallbackAuthor: string
): {
  playlistTitle: string;
  continuationToken: string | null;
} {
  let playlistTitle = '';
  let continuationToken: string | null = null;

  walkJsonNodes(data, (node) => {
    if (
      !playlistTitle &&
      typeof node.playlistMetadataRenderer === 'object' &&
      node.playlistMetadataRenderer
    ) {
      const pmr = node.playlistMetadataRenderer as { title?: string };
      if (pmr.title) playlistTitle = pmr.title;
    }

    if (
      typeof node.continuationCommand === 'object' &&
      node.continuationCommand
    ) {
      const cmd = node.continuationCommand as { token?: string };
      if (cmd.token) {
        continuationToken = cmd.token;
      }
    }

    if (typeof node.lockupViewModel === 'object' && node.lockupViewModel) {
      const lvm = node.lockupViewModel as {
        metadata?: {
          lockupMetadataViewModel?: {
            title?: { content?: string };
            metadata?: {
              contentMetadataViewModel?: {
                metadataRows?: Array<{
                  metadataParts?: Array<{ text?: { content?: string } }>;
                }>;
              };
            };
          };
        };
        contentImage?: {
          thumbnailViewModel?: {
            overlays?: Array<{
              thumbnailBottomOverlayViewModel?: {
                badges?: Array<{
                  thumbnailBadgeViewModel?: { text?: string };
                }>;
              };
            }>;
          };
        };
      };

      const rawTitle =
        lvm.metadata?.lockupMetadataViewModel?.title?.content ?? '';
      const channelName = (
        lvm.metadata?.lockupMetadataViewModel?.metadata
          ?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]
          ?.text?.content ?? ''
      )
        .replace(/\s*-\s*Topic$/i, '')
        .trim();

      const durationBadge =
        lvm.contentImage?.thumbnailViewModel?.overlays?.[0]
          ?.thumbnailBottomOverlayViewModel?.badges?.[0]
          ?.thumbnailBadgeViewModel?.text;

      if (rawTitle && !seenTitles.has(rawTitle)) {
        seenTitles.add(rawTitle);
        const cleaned = cleanYouTubeTrackTitle(
          rawTitle,
          channelName || fallbackAuthor || 'Unknown Artist'
        );
        tracks.push({
          trackNumber: tracks.length + 1,
          title: cleaned.title,
          artists: cleaned.artists,
          durationSec: parseDurationText(durationBadge),
          explicit: /\bexplicit\b/i.test(rawTitle),
        });
      }
    }

    if (
      typeof node.playlistVideoRenderer === 'object' &&
      node.playlistVideoRenderer
    ) {
      const pvr = node.playlistVideoRenderer as {
        title?: { runs?: Array<{ text?: string }>; simpleText?: string };
        shortBylineText?: { runs?: Array<{ text?: string }> };
        lengthText?: { simpleText?: string };
      };
      const rawTitle =
        pvr.title?.runs?.[0]?.text ?? pvr.title?.simpleText ?? '';
      const channelName = (pvr.shortBylineText?.runs?.[0]?.text ?? '')
        .replace(/\s*-\s*Topic$/i, '')
        .trim();
      if (rawTitle && !seenTitles.has(rawTitle)) {
        seenTitles.add(rawTitle);
        const cleaned = cleanYouTubeTrackTitle(
          rawTitle,
          channelName || fallbackAuthor || 'Unknown Artist'
        );
        tracks.push({
          trackNumber: tracks.length + 1,
          title: cleaned.title,
          artists: cleaned.artists,
          durationSec: parseDurationText(pvr.lengthText?.simpleText),
          explicit: /\bexplicit\b/i.test(rawTitle),
        });
      }
    }
  });

  return { playlistTitle, continuationToken };
}

async function parseYouTubeInitialDataTracks(html: string): Promise<{
  tracks: ResolvedTrackHint[];
  playlistTitle: string;
  playlistAuthor: string;
}> {
  const tracks: ResolvedTrackHint[] = [];
  let playlistTitle = '';
  const playlistAuthor = '';
  const seenTitles = new Set<string>();

  const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]+?\});\s*<\/script>/);
  if (!m?.[1]) return { tracks, playlistTitle, playlistAuthor };

  try {
    const data = JSON.parse(m[1]) as Record<string, unknown>;
    const firstPage = extractYouTubeTracksAndToken(
      data,
      tracks,
      seenTitles,
      playlistAuthor
    );
    playlistTitle = firstPage.playlistTitle;
    let nextToken = firstPage.continuationToken;

    // Follow continuation pages up to 200 tracks
    let pages = 0;
    while (nextToken && tracks.length < 200 && pages < 3) {
      pages += 1;
      const contRes = await fetch('https://www.youtube.com/youtubei/v1/browse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Cookie: YT_CONSENT_COOKIE,
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: '2.20240101.00.00',
            },
          },
          continuation: nextToken,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!contRes.ok) break;
      const contData = (await contRes.json()) as Record<string, unknown>;
      const pageRes = extractYouTubeTracksAndToken(
        contData,
        tracks,
        seenTitles,
        playlistAuthor
      );
      if (!pageRes.continuationToken || pageRes.continuationToken === nextToken) {
        break;
      }
      nextToken = pageRes.continuationToken;
    }
  } catch {
    // Non-fatal
  }

  return {
    tracks: tracks.slice(0, 200),
    playlistTitle: playlistTitle.replace(/^Album\s*-\s*/i, '').trim(),
    playlistAuthor,
  };
}

async function fetchYouTubeMusicBrowseAlbum(browseId: string): Promise<{
  albumTitle: string;
  artistHint: string;
  releaseYear: string;
  thumbnailUrl: string;
  tracks: ResolvedTrackHint[];
} | null> {
  try {
    let albumTitle = '';
    let artistHint = '';
    let releaseYear = '';
    let thumbnailUrl = '';
    const tracks: ResolvedTrackHint[] = [];
    const seenKeys = new Set<string>();
    let continuationToken: string | null = null;
    let pages = 0;

    do {
      const res = await fetch(
        'https://music.youtube.com/youtubei/v1/browse',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            Cookie: YT_CONSENT_COOKIE,
          },
          body: JSON.stringify({
            context: {
              client: {
                clientName: 'WEB_REMIX',
                clientVersion: '1.20240101.01.00',
              },
            },
            ...(continuationToken
              ? { continuation: continuationToken }
              : { browseId }),
          }),
          signal: AbortSignal.timeout(5500),
        }
      );
      if (!res.ok) break;
      const data = (await res.json()) as Record<string, unknown>;
      let nextToken: string | null = null;

      walkJsonNodes(data, (node) => {
        if (
          typeof node.continuationCommand === 'object' &&
          node.continuationCommand
        ) {
          const cmd = node.continuationCommand as { token?: string };
          if (cmd.token) nextToken = cmd.token;
        }

        if (
          !albumTitle &&
          typeof node.musicResponsiveHeaderRenderer === 'object' &&
          node.musicResponsiveHeaderRenderer
        ) {
          const hdr = node.musicResponsiveHeaderRenderer as {
            title?: { runs?: Array<{ text?: string }> };
            straplineTextOne?: { runs?: Array<{ text?: string }> };
            subtitle?: { runs?: Array<{ text?: string }> };
            thumbnail?: {
              musicThumbnailRenderer?: {
                thumbnail?: { thumbnails?: Array<{ url?: string }> };
              };
            };
          };
          albumTitle = hdr.title?.runs?.map((r) => r.text ?? '').join('') ?? '';
          artistHint =
            hdr.straplineTextOne?.runs?.map((r) => r.text ?? '').join('') ?? '';
          const sub =
            hdr.subtitle?.runs?.map((r) => r.text ?? '').join('') ?? '';
          const ym = sub.match(/\b(19|20)\d{2}\b/);
          if (ym) releaseYear = ym[0];
          const thumbs =
            hdr.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails ?? [];
          thumbnailUrl = thumbs[thumbs.length - 1]?.url ?? '';
        }

        if (
          typeof node.musicResponsiveListItemRenderer === 'object' &&
          node.musicResponsiveListItemRenderer
        ) {
          const item = node.musicResponsiveListItemRenderer as {
            flexColumns?: Array<{
              musicResponsiveListItemFlexColumnRenderer?: {
                text?: { runs?: Array<{ text?: string }> };
              };
            }>;
            fixedColumns?: Array<{
              musicResponsiveListItemFixedColumnRenderer?: {
                text?: { runs?: Array<{ text?: string }> };
              };
            }>;
            badges?: Array<{
              musicInlineBadgeRenderer?: {
                accessibilityData?: { accessibilityData?: { label?: string } };
              };
            }>;
          };

          const title =
            item.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer
              ?.text?.runs?.[0]?.text ?? '';
          const artistRuns =
            item.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer
              ?.text?.runs ?? [];
          const rawArtist = artistRuns
            .map((r) => r.text ?? '')
            .join('')
            .split('•')[0]
            .trim();
          const durationStr =
            item.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer
              ?.text?.runs?.[0]?.text;
          const explicit = Boolean(
            item.badges?.some((b) =>
              /explicit/i.test(
                b.musicInlineBadgeRenderer?.accessibilityData?.accessibilityData
                  ?.label ?? ''
              )
            )
          );

          const key = `${title}::${rawArtist}`;
          if (title && !seenKeys.has(key)) {
            seenKeys.add(key);
            tracks.push({
              trackNumber: tracks.length + 1,
              title,
              artists: splitArtists(
                rawArtist || artistHint || 'Unknown',
                title
              ),
              durationSec: parseDurationText(durationStr),
              explicit,
            });
          }
        }
      });

      if (!nextToken || nextToken === continuationToken) break;
      continuationToken = nextToken;
      pages += 1;
    } while (continuationToken && tracks.length < 200 && pages < 3);

    if (tracks.length === 0) return null;
    return {
      albumTitle: albumTitle || 'Unknown Album',
      artistHint: artistHint || tracks[0]?.artists[0] || 'Unknown Artist',
      releaseYear: releaseYear || '2024',
      thumbnailUrl,
      tracks: tracks.slice(0, 200),
    };
  } catch {
    return null;
  }
}

async function lookupDeezerAlbum(
  albumTitle: string,
  artistHint: string
): Promise<{
  tracks: ResolvedTrackHint[];
  releaseYear?: string;
  genre?: string;
  artworkUrl?: string;
  albumName?: string;
  artistName?: string;
}> {
  if (!albumTitle) return { tracks: [] };
  const query = `${artistHint} ${albumTitle}`.trim();
  try {
    const searchRes = await fetch(
      `https://api.deezer.com/search/album?q=${encodeURIComponent(query)}&limit=4`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!searchRes.ok) return { tracks: [] };
    const searchData = (await searchRes.json()) as {
      data?: Array<{
        id: number;
        title: string;
        cover_big?: string;
        artist?: { name?: string };
      }>;
    };

    const candidates = searchData.data ?? [];
    if (candidates.length === 0) return { tracks: [] };

    const normAlbum = albumTitle
      .toLowerCase()
      .replace(/\s*-\s*(ep|single)$/i, '')
      .trim();
    const normArtist = artistHint.toLowerCase().trim();

    const best =
      candidates.find((c) => {
        const cn = c.title.toLowerCase();
        const an = (c.artist?.name ?? '').toLowerCase();
        return (
          (cn.includes(normAlbum) || normAlbum.includes(cn)) &&
          (!normArtist || an.includes(normArtist) || normArtist.includes(an))
        );
      }) ?? candidates[0];

    const albumRes = await fetch(`https://api.deezer.com/album/${best.id}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (!albumRes.ok) return { tracks: [] };

    const albumData = (await albumRes.json()) as {
      title?: string;
      release_date?: string;
      cover_big?: string;
      cover_medium?: string;
      artist?: { name?: string };
      genres?: { data?: Array<{ name?: string }> };
      tracks?: {
        data?: Array<{
          title?: string;
          duration?: number;
          explicit_lyrics?: boolean;
          preview?: string;
          artist?: { name?: string };
          contributors?: Array<{ name?: string }>;
        }>;
      };
    };

    const trackRows = albumData.tracks?.data ?? [];
    const tracks: ResolvedTrackHint[] = trackRows.slice(0, 200).map((t, idx) => {
      const contributorNames = (t.contributors ?? [])
        .map((c) => c.name ?? '')
        .filter(Boolean);
      const baseArtist =
        t.artist?.name ?? albumData.artist?.name ?? artistHint;
      const mergedArtists = Array.from(
        new Set([
          ...splitArtists(baseArtist, t.title ?? ''),
          ...contributorNames,
        ])
      );
      return {
        trackNumber: idx + 1,
        title: t.title ?? `Track ${idx + 1}`,
        artists: mergedArtists.length > 0 ? mergedArtists : [baseArtist],
        durationSec: Math.max(45, Number(t.duration) || 190),
        explicit: Boolean(t.explicit_lyrics),
        previewAudioUrl: t.preview || undefined,
      };
    });

    return {
      tracks,
      releaseYear: albumData.release_date?.slice(0, 4),
      genre: albumData.genres?.data?.[0]?.name,
      artworkUrl: albumData.cover_big || albumData.cover_medium,
      albumName: albumData.title,
      artistName: albumData.artist?.name,
    };
  } catch {
    return { tracks: [] };
  }
}

async function lookupITunesAlbumTracks(
  albumTitle: string,
  artistHint: string
): Promise<{
  tracks: ResolvedTrackHint[];
  releaseYear?: string;
  genre?: string;
  artworkUrl?: string;
  albumName?: string;
  artistName?: string;
}> {
  if (!albumTitle) return { tracks: [] };
  const query = `${artistHint} ${albumTitle}`.trim();
  try {
    const searchRes = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=album&limit=4`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!searchRes.ok) return { tracks: [] };
    const searchData = (await searchRes.json()) as {
      results?: Array<{
        collectionId?: number;
        collectionName?: string;
        artistName?: string;
        releaseDate?: string;
        primaryGenreName?: string;
        artworkUrl100?: string;
      }>;
    };

    const candidates = searchData.results ?? [];
    if (candidates.length === 0) return { tracks: [] };

    const normAlbum = albumTitle
      .toLowerCase()
      .replace(/\s*-\s*(ep|single)$/i, '')
      .trim();
    const normArtist = artistHint.toLowerCase().trim();

    const bestMatch =
      candidates.find((c) => {
        const cn = (c.collectionName ?? '').toLowerCase();
        const an = (c.artistName ?? '').toLowerCase();
        return (
          (cn.includes(normAlbum) || normAlbum.includes(cn)) &&
          (!normArtist || an.includes(normArtist) || normArtist.includes(an))
        );
      }) ?? candidates[0];

    if (!bestMatch.collectionId) return { tracks: [] };

    const lookupRes = await fetch(
      `https://itunes.apple.com/lookup?id=${bestMatch.collectionId}&entity=song&limit=200`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!lookupRes.ok) return { tracks: [] };

    const lookupData = (await lookupRes.json()) as {
      results?: Array<{
        wrapperType?: string;
        kind?: string;
        trackNumber?: number;
        trackName?: string;
        artistName?: string;
        trackTimeMillis?: number;
        trackExplicitness?: string;
        previewUrl?: string;
      }>;
    };

    const songRows = (lookupData.results ?? []).filter(
      (r) => r.wrapperType === 'track' && r.kind === 'song' && r.trackName
    );

    const tracks: ResolvedTrackHint[] = songRows.slice(0, 200).map((s, idx) => {
      const title = s.trackName ?? `Track ${idx + 1}`;
      const rawArtist = s.artistName ?? bestMatch.artistName ?? artistHint;
      return {
        trackNumber: s.trackNumber ?? idx + 1,
        title,
        artists: splitArtists(rawArtist, title),
        durationSec: Math.max(45, Math.round((s.trackTimeMillis ?? 190000) / 1000)),
        explicit: s.trackExplicitness === 'explicit',
        previewAudioUrl: s.previewUrl || undefined,
      };
    });

    return {
      tracks,
      releaseYear: bestMatch.releaseDate?.slice(0, 4),
      genre: bestMatch.primaryGenreName,
      artworkUrl: bestMatch.artworkUrl100?.replace('100x100bb', '600x600bb'),
      albumName: bestMatch.collectionName,
      artistName: bestMatch.artistName,
    };
  } catch {
    return { tracks: [] };
  }
}

async function fetchAlbumUrlMetadata(rawUrl: string): Promise<UrlMetadata> {
  const resolvedUrl = await resolveFinalUrl(rawUrl);
  const platform = detectPlatform(resolvedUrl);

  let oembedTitle = '';
  let authorHint = '';
  let thumbnailUrl = '';
  let ogTitle = '';
  let ogDescription = '';
  let releaseYear = '';
  let genre = '';
  let resolvedTracks: ResolvedTrackHint[] = [];

  if (platform === 'spotify') {
    const apiEntity = await fetchSpotifyApiEntity(resolvedUrl);
    if (apiEntity) {
      oembedTitle = apiEntity.albumTitle;
      authorHint = apiEntity.artistHint;
      releaseYear = apiEntity.releaseYear;
      thumbnailUrl = apiEntity.thumbnailUrl;
      resolvedTracks = apiEntity.tracks;
    } else {
      const embed = await fetchSpotifyEmbedEntity(resolvedUrl);
      if (embed) {
        oembedTitle = embed.albumTitle;
        authorHint = embed.artistHint;
        thumbnailUrl = embed.thumbnailUrl;
        resolvedTracks = embed.tracks;
      }
    }
  }

  let ytListId = '';
  let ytBrowseId = '';
  if (platform === 'youtube_music') {
    try {
      const u = new URL(resolvedUrl);
      ytListId = u.searchParams.get('list') ?? '';
      const bm = u.pathname.match(/\/browse\/([^/?#]+)/i);
      if (bm?.[1]) ytBrowseId = bm[1];
    } catch {
      // Ignore
    }

    // Try YouTube Music Browse API directly if /browse/MPREb_... or VL<listId>
    const browseTarget = ytBrowseId || (ytListId ? `VL${ytListId}` : '');
    if (browseTarget) {
      const ytBrowse = await fetchYouTubeMusicBrowseAlbum(browseTarget);
      if (ytBrowse) {
        oembedTitle = ytBrowse.albumTitle;
        authorHint = ytBrowse.artistHint;
        releaseYear = ytBrowse.releaseYear;
        thumbnailUrl = ytBrowse.thumbnailUrl;
        resolvedTracks = ytBrowse.tracks;
      }
    }
  }

  // Always check oEmbed if we still lack title or thumbnail
  if (!oembedTitle || !thumbnailUrl) {
    const ytTargetForOembed = ytListId
      ? `https://www.youtube.com/playlist?list=${ytListId}`
      : resolvedUrl.replace('music.youtube.com', 'www.youtube.com');

    const oembedEndpoint =
      platform === 'spotify'
        ? `https://open.spotify.com/oembed?url=${encodeURIComponent(resolvedUrl)}`
        : `https://www.youtube.com/oembed?url=${encodeURIComponent(ytTargetForOembed)}&format=json`;

    try {
      const res = await fetch(oembedEndpoint, {
        signal: AbortSignal.timeout(4500),
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CleanSpin/1.0)' },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (!oembedTitle) {
          oembedTitle = (data.title ?? '').replace(/^Album\s*-\s*/i, '').trim();
        }
        if (!authorHint) {
          authorHint = (data.author_name ?? '')
            .replace(/\s*-\s*Topic$/i, '')
            .trim();
        }
        if (!thumbnailUrl && data.thumbnail_url) {
          thumbnailUrl = data.thumbnail_url;
        }
      }
    } catch {
      // Non-fatal
    }
  }

  // Fetch HTML OpenGraph / ytInitialData if tracks still empty or metadata incomplete
  if (resolvedTracks.length === 0 || !oembedTitle) {
    const htmlTarget =
      platform === 'youtube_music' && ytListId
        ? `https://www.youtube.com/playlist?list=${ytListId}`
        : resolvedUrl;
    try {
      const pageRes = await fetch(htmlTarget, {
        signal: AbortSignal.timeout(5500),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
          Cookie: YT_CONSENT_COOKIE,
        },
      });
      if (pageRes.ok) {
        const html = await pageRes.text();
        const ogTitleMatch = html.match(
          /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i
        );
        const ogImageMatch = html.match(
          /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i
        );
        const ogDescMatch = html.match(
          /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i
        );
        const titleTagMatch = html.match(/<title>([^<]+)<\/title>/i);

        ogTitle = decodeHtmlEntities(
          ogTitleMatch?.[1] ?? titleTagMatch?.[1] ?? ''
        );
        if (!thumbnailUrl && ogImageMatch?.[1]) {
          thumbnailUrl = decodeHtmlEntities(ogImageMatch[1]);
        }
        if (ogDescMatch?.[1]) {
          ogDescription = decodeHtmlEntities(ogDescMatch[1]);
        }
        if (platform === 'youtube_music' && resolvedTracks.length === 0) {
          const parsedYt = await parseYouTubeInitialDataTracks(html);
          if (parsedYt.tracks.length > 0) {
            resolvedTracks = parsedYt.tracks;
            if (!oembedTitle && parsedYt.playlistTitle) {
              oembedTitle = parsedYt.playlistTitle;
            }
          }
        }
      }
    } catch {
      // Non-fatal
    }
  }

  let albumTitle = oembedTitle;
  let artistHint = authorHint;

  if (platform === 'spotify') {
    const parsed = parseSpotifyTitleAndArtist(
      ogTitle,
      ogDescription,
      oembedTitle
    );
    if (!albumTitle) albumTitle = parsed.albumTitle;
    if (!artistHint) artistHint = parsed.artistHint;
    if (!releaseYear) releaseYear = parsed.releaseYear;
  } else if (!albumTitle && ogTitle) {
    albumTitle = ogTitle
      .replace(/^Album\s*-\s*/i, '')
      .replace(/\s*-\s*YouTube(?:\s*Music)?$/i, '')
      .trim();
  }

  // Enrich with Deezer & iTunes (genre, releaseYear, high-res cover, explicit flags, previews, and >100 track album fallback)
  const [deezer, itunes] = await Promise.all([
    lookupDeezerAlbum(albumTitle, artistHint),
    lookupITunesAlbumTracks(albumTitle, artistHint),
  ]);

  const fullerCatalogTracks =
    deezer.tracks.length >= itunes.tracks.length
      ? deezer.tracks
      : itunes.tracks;

  if (resolvedTracks.length === 0) {
    resolvedTracks = fullerCatalogTracks;
  } else if (
    platform === 'spotify' &&
    resolvedTracks.length === 100 &&
    fullerCatalogTracks.length > 100 &&
    resolvedUrl.includes('/album/')
  ) {
    // Spotify embed caps at 100 tracks; for large albums use full catalog tracklist
    resolvedTracks = fullerCatalogTracks;
  } else {
    // Merge audio previews & explicit flags by matching track title
    const refTracks =
      deezer.tracks.length > 0 ? deezer.tracks : itunes.tracks;
    const normTitle = (s: string) =>
      s
        .toLowerCase()
        .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
        .replace(/[^a-z0-9\u0400-\u04ff]+/gi, ' ')
        .trim();
    const refByTitle = new Map<string, ResolvedTrackHint>();
    for (const rt of refTracks) {
      const k = normTitle(rt.title);
      if (k && !refByTitle.has(k)) refByTitle.set(k, rt);
    }
    resolvedTracks = resolvedTracks.map((tr) => {
      const matched = refByTitle.get(normTitle(tr.title));
      return {
        ...tr,
        previewAudioUrl: tr.previewAudioUrl || matched?.previewAudioUrl,
        explicit: tr.explicit || Boolean(matched?.explicit),
      };
    });
  }

  releaseYear =
    releaseYear || deezer.releaseYear || itunes.releaseYear || '2024';
  genre = deezer.genre || itunes.genre || 'Music';

  return {
    platform,
    albumTitle:
      albumTitle || deezer.albumName || itunes.albumName || 'Unknown Album',
    artistHint:
      artistHint ||
      deezer.artistName ||
      itunes.artistName ||
      resolvedTracks[0]?.artists[0] ||
      'Unknown Artist',
    releaseYear,
    genre,
    thumbnailUrl: thumbnailUrl || deezer.artworkUrl || itunes.artworkUrl || '',
    descriptionHint: ogDescription,
    resolvedTracks,
  };
}

function parseLrcLines(
  syncedLyrics: string | null | undefined,
  plainLyrics: string | null | undefined,
  durationSec: number
): Array<{ timeSec: number; original: string }> {
  if (syncedLyrics && syncedLyrics.trim()) {
    const parsed: Array<{ timeSec: number; original: string }> = [];
    for (const rawLine of syncedLyrics.split('\n')) {
      const m = rawLine.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
      if (!m) continue;
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const text = m[3].trim();
      if (!text || text === '♪') continue;
      parsed.push({
        timeSec: Math.min(
          durationSec - 1,
          Math.max(0, Math.round(mins * 60 + secs))
        ),
        original: text,
      });
    }
    if (parsed.length > 0) {
      return parsed;
    }
  }

  if (plainLyrics && plainLyrics.trim()) {
    const lines = plainLyrics
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && l !== '♪');
    if (lines.length === 0) return [];
    const step = Math.max(2, Math.floor((durationSec - 6) / lines.length));
    return lines.map((line, i) => ({
      timeSec: Math.min(durationSec - 2, i * step),
      original: line,
    }));
  }

  return [];
}

const CYR_TO_LAT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ye',
  ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l',
  м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u',
  ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '',
  ю: 'yu', я: 'ya', ы: 'y', э: 'e', ё: 'yo', ъ: '',
};

function toLatinFold(input: string): string {
  return Array.from(input.toLowerCase())
    .map((ch) => CYR_TO_LAT[ch] ?? ch)
    .join('')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function artistsRoughlyMatch(expected: string, candidate: string): boolean {
  const a = expected.toLowerCase().trim();
  const b = candidate.toLowerCase().trim();
  if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;

  const fa = toLatinFold(a);
  const fb = toLatinFold(b);
  if (!fa || !fb) return false;
  if (fa.includes(fb) || fb.includes(fa)) return true;

  const firstA = fa.split(' ')[0];
  const firstB = fb.split(' ')[0];
  return firstA.length >= 4 && firstA === firstB;
}

async function fetchTrackLyrics(
  artist: string,
  title: string,
  albumName: string,
  durationSec: number
): Promise<Array<{ timeSec: number; original: string }>> {
  const cleanTitle = title
    .replace(
      /\s*\((?:feat\.?|ft\.?|with|explicit|clean|remaster\w*)[^)]*\)/gi,
      ''
    )
    .trim();

  try {
    const url = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(
      artist
    )}&track_name=${encodeURIComponent(cleanTitle)}&album_name=${encodeURIComponent(
      albumName
    )}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (res.ok) {
      const data = (await res.json()) as {
        artistName?: string;
        syncedLyrics?: string;
        plainLyrics?: string;
      };
      if (!data.artistName || artistsRoughlyMatch(artist, data.artistName)) {
        const lines = parseLrcLines(
          data.syncedLyrics,
          data.plainLyrics,
          durationSec
        );
        if (lines.length > 0) return lines;
      }
    }
  } catch {
    // Fallback to search
  }

  try {
    const q = `${artist} ${cleanTitle}`.trim();
    const res = await fetch(
      `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`,
      { signal: AbortSignal.timeout(3500) }
    );
    if (res.ok) {
      const list = (await res.json()) as Array<{
        artistName?: string;
        trackName?: string;
        syncedLyrics?: string;
        plainLyrics?: string;
      }>;
      if (Array.isArray(list) && list.length > 0) {
        const titleFold = toLatinFold(cleanTitle);
        const verified = list.find((item) => {
          const itemArtist = item.artistName ?? '';
          const itemTrack = item.trackName ?? '';
          const isTranslation = /\((?:перевод|переклад|russian|rus|cover)\)/i.test(
            itemTrack
          );
          if (isTranslation) return false;
          const artistOk = artistsRoughlyMatch(artist, itemArtist);
          const itemTrackFold = toLatinFold(itemTrack);
          const titleOk =
            !titleFold ||
            itemTrackFold.includes(titleFold) ||
            titleFold.includes(itemTrackFold);
          return artistOk && titleOk;
        });

        if (verified) {
          const lines = parseLrcLines(
            verified.syncedLyrics,
            verified.plainLyrics,
            durationSec
          );
          if (lines.length > 0) return lines;
        }
      }
    }
  } catch {
    // Fallback to lyrics.ovh
  }

  try {
    const res = await fetch(
      `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(
        cleanTitle
      )}`,
      { signal: AbortSignal.timeout(3500) }
    );
    if (res.ok) {
      const data = (await res.json()) as { lyrics?: string };
      const lines = parseLrcLines(null, data.lyrics, durationSec);
      if (lines.length > 0) return lines;
    }
  } catch {
    // Non-fatal
  }

  return [];
}

const WIKIDATA_COUNTRY_MAP: Record<string, string> = {
  Q212: 'Ukraine',
  Q159: 'Russia',
  Q184: 'Belarus',
  Q30: 'USA',
  Q145: 'UK',
  Q16: 'Canada',
  Q142: 'France',
  Q183: 'Germany',
  Q36: 'Poland',
  Q408: 'Australia',
  Q29: 'Spain',
  Q38: 'Italy',
  Q34: 'Sweden',
  Q20: 'Norway',
  Q55: 'Netherlands',
  Q884: 'South Korea',
  Q17: 'Japan',
  Q155: 'Brazil',
  Q96: 'Mexico',
  Q241: 'Cuba',
};

// Strictly ordered: check Ukraine BEFORE Russia, and match ONLY descriptions or first-sentence nationality clauses!
const STRICT_DESCRIPTION_PATTERNS: Array<{ pattern: RegExp; country: string }> = [
  { pattern: /\bukrainian\b|україн/i, country: 'Ukraine' },
  { pattern: /\brussian\b|російськ/i, country: 'Russia' },
  { pattern: /\bbelarusian\b|білорус/i, country: 'Belarus' },
  { pattern: /\bamerican\b|американськ/i, country: 'USA' },
  { pattern: /\bbritish\b|\benglish\b|британськ/i, country: 'UK' },
  { pattern: /\bcanadian\b|канадськ/i, country: 'Canada' },
  { pattern: /\bfrench\b|французьк/i, country: 'France' },
  { pattern: /\bgerman\b|німецьк/i, country: 'Germany' },
  { pattern: /\bpolish\b|польськ/i, country: 'Poland' },
  { pattern: /\baustralian\b|австралійськ/i, country: 'Australia' },
  { pattern: /\bspanish\b|іспанськ/i, country: 'Spain' },
  { pattern: /\bsouth korean\b|\bkorean\b|південнокорейськ/i, country: 'South Korea' },
];

const MUSIC_ROLE_REGEX =
  /\b(singer|rapper|musician|band|group|duo|dj|producer|songwriter|artist|vocalist|composer|rock|pop|hip hop|indie)\b|співа|репер|музикант|гурт|виконав|композитор|діджей/i;

async function lookupWikidataOrigin(artistName: string): Promise<{
  origin: string;
  sourceUrl?: string;
  sourceTitle?: string;
} | null> {
  try {
    const searchRes = await fetch(
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
        artistName
      )}&language=en&format=json&limit=4`,
      {
        signal: AbortSignal.timeout(4000),
        headers: { 'User-Agent': 'CleanSpin/1.0' },
      }
    );
    if (!searchRes.ok) return null;
    const searchData = (await searchRes.json()) as {
      search?: Array<{
        id: string;
        label?: string;
        description?: string;
      }>;
    };

    const candidates = searchData.search ?? [];
    if (candidates.length === 0) return null;

    const musicCandidate =
      candidates.find((c) => MUSIC_ROLE_REGEX.test(c.description ?? '')) ??
      candidates[0];
    if (!musicCandidate?.id) return null;

    // First check structured description if explicitly musical
    if (musicCandidate.description && MUSIC_ROLE_REGEX.test(musicCandidate.description)) {
      for (const entry of STRICT_DESCRIPTION_PATTERNS) {
        if (entry.pattern.test(musicCandidate.description)) {
          return {
            origin: entry.country,
            sourceUrl: `https://www.wikidata.org/wiki/${musicCandidate.id}`,
            sourceTitle: `${musicCandidate.label || artistName} — Wikidata`,
          };
        }
      }
    }

    // Fetch structured P27 (citizenship) and P495 (country of origin)
    const entRes = await fetch(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${musicCandidate.id}&props=claims&format=json`,
      {
        signal: AbortSignal.timeout(4000),
        headers: { 'User-Agent': 'CleanSpin/1.0' },
      }
    );
    if (!entRes.ok) return null;
    const entData = (await entRes.json()) as {
      entities?: Record<
        string,
        {
          claims?: Record<
            string,
            Array<{
              mainsnak?: { datavalue?: { value?: { id?: string } } };
            }>
          >;
        }
      >;
    };

    const claims = entData.entities?.[musicCandidate.id]?.claims;
    if (!claims) return null;

    const qIds: string[] = [];
    for (const prop of ['P495', 'P27', 'P17']) {
      for (const item of claims[prop] ?? []) {
        const qid = item.mainsnak?.datavalue?.value?.id;
        if (qid) qIds.push(qid);
      }
    }

    // Prioritize Ukraine (Q212) if artist holds Ukrainian origin/citizenship
    if (qIds.includes('Q212')) {
      return {
        origin: 'Ukraine',
        sourceUrl: `https://www.wikidata.org/wiki/${musicCandidate.id}`,
        sourceTitle: `${musicCandidate.label || artistName} — Wikidata`,
      };
    }

    for (const qid of qIds) {
      if (WIKIDATA_COUNTRY_MAP[qid]) {
        return {
          origin: WIKIDATA_COUNTRY_MAP[qid],
          sourceUrl: `https://www.wikidata.org/wiki/${musicCandidate.id}`,
          sourceTitle: `${musicCandidate.label || artistName} — Wikidata`,
        };
      }
    }
  } catch {
    // Non-fatal
  }
  return null;
}

async function lookupArtistOrigin(artistName: string): Promise<{
  origin: string;
  sourceUrl?: string;
  sourceTitle?: string;
}> {
  const clean = artistName.trim();
  if (!clean) return { origin: 'Unknown' };

  // 1. Reliable structured check via Wikidata P27/P495
  const wd = await lookupWikidataOrigin(clean);
  if (wd) return wd;

  // 2. Fallback to Wikipedia description + strictly first-sentence nationality clause
  const hasCyrillic = /[\u0400-\u04FF]/.test(clean);
  const wikiOrder: Array<'uk' | 'en'> = hasCyrillic ? ['uk', 'en'] : ['en', 'uk'];

  for (const wikiLang of wikiOrder) {
    try {
      const searchUrl = `https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        wikiLang === 'uk'
          ? `${clean} співак АБО гурт АБО музикант`
          : `${clean} musician OR singer OR rapper OR band`
      )}&format=json&srlimit=1`;
      const searchRes = await fetch(searchUrl, {
        signal: AbortSignal.timeout(4000),
        headers: { 'User-Agent': 'CleanSpin/1.0' },
      });
      if (!searchRes.ok) continue;
      const searchData = (await searchRes.json()) as {
        query?: { search?: Array<{ title?: string }> };
      };
      const first = searchData.query?.search?.[0];
      if (!first?.title) continue;

      const summaryRes = await fetch(
        `https://${wikiLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          first.title.replace(/ /g, '_')
        )}`,
        {
          signal: AbortSignal.timeout(4000),
          headers: { 'User-Agent': 'CleanSpin/1.0' },
        }
      );
      if (!summaryRes.ok) continue;

      const sumData = (await summaryRes.json()) as {
        description?: string;
        extract?: string;
        content_urls?: { desktop?: { page?: string } };
      };

      const pageUrl =
        sumData.content_urls?.desktop?.page ||
        `https://${wikiLang}.wikipedia.org/wiki/${encodeURIComponent(
          first.title.replace(/ /g, '_')
        )}`;

      const desc = sumData.description ?? '';
      const firstSentence = (sumData.extract ?? '').split(/(?<=[.!?])\s+/)[0] ?? '';

      // Check concise description first (e.g. "Ukrainian rock band")
      if (desc && MUSIC_ROLE_REGEX.test(desc)) {
        for (const entry of STRICT_DESCRIPTION_PATTERNS) {
          if (entry.pattern.test(desc)) {
            return {
              origin: entry.country,
              sourceUrl: pageUrl,
              sourceTitle: `${first.title} — Wikipedia`,
            };
          }
        }
      }

      // Check only first sentence copula nationality ("is a Ukrainian singer", "— український гурт")
      if (MUSIC_ROLE_REGEX.test(firstSentence)) {
        for (const entry of STRICT_DESCRIPTION_PATTERNS) {
          if (entry.pattern.test(firstSentence)) {
            return {
              origin: entry.country,
              sourceUrl: pageUrl,
              sourceTitle: `${first.title} — Wikipedia`,
            };
          }
        }
      }
    } catch {
      // Try next wiki
    }
  }

  return { origin: 'Unknown' };
}

async function tryFreeExternalSummaryAndFallback(
  prompt: string,
  jsonMode = false
): Promise<string | null> {
  try {
    const res = await fetch('https://text.pollinations.ai/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [
          {
            role: 'system',
            content: jsonMode
              ? 'Return valid JSON only, no markdown fences.'
              : 'Be concise and factual.',
          },
          { role: 'user', content: prompt },
        ],
        model: 'openai',
        jsonMode,
      }),
      signal: AbortSignal.timeout(6500),
    });
    if (res.ok) {
      const text = await res.text();
      if (text && !text.includes('"FREE_LIMIT"')) {
        return text;
      }
    }
  } catch {
    // Non-fatal
  }

  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: prompt,
        store: false,
        stream: false,
      });
      if (interaction.output_text) {
        return interaction.output_text;
      }
    } catch {
      // Non-fatal
    }
  }

  return null;
}

function buildPlatformSearchUrl(
  platform: Platform,
  artist: string,
  title: string
): string {
  const query = encodeURIComponent(`${artist} ${title}`.trim());
  if (platform === 'spotify') {
    return `https://open.spotify.com/search/${query}`;
  }
  return `https://music.youtube.com/search?q=${query}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze-album', async (req, res) => {
    const body = req.body as {
      url?: string;
      config?: CensorshipConfig;
      uiLanguage?: LanguageCode;
    };

    const rawUrl = (body.url ?? '').trim();
    const uiLanguage: LanguageCode = body.uiLanguage === 'en' ? 'en' : 'uk';
    const config: CensorshipConfig = body.config ?? {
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

    if (!isValidAlbumUrl(rawUrl)) {
      res.status(400).json({
        error:
          uiLanguage === 'uk'
            ? 'Будь ласка, вставте коректне посилання на альбом Spotify або YouTube Music.'
            : 'Please paste a valid Spotify or YouTube Music album URL.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const cacheKey = `${rawUrl.toLowerCase()}::${uiLanguage}`;
      const cachedBase = albumResultCache.get(cacheKey);

      if (cachedBase) {
        sendEvent({
          type: 'progress',
          stage: 'auditing',
          message:
            uiLanguage === 'uk'
              ? 'Застосовуємо обрані правила цензури...'
              : 'Applying selected censorship rules...',
        });
        const recomputed = applyConfigToAlbumResult(
          cachedBase,
          config,
          uiLanguage
        );
        sendEvent({ type: 'complete', result: recomputed });
        res.end();
        return;
      }

      sendEvent({
        type: 'progress',
        stage: 'metadata',
        message:
          uiLanguage === 'uk'
            ? 'Зчитуємо метадані, обкладинку та трек-лист альбому...'
            : 'Reading album metadata, artwork, and tracklist...',
      });

      const meta = await fetchAlbumUrlMetadata(rawUrl);

      if (meta.resolvedTracks.length === 0) {
        const aiTrackJson = await tryFreeExternalSummaryAndFallback(
          `Return JSON {"albumTitle":string,"albumArtist":string,"releaseYear":string,"genre":string,"tracks":[{"trackNumber":number,"title":string,"artists":[string],"durationSec":number,"explicit":boolean}]} for this album URL: ${rawUrl} (title hint: ${meta.albumTitle}, artist hint: ${meta.artistHint}).`,
          true
        );
        if (aiTrackJson) {
          try {
            const parsedAi = JSON.parse(
              aiTrackJson.replace(/^```json\s*|\s*```$/g, '').trim()
            ) as {
              albumTitle?: string;
              albumArtist?: string;
              releaseYear?: string;
              genre?: string;
              tracks?: Array<{
                trackNumber?: number;
                title: string;
                artists?: string[];
                durationSec?: number;
                explicit?: boolean;
              }>;
            };
            if (parsedAi.albumTitle) meta.albumTitle = parsedAi.albumTitle;
            if (parsedAi.albumArtist) meta.artistHint = parsedAi.albumArtist;
            if (parsedAi.releaseYear) meta.releaseYear = parsedAi.releaseYear;
            if (parsedAi.genre) meta.genre = parsedAi.genre;
            if (parsedAi.tracks?.length) {
              meta.resolvedTracks = parsedAi.tracks.map((tr, i) => ({
                trackNumber: tr.trackNumber ?? i + 1,
                title: tr.title,
                artists: tr.artists?.length ? tr.artists : [meta.artistHint],
                durationSec: tr.durationSec || 195,
                explicit: Boolean(tr.explicit),
              }));
            }
          } catch {
            // Non-fatal
          }
        }
      }

      if (meta.resolvedTracks.length === 0) {
        throw new Error(
          uiLanguage === 'uk'
            ? 'Не вдалося отримати трек-лист цього альбому. Переконайтеся, що посилання веде на публічний альбом Spotify або YouTube Music (або на конкретний трек/плейлист альбому).'
            : 'Could not resolve the tracklist for this album. Please verify the link points to a public Spotify or YouTube Music album or playlist.'
        );
      }

      sendEvent({
        type: 'progress',
        stage: 'grounding',
        message:
          uiLanguage === 'uk'
            ? 'Завантажуємо реальні тексти пісень і перевіряємо походження виконавців...'
            : 'Fetching real lyrics and verifying artist origins...',
      });

      const uniqueArtists = Array.from(
        new Set(meta.resolvedTracks.flatMap((tr) => tr.artists))
      ).slice(0, 60);

      const artistOriginMap = new Map<string, string>();
      const sources: Array<{ title?: string; url: string }> = [
        { title: `${meta.albumTitle} — Source Link`, url: rawUrl },
      ];

      for (let i = 0; i < uniqueArtists.length; i += 10) {
        const artistBatch = uniqueArtists.slice(i, i + 10);
        await Promise.all(
          artistBatch.map(async (artist) => {
            const resOrigin = await lookupArtistOrigin(artist);
            artistOriginMap.set(artist, resOrigin.origin);
            if (resOrigin.sourceUrl && sources.length < 8) {
              sources.push({
                title: resOrigin.sourceTitle,
                url: resOrigin.sourceUrl,
              });
            }
          })
        );
      }

      const lyricsPerTrack: Array<Array<{ timeSec: number; original: string }>> =
        [];
      const totalTrackCount = meta.resolvedTracks.length;
      for (let i = 0; i < totalTrackCount; i += 10) {
        const batch = meta.resolvedTracks.slice(i, i + 10);
        const batchResults = await Promise.all(
          batch.map((tr) =>
            fetchTrackLyrics(
              tr.artists[0] ?? meta.artistHint,
              tr.title,
              meta.albumTitle,
              tr.durationSec
            )
          )
        );
        lyricsPerTrack.push(...batchResults);
        if (totalTrackCount > 15) {
          const doneCount = Math.min(totalTrackCount, i + batch.length);
          sendEvent({
            type: 'progress',
            stage: 'grounding',
            message:
              uiLanguage === 'uk'
                ? `Завантажуємо тексти пісень (${doneCount}/${totalTrackCount})...`
                : `Fetching lyrics (${doneCount}/${totalTrackCount})...`,
          });
        }
      }

      sendEvent({
        type: 'progress',
        stage: 'auditing',
        message:
          uiLanguage === 'uk'
            ? 'Перевіряємо тексти на нецензурну лексику й формуємо очищений альбом...'
            : 'Auditing lyrics for profanity and building your clean album...',
      });

      const fullDiscoveryConfig: CensorshipConfig = {
        rules: {
          profanity: true,
          russianLanguage: true,
          russianArtist: true,
          hateSpeech: true,
          drugsAlcohol: true,
          violence: true,
          sexualContent: true,
        },
        customBlockedWords: config.customBlockedWords,
        customBlockedArtists: config.customBlockedArtists,
        maskingStyle: config.maskingStyle,
      };

      const auditedTracks: TrackAudit[] = meta.resolvedTracks.map((tr, idx) => {
        const rawLyrics = lyricsPerTrack[idx] ?? [];
        const artistOrigins = Array.from(
          new Set(
            tr.artists
              .map((a) => artistOriginMap.get(a) ?? 'Unknown')
              .filter((o) => o !== 'Unknown')
          )
        );
        const combinedText = `${tr.title}\n${rawLyrics
          .map((l) => l.original)
          .join('\n')}`;
        const detectedLanguages = detectLanguagesFromText(
          combinedText,
          artistOrigins
        );

        const { findings, lyricsLines } = auditLyricsDeterministically(
          rawLyrics,
          fullDiscoveryConfig,
          uiLanguage,
          tr.trackNumber
        );

        if (tr.explicit && rawLyrics.length === 0) {
          findings.push({
            id: `exp-${tr.trackNumber}`,
            category: 'profanity',
            matchedText: 'Explicit',
            contextLine: tr.title,
            explanation:
              uiLanguage === 'uk'
                ? 'Платформа позначила трек як Explicit (можлива нецензурна лексика), але синхронізований текст відсутній у відкритій базі.'
                : 'Marked Explicit by platform metadata; full lyrics were unavailable in public lyrics databases.',
            severity: 'medium',
          });
        }

        return {
          id: `trk-${idx + 1}-${Date.now()}`,
          trackNumber: tr.trackNumber,
          title: tr.title,
          artists: tr.artists,
          artistOrigins: artistOrigins.length > 0 ? artistOrigins : ['Unknown'],
          detectedLanguages,
          durationSec: tr.durationSec,
          explicitFlag: tr.explicit,
          status: 'clean',
          removalReasons: [],
          findings,
          lyricsLines,
          platformSearchUrl: buildPlatformSearchUrl(
            meta.platform,
            tr.artists[0] ?? meta.artistHint,
            tr.title
          ),
          previewAudioUrl: tr.previewAudioUrl,
          userOverride: 'auto',
        };
      });

      const prelimResult: AlbumAuditResult = applyConfigToAlbumResult(
        {
          id: `audit-${Date.now()}`,
          analyzedAt: new Date().toISOString(),
          platform: meta.platform,
          sourceUrl: rawUrl,
          albumTitle: meta.albumTitle,
          albumArtist: meta.artistHint,
          releaseYear: meta.releaseYear,
          coverUrl: meta.thumbnailUrl,
          genre: meta.genre,
          reportLanguage: uiLanguage,
          summaryNotes: '',
          sources,
          tracks: auditedTracks,
          configSnapshot: config,
        },
        config,
        uiLanguage
      );

      const cleanCount = prelimResult.tracks.filter(
        (t) => t.status === 'clean'
      ).length;
      const maskedCount = prelimResult.tracks.filter(
        (t) => t.status === 'masked'
      ).length;
      const removedCount = prelimResult.tracks.filter(
        (t) => t.status === 'removed'
      ).length;
      const totalFlags = prelimResult.tracks.reduce(
        (sum, t) => sum + t.findings.length,
        0
      );

      const spotifyPlaylistCapNote =
        meta.platform === 'spotify' &&
        prelimResult.tracks.length === 100 &&
        rawUrl.toLowerCase().includes('/playlist/')
          ? uiLanguage === 'uk'
            ? ' Публічний веб-плеєр Spotify без авторизації віддає перші 100 треків плейлиста (для списків до 200 пісень використовуйте YouTube Music).'
            : ' Note: Spotify public embeds expose the first 100 playlist tracks without login (YouTube Music supports up to 200).'
          : '';

      const defaultSummary =
        uiLanguage === 'uk'
          ? `Перевірено ${prelimResult.tracks.length} треків альбому «${meta.albumTitle}» (${meta.artistHint}). До нового альбому увійшло ${cleanCount + maskedCount} треків (чистих: ${cleanCount}, із замаскованими словами: ${maskedCount}), вилучено: ${removedCount}, знайдено порушень у текстах: ${totalFlags}.${spotifyPlaylistCapNote}`
          : `Audited ${prelimResult.tracks.length} tracks on "${meta.albumTitle}" by ${meta.artistHint}. Approved ${cleanCount + maskedCount} tracks (${cleanCount} clean, ${maskedCount} masked), removed ${removedCount}, with ${totalFlags} flagged lyric items.${spotifyPlaylistCapNote}`;

      const aiSummary = await tryFreeExternalSummaryAndFallback(
        `Write a 2-sentence neutral summary in ${
          uiLanguage === 'uk' ? 'Ukrainian' : 'English'
        } for this album censorship audit: Album "${meta.albumTitle}" by ${
          meta.artistHint
        }, total tracks ${prelimResult.tracks.length}, clean ${cleanCount}, masked ${maskedCount}, removed ${removedCount}, flagged words ${totalFlags}.`
      );

      const finalResult: AlbumAuditResult = {
        ...prelimResult,
        summaryNotes: aiSummary?.trim() || defaultSummary,
      };

      if (albumResultCache.size > 25) {
        const oldest = albumResultCache.keys().next().value;
        if (oldest) albumResultCache.delete(oldest);
      }
      albumResultCache.set(cacheKey, finalResult);

      sendEvent({
        type: 'complete',
        result: finalResult,
      });
      res.end();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : uiLanguage === 'uk'
            ? 'Помилка під час перевірки альбому.'
            : 'Error occurred while auditing the album.';
      sendEvent({
        type: 'error',
        message,
      });
      res.end();
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CleanSpin server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
