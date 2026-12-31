import { useMemo, useRef, useState } from 'react';
import { Check, Download, Eye, EyeOff, Pickaxe, Plus, RotateCcw, Search, ShieldAlert, Trash2, Upload, Users, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  COLOR_PRESETS,
  DEFAULT_MINER_TARGETS,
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
  MinerMode,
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

const FAMILY_HINTS: Record<string, string> = {
  'minecraft:chest': 'małe, duże, pułapki, miedziane',
  'minecraft:trapped_chest': 'małe i duże',
  'minecraft:shulker_box': 'wszystkie kolory i nazwy',
};

const MINER_ORE_PRESETS: Array<{ id: string; label: string }> = [
  { id: 'minecraft:diamond_ore', label: 'Ruda diamentu' },
  { id: 'minecraft:deepslate_diamond_ore', label: 'Łupkowa ruda diamentu' },
  { id: 'minecraft:emerald_ore', label: 'Ruda szmaragdu' },
  { id: 'minecraft:gold_ore', label: 'Ruda złota' },
  { id: 'minecraft:iron_ore', label: 'Ruda żelaza' },
  { id: 'minecraft:ancient_debris', label: 'Pradawne szczątki' },
  { id: 'minecraft:copper_ore', label: 'Ruda miedzi' },
  { id: 'minecraft:redstone_ore', label: 'Ruda redstone' },
];

const MINER_MODE_OPTIONS: Array<{ mode: MinerMode; label: string; desc: string }> = [
  { mode: 'nearest_ore', label: 'Najbliższa ruda', desc: 'Szuka najbliższej zaznaczonej rudy i kopie prosto do niej' },
  { mode: 'strip_mine', label: 'Tunel 1×2', desc: 'Kopie prosty, bezpieczny korytarz i zgarnia rudy po drodze' },
  { mode: 'branch_mine', label: 'Z odnogami', desc: 'Kopie główny tunel i co chwilę sprawdza boczne odnogi' },
  { mode: 'tunnel_3x3', label: 'Tunel 3×3', desc: 'Poszerza tunel do 3×3 kratek przed graczem' },
];

export function ModGuiPanel({ config, onConfigChange, isOverlay = false, onClose }: ModGuiPanelProps) {
  const [activeTab, setActiveTab] = useState<'display' | 'miner' | 'autolog'>('display');
  const [displaySubTab, setDisplaySubTab] = useState<'blocks' | 'settings'>('blocks');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<BlockCategory | 'all' | 'selected'>('all');
  const [activeBlockId, setActiveBlockId] = useState<string>('minecraft:diamond_ore');
  const [globalColor, setGlobalColor] = useState<string>('#22D3EE');
  const [iconMode, setIconMode] = useState<'3d' | '2d'>('3d');
  const [customIdInput, setCustomIdInput] = useState('');
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [whitelistInput, setWhitelistInput] = useState('');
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
      const hint = FAMILY_HINTS[block.id] ?? '';
      return (
        block.namePl.toLowerCase().includes(q) ||
        block.nameEn.toLowerCase().includes(q) ||
        block.id.toLowerCase().includes(q) ||
        hint.toLowerCase().includes(q)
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
        playerBoxExpand?: number;
        undergroundMode?: UndergroundMode;
        maxY?: number;
        scanRadius?: number;
        playerScanRadius?: number;
        highlightStyle?: HighlightStyle;
        throughWalls?: boolean;
        lineWidth?: number;
        fillOpacity?: number;
        minerEnabled?: boolean;
        minerMode?: MinerMode;
        minerAutoPickaxe?: boolean;
        minerAvoidLava?: boolean;
        minerLogoutOnDamage?: boolean;
        minerMaxDamageHearts?: number;
        minerTargets?: string[];
        autoLogEnabled?: boolean;
        autoLogRadius?: number;
        autoLogWhitelist?: string[];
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
          playerBoxExpand:
            typeof parsed.playerBoxExpand === 'number' && Number.isFinite(parsed.playerBoxExpand)
              ? Math.max(0, Math.min(1, parsed.playerBoxExpand))
              : prev.playerBoxExpand,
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
          playerScanRadius:
            typeof parsed.playerScanRadius === 'number' && Number.isFinite(parsed.playerScanRadius)
              ? Math.max(8, Math.min(128, parsed.playerScanRadius))
              : prev.playerScanRadius,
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
          minerEnabled:
            typeof parsed.minerEnabled === 'boolean' ? parsed.minerEnabled : prev.minerEnabled,
          minerMode:
            parsed.minerMode === 'nearest_ore' ||
            parsed.minerMode === 'strip_mine' ||
            parsed.minerMode === 'branch_mine' ||
            parsed.minerMode === 'tunnel_3x3'
              ? parsed.minerMode
              : prev.minerMode,
          minerAutoPickaxe:
            typeof parsed.minerAutoPickaxe === 'boolean'
              ? parsed.minerAutoPickaxe
              : prev.minerAutoPickaxe,
          minerAvoidLava:
            typeof parsed.minerAvoidLava === 'boolean'
              ? parsed.minerAvoidLava
              : prev.minerAvoidLava,
          minerLogoutOnDamage:
            typeof parsed.minerLogoutOnDamage === 'boolean'
              ? parsed.minerLogoutOnDamage
              : prev.minerLogoutOnDamage,
          minerMaxDamageHearts:
            typeof parsed.minerMaxDamageHearts === 'number' && Number.isFinite(parsed.minerMaxDamageHearts)
              ? Math.max(0.5, Math.min(9.5, parsed.minerMaxDamageHearts))
              : prev.minerMaxDamageHearts,
          minerTargets: Array.isArray(parsed.minerTargets)
            ? parsed.minerTargets.filter((id): id is string => typeof id === 'string')
            : prev.minerTargets,
          autoLogEnabled:
            typeof parsed.autoLogEnabled === 'boolean'
              ? parsed.autoLogEnabled
              : prev.autoLogEnabled,
          autoLogRadius:
            typeof parsed.autoLogRadius === 'number' && Number.isFinite(parsed.autoLogRadius)
              ? Math.max(4, Math.min(128, parsed.autoLogRadius))
              : prev.autoLogRadius,
          autoLogWhitelist: Array.isArray(parsed.autoLogWhitelist)
            ? parsed.autoLogWhitelist.filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
            : prev.autoLogWhitelist,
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

  const playerBoxExpandValue = Math.max(0, Math.min(1, config.playerBoxExpand ?? 0.06));

  // Shared player highlight & visual ESP hitbox expansion controls
  const renderPlayerHitboxControls = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <label className="flex cursor-pointer items-center gap-2.5">
          <input
            type="checkbox"
            checked={config.highlightPlayers}
            onChange={(e) =>
              onConfigChange((prev) => ({ ...prev, highlightPlayers: e.target.checked }))
            }
            className="h-4 w-4 accent-emerald-500"
          />
          <span className="text-xs font-medium text-[#e2e8f0]">Podświetlanie graczy</span>
        </label>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] uppercase tabular-nums text-[#94a3b8]">
            {config.playersColor}
          </span>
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
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
          <span className="text-[#cbd5e1]">Powiększenie hitboxa graczy (ESP)</span>
          <div className="flex items-center gap-2">
            <span className="font-mono tabular-nums text-white">
              +{playerBoxExpandValue.toFixed(2)}
            </span>
            <button
              type="button"
              onClick={() => onConfigChange((prev) => ({ ...prev, playerBoxExpand: 0.06 }))}
              className="rounded border border-white/10 px-1.5 py-0.5 text-[11px] text-[#94a3b8] transition-colors hover:border-white/25 hover:text-white whitespace-nowrap shrink-0"
            >
              Reset
            </button>
          </div>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.02}
          value={playerBoxExpandValue}
          onChange={(e) =>
            onConfigChange((prev) => ({
              ...prev,
              playerBoxExpand: Number(e.target.value),
            }))
          }
          className="studio-range w-full"
        />
        <p className="mt-1.5 text-[11px] leading-relaxed text-[#64748b]">
          Powiększa tylko wizualną ramkę graczy, nie zasięg bicia.
        </p>
      </div>
    </div>
  );

  // Refined dark slate window panel
  const guiWindow = (
    <div
      className={`flex flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#13171d] shadow-2xl shadow-black/75 ${
        isOverlay ? 'h-[min(680px,88vh)] w-[min(860px,94vw)]' : 'min-h-[650px] w-full'
      }`}
    >
      {/* Window header */}
      <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#161b22] px-5 py-3">
        <div className="min-w-0">
          <h2 className="font-display truncate text-sm font-semibold text-white">
            DeepGlow — Wyświetlacz, Kopacz i Auto Log
          </h2>
          <p className="mt-0.5 text-xs text-[#8b96a8] tabular-nums">
            Bloki: {config.scanRadius} kr.
            <span className="mx-1.5" aria-hidden="true">·</span>
            Gracze: {config.playerScanRadius} kr.
            <span className="mx-1.5" aria-hidden="true">·</span>
            MC {config.mcVersion}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {activeTab === 'display' && displaySubTab === 'blocks' && (
            <div className="flex items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#0e1116] p-0.5">
              <button
                type="button"
                onClick={() => setIconMode('3d')}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  iconMode === '3d' ? 'bg-[#252d38] text-white' : 'text-[#8b96a8] hover:text-white'
                }`}
              >
                3D
              </button>
              <button
                type="button"
                onClick={() => setIconMode('2d')}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  iconMode === '2d' ? 'bg-[#252d38] text-white' : 'text-[#8b96a8] hover:text-white'
                }`}
              >
                2D
              </button>
            </div>
          )}

          {isOverlay && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Zamknij GUI moda"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0e1116] text-[#cbd5e1] transition-colors hover:border-white/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Primary 3-tab navigation: Wyświetlacz | Kopacz | Auto Log */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#10141a] px-5 py-2">
        <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0e1116] p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('display')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'display'
                ? 'bg-[#252d38] text-white'
                : 'text-[#8b96a8] hover:text-white'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Wyświetlacz
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('miner')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'miner'
                ? 'bg-[#252d38] text-white'
                : 'text-[#8b96a8] hover:text-white'
            }`}
          >
            <Pickaxe className="h-3.5 w-3.5" />
            Kopacz
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('autolog')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'autolog'
                ? 'bg-[#252d38] text-white'
                : 'text-[#8b96a8] hover:text-white'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Auto Log
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'display' && (
            <>
              <div className="flex items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#0e1116] p-0.5">
                <button
                  type="button"
                  onClick={() => setDisplaySubTab('blocks')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    displaySubTab === 'blocks' ? 'bg-[#252d38] text-white' : 'text-[#8b96a8] hover:text-white'
                  }`}
                >
                  Bloki ({enabledCount})
                </button>
                <button
                  type="button"
                  onClick={() => setDisplaySubTab('settings')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    displaySubTab === 'settings' ? 'bg-[#252d38] text-white' : 'text-[#8b96a8] hover:text-white'
                  }`}
                >
                  Zasięgi i ESP
                </button>
              </div>
              <button
                type="button"
                onClick={() => onConfigChange((prev) => ({ ...prev, modEnabled: !prev.modEnabled }))}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  config.modEnabled
                    ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                    : 'border-white/[0.08] bg-[#0e1116] text-[#8b96a8] hover:text-white'
                }`}
              >
                {config.modEnabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                Bloki: {config.modEnabled ? 'WŁ' : 'WYŁ'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onConfigChange((prev) => ({ ...prev, highlightPlayers: !prev.highlightPlayers }))
                }
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  config.highlightPlayers
                    ? 'border-rose-500/40 bg-rose-500/12 text-rose-300'
                    : 'border-white/[0.08] bg-[#0e1116] text-[#8b96a8] hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Gracze: {config.highlightPlayers ? 'WŁ' : 'WYŁ'}
              </button>
            </>
          )}

          {activeTab === 'miner' && (
            <button
              type="button"
              onClick={() =>
                onConfigChange((prev) => ({ ...prev, minerEnabled: !prev.minerEnabled }))
              }
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                config.minerEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/[0.08] bg-[#0e1116] text-[#cbd5e1] hover:text-white'
              }`}
            >
              <Pickaxe className="h-3.5 w-3.5" />
              Kopacz: {config.minerEnabled ? 'WŁ' : 'WYŁ'} [M]
            </button>
          )}

          {activeTab === 'autolog' && (
            <button
              type="button"
              onClick={() =>
                onConfigChange((prev) => ({ ...prev, autoLogEnabled: !prev.autoLogEnabled }))
              }
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                config.autoLogEnabled
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                  : 'border-white/[0.08] bg-[#0e1116] text-[#cbd5e1] hover:text-white'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Auto Log: {config.autoLogEnabled ? 'WŁ' : 'WYŁ'}
            </button>
          )}
        </div>
      </div>

      {activeTab === 'display' && displaySubTab === 'blocks' ? (
        <>
          {/* Search + Category filters */}
          <div className="space-y-3 border-b border-white/[0.08] px-5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[210px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748b]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Szukaj bloku po nazwie lub ID (np. diament, skrzynia, shulker)..."
                  className="w-full rounded-lg border border-white/[0.08] bg-[#0e1116] py-2 pr-8 pl-9 text-sm text-white placeholder-[#64748b] outline-none transition-colors focus:border-emerald-500/60"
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
                    ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-300'
                    : 'border-white/[0.08] bg-[#0e1116] text-[#cbd5e1] hover:border-white/20 hover:text-white'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                Własne ID
              </button>

              <button
                type="button"
                onClick={selectAllOres}
                className="rounded-lg border border-white/[0.08] bg-[#0e1116] px-3 py-2 text-xs font-medium text-[#cbd5e1] transition-colors hover:border-white/20 hover:text-white whitespace-nowrap shrink-0"
              >
                Wszystkie rudy
              </button>
              <button
                type="button"
                onClick={clearAllBlocks}
                className="rounded-lg border border-white/[0.08] bg-[#0e1116] px-3 py-2 text-xs font-medium text-[#cbd5e1] transition-colors hover:border-white/20 hover:text-white whitespace-nowrap shrink-0"
              >
                Wyczyść
              </button>
            </div>

            {showCustomForm && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddCustomBlock(customIdInput);
                }}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.08] bg-[#0e1116] p-2"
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

            <div className="mc-scroll flex items-center gap-1 overflow-x-auto rounded-lg border border-white/[0.06] bg-[#0e1116] p-1">
              {FILTER_TABS.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    category === cat
                      ? 'bg-[#252d38] text-white'
                      : 'text-[#8b96a8] hover:text-white'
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
                  const familyHint = FAMILY_HINTS[block.id];
                  return (
                    <li
                      key={block.id}
                      onClick={() => setActiveBlockId(block.id)}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition-colors ${
                        isSelectedRow
                          ? 'bg-white/[0.06]'
                          : entry.enabled
                            ? 'bg-emerald-500/[0.05] hover:bg-emerald-500/[0.09]'
                            : 'hover:bg-white/[0.035]'
                      }`}
                    >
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
                            : 'border-white/20 bg-[#0e1116] hover:border-white/40'
                        }`}
                      >
                        {entry.enabled && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                      </button>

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

                      <div className="min-w-0 flex-1">
                        <div
                          className={`truncate text-sm font-medium ${
                            entry.enabled ? 'text-white' : 'text-[#cbd5e1]'
                          }`}
                        >
                          {block.namePl}
                        </div>
                        <div className="truncate font-mono text-[11px] text-[#64748b]">
                          {block.id}
                          {familyHint && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span className="font-sans">{familyHint}</span>
                            </>
                          )}
                        </div>
                      </div>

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

                      <div
                        className="flex shrink-0 items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="hidden font-mono text-[11px] uppercase tabular-nums text-[#8b96a8] sm:inline">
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

          {/* Bottom color & footer strip */}
          <div className="border-t border-white/[0.08] bg-[#161b22] px-5 py-3">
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
                <span className="font-mono text-xs uppercase tabular-nums text-[#94a3b8]">
                  {activeEntry.color}
                </span>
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

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-2.5">
              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/[0.06] bg-[#0e1116] p-0.5">
                {(
                  [
                    ['buried', 'Tylko zakopane'],
                    ['below_y', `Y ≤ ${config.maxY}`],
                    ['both', 'Zakopane + Y'],
                    ['all', 'Wszędzie'],
                  ] as Array<[UndergroundMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onConfigChange((prev) => ({ ...prev, undergroundMode: mode }))}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      config.undergroundMode === mode
                        ? 'bg-[#252d38] text-white'
                        : 'text-[#8b96a8] hover:text-white'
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
        </>
      ) : activeTab === 'display' ? (
        <>
          {/* Display Settings Sub-tab (clean 2-column hairline layout) */}
          <div className="mc-scroll flex-1 overflow-y-auto px-6 py-5">
            <div className="grid grid-cols-1 gap-x-10 gap-y-6 md:grid-cols-2">
              <section className="space-y-4">
                <h3 className="font-display border-b border-white/[0.08] pb-2 text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">
                  Wykrywanie bloków
                </h3>

                <div>
                  <label className="mb-1.5 block text-xs text-[#cbd5e1]">Tryb podziemi</label>
                  <div className="grid grid-cols-2 gap-1 rounded-lg border border-white/[0.08] bg-[#0e1116] p-1">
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
                        className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                          config.undergroundMode === mode
                            ? 'bg-[#252d38] text-white'
                            : 'text-[#8b96a8] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-[#cbd5e1]">Maksymalna wysokość Y</span>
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
                    <span className="text-[#cbd5e1]">Zasięg wykrywania bloków</span>
                    <span className="font-mono tabular-nums text-white">{config.scanRadius} kratek</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={64}
                    step={4}
                    value={config.scanRadius}
                    onChange={(e) =>
                      onConfigChange((prev) => ({ ...prev, scanRadius: Number(e.target.value) }))
                    }
                    className="studio-range w-full"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-[#cbd5e1]">Zasięg wykrywania graczy</span>
                    <span className="font-mono tabular-nums text-white">
                      {config.playerScanRadius} kratek
                    </span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={128}
                    step={4}
                    value={config.playerScanRadius}
                    onChange={(e) =>
                      onConfigChange((prev) => ({
                        ...prev,
                        playerScanRadius: Number(e.target.value),
                      }))
                    }
                    className="studio-range w-full"
                  />
                </div>
              </section>

              <section className="space-y-4">
                <h3 className="font-display border-b border-white/[0.08] pb-2 text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">
                  Wygląd podświetlenia
                </h3>

                <div>
                  <label className="mb-1.5 block text-xs text-[#cbd5e1]">Styl ramek</label>
                  <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/[0.08] bg-[#0e1116] p-1">
                    {(
                      [
                        ['outline', 'Obrys'],
                        ['filled', 'Wypełnienie'],
                        ['both', 'Oba'],
                      ] as Array<[HighlightStyle, string]>
                    ).map(([style, label]) => (
                      <button
                        key={style}
                        type="button"
                        onClick={() => onConfigChange((prev) => ({ ...prev, highlightStyle: style }))}
                        className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          config.highlightStyle === style
                            ? 'bg-[#252d38] text-white'
                            : 'text-[#8b96a8] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-[#cbd5e1]">Przezroczystość boxa</span>
                    <span className="font-mono tabular-nums text-white">
                      {Math.round(config.fillOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.65}
                    step={0.02}
                    value={config.fillOpacity}
                    onChange={(e) =>
                      onConfigChange((prev) => ({ ...prev, fillOpacity: Number(e.target.value) }))
                    }
                    className="studio-range w-full"
                  />
                </div>

                <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-[#cbd5e1]">Widoczne przez ściany (wyłącz Depth Test)</span>
                  <input
                    type="checkbox"
                    checked={config.throughWalls}
                    onChange={(e) =>
                      onConfigChange((prev) => ({ ...prev, throughWalls: e.target.checked }))
                    }
                    className="h-4 w-4 accent-emerald-500"
                  />
                </label>
              </section>

              <section className="space-y-4 md:col-span-2">
                <h3 className="font-display border-b border-white/[0.08] pb-2 text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">
                  Gracze i ramka hitboxa (ESP)
                </h3>
                {renderPlayerHitboxControls()}
              </section>
            </div>
          </div>

          {/* Footer for display settings sub-tab */}
          <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] bg-[#161b22] px-5 py-3">
            <button
              type="button"
              onClick={() => setDisplaySubTab('blocks')}
              className="rounded-lg border border-white/[0.08] bg-[#0e1116] px-3 py-1.5 text-xs font-medium text-[#cbd5e1] transition-colors hover:border-white/20 hover:text-white whitespace-nowrap shrink-0"
            >
              ← Lista bloków
            </button>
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
        </>
      ) : activeTab === 'miner' ? (
        <>
          {/* Kopacz (Auto Miner) Tab */}
          <div className="mc-scroll flex-1 overflow-y-auto px-6 py-5">
            <div className="grid grid-cols-1 gap-x-10 gap-y-6 md:grid-cols-2">
              <section className="space-y-3">
                <h3 className="font-display border-b border-white/[0.08] pb-2 text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">
                  Tryb kopania
                </h3>
                <div className="space-y-1.5">
                  {MINER_MODE_OPTIONS.map((opt) => {
                    const active = config.minerMode === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => onConfigChange((prev) => ({ ...prev, minerMode: opt.mode }))}
                        className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors ${
                          active
                            ? 'border-emerald-500/45 bg-emerald-500/10 text-white'
                            : 'border-white/[0.07] bg-[#0e1116] text-[#cbd5e1] hover:border-white/20'
                        }`}
                      >
                        <div className="text-xs font-semibold">{opt.label}</div>
                        <div className="mt-0.5 text-[11px] text-[#8b96a8]">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-4">
                <h3 className="font-display border-b border-white/[0.08] pb-2 text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">
                  Automatyzacja i ochrona
                </h3>

                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="text-xs text-[#e2e8f0]">Automatycznie wybieraj najlepszy kilof z EQ</span>
                  <input
                    type="checkbox"
                    checked={config.minerAutoPickaxe}
                    onChange={(e) =>
                      onConfigChange((prev) => ({ ...prev, minerAutoPickaxe: e.target.checked }))
                    }
                    className="h-4 w-4 accent-emerald-500"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="text-xs text-[#e2e8f0]">Unikaj lawy i przepaści</span>
                  <input
                    type="checkbox"
                    checked={config.minerAvoidLava}
                    onChange={(e) =>
                      onConfigChange((prev) => ({ ...prev, minerAvoidLava: e.target.checked }))
                    }
                    className="h-4 w-4 accent-emerald-500"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="text-xs text-[#e2e8f0]">Auto-log po utracie zdrowia</span>
                  <input
                    type="checkbox"
                    checked={config.minerLogoutOnDamage}
                    onChange={(e) =>
                      onConfigChange((prev) => ({ ...prev, minerLogoutOnDamage: e.target.checked }))
                    }
                    className="h-4 w-4 accent-emerald-500"
                  />
                </label>

                <div className="border-t border-white/[0.06] pt-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-[#cbd5e1]">Wyloguj gdy stracisz więcej niż</span>
                    <span className="font-mono tabular-nums text-rose-300">
                      {config.minerMaxDamageHearts.toFixed(1)} serca ({Math.round(config.minerMaxDamageHearts * 2)} HP)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={9.5}
                    step={0.5}
                    value={config.minerMaxDamageHearts}
                    onChange={(e) =>
                      onConfigChange((prev) => ({
                        ...prev,
                        minerMaxDamageHearts: Number(e.target.value),
                      }))
                    }
                    className="studio-range w-full"
                  />
                </div>
              </section>

              <section className="space-y-3 md:col-span-2">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                  <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">
                    Rudy do automatycznego kopania
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      onConfigChange((prev) => ({
                        ...prev,
                        minerTargets: [...DEFAULT_MINER_TARGETS],
                      }))
                    }
                    className="text-[11px] text-[#8b96a8] transition-colors hover:text-white"
                  >
                    Przywróć domyślne
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {MINER_ORE_PRESETS.map((ore) => {
                    const active = config.minerTargets.includes(ore.id);
                    return (
                      <button
                        key={ore.id}
                        type="button"
                        onClick={() =>
                          onConfigChange((prev) => ({
                            ...prev,
                            minerTargets: active
                              ? prev.minerTargets.filter((id) => id !== ore.id)
                              : [...prev.minerTargets, ore.id],
                          }))
                        }
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                          active
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-white'
                            : 'border-white/[0.07] bg-[#0e1116] text-[#8b96a8] hover:text-white'
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            active
                              ? 'border-emerald-400 bg-emerald-500 text-[#062017]'
                              : 'border-white/20 bg-transparent'
                          }`}
                        >
                          {active && <Check className="h-3 w-3 stroke-[3]" />}
                        </span>
                        <span className="truncate">{ore.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] bg-[#161b22] px-5 py-3">
            <span className="text-xs text-[#8b96a8]">
              Skrót w grze: <span className="font-mono text-white">M</span> (start / stop kopacza)
            </span>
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
        </>
      ) : (
        <>
          {/* Auto Log Tab */}
          <div className="mc-scroll flex-1 overflow-y-auto px-6 py-5">
            <div className="space-y-6">
              <section className="space-y-4">
                <h3 className="font-display border-b border-white/[0.08] pb-2 text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">
                  Zasięg automatycznego wylogowania
                </h3>
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-[#e2e8f0]">Wyloguj gdy obcy gracz podejdzie na</span>
                    <span className="font-mono tabular-nums text-rose-300">
                      {config.autoLogRadius} kratek
                    </span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={128}
                    step={2}
                    value={config.autoLogRadius}
                    onChange={(e) =>
                      onConfigChange((prev) => ({
                        ...prev,
                        autoLogRadius: Number(e.target.value),
                      }))
                    }
                    className="studio-range w-full"
                  />
                  <p className="mt-1.5 text-[11px] text-[#64748b]">
                    Kiedy jakikolwiek gracz spoza poniższej listy znajdzie się bliżej niż {config.autoLogRadius} kratek, mod automatycznie rozłączy Cię z serwerem.
                  </p>
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                  <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">
                    Biała lista nicków (od nich NIE logaj)
                  </h3>
                  {config.autoLogWhitelist.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onConfigChange((prev) => ({ ...prev, autoLogWhitelist: [] }))
                      }
                      className="text-[11px] text-[#8b96a8] transition-colors hover:text-rose-300"
                    >
                      Wyczyść listę
                    </button>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const nick = whitelistInput.trim();
                    if (!nick) return;
                    onConfigChange((prev) => {
                      const exists = prev.autoLogWhitelist.some(
                        (n) => n.toLowerCase() === nick.toLowerCase(),
                      );
                      if (exists) return prev;
                      return {
                        ...prev,
                        autoLogWhitelist: [...prev.autoLogWhitelist, nick],
                      };
                    });
                    setWhitelistInput('');
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={whitelistInput}
                    onChange={(e) => setWhitelistInput(e.target.value)}
                    placeholder="Wpisz nick gracza (np. Kolega123)..."
                    className="flex-1 rounded-lg border border-white/[0.08] bg-[#0e1116] px-3 py-2 text-sm text-white placeholder-[#64748b] outline-none transition-colors focus:border-emerald-500/60"
                  />
                  <button
                    type="submit"
                    className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-[#062017] transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Dodaj nick
                  </button>
                </form>

                {config.autoLogWhitelist.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/[0.1] bg-[#0e1116]/60 px-4 py-8 text-center text-xs text-[#64748b]">
                    Lista wyjątków jest pusta — mod wyloguje od każdego gracza w zasięgu {config.autoLogRadius} kratek.
                  </div>
                ) : (
                  <ul className="divide-y divide-white/[0.05] rounded-lg border border-white/[0.08] bg-[#0e1116]">
                    {config.autoLogWhitelist.map((nick) => (
                      <li
                        key={nick}
                        className="flex items-center justify-between gap-3 px-3.5 py-2"
                      >
                        <span className="font-mono text-xs text-[#e2e8f0]">{nick}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onConfigChange((prev) => ({
                              ...prev,
                              autoLogWhitelist: prev.autoLogWhitelist.filter((n) => n !== nick),
                            }))
                          }
                          aria-label={`Usuń ${nick} z białej listy`}
                          className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#8b96a8] transition-colors hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          Usuń
                          <X className="h-3 w-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] bg-[#161b22] px-5 py-3">
            <span className="text-xs text-[#8b96a8] tabular-nums">
              Wyjątków na liście: {config.autoLogWhitelist.length}
            </span>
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
        </>
      )}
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
              <span className="text-[#98a2b3]">Zasięg wykrywania bloków</span>
              <span className="font-mono tabular-nums text-white">{config.scanRadius} kratek</span>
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
              <span className="text-[#98a2b3]">Zasięg wykrywania graczy</span>
              <span className="font-mono tabular-nums text-white">{config.playerScanRadius} kratek</span>
            </div>
            <input
              type="range"
              min={8}
              max={128}
              step={4}
              value={config.playerScanRadius}
              onChange={(e) =>
                onConfigChange((prev) => ({ ...prev, playerScanRadius: Number(e.target.value) }))
              }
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

        <section className="space-y-4 border-b border-white/10 pb-6">
          <h3 className="font-display text-sm font-semibold text-white">Gracze i ramka hitboxa (ESP)</h3>
          {renderPlayerHitboxControls()}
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
