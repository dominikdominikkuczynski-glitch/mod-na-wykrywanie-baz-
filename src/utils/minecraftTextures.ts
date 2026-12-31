import * as THREE from 'three';
import type { BlockDefinition } from '../types/mod';

/** Deterministic PRNG for repeatable pixel-art block textures */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return a < 1 ? `rgba(${cr},${cg},${cb},${a})` : `rgb(${cr},${cg},${cb})`;
}

function shiftHex(hex: string, delta: number): string {
  const [r, g, b] = hexToRgb(hex);
  return rgbStr(r + delta, g + delta, b + delta);
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function drawBitmap(
  ctx: CanvasRenderingContext2D,
  rows: string[],
  palette: Record<string, string>,
) {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const color = palette[ch];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

function fillNoisyBase(
  ctx: CanvasRenderingContext2D,
  baseHex: string,
  rand: () => number,
  spread = 18,
  striated = false,
) {
  const [r, g, b] = hexToRgb(baseHex);
  for (let y = 0; y < 16; y++) {
    const rowBias = striated ? (rand() - 0.5) * spread * 0.95 : 0;
    for (let x = 0; x < 16; x++) {
      const delta = (rand() - 0.5) * spread + rowBias;
      ctx.fillStyle = rgbStr(r + delta, g + delta, b + delta);
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

function fillStonePattern(ctx: CanvasRenderingContext2D, baseHex: string, rand: () => number, deepslate = false) {
  const [r, g, b] = hexToRgb(baseHex);
  for (let y = 0; y < 16; y++) {
    const strata = deepslate ? Math.sin(y * 1.4) * 9 : Math.sin(y * 0.7) * 4;
    for (let x = 0; x < 16; x++) {
      // Subtle horizontal Minecraft stone streak clusters
      const streak = Math.sin((x + y * (deepslate ? 2 : 1)) * 0.9) * 3;
      const n = (rand() - 0.5) * (deepslate ? 18 : 16) + strata + streak;
      ctx.fillStyle = rgbStr(r + n, g + n, b + n);
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

// Official-inspired 1.17+ recognizable Minecraft ore vein silhouettes (16x16)
const ORE_MASKS: Record<string, string[]> = {
  diamond: [
    '................',
    '..HH............',
    '..MM..H.........',
    '...D.HHM........',
    '......MD..HH....',
    '..........MM....',
    '..H..HH...DD....',
    '.HM..MD.........',
    '.DD......HHM....',
    '....H....MMD....',
    '...HHM...D......',
    '...MD..H........',
    '......HMM..HH...',
    '.......DD..MD...',
    '................',
    '................',
  ],
  emerald: [
    '................',
    '...H............',
    '..HMH...........',
    '..MDM....H......',
    '...D....HMH.....',
    '........MD......',
    '....H...D...H...',
    '...HMH.....HMH..',
    '...MD......MD...',
    '....D..H...D....',
    '......HMH.......',
    '..H...MDM.......',
    '.HMH...D........',
    '..D.............',
    '................',
    '................',
  ],
  gold: [
    '................',
    '..HHH...........',
    '..MMM..HH.......',
    '...DD..MM..HH...',
    '.......D...MM...',
    '..HH........D...',
    '.HMM...HHH......',
    '.MDD...MMM......',
    '........DD..H...',
    '...HH......HMM..',
    '..HMM......MDD..',
    '..MDD...HH......',
    '.......HMM......',
    '........DD......',
    '................',
    '................',
  ],
  iron: [
    '................',
    '.HHHH...........',
    '..MMD...HH......',
    '.......HMMH..H..',
    '...HH..MDD..HM..',
    '..HMM.......MD..',
    '..MD....HHH.....',
    '........MMD.....',
    '..H..HH.........',
    '.HMM.MD...HHH...',
    '.MDD......MMD...',
    '....HHH.........',
    '....MMD...HH....',
    '..........MD....',
    '................',
    '................',
  ],
  redstone: [
    '................',
    '..H......H......',
    '..M..H..MM......',
    '.MD.HM...D..H...',
    '....MD.....HM...',
    '..HH....H..MD...',
    '.HMM...HM.......',
    '..D....MD...H...',
    '.....H.....HM...',
    '.H..HM..H..MD...',
    'HM..MD.HM.......',
    'MD.....MD..HH...',
    '...HH......MD...',
    '...MD...........',
    '................',
    '................',
  ],
  lapis: [
    '................',
    '..HHH..H........',
    '.HMDD.HM........',
    '..DD..MD...HH...',
    '..........HMD...',
    '...H..HH..MDD...',
    '..HM..MD........',
    '..MD...H..HHH...',
    '......HM..MDD...',
    '..HHH.MD........',
    '.HMDD......HH...',
    '..DD..HH..HMD...',
    '......MD...D....',
    '................',
    '................',
    '................',
  ],
  coal: [
    '................',
    '.HHH...HH.......',
    '.MMD..HMM.......',
    '......MDD..HH...',
    '..HH.......MD...',
    '.HMM...HHH......',
    '.MDD..HMMD......',
    '.......DD..HH...',
    '...HH......MD...',
    '..HMM..HH.......',
    '..MDD..MD..HH...',
    '...........MD...',
    '..HH...HH.......',
    '..MD...MD.......',
    '................',
    '................',
  ],
  copper: [
    '................',
    '..HHH...H.......',
    '..MDD..SSS..H...',
    '......HMD..HM...',
    '.HH...MD...MD...',
    '.SM...HH........',
    '.MD..HMM..SSS...',
    '......D...HMD...',
    '..SSS..HH.......',
    '..HMD..MD..HH...',
    '...........SM...',
    '.HH...HH...MD...',
    '.MD..HMM........',
    '......DD........',
    '................',
    '................',
  ],
  quartz: [
    '................',
    '..HHH..HH.......',
    '.HMDD..MD...H...',
    '...........HM...',
    '..H...HHH..MD...',
    '.HMM..MDD.......',
    '..D........HH...',
    '.....HH...HMD...',
    '.HH.HMM....D....',
    '.MD..DD...HH....',
    '.........HMM....',
    '..HHH..H..D.....',
    '..MMD.HM........',
    '......MD........',
    '................',
    '................',
  ],
};

function drawOreMask(
  ctx: CanvasRenderingContext2D,
  maskKey: keyof typeof ORE_MASKS,
  lightHex: string,
  midHex: string,
  darkHex: string,
  speckHex?: string,
) {
  const mask = ORE_MASKS[maskKey];
  drawBitmap(ctx, mask, {
    H: lightHex,
    M: midHex,
    D: darkHex,
    S: speckHex ?? '#45A888',
  });
}

function drawBrickGrid(ctx: CanvasRenderingContext2D, brickHex: string, mortarHex: string, rand: () => number) {
  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, 16, 16);
  const [r, g, b] = hexToRgb(brickHex);
  const rowH = 4;
  for (let row = 0; row < 4; row++) {
    const offset = row % 2 === 0 ? 0 : 4;
    for (let by = row * rowH; by < row * rowH + 3; by++) {
      for (let x = 0; x < 16; x++) {
        const brickX = (x + offset) % 8;
        if (brickX === 7) continue;
        const shade = (rand() - 0.5) * 16 + (by === row * rowH ? 8 : by === row * rowH + 2 ? -6 : 0);
        px(ctx, x, by, rgbStr(r + shade, g + shade, b + shade));
      }
    }
  }
}

function drawPlanks(ctx: CanvasRenderingContext2D, plankHex: string, seamHex: string, rand: () => number) {
  const [r, g, b] = hexToRgb(plankHex);
  for (let row = 0; row < 4; row++) {
    const y0 = row * 4;
    const joint = [6, 11, 3, 13][row];
    for (let y = y0; y < y0 + 3; y++) {
      for (let x = 0; x < 16; x++) {
        if (x === joint) {
          px(ctx, x, y, seamHex);
        } else {
          const grain = (rand() - 0.5) * 14 + (y === y0 ? 7 : y === y0 + 2 ? -5 : 0);
          px(ctx, x, y, rgbStr(r + grain, g + grain, b + grain));
        }
      }
    }
    px(ctx, 0, y0 + 3, seamHex, 16, 1);
  }
}

function drawGlassPattern(ctx: CanvasRenderingContext2D, tintHex: string, isStained = false) {
  ctx.fillStyle = isStained ? shiftHex(tintHex, -10) : '#A6D7E3';
  ctx.fillRect(0, 0, 16, 16);
  // Translucent center
  px(ctx, 1, 1, isStained ? tintHex : '#D4F1F8', 14, 14);
  // Inner crisp Minecraft frame
  px(ctx, 0, 0, shiftHex(tintHex, -35), 16, 1);
  px(ctx, 0, 15, shiftHex(tintHex, -35), 16, 1);
  px(ctx, 0, 0, shiftHex(tintHex, -35), 1, 16);
  px(ctx, 15, 0, shiftHex(tintHex, -35), 1, 16);
  // Iconic diagonal pixel glints
  px(ctx, 2, 2, '#FFFFFF', 2, 1);
  px(ctx, 2, 3, '#FFFFFF', 1, 1);
  px(ctx, 3, 4, '#FFFFFF', 1, 1);
  px(ctx, 12, 11, '#FFFFFF', 1, 2);
  px(ctx, 11, 13, '#FFFFFF', 2, 1);
}

function drawWoolPattern(ctx: CanvasRenderingContext2D, baseHex: string, rand: () => number) {
  const [r, g, b] = hexToRgb(baseHex);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const weave = ((x + y) % 2 === 0 ? 5 : -5) + (rand() - 0.5) * 14;
      px(ctx, x, y, rgbStr(r + weave, g + weave, b + weave));
    }
  }
}

function createCanvas(size = 16): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

export function renderBlockCanvas(block: BlockDefinition): HTMLCanvasElement {
  const [canvas, ctx] = createCanvas(16);
  const rand = mulberry32(hashString(block.id));
  const raw = block.id.replace(/^minecraft:/, '');
  const secondary = block.secondaryHex ?? shiftHex(block.baseHex, -32);

  // 1. Exact signature Minecraft textures by block ID first
  if (raw === 'diamond_ore' || raw === 'deepslate_diamond_ore') {
    fillStonePattern(ctx, block.baseHex, rand, raw.startsWith('deepslate_'));
    drawOreMask(ctx, 'diamond', '#A5F3FC', '#38E0DA', '#149BB5');
    return canvas;
  }
  if (raw === 'emerald_ore' || raw === 'deepslate_emerald_ore') {
    fillStonePattern(ctx, block.baseHex, rand, raw.startsWith('deepslate_'));
    drawOreMask(ctx, 'emerald', '#A7F3D0', '#10D97B', '#047857');
    return canvas;
  }
  if (raw === 'gold_ore' || raw === 'deepslate_gold_ore') {
    fillStonePattern(ctx, block.baseHex, rand, raw.startsWith('deepslate_'));
    drawOreMask(ctx, 'gold', '#FEF08A', '#FACC15', '#B47908');
    return canvas;
  }
  if (raw === 'nether_gold_ore') {
    fillNoisyBase(ctx, '#6E2B2A', rand, 24, false);
    drawOreMask(ctx, 'gold', '#FEF08A', '#FACC15', '#B47908');
    return canvas;
  }
  if (raw === 'iron_ore' || raw === 'deepslate_iron_ore') {
    fillStonePattern(ctx, block.baseHex, rand, raw.startsWith('deepslate_'));
    drawOreMask(ctx, 'iron', '#F5D8C0', '#D9AE8C', '#9E7354');
    return canvas;
  }
  if (raw === 'redstone_ore' || raw === 'deepslate_redstone_ore') {
    fillStonePattern(ctx, block.baseHex, rand, raw.startsWith('deepslate_'));
    drawOreMask(ctx, 'redstone', '#FCA5A5', '#EF4444', '#991B1B');
    return canvas;
  }
  if (raw === 'lapis_ore' || raw === 'deepslate_lapis_ore') {
    fillStonePattern(ctx, block.baseHex, rand, raw.startsWith('deepslate_'));
    drawOreMask(ctx, 'lapis', '#93C5FD', '#2563EB', '#1E3A8A');
    return canvas;
  }
  if (raw === 'coal_ore' || raw === 'deepslate_coal_ore') {
    fillStonePattern(ctx, block.baseHex, rand, raw.startsWith('deepslate_'));
    drawOreMask(ctx, 'coal', '#4B5563', '#26292E', '#0F1114');
    return canvas;
  }
  if (raw === 'copper_ore' || raw === 'deepslate_copper_ore') {
    fillStonePattern(ctx, block.baseHex, rand, raw.startsWith('deepslate_'));
    drawOreMask(ctx, 'copper', '#FDBA74', '#E07A42', '#9A4420', '#4EA885');
    return canvas;
  }
  if (raw === 'nether_quartz_ore') {
    fillNoisyBase(ctx, '#6E2B2A', rand, 24, false);
    drawOreMask(ctx, 'quartz', '#FFFFFF', '#EAE3DB', '#B8ADA4');
    return canvas;
  }
  if (raw === 'ancient_debris') {
    drawBitmap(
      ctx,
      [
        'DDDDDDDDDDDDDDDD',
        'DMLLLLMMMMLLMMMD',
        'DLMMMMMMMMMMMLMD',
        'DMMLDDDDDDDDLMMD',
        'DMMDMMMMMMMMDMMD',
        'DMMDMMLLLLMMDMMD',
        'DMMDMLMMMMDMDMMD',
        'DMMDMLMDDMDMDMMD',
        'DMMDMLMDMMDMDMMD',
        'DMMDMLMMMMDMDMMD',
        'DMMDMMDDDDDMDMMD',
        'DMMDMMMMMMMMDMMD',
        'DMMLDDDDDDDDLMMD',
        'DLMMMMMMMMMMMLMD',
        'DMLLMMMMMMLLMMMD',
        'DDDDDDDDDDDDDDDD',
      ],
      {
        D: '#3A231C',
        M: '#6B493C',
        L: '#996D59',
      },
    );
    return canvas;
  }
  if (raw === 'tnt') {
    px(ctx, 0, 0, '#C82F23', 16, 16);
    for (let x = 0; x < 16; x += 2) {
      px(ctx, x, 0, '#9E2017', 1, 16);
    }
    px(ctx, 0, 5, '#EAE6DF', 16, 6);
    drawBitmap(
      ctx,
      [
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '.BBB.B..B.BBB...',
        '..B..BB.B..B....',
        '..B..B.BB..B....',
        '..B..B..B..B....',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
      ],
      { B: '#1A1A1A' },
    );
    return canvas;
  }
  if (raw === 'crafting_table') {
    drawPlanks(ctx, '#A67845', '#5C3E1F', rand);
    // Dark wood top trim + grid + tools hint
    px(ctx, 0, 0, '#593A1A', 16, 2);
    px(ctx, 3, 5, '#6B4E2B', 2, 7);
    px(ctx, 2, 4, '#CBD5E1', 4, 2);
    px(ctx, 10, 5, '#737882', 2, 7);
    px(ctx, 9, 4, '#9CA3AF', 4, 2);
    px(ctx, 0, 14, '#593A1A', 16, 2);
    return canvas;
  }
  if (raw === 'bookshelf' || raw === 'chiseled_bookshelf') {
    drawPlanks(ctx, '#9B7545', '#5A3F20', rand);
    const books = ['#B91C1C', '#1D4ED8', '#15803D', '#D97706', '#7E22CE', '#CBD5E1'];
    for (const shelfY of [2, 9]) {
      px(ctx, 0, shelfY, '#2A1D12', 16, 5);
      for (let x = 1; x < 15; x += 2) {
        const col = books[Math.floor(rand() * books.length)];
        px(ctx, x, shelfY, col, 2, 5);
        px(ctx, x, shelfY, shiftHex(col, 24), 2, 1);
      }
    }
    return canvas;
  }
  if (raw === 'furnace' || raw === 'blast_furnace' || raw === 'smoker') {
    fillStonePattern(ctx, block.baseHex, rand, raw === 'blast_furnace');
    px(ctx, 0, 0, shiftHex(block.baseHex, -25), 16, 1);
    px(ctx, 0, 15, shiftHex(block.baseHex, -25), 16, 1);
    px(ctx, 0, 0, shiftHex(block.baseHex, -25), 1, 16);
    px(ctx, 15, 0, shiftHex(block.baseHex, -25), 1, 16);
    // Upper slot + lower firebox
    px(ctx, 3, 3, '#222428', 10, 3);
    px(ctx, 3, 9, '#1A1C20', 10, 5);
    px(ctx, 4, 11, '#F97316', 8, 2);
    px(ctx, 6, 10, '#FACC15', 4, 2);
    return canvas;
  }
  if (raw === 'observer' || raw === 'dispenser' || raw === 'dropper') {
    fillStonePattern(ctx, block.baseHex, rand, false);
    px(ctx, 2, 2, '#1A1C20', 12, 12);
    px(ctx, 4, 4, '#2E323A', 8, 8);
    if (raw === 'observer') {
      px(ctx, 5, 6, '#111316', 6, 4);
      px(ctx, 6, 7, '#EF4444', 4, 2);
    } else {
      px(ctx, 6, 6, '#0E0F12', 4, 4);
    }
    return canvas;
  }
  if (raw === 'carved_pumpkin' || raw === 'jack_o_lantern') {
    fillNoisyBase(ctx, '#C8731C', rand, 18, false);
    for (let x = 3; x < 16; x += 4) px(ctx, x, 0, '#9E5410', 1, 16);
    const face = raw === 'jack_o_lantern' ? '#FEF08A' : '#301908';
    px(ctx, 3, 4, face, 3, 3);
    px(ctx, 10, 4, face, 3, 3);
    px(ctx, 7, 7, face, 2, 2);
    px(ctx, 3, 10, face, 10, 3);
    px(ctx, 5, 10, '#C8731C', 2, 1);
    px(ctx, 9, 10, '#C8731C', 2, 1);
    return canvas;
  }
  if (raw === 'grass_block') {
    fillNoisyBase(ctx, '#7A5437', rand, 24, false);
    for (let x = 0; x < 16; x++) {
      const drop = 3 + Math.floor(rand() * 3);
      for (let y = 0; y < drop; y++) {
        const [r, g, b] = hexToRgb('#5E9C3F');
        const n = (rand() - 0.5) * 24;
        px(ctx, x, y, rgbStr(r + n, g + n, b + n));
      }
    }
    return canvas;
  }
  if (raw === 'beacon') {
    drawGlassPattern(ctx, '#7EECE6', true);
    px(ctx, 4, 4, '#2DD4BF', 8, 8);
    px(ctx, 5, 5, '#E0FFFF', 6, 6);
    px(ctx, 6, 6, '#FFFFFF', 4, 4);
    px(ctx, 2, 13, '#1C142B', 12, 2);
    return canvas;
  }
  if (raw === 'enchanting_table') {
    fillNoisyBase(ctx, '#1A1228', rand, 14, false);
    px(ctx, 0, 0, '#C82F23', 16, 4);
    px(ctx, 0, 3, '#FACC15', 16, 1);
    px(ctx, 2, 6, '#22D3EE', 3, 3);
    px(ctx, 11, 6, '#22D3EE', 3, 3);
    return canvas;
  }
  if (raw === 'ender_chest') {
    fillNoisyBase(ctx, '#1B2D2D', rand, 14, false);
    px(ctx, 0, 0, '#0D1717', 16, 2);
    px(ctx, 0, 14, '#0D1717', 16, 2);
    px(ctx, 0, 0, '#0D1717', 2, 16);
    px(ctx, 14, 0, '#0D1717', 2, 16);
    px(ctx, 0, 6, '#0D1717', 16, 1);
    px(ctx, 7, 5, '#2DD4BF', 2, 4);
    px(ctx, 7, 6, '#A7F3D0', 2, 1);
    return canvas;
  }

  // 2. Family-based authentic textures
  if (raw.endsWith('_bricks') || raw === 'bricks' || raw === 'deepslate_tiles') {
    drawBrickGrid(ctx, block.baseHex, shiftHex(block.baseHex, -34), rand);
    return canvas;
  }
  if (raw.endsWith('_planks')) {
    drawPlanks(ctx, block.baseHex, shiftHex(block.baseHex, -42), rand);
    return canvas;
  }
  if (raw.endsWith('_log') || raw.endsWith('_stem')) {
    fillNoisyBase(ctx, block.baseHex, rand, 18, false);
    for (let x = 0; x < 16; x += 2) {
      px(ctx, x, 0, shiftHex(block.baseHex, (rand() - 0.5) * 28), 1, 16);
    }
    return canvas;
  }
  if (raw === 'glass' || raw.endsWith('_stained_glass')) {
    drawGlassPattern(ctx, block.baseHex, raw !== 'glass');
    return canvas;
  }
  if (raw.endsWith('_wool')) {
    drawWoolPattern(ctx, block.baseHex, rand);
    return canvas;
  }
  if (raw.endsWith('_shulker_box') || raw === 'shulker_box') {
    fillNoisyBase(ctx, block.baseHex, rand, 12, false);
    px(ctx, 0, 0, shiftHex(block.baseHex, -28), 16, 2);
    px(ctx, 0, 14, shiftHex(block.baseHex, -28), 16, 2);
    px(ctx, 0, 0, shiftHex(block.baseHex, -28), 2, 16);
    px(ctx, 14, 0, shiftHex(block.baseHex, -28), 2, 16);
    px(ctx, 0, 7, shiftHex(block.baseHex, -36), 16, 2);
    return canvas;
  }
  if (raw === 'diamond_block' || raw === 'emerald_block' || raw === 'gold_block' || raw === 'iron_block' || raw === 'netherite_block' || raw === 'lapis_block' || raw === 'redstone_block' || raw === 'copper_block') {
    fillNoisyBase(ctx, block.baseHex, rand, 10, false);
    px(ctx, 0, 0, shiftHex(block.baseHex, 32), 16, 1);
    px(ctx, 0, 0, shiftHex(block.baseHex, 32), 1, 16);
    px(ctx, 0, 15, shiftHex(block.baseHex, -38), 16, 1);
    px(ctx, 15, 0, shiftHex(block.baseHex, -38), 1, 16);
    px(ctx, 2, 2, shiftHex(block.baseHex, 18), 12, 1);
    px(ctx, 2, 2, shiftHex(block.baseHex, 18), 1, 12);
    return canvas;
  }

  // 3. Fallback by textureKind
  switch (block.textureKind) {
    case 'ore_stone':
      fillStonePattern(ctx, block.baseHex, rand, false);
      drawOreMask(ctx, 'iron', block.accentHex, block.baseHex, secondary);
      break;
    case 'ore_deepslate':
      fillStonePattern(ctx, block.baseHex, rand, true);
      drawOreMask(ctx, 'diamond', block.accentHex, block.accentHex, secondary);
      break;
    case 'ore_nether':
      fillNoisyBase(ctx, block.baseHex, rand, 28, false);
      drawOreMask(ctx, 'quartz', block.accentHex, block.accentHex, secondary);
      break;
    case 'obsidian':
    case 'crying_obsidian':
      fillNoisyBase(ctx, block.baseHex, rand, 18, false);
      drawOreMask(ctx, 'lapis', block.accentHex, secondary, block.baseHex);
      if (block.textureKind === 'crying_obsidian') {
        px(ctx, 4, 3, '#E9D5FF', 1, 2);
        px(ctx, 11, 8, '#D8B4FE', 1, 3);
        px(ctx, 7, 11, '#E9D5FF', 1, 2);
      }
      break;
    case 'amethyst':
      fillNoisyBase(ctx, block.baseHex, rand, 22, false);
      px(ctx, 3, 3, block.accentHex, 2, 3);
      px(ctx, 4, 4, '#F3E8FF', 1, 2);
      px(ctx, 10, 9, block.accentHex, 3, 2);
      px(ctx, 11, 10, '#F3E8FF', 2, 1);
      px(ctx, 9, 2, '#E9D5FF', 2, 2);
      break;
    case 'spawner':
    case 'trial_spawner':
      ctx.fillStyle = block.baseHex;
      ctx.fillRect(0, 0, 16, 16);
      px(ctx, 5, 5, block.accentHex, 6, 6);
      px(ctx, 7, 7, '#FEF08A', 2, 2);
      ctx.fillStyle = secondary;
      for (let i = 0; i < 16; i += 4) {
        ctx.fillRect(i, 0, 1, 16);
        ctx.fillRect(0, i, 16, 1);
      }
      px(ctx, 0, 0, block.baseHex, 16, 2);
      px(ctx, 0, 14, block.baseHex, 16, 2);
      px(ctx, 0, 0, block.baseHex, 2, 16);
      px(ctx, 14, 0, block.baseHex, 2, 16);
      break;
    case 'chest':
      fillNoisyBase(ctx, block.baseHex, rand, 12, true);
      px(ctx, 0, 0, secondary, 16, 2);
      px(ctx, 0, 14, secondary, 16, 2);
      px(ctx, 0, 0, secondary, 2, 16);
      px(ctx, 14, 0, secondary, 2, 16);
      px(ctx, 0, 6, secondary, 16, 1);
      px(ctx, 7, 5, '#E5E7EB', 2, 4);
      px(ctx, 7, 8, '#9CA3AF', 2, 1);
      break;
    case 'barrel':
      drawPlanks(ctx, block.baseHex, secondary, rand);
      px(ctx, 0, 3, '#4B5563', 16, 1);
      px(ctx, 0, 12, '#4B5563', 16, 1);
      break;
    case 'raw_metal':
      fillNoisyBase(ctx, block.baseHex, rand, 24, false);
      drawOreMask(ctx, 'copper', block.accentHex, block.accentHex, secondary);
      break;
    case 'gilded_blackstone':
      fillStonePattern(ctx, block.baseHex, rand, true);
      drawOreMask(ctx, 'gold', '#FEF08A', '#FACC15', '#92400E');
      break;
    case 'bedrock':
      fillNoisyBase(ctx, block.baseHex, rand, 52, false);
      drawOreMask(ctx, 'coal', '#636369', '#1E1E21', '#0C0C0E');
      break;
    default:
      fillStonePattern(ctx, block.baseHex, rand, block.textureKind === 'tuff');
      break;
  }

  return canvas;
}

/**
 * Renders an authentic Minecraft inventory-style 3D isometric mini-block icon
 * using the block's true procedural 16x16 face textures!
 */
export function renderIsometricBlockDataUrl(block: BlockDefinition): string {
  const faceCanvas = renderBlockCanvas(block);
  const raw = block.id.replace(/^minecraft:/, '');

  // Optional distinct top face for grass_block
  const topCanvas =
    raw === 'grass_block'
      ? renderTerrainCanvas('grass_top')
      : faceCanvas;

  const size = 36;
  const [out, ctx] = createCanvas(size);
  ctx.imageSmoothingEnabled = false;

  const cx = 18;
  const topY = 2;
  const rx = 14;
  const ry = 7.5;
  const h = 16;

  // Draw top diamond (brightest face)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.lineTo(cx + rx, topY + ry);
  ctx.lineTo(cx, topY + ry * 2);
  ctx.lineTo(cx - rx, topY + ry);
  ctx.closePath();
  ctx.clip();
  ctx.setTransform(rx / 16, ry / 16, -rx / 16, ry / 16, cx, topY);
  ctx.drawImage(topCanvas, 0, 0);
  ctx.restore();
  // Subtle light highlight on top
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.lineTo(cx + rx, topY + ry);
  ctx.lineTo(cx, topY + ry * 2);
  ctx.lineTo(cx - rx, topY + ry);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  ctx.restore();

  // Draw left face (medium lighting)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - rx, topY + ry);
  ctx.lineTo(cx, topY + ry * 2);
  ctx.lineTo(cx, topY + ry * 2 + h);
  ctx.lineTo(cx - rx, topY + ry + h);
  ctx.closePath();
  ctx.clip();
  ctx.setTransform(rx / 16, ry / 16, 0, h / 16, cx - rx, topY + ry);
  ctx.drawImage(faceCanvas, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - rx, topY + ry);
  ctx.lineTo(cx, topY + ry * 2);
  ctx.lineTo(cx, topY + ry * 2 + h);
  ctx.lineTo(cx - rx, topY + ry + h);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fill();
  ctx.restore();

  // Draw right face (darkest shade)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, topY + ry * 2);
  ctx.lineTo(cx + rx, topY + ry);
  ctx.lineTo(cx + rx, topY + ry + h);
  ctx.lineTo(cx, topY + ry * 2 + h);
  ctx.closePath();
  ctx.clip();
  ctx.setTransform(rx / 16, -ry / 16, 0, h / 16, cx, topY + ry * 2);
  ctx.drawImage(faceCanvas, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, topY + ry * 2);
  ctx.lineTo(cx + rx, topY + ry);
  ctx.lineTo(cx + rx, topY + ry + h);
  ctx.lineTo(cx, topY + ry * 2 + h);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.fill();
  ctx.restore();

  return out.toDataURL('image/png');
}

const iconCache2D = new Map<string, string>();
const iconCache3D = new Map<string, string>();

export function getBlockIconDataUrl(block: BlockDefinition, mode: '3d' | '2d' = '3d'): string {
  const cache = mode === '3d' ? iconCache3D : iconCache2D;
  const existing = cache.get(block.id);
  if (existing) return existing;
  const url = mode === '3d' ? renderIsometricBlockDataUrl(block) : renderBlockCanvas(block).toDataURL('image/png');
  cache.set(block.id, url);
  return url;
}

/** Generate terrain/environment procedural textures for the 3D chunk viewer */
export function renderTerrainCanvas(
  kind:
    | 'grass_top'
    | 'grass_side'
    | 'dirt'
    | 'stone'
    | 'deepslate'
    | 'bedrock'
    | 'oak_log'
    | 'oak_leaves'
    | 'oak_planks'
    | 'lava'
    | 'water'
    | 'sand',
): HTMLCanvasElement {
  const [canvas, ctx] = createCanvas(16);
  const rand = mulberry32(hashString(`terrain_${kind}`));

  switch (kind) {
    case 'grass_top':
      fillNoisyBase(ctx, '#5E9C3F', rand, 28, false);
      break;
    case 'grass_side':
      fillNoisyBase(ctx, '#7A5437', rand, 24, false);
      for (let x = 0; x < 16; x++) {
        const drop = 3 + Math.floor(rand() * 3);
        for (let y = 0; y < drop; y++) {
          const [r, g, b] = hexToRgb('#5E9C3F');
          const n = (rand() - 0.5) * 26;
          px(ctx, x, y, rgbStr(r + n, g + n, b + n));
        }
      }
      break;
    case 'dirt':
      fillNoisyBase(ctx, '#7A5437', rand, 24, false);
      break;
    case 'stone':
      fillStonePattern(ctx, '#7E8287', rand, false);
      break;
    case 'deepslate':
      fillStonePattern(ctx, '#4B4E54', rand, true);
      break;
    case 'bedrock':
      fillNoisyBase(ctx, '#3A3A3D', rand, 52, false);
      drawOreMask(ctx, 'coal', '#636369', '#1E1E21', '#0C0C0E');
      break;
    case 'oak_log':
      fillNoisyBase(ctx, '#6D5031', rand, 18, false);
      for (let x = 0; x < 16; x += 2) {
        px(ctx, x, 0, shiftHex('#6D5031', (rand() - 0.5) * 28), 1, 16);
      }
      break;
    case 'oak_leaves':
      fillNoisyBase(ctx, '#3E7A2B', rand, 36, false);
      break;
    case 'oak_planks':
      drawPlanks(ctx, '#9B7545', '#5C4022', rand);
      break;
    case 'lava':
      fillNoisyBase(ctx, '#E85A18', rand, 42, false);
      drawOreMask(ctx, 'gold', '#FEF08A', '#F97316', '#B91C1C');
      break;
    case 'water':
      fillNoisyBase(ctx, '#2B6CB0', rand, 22, true);
      break;
    case 'sand':
      fillNoisyBase(ctx, '#D7C797', rand, 20, false);
      break;
  }
  return canvas;
}

export function canvasToNearestTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
