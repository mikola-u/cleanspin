import type { CensorshipConfig } from '../types/censorship.ts';

export interface RulePreset {
  id: 'stream' | 'partyNoRu' | 'family';
  config: CensorshipConfig;
}

export const RULE_PRESETS: RulePreset[] = [
  {
    id: 'stream',
    config: {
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
      maskingStyle: 'bleep',
    },
  },
  {
    id: 'partyNoRu',
    config: {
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
    },
  },
  {
    id: 'family',
    config: {
      rules: {
        profanity: true,
        russianLanguage: true,
        russianArtist: true,
        hateSpeech: true,
        drugsAlcohol: true,
        violence: true,
        sexualContent: true,
      },
      customBlockedWords: [],
      customBlockedArtists: [],
      maskingStyle: 'redacted',
    },
  },
];

export interface ExampleAlbum {
  label: string;
  platform: 'spotify' | 'youtube_music';
  url: string;
}

export const EXAMPLE_ALBUMS: ExampleAlbum[] = [
  {
    label: 'Billie Eilish — dont smile at me',
    platform: 'spotify',
    url: 'https://open.spotify.com/album/7fRrTyKvE4Skh93v97gtcU',
  },
  {
    label: 'Pitbull — Global Warming',
    platform: 'spotify',
    url: 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy',
  },
];

export const GENERATED_ASSETS = {
  heroBooth: '/src/assets/images/hero_disco_booth_1797345906461.jpg',
  coverNeonVinyl: '/src/assets/images/album_cover_neon_vinyl_1797345906545.jpg',
  coverPartyWave: '/src/assets/images/album_cover_party_wave_1797345907046.jpg',
};
