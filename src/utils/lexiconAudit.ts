import type {
  CensorshipConfig,
  CensorshipRuleKey,
  LanguageCode,
  LyricsLine,
  TrackFinding,
} from '../types/censorship.ts';

interface LexiconRule {
  category: CensorshipRuleKey;
  severity: 'high' | 'medium' | 'low';
  patterns: RegExp[];
  explanationUk: string;
  explanationEn: string;
}

function wordPattern(words: string[]): RegExp[] {
  return words.map(
    (w) =>
      new RegExp(
        `(?<![\\p{L}\\p{N}])(${w})(?![\\p{L}\\p{N}])`,
        'giu'
      )
  );
}

const LEXICON_RULES: LexiconRule[] = [
  {
    category: 'profanity',
    severity: 'high',
    patterns: wordPattern([
      'fuck\\w*',
      'f\\*+k\\w*',
      'motherfuck\\w*',
      'shit\\w*',
      'bullshit\\w*',
      'bitch\\w*',
      'asshole\\w*',
      'bastard\\w*',
      'dick\\w*',
      'cock\\w*',
      'pussy\\w*',
      'cunt\\w*',
      'whore\\w*',
      'slut\\w*',
      'damn\\w*',
      'goddamn\\w*',
      'crap',
      'piss\\w*',
      'wtf',
      'stfu',
      'бля\\w*',
      'сук[аиу]\\w*',
      'сучк\\w*',
      'ху[йяюєе]\\w*',
      'наху[йя]\\w*',
      'поху[йю]\\w*',
      'оху[їєе]\\w*',
      'пізд\\w*',
      'пизд\\w*',
      'єба[тлн]\\w*',
      'еба[тлн]\\w*',
      'їба[тлн]\\w*',
      'заїб\\w*',
      'заеб\\w*',
      'уїбан\\w*',
      'уебан\\w*',
      'мудак\\w*',
      'гандон\\w*',
      'курв[аиу]\\w*',
      'срак[аиу]\\w*',
      'гівн\\w*',
      'дерьм\\w*',
      'чмо\\w*',
    ]),
    explanationUk: 'Виявлено нецензурну або грубу лексику в рядку тексту',
    explanationEn: 'Profanity or explicit swearing detected in lyric line',
  },
  {
    category: 'hateSpeech',
    severity: 'high',
    patterns: wordPattern([
      'nigg[ae]r?s?',
      'faggot\\w*',
      'fag',
      'retard\\w*',
      'kike\\w*',
      'chink\\w*',
      'spic\\w*',
      'tranny\\w*',
      'підар\\w*',
      'пидар\\w*',
      'підор\\w*',
      'пидор\\w*',
      'жид\\w*',
      'хохол\\w*',
      'чурк[аи]\\w*',
      'даун\\w*',
    ]),
    explanationUk: 'Виявлено образливу лексику або мову ворожнечі',
    explanationEn: 'Hate speech or derogatory slur detected',
  },
  {
    category: 'drugsAlcohol',
    severity: 'medium',
    patterns: wordPattern([
      'cocaine',
      'coke',
      'heroin',
      'meth',
      'molly',
      'mdma',
      'xanax',
      'xanny',
      'percocet',
      'percs',
      'codeine',
      'weed',
      'marijuana',
      'cannabis',
      'blunt\\w*',
      'joint',
      'bong',
      'stoned',
      'vodka',
      'tequila',
      'hennessy',
      'whiskey',
      'bourbon',
      'champagne',
      'drunk',
      'wasted',
      'hangover',
      'alcohol',
      'booze',
      'liquor',
      'кокаїн\\w*',
      'героїн\\w*',
      'наркот\\w*',
      'травк[аиу]',
      'косяк\\w*',
      'горілк\\w*',
      'водк\\w*',
      'віскі',
      'текіл\\w*',
      'пив[оа]\\b',
      'п’яний',
      'пьян\\w*',
      'бух[аи]\\w*',
    ]),
    explanationUk: 'Згадка алкоголю або психоактивних речовин',
    explanationEn: 'Reference to alcohol or controlled substances',
  },
  {
    category: 'violence',
    severity: 'medium',
    patterns: wordPattern([
      'murder\\w*',
      'kill\\w*',
      'shoot\\w*',
      'glock',
      'gun\\w*',
      'rifle',
      'bullet\\w*',
      'knife',
      'blade',
      'blood\\w*',
      'bleed\\w*',
      'dead',
      'bodies',
      'corpse\\w*',
      'suicide',
      'вбит[иі]\\w*',
      'убит[иі]\\w*',
      'стріля\\w*',
      'пістолет\\w*',
      'збро[яїю]',
      'ніж',
      'кров\\w*',
      'труп\\w*',
      'смерт[іь]\\w*',
    ]),
    explanationUk: 'Виявлено образи насильства, зброї або погроз',
    explanationEn: 'Violence, weapons, or threat imagery detected',
  },
  {
    category: 'sexualContent',
    severity: 'medium',
    patterns: wordPattern([
      'sex',
      'sexual\\w*',
      'naked',
      'nude\\w*',
      'strip\\w*',
      'horny',
      'orgasm\\w*',
      'twerk\\w*',
      'boobs',
      'tits',
      'ass',
      'booty',
      'секс\\w*',
      'гол[аиій]\\b',
      'роздяг\\w*',
      'оргазм\\w*',
      'цицьк\\w*',
    ]),
    explanationUk: 'Виявлено відвертий сексуальний підтекст',
    explanationEn: 'Explicit sexual content or imagery detected',
  },
];

