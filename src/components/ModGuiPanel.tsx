import { useMemo, useRef, useState } from 'react';
import { Check, Download, Eye, EyeOff, Plus, RotateCcw, Search, Trash2, Upload, Users, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  COLOR_PRESETS,
  DEFAULT_MOD_CONFIG,
  KEYBIND_OPTIONS,
  MINECRAFT_BLOCKS,
  createCustomBlockDefinition,
  normalizeBlockId,
} from '../data/blocks';
import type {
  BlockCategory,
  HighlightStyle,
  MinecraftVersion,
  ModConfig,
  UndergroundMode,
} from '../types/mod';
import { getBlockIconDataUrl } from '../utils/minecraftTextures';
import { downloadConfigJson } from '../utils/zipExport';

interface ModGuiPanelProps {
  config: ModConfig;
  onConfigChange: (updater: (prev: ModConfig) => ModConfig) => void;
  /** When true, renders as a compact in-game modal over the 3D viewport */
  isOverlay?: boolean;
  onClose?: () => void;
}

const FILTER_TABS: Array<BlockCategory | 'all' | 'selected'> = [
  'all',
  'selected',
  'rudy',
  'kamien',
  'drewno',
  'nether',
  'end',
  'struktury',
  'kolorowe',
  'natura',
  'wlasne',
];

