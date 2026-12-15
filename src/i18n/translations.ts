import type { CensorshipRuleKey, LanguageCode, MaskingStyle } from '../types/censorship.ts';

export interface Translations {
  nav: {
    scanner: string;
    report: string;
    album: string;
    history: string;
  };
  hero: {
    title: string;
    subtitle: string;
    urlLabel: string;
    urlPlaceholder: string;
    scanButton: string;
    scanningButton: string;
    cancelButton: string;
    examplesLabel: string;
    invalidUrl: string;
    supportedHint: string;
  };
  rules: {
    panelTitle: string;
    presetsLabel: string;
    categoriesTitle: string;
    maskingTitle: string;
    customWordsTitle: string;
    customWordsPlaceholder: string;
    customArtistsTitle: string;
    customArtistsPlaceholder: string;
    addButton: string;
    reapplyButton: string;
    emptyCustom: string;
    behaviorNote: string;
  };
  ruleLabels: Record<
    CensorshipRuleKey,
    { title: string; description: string; actionType: 'remove' | 'mask' }
  >;
  maskingLabels: Record<MaskingStyle, { label: string; sample: string }>;
  presets: {
    stream: { name: string; desc: string };
    partyNoRu: { name: string; desc: string };
    family: { name: string; desc: string };
  };
  progress: {
    metadata: string;
    grounding: string;
    auditing: string;
  };
  report: {
    sectionTitle: string;
    emptyTitle: string;
    emptyBody: string;
    summaryTotal: string;
    summaryApproved: string;
    summaryMasked: string;
    summaryRemoved: string;
    summaryFindings: string;
    filterAll: string;
    filterClean: string;
    filterMasked: string;
    filterRemoved: string;
    searchPlaceholder: string;
    statusClean: string;
    statusMasked: string;
    statusRemoved: string;
    originLabel: string;
    languageLabel: string;
    findingsCount: string;
    noFindings: string;
    overrideKeep: string;
    overrideRemove: string;
    overrideReset: string;
    manualOverrideTag: string;
    sourcesTitle: string;
    openOriginal: string;
    actionPolicyRemove: string;
    actionPolicyMask: string;
  };
  player: {
    sectionTitle: string;
    emptyTitle: string;
    emptyBody: string;
    cleanAlbumBadge: string;
    tracksIncluded: string;
    bleepToggleOn: string;
    bleepToggleOff: string;
    showOriginal: string;
    showCensored: string;
    play: string;
    pause: string;
    prev: string;
    next: string;
    lyricsTitle: string;
    noLyrics: string;
    openOnPlatform: string;
    exportTitle: string;
    exportM3U: string;
    exportTXT: string;
    exportJSON: string;
    copySummary: string;
    copiedToast: string;
    audioNotice: string;
  };
  history: {
    sectionTitle: string;
    emptyText: string;
    loadButton: string;
    clearButton: string;
    tracksUnit: string;
  };
  errors: {
    generic: string;
    dismiss: string;
  };
}

