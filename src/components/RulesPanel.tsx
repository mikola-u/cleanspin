import { useState } from 'react';
import { Plus, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import { RULE_PRESETS } from '../data/presets.ts';
import type { Translations } from '../i18n/translations.ts';
import type {
  CensorshipConfig,
  CensorshipRuleKey,
  MaskingStyle,
} from '../types/censorship.ts';

interface RulesPanelProps {
  t: Translations;
  config: CensorshipConfig;
  onChange: (next: CensorshipConfig) => void;
  hasActiveAudit: boolean;
  onReapply: () => void;
  disabled: boolean;
}

const RULE_ORDER: CensorshipRuleKey[] = [
  'profanity',
  'russianLanguage',
  'russianArtist',
  'hateSpeech',
  'drugsAlcohol',
  'violence',
  'sexualContent',
];

const MASKING_OPTIONS: MaskingStyle[] = ['asterisks', 'bleep', 'redacted'];

export function RulesPanel({
  t,
  config,
  onChange,
  hasActiveAudit,
  onReapply,
  disabled,
}: RulesPanelProps) {
  const [wordInput, setWordInput] = useState('');
  const [artistInput, setArtistInput] = useState('');

  const toggleRule = (key: CensorshipRuleKey) => {
    onChange({
      ...config,
      rules: {
        ...config.rules,
        [key]: !config.rules[key],
      },
    });
  };

  const applyPreset = (presetId: 'stream' | 'partyNoRu' | 'family') => {
    const found = RULE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    onChange({
      ...found.config,
      customBlockedWords: config.customBlockedWords,
      customBlockedArtists: config.customBlockedArtists,
    });
  };

  const addCustomWord = () => {
    const trimmed = wordInput.trim();
    if (!trimmed) return;
    if (
      config.customBlockedWords.some(
        (w) => w.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      setWordInput('');
      return;
    }
    onChange({
      ...config,
      customBlockedWords: [...config.customBlockedWords, trimmed],
    });
    setWordInput('');
  };

  const removeCustomWord = (word: string) => {
    onChange({
      ...config,
      customBlockedWords: config.customBlockedWords.filter((w) => w !== word),
    });
  };

  const addCustomArtist = () => {
    const trimmed = artistInput.trim();
    if (!trimmed) return;
    if (
      config.customBlockedArtists.some(
        (a) => a.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      setArtistInput('');
      return;
    }
    onChange({
      ...config,
      customBlockedArtists: [...config.customBlockedArtists, trimmed],
    });
    setArtistInput('');
  };

  const removeCustomArtist = (artist: string) => {
    onChange({
      ...config,
      customBlockedArtists: config.customBlockedArtists.filter(
        (a) => a !== artist
      ),
    });
  };

  return (
    <aside className="rounded-xl border border-white/10 bg-[#100E1D] p-5 sm:p-6 space-y-6">
      {/* Panel Header */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex items-center gap-2.5">
          <SlidersHorizontal
            className="h-4 w-4 text-[#00F5D4]"
            aria-hidden="true"
          />
          <h2 className="font-display text-lg font-semibold text-white">
            {t.rules.panelTitle}
          </h2>
        </div>
        {hasActiveAudit && (
          <button
            type="button"
            onClick={onReapply}
            disabled={disabled}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#00F5D4]/40 bg-[#00F5D4]/10 px-3 py-1.5 text-xs font-semibold text-[#00F5D4] transition-colors hover:bg-[#00F5D4]/20 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer neon-focus-ring"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t.rules.reapplyButton}
          </button>
        )}
      </div>

      {/* Quick Presets */}
      <div className="space-y-2.5">
        <p className="text-xs font-medium text-[#9D97BC]">
          {t.rules.presetsLabel}
        </p>
        <div className="grid grid-cols-1 gap-2">
          {RULE_PRESETS.map((preset) => {
            const copy = t.presets[preset.id];
            const isMatching =
              preset.config.maskingStyle === config.maskingStyle &&
              RULE_ORDER.every(
                (k) => preset.config.rules[k] === config.rules[k]
              );
            return (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                onClick={() => applyPreset(preset.id)}
                className={`w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer neon-focus-ring ${
                  isMatching
                    ? 'border-[#F72585] bg-[#F72585]/12 text-white'
                    : 'border-white/10 bg-[#0A0916] text-[#C8C3E0] hover:border-white/25 hover:text-white'
                }`}
              >
                <div className="text-sm font-semibold">{copy.name}</div>
                <div className="mt-0.5 text-xs text-[#918BB0]">{copy.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Rule Toggles */}
      <div className="space-y-3 border-t border-white/10 pt-5">
        <p className="text-xs font-medium text-[#9D97BC]">
          {t.rules.categoriesTitle}
        </p>
        <div className="divide-y divide-white/8">
          {RULE_ORDER.map((key) => {
            const ruleCopy = t.ruleLabels[key];
            const checked = config.rules[key];
            const policyLabel =
              ruleCopy.actionType === 'remove'
                ? t.report.actionPolicyRemove
                : t.report.actionPolicyMask;
            return (
              <label
                key={key}
                className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-1 cursor-pointer select-none"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-white">
                    <span>{ruleCopy.title}</span>
                    <span aria-hidden="true" className="text-[#5F5980]">
                      ·
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        ruleCopy.actionType === 'remove'
                          ? 'text-[#FF6B8E]'
                          : 'text-[#FFB703]'
                      }`}
                    >
                      {policyLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-snug text-[#8D87AC]">
                    {ruleCopy.description}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  aria-label={ruleCopy.title}
                  disabled={disabled}
                  onClick={() => toggleRule(key)}
                  className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer neon-focus-ring ${
                    checked
                      ? 'border-[#00F5D4] bg-[#00F5D4]/25'
                      : 'border-white/15 bg-[#080712]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform duration-150 ${
                      checked
                        ? 'translate-x-5.5 bg-[#00F5D4]'
                        : 'translate-x-1 bg-[#7A749A]'
                    }`}
                  />
                </button>
              </label>
            );
          })}
        </div>
      </div>

      {/* Masking Style */}
      <div className="space-y-2.5 border-t border-white/10 pt-5">
        <p className="text-xs font-medium text-[#9D97BC]">
          {t.rules.maskingTitle}
        </p>
        <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#080712] p-1 border border-white/10">
          {MASKING_OPTIONS.map((style) => {
            const active = config.maskingStyle === style;
            const info = t.maskingLabels[style];
            return (
              <button
                key={style}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ ...config, maskingStyle: style })}
                className={`rounded-md px-2 py-2 text-center transition-colors cursor-pointer neon-focus-ring ${
                  active
                    ? 'bg-[#1D1836] text-white border border-[#00F5D4]/40'
                    : 'text-[#8D87AC] hover:text-white border border-transparent'
                }`}
              >
                <div className="font-mono text-xs font-semibold text-[#00F5D4]">
                  {info.sample}
                </div>
                <div className="mt-0.5 text-[11px] whitespace-nowrap truncate">
                  {info.label}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Blocked Words */}
      <div className="space-y-2.5 border-t border-white/10 pt-5">
        <label
          htmlFor="custom-word-input"
          className="block text-xs font-medium text-[#9D97BC]"
        >
          {t.rules.customWordsTitle}
        </label>
        <div className="flex gap-2">
          <input
            id="custom-word-input"
            type="text"
            value={wordInput}
            onChange={(e) => setWordInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCustomWord();
              }
            }}
            disabled={disabled}
            placeholder={t.rules.customWordsPlaceholder}
            className="h-10 min-w-0 flex-1 rounded-lg border border-white/15 bg-[#080712] px-3 text-sm text-white placeholder-[#6D678F] focus:border-[#00F5D4] focus:outline-none"
          />
          <button
            type="button"
            disabled={disabled || !wordInput.trim()}
            onClick={addCustomWord}
            className="inline-flex h-10 items-center gap-1 rounded-lg border border-white/15 bg-[#19152E] px-3 text-xs font-semibold text-white transition-colors hover:border-[#00F5D4] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer neon-focus-ring"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t.rules.addButton}
          </button>
        </div>
        {config.customBlockedWords.length === 0 ? (
          <p className="text-xs text-[#6E6891]">{t.rules.emptyCustom}</p>
        ) : (
          <div className="flex flex-wrap gap-2 pt-1">
            {config.customBlockedWords.map((word) => (
              <button
                key={word}
                type="button"
                onClick={() => removeCustomWord(word)}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#17132B] px-2.5 py-1 text-xs text-white hover:border-[#FF3B6B] cursor-pointer"
              >
                <span>{word}</span>
                <X className="h-3 w-3 text-[#9D97BC]" aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Custom Blocked Artists */}
      <div className="space-y-2.5 border-t border-white/10 pt-5">
        <label
          htmlFor="custom-artist-input"
          className="block text-xs font-medium text-[#9D97BC]"
        >
          {t.rules.customArtistsTitle}
        </label>
        <div className="flex gap-2">
          <input
            id="custom-artist-input"
            type="text"
            value={artistInput}
            onChange={(e) => setArtistInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCustomArtist();
              }
            }}
            disabled={disabled}
            placeholder={t.rules.customArtistsPlaceholder}
            className="h-10 min-w-0 flex-1 rounded-lg border border-white/15 bg-[#080712] px-3 text-sm text-white placeholder-[#6D678F] focus:border-[#00F5D4] focus:outline-none"
          />
          <button
            type="button"
            disabled={disabled || !artistInput.trim()}
            onClick={addCustomArtist}
            className="inline-flex h-10 items-center gap-1 rounded-lg border border-white/15 bg-[#19152E] px-3 text-xs font-semibold text-white transition-colors hover:border-[#00F5D4] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer neon-focus-ring"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t.rules.addButton}
          </button>
        </div>
        {config.customBlockedArtists.length === 0 ? (
          <p className="text-xs text-[#6E6891]">{t.rules.emptyCustom}</p>
        ) : (
          <div className="flex flex-wrap gap-2 pt-1">
            {config.customBlockedArtists.map((artist) => (
              <button
                key={artist}
                type="button"
                onClick={() => removeCustomArtist(artist)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#FF3B6B]/40 bg-[#FF3B6B]/10 px-2.5 py-1 text-xs text-[#FFD6DF] hover:border-[#FF3B6B] cursor-pointer"
              >
                <span>{artist}</span>
                <X className="h-3 w-3 text-[#FF85A1]" aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
      </div>

      <p className="border-t border-white/10 pt-4 text-xs leading-relaxed text-[#7E78A1]">
        {t.rules.behaviorNote}
      </p>
    </aside>
  );
}
