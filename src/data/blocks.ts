import type { BlockCategory, BlockDefinition, ModConfig } from '../types/mod';
import { FULL_MINECRAFT_BLOCKS } from './fullBlocksCatalog';

export const CATEGORY_LABELS: Record<BlockCategory | 'all' | 'selected', string> = {
  all: 'Wszystkie',
  selected: 'Zaznaczone',
  rudy: 'Rudy',
  kamien: 'Kamień',
  drewno: 'Drewno',
  nether: 'Nether',
  end: 'End',
  struktury: 'Struktury',
  kolorowe: 'Kolorowe',
  natura: 'Natura',
  wlasne: 'Własne',
};

export const COLOR_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'Diamentowy cyjan', hex: '#22D3EE' },
  { name: 'Szmaragdowy', hex: '#10B981' },
  { name: 'Złoto', hex: '#FACC15' },
  { name: 'Pomarańczowy', hex: '#FB923C' },
  { name: 'Czerwony', hex: '#EF4444' },
  { name: 'Fioletowy', hex: '#A855F7' },
  { name: 'Różowy', hex: '#EC4899' },
  { name: 'Błękitny', hex: '#3B82F6' },
  { name: 'Jasnoszary', hex: '#E2E8F0' },
  { name: 'Limonkowy', hex: '#84CC16' },
];

export const KEYBIND_OPTIONS = ['G', 'H', 'K', 'J', 'O', 'V', 'B', 'R', 'X', 'U', 'Y', 'P'];

export const MINECRAFT_BLOCKS: BlockDefinition[] = FULL_MINECRAFT_BLOCKS;

export function normalizeBlockId(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, '_');
  if (!cleaned) return '';
  return cleaned.includes(':') ? cleaned : `minecraft:${cleaned}`;
}

export function createCustomBlockDefinition(rawId: string, color = '#22D3EE'): BlockDefinition | null {
  const id = normalizeBlockId(rawId);
  if (!id || !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(id)) return null;
  const pathPart = id.split(':')[1] ?? id;
  const prettyName = pathPart
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  return {
    id,
    namePl: prettyName,
    nameEn: prettyName,
    category: 'wlasne',
    defaultColor: color.toUpperCase(),
    defaultEnabled: true,
    isCustom: true,
    textureKind: 'ore_stone',
    baseHex: '#5B6270',
    accentHex: color.toUpperCase(),
    secondaryHex: '#2C323B',
  };
}

export const DEFAULT_MINER_TARGETS: string[] = [
  'minecraft:diamond_ore',
  'minecraft:deepslate_diamond_ore',
  'minecraft:emerald_ore',
  'minecraft:deepslate_emerald_ore',
  'minecraft:gold_ore',
  'minecraft:deepslate_gold_ore',
  'minecraft:iron_ore',
  'minecraft:deepslate_iron_ore',
  'minecraft:ancient_debris',
];

export const DEFAULT_MOD_CONFIG: ModConfig = {
  modEnabled: true,
  highlightPlayers: true,
  playersColor: '#FF4D6D',
  playerBoxExpand: 0.06,
  mcVersion: '1.21.11',
  openGuiKey: 'G',
  toggleModKey: 'O',
  undergroundMode: 'buried',
  maxY: 64,
  scanRadius: 32,
  playerScanRadius: 64,
  highlightStyle: 'both',
  throughWalls: true,
  lineWidth: 2.5,
  fillOpacity: 0.24,
  scanIntervalTicks: 10,
  minerEnabled: false,
  minerMode: 'nearest_ore',
  minerAutoPickaxe: true,
  minerAvoidLava: true,
  minerLogoutOnDamage: true,
  minerMaxDamageHearts: 3,
  minerTargets: [...DEFAULT_MINER_TARGETS],
  autoLogEnabled: false,
  autoLogRadius: 24,
  autoLogWhitelist: [],
  blocks: MINECRAFT_BLOCKS.reduce<Record<string, { enabled: boolean; color: string }>>(
    (acc, block) => {
      acc[block.id] = {
        enabled: block.defaultEnabled,
        color: block.defaultColor,
      };
      return acc;
    },
    {},
  ),
  customBlocks: [],
};