export const TRANSLATIONS: Record<LanguageCode, Translations> = {
  uk: {
    nav: {
      scanner: 'Сканер',
      report: 'Звіт',
      album: 'Чистий альбом',
      history: 'Історія',
    },
    hero: {
      title: 'Очищуйте альбоми для вечірок і стрімів',
      subtitle:
        'Вставте посилання на альбом Spotify або YouTube Music, оберіть власні правила цензури та миттєво отримайте звіт і безпечний альбом із замаскованими текстами.',
      urlLabel: 'Посилання на альбом Spotify або YouTube Music',
      urlPlaceholder: 'https://open.spotify.com/album/... або https://music.youtube.com/playlist?list=...',
      scanButton: 'Перевірити альбом',
      scanningButton: 'Сканування...',
      cancelButton: 'Скасувати',
      examplesLabel: 'Швидкий тест:',
      invalidUrl: 'Вставте коректне посилання Spotify або YouTube Music (http/https).',
      supportedHint: 'Підтримуються публічні альбоми Spotify та плейлисти альбомів YouTube Music',
    },
    rules: {
      panelTitle: 'Правила цензури',
      presetsLabel: 'Швидкі режими',
      categoriesTitle: 'Що перевіряти та фільтрувати',
      maskingTitle: 'Стиль маскування слів у текстах',
      customWordsTitle: 'Власні стоп-слова',
      customWordsPlaceholder: 'Додати слово або фразу...',
      customArtistsTitle: 'Чорний список виконавців',
      customArtistsPlaceholder: 'Додати ім’я артиста...',
      addButton: 'Додати',
      reapplyButton: 'Оновити фільтр',
      emptyCustom: 'Список порожній',
      behaviorNote:
        'Треки за мовою або небажаним виконавцем виключаються з альбому. Лайка та заборонені слова у дозволених треках маскуються.',
    },
    ruleLabels: {
      profanity: {
        title: 'Нецензурна лексика',
        description: 'Маскування матів та грубих слів у тексті',
        actionType: 'mask',
      },
      russianLanguage: {
        title: 'Російська мова',
        description: 'Вилучати треки з російським текстом',
        actionType: 'remove',
      },
      russianArtist: {
        title: 'Російський виконавець',
        description: 'Вилучати треки артистів або фітів із рф',
        actionType: 'remove',
      },
      hateSpeech: {
        title: 'Мова ворожнечі',
        description: 'Образи, дискримінація та приниження',
        actionType: 'mask',
      },
      drugsAlcohol: {
        title: 'Наркотики та алкоголь',
        description: 'Згадки заборонених речовин і сп’яніння',
        actionType: 'mask',
      },
      violence: {
        title: 'Насильство та погрози',
        description: 'Заклики до насильства або зброї',
        actionType: 'mask',
      },
      sexualContent: {
        title: 'Відвертий контент 18+',
        description: 'Сексуально відверті рядки та образи',
        actionType: 'mask',
      },
    },
    maskingLabels: {
      asterisks: { label: 'Зірочки', sample: 'с***' },
      bleep: { label: 'Тег пікання', sample: '[ПІК]' },
      redacted: { label: 'Приховано', sample: '[вилучено]' },
    },
    presets: {
      stream: {
        name: 'Для стріму',
        desc: 'Лайка, рос. контент, мова ворожнечі · [ПІК]',
      },
      partyNoRu: {
        name: 'Вечірка без рф',
        desc: 'Рос. мова/виконавці + базова лайка · с***',
      },
      family: {
        name: 'Заклади / Сім’я',
        desc: 'Усі 7 категорій фільтрації · [вилучено]',
      },
    },
    progress: {
      metadata: 'Читаємо метадані альбому...',
      grounding: 'Перевіряємо трек-лист, походження артистів і тексти...',
      auditing: 'Застосовуємо правила цензури та формуємо звіт...',
    },
    report: {
      sectionTitle: 'Звіт про перевірку альбому',
      emptyTitle: 'Оберіть або вставте посилання на альбом',
      emptyBody:
        'Після сканування тут з’явиться детальний аудит кожної пісні: знайдена нецензурна лексика, мова виконання, країна артиста та статус у новому альбомі.',
      summaryTotal: 'Усього треків',
      summaryApproved: 'Чистих',
      summaryMasked: 'Замасковано',
      summaryRemoved: 'Вилучено',
      summaryFindings: 'Знахідок у текстах',
      filterAll: 'Усі',
      filterClean: 'Чисті',
      filterMasked: 'Із маскуванням',
      filterRemoved: 'Вилучені',
      searchPlaceholder: 'Пошук за назвою чи артистом...',
      statusClean: 'Чистий',
      statusMasked: 'Замасковано',
      statusRemoved: 'Вилучено',
      originLabel: 'Походження',
      languageLabel: 'Мова',
      findingsCount: 'знахідок',
      noFindings: 'Порушень за обраними правилами не знайдено.',
      overrideKeep: 'Залишити в альбомі',
      overrideRemove: 'Вилучити вручну',
      overrideReset: 'Скинути вибір',
      manualOverrideTag: 'Змінено вручну',
      sourcesTitle: 'Перевірені джерела',
      openOriginal: 'Відкрити оригінал',
      actionPolicyRemove: 'Вилучення',
      actionPolicyMask: 'Маскування',
    },
    player: {
      sectionTitle: 'Створений альбом із цензурою',
      emptyTitle: 'Відцензурований альбом сформується автоматично',
      emptyBody:
        'Доступні треки після фільтрації потраплять сюди разом із очищеними текстами, диско-візуалізатором і можливістю експорту.',
      cleanAlbumBadge: 'Очищена версія',
      tracksIncluded: 'треків у альбомі',
      bleepToggleOn: 'Пік на цензурі: УВІМК',
      bleepToggleOff: 'Пік на цензурі: ВИМК',
      showOriginal: 'Показати оригінал',
      showCensored: 'Очищений текст',
      play: 'Грати',
      pause: 'Пауза',
      prev: 'Попередній',
      next: 'Наступний',
      lyricsTitle: 'Синхронізований текст треку',
      noLyrics: 'Текст для цього треку недоступний.',
      openOnPlatform: 'Слухати трек на платформі',
      exportTitle: 'Експорт очищеного альбому',
      exportM3U: 'Плейлист .M3U',
      exportTXT: 'Текстовий звіт .TXT',
      exportJSON: 'Повний аудит .JSON',
      copySummary: 'Копіювати для чату',
      copiedToast: 'Скопійовано в буфер обміну',
      audioNotice:
        'Відтворюється аудіопрев’ю треку (або диско-ритм) із приглушенням і звуковим сигналом 1 kHz на замаскованих рядках.',
    },
    history: {
      sectionTitle: 'Нещодавно перевірені альбоми',
      emptyText: 'Тут зберігатимуться ваші попередні перевірки альбомів.',
      loadButton: 'Відкрити',
      clearButton: 'Очистити історію',
      tracksUnit: 'треків',
    },
    errors: {
      generic: 'Не вдалося виконати перевірку альбому.',
      dismiss: 'Закрити',
    },
  },
  en: {
    nav: {
      scanner: 'Scanner',
      report: 'Report',
      album: 'Clean Album',
      history: 'History',
    },
    hero: {
      title: 'Censor music albums for parties and streams',
      subtitle:
        'Paste a Spotify or YouTube Music album link, choose your censorship rules, and receive a full violation report alongside a ready-to-play censored album.',
      urlLabel: 'Spotify or YouTube Music album URL',
      urlPlaceholder: 'https://open.spotify.com/album/... or https://music.youtube.com/playlist?list=...',
      scanButton: 'Scan Album',
      scanningButton: 'Scanning...',
      cancelButton: 'Cancel',
      examplesLabel: 'Quick test:',
      invalidUrl: 'Please enter a valid Spotify or YouTube Music URL (http/https).',
      supportedHint: 'Supports public Spotify albums and YouTube Music album playlists',
    },
    rules: {
      panelTitle: 'Censorship Rules',
      presetsLabel: 'Quick Presets',
      categoriesTitle: 'What to detect & filter',
      maskingTitle: 'Lyric masking style',
      customWordsTitle: 'Custom blocked words',
      customWordsPlaceholder: 'Add keyword or phrase...',
      customArtistsTitle: 'Artist blocklist',
      customArtistsPlaceholder: 'Add artist name...',
      addButton: 'Add',
      reapplyButton: 'Re-apply Filter',
      emptyCustom: 'None added',
      behaviorNote:
        'Tracks matching blocked languages or artists are excluded from the album. Profanity and flagged phrases in approved tracks are masked.',
    },
    ruleLabels: {
      profanity: {
        title: 'Profanity & Swearing',
        description: 'Mask explicit curse words in lyrics',
        actionType: 'mask',
      },
      russianLanguage: {
        title: 'Russian Language',
        description: 'Remove tracks containing Russian lyrics',
        actionType: 'remove',
      },
      russianArtist: {
        title: 'Russian Artist',
        description: 'Remove tracks by Russian or RU-collab artists',
        actionType: 'remove',
      },
      hateSpeech: {
        title: 'Hate Speech',
        description: 'Slurs, discrimination, and harassment',
        actionType: 'mask',
      },
      drugsAlcohol: {
        title: 'Drugs & Alcohol',
        description: 'Substance abuse and intoxication references',
        actionType: 'mask',
      },
      violence: {
        title: 'Violence & Threats',
        description: 'Weapons, threats, and violent imagery',
        actionType: 'mask',
      },
      sexualContent: {
        title: 'Explicit 18+ Content',
        description: 'Explicit sexual themes and descriptions',
        actionType: 'mask',
      },
    },
    maskingLabels: {
      asterisks: { label: 'Asterisks', sample: 'f***' },
      bleep: { label: 'Bleep tag', sample: '[BLEEP]' },
      redacted: { label: 'Redacted', sample: '[redacted]' },
    },
    presets: {
      stream: {
        name: 'Stream Safe',
        desc: 'Profanity, RU content, hate speech · [BLEEP]',
      },
      partyNoRu: {
        name: 'Party (No RU)',
        desc: 'Russian language/artists + profanity · f***',
      },
      family: {
        name: 'Venue / Family',
        desc: 'All 7 censorship categories · [redacted]',
      },
    },
    progress: {
      metadata: 'Fetching album metadata...',
      grounding: 'Checking tracklist, artist origins, and lyrics...',
      auditing: 'Applying censorship rules and building report...',
    },
    report: {
      sectionTitle: 'Album Censorship Report',
      emptyTitle: 'Paste an album link to start auditing',
      emptyBody:
        'Once scanned, every track is listed here with detected profanity, languages, artist origins, and its status in your clean album.',
      summaryTotal: 'Total tracks',
      summaryApproved: 'Clean',
      summaryMasked: 'Masked',
      summaryRemoved: 'Removed',
      summaryFindings: 'Lyric flags',
      filterAll: 'All',
      filterClean: 'Clean',
      filterMasked: 'Masked',
      filterRemoved: 'Removed',
      searchPlaceholder: 'Filter by track or artist...',
      statusClean: 'Clean',
      statusMasked: 'Masked',
      statusRemoved: 'Removed',
      originLabel: 'Origin',
      languageLabel: 'Language',
      findingsCount: 'flags',
      noFindings: 'No violations found under active rules.',
      overrideKeep: 'Keep in album',
      overrideRemove: 'Remove manually',
      overrideReset: 'Reset override',
      manualOverrideTag: 'Manual override',
      sourcesTitle: 'Verified sources',
      openOriginal: 'Open source',
      actionPolicyRemove: 'Exclude',
      actionPolicyMask: 'Mask',
    },
    player: {
      sectionTitle: 'Generated Censored Album',
      emptyTitle: 'Your censored album will appear here',
      emptyBody:
        'Approved tracks are assembled here with masked lyrics, live disco spectrum visuals, bleep preview, and playlist export.',
      cleanAlbumBadge: 'Censored Edition',
      tracksIncluded: 'tracks included',
      bleepToggleOn: 'Censor Bleep: ON',
      bleepToggleOff: 'Censor Bleep: OFF',
      showOriginal: 'Show Original',
      showCensored: 'Censored Lyrics',
      play: 'Play',
      pause: 'Pause',
      prev: 'Previous',
      next: 'Next',
      lyricsTitle: 'Synchronized Track Lyrics',
      noLyrics: 'No lyrics available for this track.',
      openOnPlatform: 'Open track on platform',
      exportTitle: 'Export Censored Album',
      exportM3U: 'Playlist .M3U',
      exportTXT: 'Report .TXT',
      exportJSON: 'Full Audit .JSON',
      copySummary: 'Copy for Stream Chat',
      copiedToast: 'Copied to clipboard',
      audioNotice:
        'Synthesized disco groove and 1 kHz censor bleep tone play in real time as censored lyric lines pass.',
    },
    history: {
      sectionTitle: 'Recently Audited Albums',
      emptyText: 'Your previously scanned albums will appear here.',
      loadButton: 'Load',
      clearButton: 'Clear history',
      tracksUnit: 'tracks',
    },
    errors: {
      generic: 'Failed to audit the album.',
      dismiss: 'Dismiss',
    },
  },
};