export function ModGuiPanel({ config, onConfigChange, isOverlay = false, onClose }: ModGuiPanelProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<BlockCategory | 'all' | 'selected'>('all');
  const [activeBlockId, setActiveBlockId] = useState<string>('minecraft:diamond_ore');
  const [globalColor, setGlobalColor] = useState<string>('#22D3EE');
  const [iconMode, setIconMode] = useState<'3d' | '2d'>('3d');
  const [customIdInput, setCustomIdInput] = useState('');
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allBlocks = useMemo(
    () => [...config.customBlocks, ...MINECRAFT_BLOCKS],
    [config.customBlocks],
  );

  const enabledCount = useMemo(
    () => Object.values(config.blocks).filter((b) => b.enabled).length,
    [config.blocks],
  );

  const filteredBlocks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allBlocks.filter((block) => {
      const isEnabled = config.blocks[block.id]?.enabled ?? false;
      if (category === 'selected' && !isEnabled) return false;
      if (category !== 'all' && category !== 'selected' && block.category !== category) return false;
      if (!q) return true;
      return (
        block.namePl.toLowerCase().includes(q) ||
        block.nameEn.toLowerCase().includes(q) ||
        block.id.toLowerCase().includes(q)
      );
    });
  }, [allBlocks, search, category, config.blocks]);

  const activeBlock = useMemo(
    () => allBlocks.find((b) => b.id === activeBlockId) ?? allBlocks[0],
    [allBlocks, activeBlockId],
  );
  const activeEntry = config.blocks[activeBlock.id] ?? {
    enabled: false,
    color: activeBlock.defaultColor,
  };

  const normalizedSearchId = normalizeBlockId(search);
  const searchCanBeAddedAsCustom =
    search.trim().length >= 3 &&
    /^[a-z0-9_.:-]+$/i.test(search.trim()) &&
    !allBlocks.some((b) => b.id === normalizedSearchId);

  const toggleBlock = (blockId: string) => {
    setActiveBlockId(blockId);
    onConfigChange((prev) => {
      const current = prev.blocks[blockId] ?? { enabled: false, color: '#22D3EE' };
      return {
        ...prev,
        blocks: {
          ...prev.blocks,
          [blockId]: { ...current, enabled: !current.enabled },
        },
      };
    });
  };

  const setBlockColor = (blockId: string, hex: string) => {
    const normalized = hex.toUpperCase();
    onConfigChange((prev) => {
      const current = prev.blocks[blockId] ?? { enabled: true, color: normalized };
      return {
        ...prev,
        blocks: {
          ...prev.blocks,
          [blockId]: { ...current, color: normalized },
        },
      };
    });
  };

  const handleAddCustomBlock = (rawId: string) => {
    const normalized = normalizeBlockId(rawId);
    if (!normalized) return;

    const existing = allBlocks.find((b) => b.id === normalized);
    if (existing) {
      setActiveBlockId(existing.id);
      onConfigChange((prev) => ({
        ...prev,
        blocks: {
          ...prev.blocks,
          [existing.id]: {
            ...(prev.blocks[existing.id] ?? { color: existing.defaultColor }),
            enabled: true,
          },
        },
      }));
      setImportStatus(`Włączono istniejący blok: ${existing.id}`);
      setTimeout(() => setImportStatus(null), 2400);
      return;
    }

    const def = createCustomBlockDefinition(normalized, globalColor);
    if (!def) {
      setImportStatus('Podaj poprawne ID bloku, np. minecraft:calibrated_sculk_sensor');
      setTimeout(() => setImportStatus(null), 2800);
      return;
    }

    onConfigChange((prev) => ({
      ...prev,
      customBlocks: [def, ...prev.customBlocks],
      blocks: {
        ...prev.blocks,
        [def.id]: { enabled: true, color: def.defaultColor },
      },
    }));
    setActiveBlockId(def.id);
    setCustomIdInput('');
    setShowCustomForm(false);
    setImportStatus(`Dodano blok: ${def.id}`);
    setTimeout(() => setImportStatus(null), 2400);
  };

  const handleRemoveCustomBlock = (blockId: string) => {
    onConfigChange((prev) => {
      const nextBlocks = { ...prev.blocks };
      delete nextBlocks[blockId];
      return {
        ...prev,
        customBlocks: prev.customBlocks.filter((b) => b.id !== blockId),
        blocks: nextBlocks,
      };
    });
    if (activeBlockId === blockId) {
      setActiveBlockId('minecraft:diamond_ore');
    }
  };

  const applyColorToSelected = (hex: string) => {
    setGlobalColor(hex);
    onConfigChange((prev) => {
      const next = { ...prev.blocks };
      for (const [id, entry] of Object.entries(next)) {
        if (entry.enabled) {
          next[id] = { ...entry, color: hex.toUpperCase() };
        }
      }
      return { ...prev, blocks: next };
    });
  };

  const selectAllOres = () => {
    onConfigChange((prev) => {
      const next = { ...prev.blocks };
      for (const block of allBlocks) {
        if (block.category === 'rudy') {
          next[block.id] = { ...(next[block.id] ?? { color: block.defaultColor }), enabled: true };
        }
      }
      return { ...prev, blocks: next };
    });
  };

  const clearAllBlocks = () => {
    onConfigChange((prev) => {
      const next = { ...prev.blocks };
      for (const id of Object.keys(next)) {
        next[id] = { ...next[id], enabled: false };
      }
      return { ...prev, blocks: next };
    });
  };

  const resetDefaults = () => {
    onConfigChange(() => DEFAULT_MOD_CONFIG);
    setImportStatus('Przywrócono domyślne ustawienia.');
    setTimeout(() => setImportStatus(null), 2500);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        enabled?: boolean;
        highlightPlayers?: boolean;
        playersColor?: string;
        undergroundMode?: UndergroundMode;
        maxY?: number;
        scanRadius?: number;
        highlightStyle?: HighlightStyle;
        throughWalls?: boolean;
        lineWidth?: number;
        fillOpacity?: number;
        highlightedBlocks?: Record<string, string>;
      };

      onConfigChange((prev) => {
        const nextBlocks = { ...prev.blocks };
        const nextCustom = [...prev.customBlocks];
        if (parsed.highlightedBlocks) {
          for (const id of Object.keys(nextBlocks)) {
            nextBlocks[id] = { ...nextBlocks[id], enabled: false };
          }
          for (const [id, color] of Object.entries(parsed.highlightedBlocks)) {
            if (!/^#[0-9a-fA-F]{6}$/.test(color)) continue;
            if (nextBlocks[id]) {
              nextBlocks[id] = { enabled: true, color: color.toUpperCase() };
            } else {
              const def = createCustomBlockDefinition(id, color);
              if (def && !nextCustom.some((b) => b.id === def.id)) {
                nextCustom.unshift(def);
              }
              nextBlocks[id] = { enabled: true, color: color.toUpperCase() };
            }
          }
        }
        return {
          ...prev,
          modEnabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : prev.modEnabled,
          highlightPlayers:
            typeof parsed.highlightPlayers === 'boolean'
              ? parsed.highlightPlayers
              : prev.highlightPlayers,
          playersColor:
            typeof parsed.playersColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.playersColor)
              ? parsed.playersColor.toUpperCase()
              : prev.playersColor,
          undergroundMode:
            parsed.undergroundMode === 'buried' ||
            parsed.undergroundMode === 'below_y' ||
            parsed.undergroundMode === 'both' ||
            parsed.undergroundMode === 'all'
              ? parsed.undergroundMode
              : prev.undergroundMode,
          maxY: typeof parsed.maxY === 'number' ? Math.max(-64, Math.min(320, parsed.maxY)) : prev.maxY,
          scanRadius:
            typeof parsed.scanRadius === 'number'
              ? Math.max(8, Math.min(64, parsed.scanRadius))
              : prev.scanRadius,
          highlightStyle:
            parsed.highlightStyle === 'outline' ||
            parsed.highlightStyle === 'filled' ||
            parsed.highlightStyle === 'both'
              ? parsed.highlightStyle
              : prev.highlightStyle,
          throughWalls:
            typeof parsed.throughWalls === 'boolean' ? parsed.throughWalls : prev.throughWalls,
          lineWidth: typeof parsed.lineWidth === 'number' ? parsed.lineWidth : prev.lineWidth,
          fillOpacity: typeof parsed.fillOpacity === 'number' ? parsed.fillOpacity : prev.fillOpacity,
          blocks: nextBlocks,
          customBlocks: nextCustom,
        };
      });
      setImportStatus('Zaimportowano deepglow.json.');
    } catch {
      setImportStatus('Nieprawidłowy plik JSON.');
    } finally {
      e.target.value = '';
      setTimeout(() => setImportStatus(null), 3000);
    }
  };

  // Authentic Minecraft-inspired window panel
  const guiWindow = (
    <div
      className={`flex flex-col rounded-xl border border-white/15 bg-[#16191f] shadow-2xl shadow-black/70 ${
        isOverlay ? 'h-[min(660px,86vh)] w-[min(840px,94vw)]' : 'min-h-[640px] w-full'
      }`}
    >
      {/* Window header */}
      <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="font-display truncate text-base font-semibold text-white">
            DeepGlow — Wszystkie bloki Minecraft
          </h2>
          <p className="mt-0.5 text-xs text-[#98a2b3] tabular-nums">
            Zaznaczonych: {enabledCount}
            <span className="mx-1.5" aria-hidden="true">·</span>
            W liście: {filteredBlocks.length} z {allBlocks.length}
            <span className="mx-1.5" aria-hidden="true">·</span>
            W grze ładowane jest 100% bloków z rejestru
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-lg bg-black/30 p-0.5">
            <button
              type="button"
              onClick={() => setIconMode('3d')}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                iconMode === '3d' ? 'bg-[#2a303a] text-white' : 'text-[#98a2b3] hover:text-white'
              }`}
            >
              3D
            </button>
            <button
              type="button"
              onClick={() => setIconMode('2d')}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                iconMode === '2d' ? 'bg-[#2a303a] text-white' : 'text-[#98a2b3] hover:text-white'
              }`}
            >
              2D
            </button>
          </div>

          {isOverlay && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Zamknij GUI moda"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-black/25 text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Primary On/Off toggles: Blocks & Players */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#12151a] px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onConfigChange((prev) => ({ ...prev, modEnabled: !prev.modEnabled }))}
            className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              config.modEnabled
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-white/10 bg-white/[0.03] text-[#98a2b3] hover:text-white'
            }`}
          >
            {config.modEnabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            Podświetlanie bloków: {config.modEnabled ? 'WŁ' : 'WYŁ'} [{config.openGuiKey === config.toggleModKey ? 'O' : config.toggleModKey}]
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onConfigChange((prev) => ({ ...prev, highlightPlayers: !prev.highlightPlayers }))
              }
              className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                config.highlightPlayers
                  ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                  : 'border-white/10 bg-white/[0.03] text-[#98a2b3] hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Podświetlanie graczy: {config.highlightPlayers ? 'WŁ' : 'WYŁ'}
            </button>
            <input
              type="color"
              value={config.playersColor}
              aria-label="Kolor podświetlenia graczy"
              title={`Kolor podświetlenia graczy: ${config.playersColor}`}
              onChange={(e) =>
                onConfigChange((prev) => ({
                  ...prev,
                  playersColor: e.target.value.toUpperCase(),
                }))
              }
              className="h-7 w-8 cursor-pointer rounded border border-white/15 bg-transparent p-0.5"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              onConfigChange((prev) => ({
                ...prev,
                undergroundMode: prev.undergroundMode === 'all' ? 'buried' : 'all',
              }))
            }
            className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              config.undergroundMode !== 'all'
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                : 'border-sky-500/50 bg-sky-500/15 text-sky-300'
            }`}
          >
            {config.undergroundMode === 'all' ? 'Tylko pod ziemią: WYŁ' : 'Tylko pod ziemią: WŁ'}
          </button>
        </div>

        <span className="font-mono text-[11px] uppercase tabular-nums text-[#64748b]">
          Gracze: {config.playersColor}
        </span>
      </div>

      {/* Search + Category filters */}
      <div className="space-y-3 border-b border-white/10 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[210px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748b]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Szukaj dowolnego bloku po nazwie lub ID (np. diament, tnt, shulker)..."
              className="w-full rounded-lg border border-white/10 bg-[#0e1014] py-2 pr-8 pl-9 text-sm text-white placeholder-[#64748b] outline-none transition-colors focus:border-emerald-500/60"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Wyczyść wyszukiwanie"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#64748b] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowCustomForm((v) => !v)}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              showCustomForm
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-white/10 bg-white/[0.04] text-[#cbd5e1] hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            Własne ID
          </button>

          <button
            type="button"
            onClick={selectAllOres}
            className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-[#cbd5e1] transition-colors hover:bg-white/[0.08] hover:text-white whitespace-nowrap shrink-0"
          >
            Wszystkie rudy
          </button>
          <button
            type="button"
            onClick={clearAllBlocks}
            className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-[#cbd5e1] transition-colors hover:bg-white/[0.08] hover:text-white whitespace-nowrap shrink-0"
          >
            Wyczyść
          </button>
        </div>

        {/* Inline custom block ID adder */}
        {showCustomForm && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddCustomBlock(customIdInput);
            }}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0e1014] p-2.5"
          >
            <input
              type="text"
              value={customIdInput}
              onChange={(e) => setCustomIdInput(e.target.value)}
              placeholder="Wpisz ID dowolnego bloku (np. minecraft:copper_ore lub create:zinc_ore)"
              className="min-w-[220px] flex-1 bg-transparent px-2 font-mono text-xs text-white placeholder-[#64748b] outline-none"
            />
            <button
              type="submit"
              className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-[#062017] transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0"
            >
              Dodaj i zaznacz
            </button>
          </form>
        )}

        {/* Scrollable category filter bar */}
        <div className="mc-scroll flex items-center gap-1 overflow-x-auto rounded-lg bg-black/30 p-1">
          {FILTER_TABS.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                category === cat
                  ? 'bg-[#2a303a] text-white'
                  : 'text-[#98a2b3] hover:text-white'
              }`}
            >
              {CATEGORY_LABELS[cat]}
              {cat === 'selected' ? ` (${enabledCount})` : ''}
              {cat === 'wlasne' && config.customBlocks.length > 0
                ? ` (${config.customBlocks.length})`
                : ''}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable block list */}
      <div className="mc-scroll min-h-[220px] flex-1 overflow-y-auto px-3 py-2">
        {filteredBlocks.length === 0 ? (
          <div className="flex h-full min-h-[180px] flex-col items-center justify-center p-6 text-center">
            <p className="text-sm font-medium text-[#cbd5e1]">Brak tego bloku na wbudowanej liście</p>
            <p className="mt-1 max-w-md text-xs text-[#64748b]">
              W samym modzie w grze lista automatycznie wczytuje wszystkie bloki z Minecrafta i innych modów. Możesz też dodać to ID tutaj od razu:
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              {searchCanBeAddedAsCustom && (
                <button
                  type="button"
                  onClick={() => handleAddCustomBlock(search)}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-[#062017] hover:bg-emerald-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Dodaj „{normalizedSearchId}”
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategory('all');
                }}
                className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15"
              >
                Pokaż wszystkie bloki
              </button>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {filteredBlocks.map((block) => {
              const entry = config.blocks[block.id] ?? { enabled: false, color: block.defaultColor };
              const isSelectedRow = activeBlock.id === block.id;
              return (
                <li
                  key={block.id}
                  onClick={() => setActiveBlockId(block.id)}
                  className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition-colors ${
                    isSelectedRow ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]'
                  }`}
                >
                  {/* Checkbox */}
                  <button
                    type="button"
                    aria-label={`Włącz lub wyłącz ${block.namePl}`}
                    aria-pressed={entry.enabled}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleBlock(block.id);
                    }}
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                      entry.enabled
                        ? 'border-emerald-400 bg-emerald-500 text-[#062017]'
                        : 'border-white/20 bg-black/30 hover:border-white/40'
                    }`}
                  >
                    {entry.enabled && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  </button>

                  {/* Lazy cached authentic-style Minecraft block icon */}
                  <img
                    src={getBlockIconDataUrl(block, iconMode)}
                    alt={block.namePl}
                    loading="lazy"
                    className={`pixelated shrink-0 ${
                      iconMode === '3d'
                        ? 'h-8 w-8'
                        : 'h-7 w-7 rounded-sm border border-black/40'
                    }`}
                  />

                  {/* Name & Minecraft ID */}
                  <div className="min-w-0 flex-1">
                    <div
                      className={`truncate text-sm font-medium ${
                        entry.enabled ? 'text-white' : 'text-[#cbd5e1]'
                      }`}
                    >
                      {block.namePl}
                    </div>
                    <div className="truncate font-mono text-[11px] text-[#64748b]">{block.id}</div>
                  </div>

                  {/* Optional delete button for custom user-added blocks */}
                  {block.isCustom && (
                    <button
                      type="button"
                      aria-label={`Usuń własny blok ${block.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveCustomBlock(block.id);
                      }}
                      className="rounded p-1.5 text-[#64748b] transition-colors hover:bg-red-500/15 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {/* Per-block highlight color picker */}
                  <div
                    className="flex shrink-0 items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="hidden font-mono text-[11px] uppercase tabular-nums text-[#98a2b3] sm:inline">
                      {entry.color}
                    </span>
                    <input
                      type="color"
                      value={entry.color}
                      aria-label={`Kolor podświetlenia dla ${block.namePl}`}
                      onChange={(e) => setBlockColor(block.id, e.target.value)}
                      className="h-7 w-8 cursor-pointer rounded border border-white/15 bg-transparent p-0.5"
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Bottom color bar for the active row */}
      <div className="border-t border-white/10 bg-[#12151a] px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src={getBlockIconDataUrl(activeBlock, iconMode)}
              alt={activeBlock.namePl}
              className={`pixelated shrink-0 ${
                iconMode === '3d' ? 'h-7 w-7' : 'h-6 w-6 rounded-sm border border-black/40'
              }`}
            />
            <span className="truncate text-xs font-medium text-white">{activeBlock.namePl}</span>
            <span className="text-xs text-[#64748b]">·</span>
            <span className="font-mono text-xs uppercase text-[#98a2b3]">{activeEntry.color}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {COLOR_PRESETS.map((preset) => (
              <button
                key={preset.hex}
                type="button"
                title={preset.name}
                aria-label={`Ustaw kolor ${preset.name}`}
                onClick={() => setBlockColor(activeBlock.id, preset.hex)}
                className={`h-5 w-5 rounded border transition-transform hover:scale-110 ${
                  activeEntry.color.toUpperCase() === preset.hex.toUpperCase()
                    ? 'scale-110 border-white'
                    : 'border-black/40'
                }`}
                style={{ backgroundColor: preset.hex }}
              />
            ))}
          </div>
        </div>

        {/* Underground filter quick strip inside modal */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-black/30 p-0.5">
            {(
              [
                ['buried', 'Tylko zakopane'],
                ['below_y', `Poniżej Y ${config.maxY}`],
                ['both', 'Zakopane + Y'],
                ['all', 'Wszędzie'],
              ] as Array<[UndergroundMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onConfigChange((prev) => ({ ...prev, undergroundMode: mode }))}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  config.undergroundMode === mode
                    ? 'bg-[#2a303a] text-white'
                    : 'text-[#98a2b3] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {importStatus && <span className="text-xs text-emerald-400">{importStatus}</span>}
            {isOverlay && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-[#062017] transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0"
              >
                Gotowe
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (isOverlay) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget && onClose) onClose();
        }}
      >
        {guiWindow}
      </div>
    );
  }

  // Full dedicated "GUI Moda" configurator page
  return (
    <div className="mx-auto grid w-full max-w-[1300px] grid-cols-1 gap-8 px-6 py-8 lg:grid-cols-[minmax(0,1fr)_330px]">
      <div className="min-w-0">
        <div className="mb-5">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white [text-wrap:balance]">
            Konfigurator GUI moda
          </h1>
          <p className="mt-1 text-sm text-[#98a2b3]">
            Ponad {MINECRAFT_BLOCKS.length} bloków w liście plus możliwość wpisania własnego ID (również z innych modów). Zmiany trafiają prosto do podglądu 3D i pliku{' '}
            <span className="font-mono text-xs text-[#cbd5e1]">deepglow.json</span>.
          </p>
        </div>
        {guiWindow}
      </div>

      {/* Right sidebar: global mod settings */}
      <aside className="space-y-6">
        <section className="space-y-4 border-b border-white/10 pb-6">
          <h3 className="font-display text-sm font-semibold text-white">Wersja i skróty klawiszowe</h3>

          <div>
            <label className="mb-1.5 block text-xs text-[#98a2b3]">Wersja Minecraft (Fabric)</label>
            <div className="grid grid-cols-4 gap-1 rounded-lg bg-black/30 p-1">
              {(['1.21.11', '1.21.4', '1.21.1', '1.20.4'] as MinecraftVersion[]).map((ver) => (
                <button
                  key={ver}
                  type="button"
                  onClick={() => onConfigChange((prev) => ({ ...prev, mcVersion: ver }))}
                  className={`rounded-md py-1.5 font-mono text-xs font-medium transition-colors ${
                    config.mcVersion === ver
                      ? 'bg-[#2a303a] text-white'
                      : 'text-[#98a2b3] hover:text-white'
                  }`}
                >
                  {ver}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs text-[#98a2b3]">Otwórz GUI</span>
              <select
                value={config.openGuiKey}
                onChange={(e) => onConfigChange((prev) => ({ ...prev, openGuiKey: e.target.value }))}
                className="w-full rounded-lg border border-white/10 bg-[#181b20] px-2.5 py-2 font-mono text-xs text-white outline-none focus:border-emerald-500/60"
              >
                {KEYBIND_OPTIONS.map((k) => (
                  <option key={k} value={k}>
                    Klawisz {k}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs text-[#98a2b3]">Włącz / wyłącz</span>
              <select
                value={config.toggleModKey}
                onChange={(e) => onConfigChange((prev) => ({ ...prev, toggleModKey: e.target.value }))}
                className="w-full rounded-lg border border-white/10 bg-[#181b20] px-2.5 py-2 font-mono text-xs text-white outline-none focus:border-emerald-500/60"
              >
                {KEYBIND_OPTIONS.map((k) => (
                  <option key={k} value={k}>
                    Klawisz {k}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        <section className="space-y-4 border-b border-white/10 pb-6">
          <h3 className="font-display text-sm font-semibold text-white">Zasady wykrywania bloków</h3>

          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span className="text-xs text-[#cbd5e1]">Tylko pod ziemią (wyłącz = też na powierzchni)</span>
            <input
              type="checkbox"
              checked={config.undergroundMode !== 'all'}
              onChange={(e) =>
                onConfigChange((prev) => ({
                  ...prev,
                  undergroundMode: e.target.checked ? 'buried' : 'all',
                }))
              }
              className="h-4 w-4 accent-emerald-500"
            />
          </label>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-[#98a2b3]">Maksymalna wysokość Y</span>
              <span className="font-mono tabular-nums text-white">Y ≤ {config.maxY}</span>
            </div>
            <input
              type="range"
              min={-64}
              max={128}
              step={2}
              value={config.maxY}
              onChange={(e) => onConfigChange((prev) => ({ ...prev, maxY: Number(e.target.value) }))}
              className="studio-range w-full"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-[#98a2b3]">Zasięg skanowania</span>
              <span className="font-mono tabular-nums text-white">{config.scanRadius} bloków</span>
            </div>
            <input
              type="range"
              min={8}
              max={64}
              step={4}
              value={config.scanRadius}
              onChange={(e) => onConfigChange((prev) => ({ ...prev, scanRadius: Number(e.target.value) }))}
              className="studio-range w-full"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-[#98a2b3]">Przezroczystość wypełnienia</span>
              <span className="font-mono tabular-nums text-white">{Math.round(config.fillOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.65}
              step={0.02}
              value={config.fillOpacity}
              onChange={(e) => onConfigChange((prev) => ({ ...prev, fillOpacity: Number(e.target.value) }))}
              className="studio-range w-full"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-[#98a2b3]">Grubość linii obrysu</span>
              <span className="font-mono tabular-nums text-white">{config.lineWidth.toFixed(1)} px</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              step={0.5}
              value={config.lineWidth}
              onChange={(e) => onConfigChange((prev) => ({ ...prev, lineWidth: Number(e.target.value) }))}
              className="studio-range w-full"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
            <span className="text-xs text-[#cbd5e1]">Widoczne przez ściany (wyłącz Depth Test)</span>
            <input
              type="checkbox"
              checked={config.throughWalls}
              onChange={(e) => onConfigChange((prev) => ({ ...prev, throughWalls: e.target.checked }))}
              className="h-4 w-4 accent-emerald-500"
            />
          </label>
        </section>

        <section className="space-y-3 border-b border-white/10 pb-6">
          <h3 className="font-display text-sm font-semibold text-white">Jeden kolor dla wszystkich zaznaczonych</h3>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={globalColor}
              onChange={(e) => setGlobalColor(e.target.value)}
              className="h-8 w-10 cursor-pointer rounded border border-white/15 bg-transparent p-0.5"
            />
            <button
              type="button"
              onClick={() => applyColorToSelected(globalColor)}
              className="flex-1 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-white/10"
            >
              Zastosuj do {enabledCount} bloków
            </button>
          </div>
        </section>

        <section className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => downloadConfigJson(config)}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              Eksport JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-[#cbd5e1] transition-colors hover:bg-white/10 hover:text-white"
            >
              <Upload className="h-3.5 w-3.5" />
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJson}
              className="hidden"
            />
          </div>
          <button
            type="button"
            onClick={resetDefaults}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-transparent px-3 py-2 text-xs font-medium text-[#98a2b3] transition-colors hover:bg-white/[0.04] hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Przywróć domyślne
          </button>
        </section>
      </aside>
    </div>
  );
}
