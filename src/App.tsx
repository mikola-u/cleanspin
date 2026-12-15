import { useEffect, useRef, useState } from 'react';
import { AuditReport } from './components/AuditReport.tsx';
import { CleanAlbumPlayer } from './components/CleanAlbumPlayer.tsx';
import { HistorySection } from './components/HistorySection.tsx';
import { RulesPanel } from './components/RulesPanel.tsx';
import { ScannerHero } from './components/ScannerHero.tsx';
import { TopBar } from './components/TopBar.tsx';
import { TRANSLATIONS } from './i18n/translations.ts';
import type {
  AlbumAuditResult,
  CensorshipConfig,
  LanguageCode,
  ScanProgressEvent,
} from './types/censorship.ts';
import {
  DEFAULT_CENSORSHIP_CONFIG,
  applyConfigToAlbumResult,
  isValidAlbumUrl,
} from './utils/censorshipEngine.ts';

const STORAGE_CONFIG_KEY = 'cleanspin_config_v1';
const STORAGE_HISTORY_KEY = 'cleanspin_history_v1';
const STORAGE_LANG_KEY = 'cleanspin_lang_v1';

export default function App() {
  const [lang, setLang] = useState<LanguageCode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_LANG_KEY);
      return saved === 'en' ? 'en' : 'uk';
    } catch {
      return 'uk';
    }
  });

  const [config, setConfig] = useState<CensorshipConfig>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CensorshipConfig;
        if (parsed && parsed.rules) {
          return { ...DEFAULT_CENSORSHIP_CONFIG, ...parsed };
        }
      }
    } catch {
      // Ignore invalid localStorage
    }
    return DEFAULT_CENSORSHIP_CONFIG;
  });

  const [history, setHistory] = useState<AlbumAuditResult[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AlbumAuditResult[];
        if (Array.isArray(parsed)) return parsed.slice(0, 9);
      }
    } catch {
      // Ignore
    }
    return [];
  });

  const [url, setUrl] = useState('');
  const [activeAudit, setActiveAudit] = useState<AlbumAuditResult | null>(null);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [progressStage, setProgressStage] = useState<
    'metadata' | 'grounding' | 'auditing' | null
  >(null);
  const [progressMessage, setProgressMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const t = TRANSLATIONS[lang];

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LANG_KEY, lang);
      document.documentElement.lang = lang;
    } catch {
      // Ignore
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // Ignore
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(history.slice(0, 9)));
    } catch {
      try {
        localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(history.slice(0, 3)));
      } catch {
        // Ignore if still exceeds browser storage quota
      }
    }
  }, [history]);

  const handleToggleLang = () => {
    setLang((prev) => (prev === 'uk' ? 'en' : 'uk'));
  };

  const handleCancelScan = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsScanning(false);
    setProgressStage(null);
    setProgressMessage('');
  };

  const handleScan = async () => {
    setErrorMessage(null);
    if (!isValidAlbumUrl(url)) {
      setErrorMessage(t.hero.invalidUrl);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsScanning(true);
    setProgressStage('metadata');
    setProgressMessage(t.progress.metadata);

    try {
      const response = await fetch('/api/analyze-album', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          config,
          uiLanguage: lang,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errBody.error || t.errors.generic);
      }

      if (!response.body) {
        throw new Error(t.errors.generic);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const rawEvent of events) {
          const line = rawEvent
            .split('\n')
            .find((l) => l.startsWith('data: '));
          if (!line) continue;

          const parsed = JSON.parse(line.slice(6)) as ScanProgressEvent;
          if (parsed.type === 'progress') {
            if (parsed.stage) setProgressStage(parsed.stage);
            if (parsed.message) setProgressMessage(parsed.message);
          } else if (parsed.type === 'error') {
            throw new Error(parsed.message || t.errors.generic);
          } else if (parsed.type === 'complete' && parsed.result) {
            setActiveAudit(parsed.result);
            const firstApproved = parsed.result.tracks.find(
              (tr) => tr.status !== 'removed'
            );
            setSelectedTrackId(firstApproved?.id ?? null);
            setHistory((prev) => [
              parsed.result!,
              ...prev.filter((h) => h.sourceUrl !== parsed.result!.sourceUrl),
            ].slice(0, 9));
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMessage(
          err instanceof Error ? err.message : t.errors.generic
        );
      }
    } finally {
      setIsScanning(false);
      setProgressStage(null);
      setProgressMessage('');
      abortControllerRef.current = null;
    }
  };

  const handleReapplyFilters = () => {
    if (!activeAudit) return;
    const updated = applyConfigToAlbumResult(activeAudit, config, lang);
    setActiveAudit(updated);
    setHistory((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    const firstApproved = updated.tracks.find((tr) => tr.status !== 'removed');
    if (
      selectedTrackId &&
      !updated.tracks.some(
        (tr) => tr.id === selectedTrackId && tr.status !== 'removed'
      )
    ) {
      setSelectedTrackId(firstApproved?.id ?? null);
    }
  };

  const handleTrackOverride = (
    trackId: string,
    override: 'auto' | 'keep' | 'remove'
  ) => {
    if (!activeAudit) return;
    const patched: AlbumAuditResult = {
      ...activeAudit,
      tracks: activeAudit.tracks.map((tr) =>
        tr.id === trackId ? { ...tr, userOverride: override } : tr
      ),
    };
    const recomputed = applyConfigToAlbumResult(patched, config, lang);
    setActiveAudit(recomputed);
    setHistory((prev) =>
      prev.map((item) => (item.id === recomputed.id ? recomputed : item))
    );
  };

  const handleSelectTrackForPlayer = (trackId: string) => {
    setSelectedTrackId(trackId);
    const el = document.getElementById('clean-album');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectHistory = (audit: AlbumAuditResult) => {
    setUrl(audit.sourceUrl);
    setActiveAudit(audit);
    const firstApproved = audit.tracks.find((tr) => tr.status !== 'removed');
    setSelectedTrackId(firstApproved?.id ?? null);
    setErrorMessage(null);
  };

  return (
    <div className="min-h-screen bg-[#07060E] text-[#F4F3FF]">
      <TopBar t={t} lang={lang} onToggleLang={handleToggleLang} />

      <main>
        <ScannerHero
          t={t}
          url={url}
          onUrlChange={setUrl}
          onScan={handleScan}
          onCancel={handleCancelScan}
          isScanning={isScanning}
          progressStage={progressStage}
          progressMessage={progressMessage}
          errorMessage={errorMessage}
          onDismissError={() => setErrorMessage(null)}
        />

        {/* Main Workspace: Rules Sidebar + Report & Clean Album Player */}
        <div className="mx-auto max-w-[1360px] px-4 py-8 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-4 xl:col-span-3">
              <RulesPanel
                t={t}
                config={config}
                onChange={setConfig}
                hasActiveAudit={Boolean(activeAudit)}
                onReapply={handleReapplyFilters}
                disabled={isScanning}
              />
            </div>

            <div className="lg:col-span-8 xl:col-span-9 space-y-8">
              <AuditReport
                t={t}
                audit={activeAudit}
                isScanning={isScanning}
                onTrackOverride={handleTrackOverride}
                onSelectTrackForPlayer={handleSelectTrackForPlayer}
              />

              <CleanAlbumPlayer
                t={t}
                lang={lang}
                audit={activeAudit}
                selectedTrackId={selectedTrackId}
                onSelectTrack={setSelectedTrackId}
              />
            </div>
          </div>
        </div>

        <HistorySection
          t={t}
          history={history}
          activeAuditId={activeAudit?.id ?? null}
          onSelect={handleSelectHistory}
          onClear={() => setHistory([])}
        />
      </main>

      <footer className="border-t border-white/10 bg-[#07060E] py-6">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-4 px-4 text-xs text-[#7E78A1] sm:px-6 lg:px-8">
          <span>CleanSpin · {new Date().getFullYear()}</span>
          <span>Spotify &amp; YouTube Music Album Censorship Studio</span>
        </div>
      </footer>
    </div>
  );
}
