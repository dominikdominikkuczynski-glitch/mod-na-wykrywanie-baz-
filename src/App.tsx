import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { ChunkViewer3D } from './components/ChunkViewer3D';
import { CodeBrowserView } from './components/CodeBrowserView';
import { InstallGuideView } from './components/InstallGuideView';
import { ModGuiPanel } from './components/ModGuiPanel';
import { CONFIG_STORAGE_KEY, loadSavedConfig } from './data/blocks';
import type { AppView, ChunkStats, ModConfig } from './types/mod';
import { downloadModZip } from './utils/zipExport';

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: 'preview', label: 'Podgląd 3D' },
  { id: 'gui', label: 'GUI Moda' },
  { id: 'code', label: 'Kod źródłowy' },
  { id: 'install', label: 'GitHub i .jar' },
];

export default function App() {
  const [config, setConfig] = useState<ModConfig>(() => loadSavedConfig());
  const [view, setView] = useState<AppView>('preview');
  const [guiOverlayOpen, setGuiOverlayOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [, setChunkStats] = useState<ChunkStats>({
    highlightedCount: 0,
    skippedSurfaceCount: 0,
    totalMatchingOres: 0,
  });

  // Save configuration automatically in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 2400);
  }, []);

  const handleConfigChange = useCallback((updater: (prev: ModConfig) => ModConfig) => {
    setConfig((prev) => updater(prev));
  }, []);

  const handleDownloadZip = useCallback(async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      await downloadModZip(config);
      showToast(`Pobrano deepglow-fabric-${config.mcVersion}.zip`);
    } catch {
      showToast('Nie udało się wygenerować paczki ZIP.');
    } finally {
      setIsDownloading(false);
    }
  }, [config, isDownloading, showToast]);

  // Simulate real Minecraft in-game keybinds (default: G = GUI, O = toggle, Esc = close)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape' && guiOverlayOpen) {
        setGuiOverlayOpen(false);
        return;
      }
      if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

      const pressed = e.key.toUpperCase();
      if (pressed === config.openGuiKey.toUpperCase() && view === 'preview') {
        e.preventDefault();
        setGuiOverlayOpen((open) => !open);
      } else if (pressed === config.toggleModKey.toUpperCase()) {
        e.preventDefault();
        setConfig((prev) => {
          const nextEnabled = !prev.modEnabled;
          showToast(`Podświetlanie: ${nextEnabled ? 'włączone' : 'wyłączone'}`);
          return { ...prev, modEnabled: nextEnabled };
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [config.openGuiKey, config.toggleModKey, guiOverlayOpen, showToast, view]);

  return (
    <div className="flex h-full flex-col bg-[#111316] text-[#F0F2F5]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-8 border-b border-white/[0.08] bg-[#111316] px-6">
        {/* Zone 1: Single wordmark text element */}
        <button
          type="button"
          onClick={() => {
            setView('preview');
            setGuiOverlayOpen(false);
          }}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          DeepGlow
        </button>

        {/* Zone 2: 4 clean single-line text navigation links */}
        <nav className="hidden items-center gap-6 text-sm font-medium sm:flex">
          {NAV_ITEMS.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setView(item.id);
                  setGuiOverlayOpen(false);
                }}
                className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-white after:absolute after:right-0 after:bottom-0 after:left-0 after:h-[2px] after:bg-emerald-400'
                    : 'text-[#98a2b3] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={isDownloading}
          className="flex items-center gap-2 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-[#062017] transition-colors hover:bg-emerald-400 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          {isDownloading ? 'Pakowanie...' : 'Pobierz mod (.zip)'}
        </button>
      </header>

      {/* Mobile compact nav row (only on narrow screens) */}
      <nav className="flex shrink-0 items-center justify-around border-b border-white/[0.08] bg-[#14171c] px-2 py-2 sm:hidden">
        {NAV_ITEMS.map((item) => {
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView(item.id);
                setGuiOverlayOpen(false);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active ? 'bg-white/10 text-white' : 'text-[#98a2b3]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Main content area */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        {view === 'preview' && (
          <>
            <ChunkViewer3D
              config={config}
              onConfigChange={handleConfigChange}
              onOpenGui={() => setGuiOverlayOpen(true)}
              onStatsChange={setChunkStats}
            />
            {guiOverlayOpen && (
              <ModGuiPanel
                config={config}
                onConfigChange={handleConfigChange}
                isOverlay
                onClose={() => setGuiOverlayOpen(false)}
              />
            )}
          </>
        )}

        {view === 'gui' && (
          <div className="mc-scroll h-full overflow-y-auto">
            <ModGuiPanel config={config} onConfigChange={handleConfigChange} />
          </div>
        )}

        {view === 'code' && (
          <div className="mc-scroll h-full overflow-y-auto">
            <CodeBrowserView config={config} onDownloadZip={handleDownloadZip} />
          </div>
        )}

        {view === 'install' && (
          <div className="mc-scroll h-full overflow-y-auto">
            <InstallGuideView config={config} onDownloadZip={handleDownloadZip} />
          </div>
        )}
      </main>

      {/* Subtle transient toast notification */}
      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed top-[68px] right-6 z-50 rounded-lg border border-white/15 bg-[#1b2028] px-3.5 py-2 text-xs font-medium text-white shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
