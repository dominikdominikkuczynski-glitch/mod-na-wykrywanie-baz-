export type BlockCategory =
  | 'rudy'
  | 'kamien'
  | 'drewno'
  | 'nether'
  | 'end'
  | 'struktury'
  | 'kolorowe'
  | 'natura'
  | 'wlasne';

export type UndergroundMode = 'buried' | 'below_y' | 'both' | 'all';

export type HighlightStyle = 'outline' | 'filled' | 'both';

export type MinecraftVersion = '1.21.11' | '1.21.4' | '1.21.1' | '1.20.4';

export type AppView = 'preview' | 'gui' | 'code' | 'install';

export interface BlockDefinition {
  id: string; // e.g. minecraft:diamond_ore
  namePl: string;
  nameEn: string;
  category: BlockCategory;
  defaultColor: string;
  defaultEnabled: boolean;
  isCustom?: boolean;
  textureKind:
    | 'ore_stone'
    | 'ore_deepslate'
    | 'ore_nether'
    | 'ancient_debris'
    | 'obsidian'
    | 'crying_obsidian'
    | 'amethyst'
    | 'spawner'
    | 'chest'
    | 'barrel'
    | 'solid_noise'
    | 'tuff'
    | 'calcite'
    | 'bedrock'
    | 'raw_metal'
    | 'trial_spawner'
    | 'prismarine'
    | 'gilded_blackstone';
  baseHex: string;
  accentHex: string;
  secondaryHex?: string;
}

export interface ModConfig {
  modEnabled: boolean;
  highlightPlayers: boolean;
  playersColor: string;
  mcVersion: MinecraftVersion;
  openGuiKey: string;
  toggleModKey: string;
  undergroundMode: UndergroundMode;
  maxY: number;
  scanRadius: number;
  highlightStyle: HighlightStyle;
  throughWalls: boolean;
  lineWidth: number;
  fillOpacity: number;
  scanIntervalTicks: number;
  /** Map of block ID -> { enabled, color } */
  blocks: Record<string, { enabled: boolean; color: string }>;
  /** Custom user-added block definitions (e.g. modded or rare vanilla IDs) */
  customBlocks: BlockDefinition[];
}

export interface GeneratedFile {
  path: string;
  language: 'java' | 'json' | 'gradle' | 'properties' | 'md' | 'yml' | 'ignore';
  content: string;
  description: string;
}

export interface ChunkStats {
  highlightedCount: number;
  skippedSurfaceCount: number;
  totalMatchingOres: number;
}
