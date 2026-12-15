export type Platform = 'spotify' | 'youtube_music' | 'unknown';

export type LanguageCode = 'uk' | 'en';

export type MaskingStyle = 'asterisks' | 'bleep' | 'redacted';

export type CensorshipRuleKey =
  | 'profanity'
  | 'russianLanguage'
  | 'russianArtist'
  | 'hateSpeech'
  | 'drugsAlcohol'
  | 'violence'
  | 'sexualContent';

export interface CensorshipConfig {
  rules: Record<CensorshipRuleKey, boolean>;
  customBlockedWords: string[];
  customBlockedArtists: string[];
  maskingStyle: MaskingStyle;
}

export type FindingSeverity = 'high' | 'medium' | 'low';

export interface TrackFinding {
  id: string;
  category: CensorshipRuleKey | 'customWord' | 'customArtist';
  matchedText: string;
  contextLine: string;
  explanation: string;
  severity: FindingSeverity;
}

export interface LyricsLine {
  index: number;
  timeSec: number;
  original: string;
  censored: string;
  hasCensoredWords: boolean;
  censoredTokens: string[];
}

export type TrackStatus = 'clean' | 'masked' | 'removed';

export interface TrackAudit {
  id: string;
  trackNumber: number;
  title: string;
  artists: string[];
  artistOrigins: string[];
  detectedLanguages: string[];
  durationSec: number;
  explicitFlag: boolean;
  status: TrackStatus;
  removalReasons: string[];
  findings: TrackFinding[];
  lyricsLines: LyricsLine[];
  platformSearchUrl: string;
  previewAudioUrl?: string;
  userOverride?: 'auto' | 'keep' | 'remove';
}

export interface GroundedSource {
  title?: string;
  url: string;
}

export interface AlbumAuditResult {
  id: string;
  analyzedAt: string;
  platform: Platform;
  sourceUrl: string;
  albumTitle: string;
  albumArtist: string;
  releaseYear: string;
  coverUrl: string;
  genre: string;
  reportLanguage: LanguageCode;
  summaryNotes: string;
  sources: GroundedSource[];
  tracks: TrackAudit[];
  configSnapshot: CensorshipConfig;
}

export interface ScanProgressEvent {
  type: 'progress' | 'complete' | 'error';
  stage?: 'metadata' | 'grounding' | 'auditing';
  message?: string;
  result?: AlbumAuditResult;
  code?: string;
}