export const CONFIG_STORAGE_KEY = 'deepglow_mod_config_v1';

export function loadSavedConfig(): ModConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_MOD_CONFIG;
    const parsed = JSON.parse(raw) as Partial<ModConfig>;

    const customBlocks: BlockDefinition[] = Array.isArray(parsed.customBlocks)
      ? parsed.customBlocks.filter(
          (b): b is BlockDefinition =>
            Boolean(b && typeof b.id === 'string' && typeof b.namePl === 'string'),
        )
      : [];

    const mergedBlocks: Record<string, { enabled: boolean; color: string }> = {};
    for (const block of MINECRAFT_BLOCKS) {
      const saved = parsed.blocks?.[block.id];
      mergedBlocks[block.id] = {
        enabled: typeof saved?.enabled === 'boolean' ? saved.enabled : block.defaultEnabled,
        color:
          typeof saved?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(saved.color)
            ? saved.color.toUpperCase()
            : block.defaultColor,
      };
    }
    for (const block of customBlocks) {
      const saved = parsed.blocks?.[block.id];
      mergedBlocks[block.id] = {
        enabled: typeof saved?.enabled === 'boolean' ? saved.enabled : true,
        color:
          typeof saved?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(saved.color)
            ? saved.color.toUpperCase()
            : block.defaultColor,
      };
    }

    return {
      modEnabled: typeof parsed.modEnabled === 'boolean' ? parsed.modEnabled : DEFAULT_MOD_CONFIG.modEnabled,
      highlightPlayers:
        typeof parsed.highlightPlayers === 'boolean'
          ? parsed.highlightPlayers
          : DEFAULT_MOD_CONFIG.highlightPlayers,
      playersColor:
        typeof parsed.playersColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.playersColor)
          ? parsed.playersColor.toUpperCase()
          : DEFAULT_MOD_CONFIG.playersColor,
      playerBoxExpand:
        typeof parsed.playerBoxExpand === 'number' && Number.isFinite(parsed.playerBoxExpand)
          ? Math.max(0, Math.min(1, parsed.playerBoxExpand))
          : DEFAULT_MOD_CONFIG.playerBoxExpand,
      mcVersion:
        parsed.mcVersion === '1.20.4' ||
        parsed.mcVersion === '1.21.1' ||
        parsed.mcVersion === '1.21.4' ||
        parsed.mcVersion === '1.21.11'
          ? parsed.mcVersion
          : DEFAULT_MOD_CONFIG.mcVersion,
      openGuiKey: typeof parsed.openGuiKey === 'string' ? parsed.openGuiKey : DEFAULT_MOD_CONFIG.openGuiKey,
      toggleModKey: typeof parsed.toggleModKey === 'string' ? parsed.toggleModKey : DEFAULT_MOD_CONFIG.toggleModKey,
      undergroundMode:
        parsed.undergroundMode === 'buried' ||
        parsed.undergroundMode === 'below_y' ||
        parsed.undergroundMode === 'both' ||
        parsed.undergroundMode === 'all'
          ? parsed.undergroundMode
          : DEFAULT_MOD_CONFIG.undergroundMode,
      maxY: typeof parsed.maxY === 'number' ? Math.max(-64, Math.min(320, parsed.maxY)) : DEFAULT_MOD_CONFIG.maxY,
      scanRadius:
        typeof parsed.scanRadius === 'number'
          ? Math.max(8, Math.min(64, parsed.scanRadius))
          : DEFAULT_MOD_CONFIG.scanRadius,
      playerScanRadius:
        typeof parsed.playerScanRadius === 'number' && Number.isFinite(parsed.playerScanRadius)
          ? Math.max(8, Math.min(128, parsed.playerScanRadius))
          : DEFAULT_MOD_CONFIG.playerScanRadius,
      highlightStyle:
        parsed.highlightStyle === 'outline' ||
        parsed.highlightStyle === 'filled' ||
        parsed.highlightStyle === 'both'
          ? parsed.highlightStyle
          : DEFAULT_MOD_CONFIG.highlightStyle,
      throughWalls: typeof parsed.throughWalls === 'boolean' ? parsed.throughWalls : DEFAULT_MOD_CONFIG.throughWalls,
      lineWidth:
        typeof parsed.lineWidth === 'number'
          ? Math.max(1, Math.min(5, parsed.lineWidth))
          : DEFAULT_MOD_CONFIG.lineWidth,
      fillOpacity:
        typeof parsed.fillOpacity === 'number'
          ? Math.max(0.05, Math.min(0.65, parsed.fillOpacity))
          : DEFAULT_MOD_CONFIG.fillOpacity,
      scanIntervalTicks:
        typeof parsed.scanIntervalTicks === 'number'
          ? Math.max(2, Math.min(40, parsed.scanIntervalTicks))
          : DEFAULT_MOD_CONFIG.scanIntervalTicks,
      minerEnabled:
        typeof parsed.minerEnabled === 'boolean' ? parsed.minerEnabled : DEFAULT_MOD_CONFIG.minerEnabled,
      minerMode:
        parsed.minerMode === 'nearest_ore' ||
        parsed.minerMode === 'strip_mine' ||
        parsed.minerMode === 'branch_mine' ||
        parsed.minerMode === 'tunnel_3x3'
          ? parsed.minerMode
          : DEFAULT_MOD_CONFIG.minerMode,
      minerAutoPickaxe:
        typeof parsed.minerAutoPickaxe === 'boolean'
          ? parsed.minerAutoPickaxe
          : DEFAULT_MOD_CONFIG.minerAutoPickaxe,
      minerAvoidLava:
        typeof parsed.minerAvoidLava === 'boolean'
          ? parsed.minerAvoidLava
          : DEFAULT_MOD_CONFIG.minerAvoidLava,
      minerLogoutOnDamage:
        typeof parsed.minerLogoutOnDamage === 'boolean'
          ? parsed.minerLogoutOnDamage
          : DEFAULT_MOD_CONFIG.minerLogoutOnDamage,
      minerMaxDamageHearts:
        typeof parsed.minerMaxDamageHearts === 'number' && Number.isFinite(parsed.minerMaxDamageHearts)
          ? Math.max(0.5, Math.min(9.5, parsed.minerMaxDamageHearts))
          : DEFAULT_MOD_CONFIG.minerMaxDamageHearts,
      minerTargets: Array.isArray(parsed.minerTargets)
        ? parsed.minerTargets.filter((id): id is string => typeof id === 'string')
        : [...DEFAULT_MINER_TARGETS],
      autoLogEnabled:
        typeof parsed.autoLogEnabled === 'boolean'
          ? parsed.autoLogEnabled
          : DEFAULT_MOD_CONFIG.autoLogEnabled,
      autoLogRadius:
        typeof parsed.autoLogRadius === 'number' && Number.isFinite(parsed.autoLogRadius)
          ? Math.max(4, Math.min(128, parsed.autoLogRadius))
          : DEFAULT_MOD_CONFIG.autoLogRadius,
      autoLogWhitelist: Array.isArray(parsed.autoLogWhitelist)
        ? parsed.autoLogWhitelist.filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
        : [],
      blocks: mergedBlocks,
      customBlocks,
    };
  } catch {
    return DEFAULT_MOD_CONFIG;
  }
}

export function getBlockById(id: string): BlockDefinition | undefined {
  return MINECRAFT_BLOCKS.find((b) => b.id === id);
}