const RUSSIAN_UNIQUE_LETTERS = /[ыэёъ]/gi;
const UKRAINIAN_UNIQUE_LETTERS = /[іїєґ]/gi;

// Strictly uniquely Russian words (never standard Ukrainian)
const RUSSIAN_UNIQUE_WORDS = new RegExp(
  `(?<![\\p{L}\\p{N}])(что|это|меня|тебя|очень|здесь|когда|чтобы|будет|жизнь|любовь|привет|глаза|сердце|ночь|время|сейчас|теперь|почему|зачем|всегда|никогда|только|надо|нет|если|ведь|тебе|мне|может|быть|кто-то|ничего|себя|твоя|твоё|моё|даже|ещё|уже|лишь|рядом|опять|снова)(?![\\p{L}\\p{N}])`,
  'giu'
);

// Strictly uniquely Ukrainian words
const UKRAINIAN_UNIQUE_WORDS = new RegExp(
  `(?<![\\p{L}\\p{N}])(що|це|мене|тебе|дуже|тут|коли|щоб|буде|життя|кохання|привіт|очі|ніч|час|зараз|тепер|чому|навіщо|завжди|ніколи|тільки|треба|немає|якщо|але|він|вона|вони|мій|моя|твоя|його|її|їх|наш|ваш|більше|серце|навіть|вже|ще|лише|поруч|знову|просто|нічого|себе|мене|тобі|мені|може|бути|хтось|твоє|моє)(?![\\p{L}\\p{N}])`,
  'giu'
);

export function detectLanguagesFromText(
  text: string,
  artistOrigins: string[] = []
): string[] {
  const sample = text.trim();
  if (!sample) return ['Unknown'];

  const hasCyrillic = /[\u0400-\u04FF]/.test(sample);
  const hasLatin = /[a-zA-Z]{3,}/.test(sample);
  const languages: string[] = [];

  if (hasCyrillic) {
    const ruLetters = (sample.match(RUSSIAN_UNIQUE_LETTERS) ?? []).length;
    const ukLetters = (sample.match(UKRAINIAN_UNIQUE_LETTERS) ?? []).length;
    const ruWords = (sample.match(RUSSIAN_UNIQUE_WORDS) ?? []).length;
    const ukWords = (sample.match(UKRAINIAN_UNIQUE_WORDS) ?? []).length;

    const ruScore = ruLetters * 4 + ruWords * 2;
    const ukScore = ukLetters * 4 + ukWords * 2;

    const isUkrainianArtist = artistOrigins.some((o) =>
      o.toLowerCase().includes('ukraine')
    );
    const isRussianArtist = artistOrigins.some((o) =>
      o.toLowerCase().includes('russia')
    );

    if (ukScore > 0 && ukScore >= ruScore) {
      languages.push('Ukrainian');
    } else if (ruScore > ukScore && (ruLetters > 0 || ruWords >= 2)) {
      languages.push('Russian');
      if (ukLetters > 0) {
        languages.push('Ukrainian');
      }
    } else if (isUkrainianArtist && ruLetters === 0) {
      languages.push('Ukrainian');
    } else if (isRussianArtist && ukLetters === 0 && ruScore > 0) {
      languages.push('Russian');
    } else if (ukLetters > 0) {
      languages.push('Ukrainian');
    } else if (ruLetters > 0) {
      languages.push('Russian');
    } else {
      // Short Cyrillic title with no unique markers and no lyrics -> default to Ukrainian unless Russian markers exist
      languages.push('Ukrainian');
    }
  }

  if (hasLatin) {
    if (/[áéíóúñ¿¡]/i.test(sample)) {
      languages.push('Spanish');
    } else {
      languages.push('English');
    }
  }

  return languages.length > 0 ? languages : ['Unknown'];
}

export function auditLyricsDeterministically(
  rawLines: Array<{ timeSec: number; original: string }>,
  config: CensorshipConfig,
  lang: LanguageCode,
  trackNumber: number
): { findings: TrackFinding[]; lyricsLines: LyricsLine[] } {
  const findings: TrackFinding[] = [];
  const seenKeys = new Set<string>();

  const lyricsLines: LyricsLine[] = rawLines.map((line, index) => {
    const tokens = new Set<string>();

    for (const rule of LEXICON_RULES) {
      if (!config.rules[rule.category]) continue;
      for (const pattern of rule.patterns) {
        pattern.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(line.original)) !== null) {
          const matched = match[1] ?? match[0];
          if (!matched) continue;
          tokens.add(matched);

          const dedupeKey = `${rule.category}:${matched.toLowerCase()}`;
          if (!seenKeys.has(dedupeKey)) {
            seenKeys.add(dedupeKey);
            findings.push({
              id: `lex-${trackNumber}-${findings.length + 1}`,
              category: rule.category,
              matchedText: matched,
              contextLine: line.original,
              explanation:
                lang === 'uk' ? rule.explanationUk : rule.explanationEn,
              severity: rule.severity,
            });
          }
        }
      }
    }

    return {
      index,
      timeSec: line.timeSec,
      original: line.original,
      censored: line.original,
      hasCensoredWords: tokens.size > 0,
      censoredTokens: Array.from(tokens),
    };
  });

  return { findings, lyricsLines };
}
