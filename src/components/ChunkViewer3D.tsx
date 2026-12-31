import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Eye, EyeOff, Layers, SlidersHorizontal, Users } from 'lucide-react';
import { getBlockById } from '../data/blocks';
import type { ChunkStats, HighlightStyle, ModConfig } from '../types/mod';
import {
  canvasToNearestTexture,
  renderBlockCanvas,
  renderTerrainCanvas,
} from '../utils/minecraftTextures';

interface ChunkViewer3DProps {
  config: ModConfig;
  onConfigChange: (updater: (prev: ModConfig) => ModConfig) => void;
  onOpenGui: () => void;
  onStatsChange: (stats: ChunkStats) => void;
}

interface VoxelTarget {
  x: number;
  y: number; // world Y in simulated Minecraft coordinates (-48..68)
  gridY: number; // local 0..H-1
  z: number;
  blockId: string;
  isSurfaceExposed: boolean;
}

type CameraPreset = 'iso' | 'side' | 'top';

const SIZE_X = 14;
const SIZE_Z = 14;
const HALF_X = SIZE_X / 2;
const HALF_Z = SIZE_Z / 2;
const BASE_MC_Y = -48; // gridY = 0 corresponds to MC Y = -48
const Y_STEP_MC = 6; // each voxel layer represents a neat slice from -48 up to ~72

function createSeededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function surfaceHeightAt(x: number, z: number): number {
  const wave =
    Math.sin((x + 1.5) * 0.42) * 1.15 +
    Math.cos((z - 1.0) * 0.38) * 1.05 +
    Math.sin((x + z) * 0.25) * 0.6;
  return Math.round(13 + wave); // 11..16
}

interface ChunkData {
  terrainByKind: Record<string, Array<{ x: number; y: number; z: number }>>;
  targets: VoxelTarget[];
  caveLava: Array<{ x: number; y: number; z: number }>;
  trees: Array<{ x: number; y: number; z: number; kind: 'oak_log' | 'oak_leaves' | 'oak_planks' }>;
}

function generateMinecraftChunk(): ChunkData {
  const rand = createSeededRandom(20261231);
  const terrainByKind: Record<string, Array<{ x: number; y: number; z: number }>> = {
    bedrock: [],
    deepslate: [],
    stone: [],
    dirt: [],
    grass: [],
    sand: [],
  };
  const caveLava: Array<{ x: number; y: number; z: number }> = [];
  const trees: Array<{ x: number; y: number; z: number; kind: 'oak_log' | 'oak_leaves' | 'oak_planks' }> = [];
  const occupied = new Set<string>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

  const heightMap: number[][] = [];
  for (let x = 0; x < SIZE_X; x++) {
    heightMap[x] = [];
    for (let z = 0; z < SIZE_Z; z++) {
      heightMap[x][z] = surfaceHeightAt(x, z);
    }
  }

  // Cave pocket inside chunk center-front so user can see an authentic underground cavern
  const isCave = (x: number, y: number, z: number): boolean => {
    const dx = x - 6.5;
    const dy = y - 6.2;
    const dz = z - 8.2;
    const distSq = dx * dx * 0.8 + dy * dy * 1.9 + dz * dz * 0.9;
    return distSq < 8.5 && y >= 4 && y <= 8 && x >= 3 && x <= 11 && z >= 5 && z <= 12;
  };

  // Place deliberate underground target ores & structures (covered by stone/dirt!)
  const targets: VoxelTarget[] = [];
  const placedTargetKeys = new Set<string>();

  const placeTarget = (x: number, gridY: number, z: number, blockId: string, isSurfaceExposed: boolean) => {
    const k = key(x, gridY, z);
    if (placedTargetKeys.has(k)) return;
    if (x < 0 || x >= SIZE_X || z < 0 || z >= SIZE_Z) return;
    placedTargetKeys.add(k);
    occupied.add(k);
    targets.push({
      x,
      gridY,
      y: BASE_MC_Y + gridY * Y_STEP_MC,
      z,
      blockId,
      isSurfaceExposed,
    });
  };

  // Hand-curated underground veins for instant clear visual read
  // Deepslate diamond vein
  placeTarget(3, 2, 3, 'minecraft:deepslate_diamond_ore', false);
  placeTarget(4, 2, 3, 'minecraft:deepslate_diamond_ore', false);
  placeTarget(4, 3, 4, 'minecraft:deepslate_diamond_ore', false);
  placeTarget(9, 2, 9, 'minecraft:deepslate_diamond_ore', false);
  placeTarget(10, 2, 9, 'minecraft:deepslate_diamond_ore', false);
  placeTarget(9, 1, 8, 'minecraft:deepslate_diamond_ore', false);

  // Regular diamond vein (stone layer)
  placeTarget(11, 5, 4, 'minecraft:diamond_ore', false);
  placeTarget(10, 5, 4, 'minecraft:diamond_ore', false);
  placeTarget(2, 6, 10, 'minecraft:diamond_ore', false);

  // Emerald ores (under the hill)
  placeTarget(6, 7, 3, 'minecraft:emerald_ore', false);
  placeTarget(7, 8, 2, 'minecraft:emerald_ore', false);
  placeTarget(11, 3, 10, 'minecraft:deepslate_emerald_ore', false);

  // Gold & deepslate gold
  placeTarget(5, 5, 6, 'minecraft:gold_ore', false);
  placeTarget(6, 5, 6, 'minecraft:gold_ore', false);
  placeTarget(2, 3, 7, 'minecraft:deepslate_gold_ore', false);
  placeTarget(3, 3, 7, 'minecraft:deepslate_gold_ore', false);
  placeTarget(8, 2, 2, 'minecraft:deepslate_gold_ore', false);

  // Ancient debris (rare orange deep pockets)
  placeTarget(1, 1, 2, 'minecraft:ancient_debris', false);
  placeTarget(12, 1, 11, 'minecraft:ancient_debris', false);
  placeTarget(6, 1, 11, 'minecraft:ancient_debris', false);

  // Dungeon / Cave features: spawner, chest, amethyst geode corner
  placeTarget(6, 5, 9, 'minecraft:spawner', false);
  placeTarget(7, 5, 9, 'minecraft:chest', false);
  placeTarget(10, 7, 7, 'minecraft:chest', false);
  placeTarget(12, 4, 6, 'minecraft:budding_amethyst', false);
  placeTarget(12, 5, 6, 'minecraft:budding_amethyst', false);
  placeTarget(11, 4, 6, 'minecraft:budding_amethyst', false);

  // Iron, Copper, Redstone, Lapis, Coal, Obsidian, Tuff
  placeTarget(3, 8, 6, 'minecraft:iron_ore', false);
  placeTarget(4, 8, 6, 'minecraft:iron_ore', false);
  placeTarget(8, 9, 10, 'minecraft:iron_ore', false);
  placeTarget(9, 9, 10, 'minecraft:iron_ore', false);
  placeTarget(5, 9, 11, 'minecraft:copper_ore', false);
  placeTarget(4, 10, 11, 'minecraft:copper_ore', false);
  placeTarget(10, 10, 5, 'minecraft:coal_ore', false);
  placeTarget(9, 10, 5, 'minecraft:coal_ore', false);
  placeTarget(2, 2, 11, 'minecraft:deepslate_redstone_ore', false);
  placeTarget(3, 2, 11, 'minecraft:deepslate_redstone_ore', false);
  placeTarget(7, 3, 5, 'minecraft:deepslate_lapis_ore', false);
  placeTarget(8, 3, 5, 'minecraft:deepslate_lapis_ore', false);
  placeTarget(5, 4, 2, 'minecraft:redstone_ore', false);
  placeTarget(1, 5, 5, 'minecraft:obsidian', false);
  placeTarget(1, 4, 5, 'minecraft:obsidian', false);
  placeTarget(12, 3, 3, 'minecraft:tuff', false);

  // DELIBERATELY EXPOSED ON SURFACE (to prove "tylko bloki pod ziemią"!)
  placeTarget(2, heightMap[2][2] + 1, 2, 'minecraft:diamond_ore', true);
  placeTarget(11, heightMap[11][11] + 1, 11, 'minecraft:gold_ore', true);
  placeTarget(8, heightMap[8][12] + 1, 12, 'minecraft:emerald_ore', true);
  placeTarget(3, heightMap[3][11] + 1, 11, 'minecraft:chest', true);
  placeTarget(12, heightMap[12][3] + 1, 3, 'minecraft:iron_ore', true);

  // Scatter a couple extra stone-layer ores
  const extraOres = [
    'minecraft:iron_ore',
    'minecraft:coal_ore',
    'minecraft:copper_ore',
    'minecraft:lapis_ore',
    'minecraft:redstone_ore',
  ];
  for (let i = 0; i < 8; i++) {
    const rx = 1 + Math.floor(rand() * (SIZE_X - 2));
    const rz = 1 + Math.floor(rand() * (SIZE_Z - 2));
    const ry = 5 + Math.floor(rand() * 5);
    if (!isCave(rx, ry, rz) && ry < heightMap[rx][rz] - 2) {
      placeTarget(rx, ry, rz, extraOres[Math.floor(rand() * extraOres.length)], false);
    }
  }

  // Fill terrain layers
  for (let x = 0; x < SIZE_X; x++) {
    for (let z = 0; z < SIZE_Z; z++) {
      const h = heightMap[x][z];
      for (let y = 0; y <= h; y++) {
        if (occupied.has(key(x, y, z))) continue;

        if (y === 0) {
          terrainByKind.bedrock.push({ x, y, z });
          continue;
        }
        if (isCave(x, y, z)) {
          if (y === 4 && x >= 4 && x <= 8 && z >= 6 && z <= 9) {
            caveLava.push({ x, y, z });
          }
          continue;
        }
        if (y === h) {
          if (x >= 10 && z >= 10) {
            terrainByKind.sand.push({ x, y, z });
          } else {
            terrainByKind.grass.push({ x, y, z });
          }
        } else if (y >= h - 2) {
          terrainByKind.dirt.push({ x, y, z });
        } else if (y <= 3) {
          terrainByKind.deepslate.push({ x, y, z });
        } else {
          terrainByKind.stone.push({ x, y, z });
        }
      }
    }
  }

  // Add subtle wooden mineshaft support beam inside cave
  trees.push({ x: 5, y: 5, z: 7, kind: 'oak_planks' });
  trees.push({ x: 5, y: 6, z: 7, kind: 'oak_planks' });
  trees.push({ x: 6, y: 7, z: 7, kind: 'oak_planks' });
  trees.push({ x: 7, y: 7, z: 7, kind: 'oak_planks' });
  trees.push({ x: 8, y: 6, z: 7, kind: 'oak_planks' });
  trees.push({ x: 8, y: 5, z: 7, kind: 'oak_planks' });

  // Add two composite Minecraft oak trees on the grassy surface
  const addOakTree = (tx: number, tz: number, trunkHeight: number) => {
    const base = heightMap[tx][tz] + 1;
    for (let i = 0; i < trunkHeight; i++) {
      trees.push({ x: tx, y: base + i, z: tz, kind: 'oak_log' });
    }
    const top = base + trunkHeight;
    for (let lx = -2; lx <= 2; lx++) {
      for (let lz = -2; lz <= 2; lz++) {
        for (let ly = -1; ly <= 0; ly++) {
          if (Math.abs(lx) === 2 && Math.abs(lz) === 2 && ly === 0) continue;
          if (lx === 0 && lz === 0 && ly < 0) continue;
          trees.push({ x: tx + lx, y: top + ly, z: tz + lz, kind: 'oak_leaves' });
        }
      }
    }
    for (let lx = -1; lx <= 1; lx++) {
      for (let lz = -1; lz <= 1; lz++) {
        if (Math.abs(lx) === 1 && Math.abs(lz) === 1 && rand() < 0.4) continue;
        trees.push({ x: tx + lx, y: top + 1, z: tz + lz, kind: 'oak_leaves' });
      }
    }
  };

  addOakTree(4, 4, 4);
  addOakTree(10, 2, 3);

  return { terrainByKind, targets, caveLava, trees };
}

function isTargetUnderground(target: VoxelTarget, config: ModConfig): boolean {
  if (config.undergroundMode === 'all') {
    return true;
  }
  const belowY = target.y <= config.maxY;
  const buried = !target.isSurfaceExposed;

  if (config.undergroundMode === 'below_y') {
    return belowY;
  }
  if (config.undergroundMode === 'both') {
    return buried && belowY;
  }
  return buried;
}

const _dummy = new THREE.Object3D();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();

export function ChunkViewer3D({ config, onConfigChange, onOpenGui, onStatsChange }: ChunkViewer3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [terrainOpacity, setTerrainOpacity] = useState(0.72);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [activePreset, setActivePreset] = useState<CameraPreset>('iso');
  const [webglError, setWebglError] = useState<string | null>(null);
  const [stats, setStats] = useState<ChunkStats>({
    highlightedCount: 0,
    skippedSurfaceCount: 0,
    totalMatchingOres: 0,
  });

  // Mutable refs for live updates without rebuilding WebGL context
  const sceneStateRef = useRef<{
    terrainMaterials: THREE.MeshStandardMaterial[];
    highlightGroup: THREE.Group;
    playerMeshes: Array<{ group: THREE.Group; height: number; width: number }>;
    requestRender: () => void;
    setCameraPreset: (preset: CameraPreset) => void;
    chunk: ChunkData;
    targetMeshes: Array<{ target: VoxelTarget; mesh: THREE.Mesh }>;
    edgesGeo: THREE.EdgesGeometry;
    boxGeo: THREE.BoxGeometry;
  } | null>(null);

  const rebuildHighlightsRef = useRef<(cfg: ModConfig) => void>(() => {});
  const onStatsChangeRef = useRef(onStatsChange);
  onStatsChangeRef.current = onStatsChange;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Software WebGL probe (GPU renderer string only, never UA)
    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('Nie udało się uruchomić podglądu WebGL 3D w tej przeglądarce.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('Utracono kontekst WebGL. Odśwież widok, aby przywrócić podgląd 3D.');
    };
    const handleContextRestored = () => setWebglError(null);
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#111316');
    scene.fog = new THREE.Fog('#111316', 36, 78);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      150,
    );
    camera.position.set(22, 18, 22);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 6.2, 0);
    controls.minDistance = 12;
    controls.maxDistance = 48;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.update();

    // Warm key + cool sky/ground fill + subtle rim light
    const hemi = new THREE.HemisphereLight('#c7dcf5', '#2a221c', 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff2dd', 1.65);
    keyLight.position.set(20, 32, 18);
    keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 5;
      keyLight.shadow.camera.far = 70;
      const d = 16;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#6ee7b7', 0.45);
    rimLight.position.set(-18, 12, -20);
    scene.add(rimLight);

    // Subtle grounding shadow disc below the chunk
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sctx = shadowCanvas.getContext('2d')!;
    const grad = sctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0,0,0,0.65)');
    grad.addColorStop(0.65, 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 128, 128);
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.65;
    scene.add(shadowPlane);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const prepTex = (tex: THREE.CanvasTexture) => {
      tex.anisotropy = maxAniso;
      return tex;
    };

    const disposables: Array<{ dispose: () => void }> = [shadowTex, envTexture];
    const blockGeo = new THREE.BoxGeometry(1, 1, 1);
    const highlightBoxGeo = new THREE.BoxGeometry(1.03, 1.03, 1.03);
    const edgesGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.04, 1.04, 1.04));
    disposables.push(blockGeo, highlightBoxGeo, edgesGeo);

    const chunk = generateMinecraftChunk();
    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    const terrainMaterials: THREE.MeshStandardMaterial[] = [];

    const makeTerrainMat = (
      kind: Parameters<typeof renderTerrainCanvas>[0],
      roughness = 0.9,
      emissiveHex?: string,
    ) => {
      const tex = prepTex(canvasToNearestTexture(renderTerrainCanvas(kind)));
      disposables.push(tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness,
        metalness: 0.04,
        transparent: true,
        opacity: terrainOpacity,
        emissive: emissiveHex ? new THREE.Color(emissiveHex) : new THREE.Color(0x000000),
        emissiveIntensity: emissiveHex ? 0.8 : 0,
      });
      disposables.push(mat);
      terrainMaterials.push(mat);
      return mat;
    };

    const makeGrassMaterials = () => {
      const top = prepTex(canvasToNearestTexture(renderTerrainCanvas('grass_top')));
      const side = prepTex(canvasToNearestTexture(renderTerrainCanvas('grass_side')));
      const bottom = prepTex(canvasToNearestTexture(renderTerrainCanvas('dirt')));
      disposables.push(top, side, bottom);
      const mats = [side, side, top, bottom, side, side].map((tex) => {
        const m = new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.92,
          metalness: 0.02,
          transparent: true,
          opacity: terrainOpacity,
        });
        disposables.push(m);
        terrainMaterials.push(m);
        return m;
      });
      return mats;
    };

    const buildInstanced = (
      items: Array<{ x: number; y: number; z: number }>,
      mat: THREE.Material | THREE.Material[],
      castShadow = false,
      receiveShadow = true,
    ) => {
      if (!items.length) return;
      const im = new THREE.InstancedMesh(blockGeo, mat, items.length);
      im.castShadow = castShadow && !isSoftwareGl;
      im.receiveShadow = receiveShadow && !isSoftwareGl;
      items.forEach((p, idx) => {
        _dummy.position.set(p.x - HALF_X + 0.5, p.y, p.z - HALF_Z + 0.5);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        im.setMatrixAt(idx, _dummy.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      worldGroup.add(im);
    };

    buildInstanced(chunk.terrainByKind.bedrock, makeTerrainMat('bedrock', 0.96));
    buildInstanced(chunk.terrainByKind.deepslate, makeTerrainMat('deepslate', 0.92));
    buildInstanced(chunk.terrainByKind.stone, makeTerrainMat('stone', 0.9));
    buildInstanced(chunk.terrainByKind.dirt, makeTerrainMat('dirt', 0.95));
    buildInstanced(chunk.terrainByKind.sand, makeTerrainMat('sand', 0.95));
    buildInstanced(chunk.terrainByKind.grass, makeGrassMaterials(), true, true);

    // Glowing cave lava pool
    const lavaMat = makeTerrainMat('lava', 0.65, '#f97316');
    lavaMat.transparent = false;
    lavaMat.opacity = 1;
    // Remove lava from terrain transparency list so it always glows inside the cave
    terrainMaterials.pop();
    buildInstanced(chunk.caveLava, lavaMat, false, false);

    // Subtle warm point light inside the cave
    const caveLight = new THREE.PointLight('#fb923c', 10, 12, 1.5);
    caveLight.position.set(6.5 - HALF_X + 0.5, 5.8, 7.5 - HALF_Z + 0.5);
    scene.add(caveLight);

    // Trees and mineshaft props (kept solid so surface reads clearly)
    const oakLogTex = prepTex(canvasToNearestTexture(renderTerrainCanvas('oak_log')));
    const oakLeavesTex = prepTex(canvasToNearestTexture(renderTerrainCanvas('oak_leaves')));
    const oakPlanksTex = prepTex(canvasToNearestTexture(renderTerrainCanvas('oak_planks')));
    disposables.push(oakLogTex, oakLeavesTex, oakPlanksTex);
    const propMats = {
      oak_log: new THREE.MeshStandardMaterial({ map: oakLogTex, roughness: 0.9 }),
      oak_leaves: new THREE.MeshStandardMaterial({ map: oakLeavesTex, roughness: 0.85 }),
      oak_planks: new THREE.MeshStandardMaterial({ map: oakPlanksTex, roughness: 0.88 }),
    };
    disposables.push(propMats.oak_log, propMats.oak_leaves, propMats.oak_planks);

    (['oak_log', 'oak_leaves', 'oak_planks'] as const).forEach((k) => {
      const subset = chunk.trees.filter((t) => t.kind === k);
      buildInstanced(subset, propMats[k], k !== 'oak_planks', true);
    });

    // Build target blocks (ores / chests / spawner / amethyst / surface decoy blocks)
    const targetMatCache = new Map<string, THREE.MeshStandardMaterial>();
    const targetMeshes: Array<{ target: VoxelTarget; mesh: THREE.Mesh }> = [];
    for (const target of chunk.targets) {
      let mat = targetMatCache.get(target.blockId);
      if (!mat) {
        const def = getBlockById(target.blockId);
        const tex = def
          ? prepTex(canvasToNearestTexture(renderBlockCanvas(def)))
          : prepTex(canvasToNearestTexture(renderTerrainCanvas('stone')));
        disposables.push(tex);
        mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.68, metalness: 0.12 });
        disposables.push(mat);
        targetMatCache.set(target.blockId, mat);
      }
      const mesh = new THREE.Mesh(blockGeo, mat);
      mesh.position.set(target.x - HALF_X + 0.5, target.gridY, target.z - HALF_Z + 0.5);
      mesh.castShadow = target.isSurfaceExposed && !isSoftwareGl;
      worldGroup.add(mesh);
      targetMeshes.push({ target, mesh });
    }

    // Build 2 composite Minecraft-style blocky player characters (Steve proportions: 0.6 x 1.8 x 0.6)
    const makePlayerCharacter = (shirtHex: string, pantsHex: string, hairHex: string) => {
      const group = new THREE.Group();
      const skinMat = new THREE.MeshStandardMaterial({ color: '#c69072', roughness: 0.85 });
      const hairMat = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.9 });
      const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.8 });
      const pantsMat = new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.85 });
      const eyeMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 });
      disposables.push(skinMat, hairMat, shirtMat, pantsMat, eyeMat);

      const headGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
      const hairGeo = new THREE.BoxGeometry(0.52, 0.16, 0.52);
      const eyeGeo = new THREE.BoxGeometry(0.08, 0.08, 0.04);
      const bodyGeo = new THREE.BoxGeometry(0.5, 0.72, 0.28);
      const armGeo = new THREE.BoxGeometry(0.22, 0.68, 0.22);
      const legGeo = new THREE.BoxGeometry(0.23, 0.68, 0.24);
      disposables.push(headGeo, hairGeo, eyeGeo, bodyGeo, armGeo, legGeo);

      // Legs (bottom-center grounded at y = 0)
      const leftLeg = new THREE.Mesh(legGeo, pantsMat);
      leftLeg.position.set(-0.12, 0.34, 0);
      leftLeg.castShadow = !isSoftwareGl;
      const rightLeg = new THREE.Mesh(legGeo, pantsMat);
      rightLeg.position.set(0.12, 0.34, 0);
      rightLeg.castShadow = !isSoftwareGl;

      // Torso
      const torso = new THREE.Mesh(bodyGeo, shirtMat);
      torso.position.set(0, 1.04, 0);
      torso.castShadow = !isSoftwareGl;

      // Arms
      const leftArm = new THREE.Mesh(armGeo, shirtMat);
      leftArm.position.set(-0.36, 1.04, 0);
      leftArm.rotation.x = -0.18;
      leftArm.castShadow = !isSoftwareGl;
      const rightArm = new THREE.Mesh(armGeo, shirtMat);
      rightArm.position.set(0.36, 1.04, 0);
      rightArm.rotation.x = 0.22;
      rightArm.castShadow = !isSoftwareGl;

      // Head + hair cap + eyes
      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.set(0, 1.65, 0);
      head.castShadow = !isSoftwareGl;
      const hair = new THREE.Mesh(hairGeo, hairMat);
      hair.position.set(0, 1.85, 0);
      const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
      eyeL.position.set(-0.1, 1.66, 0.24);
      const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
      eyeR.position.set(0.1, 1.66, 0.24);

      group.add(leftLeg, rightLeg, torso, leftArm, rightArm, head, hair, eyeL, eyeR);
      return { group, height: 1.94, width: 0.92 };
    };

    const playerMeshes: Array<{ group: THREE.Group; height: number; width: number }> = [];

    // Player 1: standing on the grassy surface hilltop
    const surfacePlayer = makePlayerCharacter('#06b6d4', '#2563eb', '#3b2616');
    const spX = 8;
    const spZ = 8;
    const spGroundY = surfaceHeightAt(spX, spZ) + 0.5;
    surfacePlayer.group.position.set(spX - HALF_X + 0.5, spGroundY, spZ - HALF_Z + 0.5);
    surfacePlayer.group.rotation.y = -0.5;
    worldGroup.add(surfacePlayer.group);
    playerMeshes.push(surfacePlayer);

    // Player 2: mining inside the underground cavern near the lava & chest
    const cavePlayer = makePlayerCharacter('#84cc16', '#334155', '#1f1612');
    cavePlayer.group.position.set(6.5 - HALF_X + 0.5, 4.5, 8.2 - HALF_Z + 0.5);
    cavePlayer.group.rotation.y = 0.8;
    worldGroup.add(cavePlayer.group);
    playerMeshes.push(cavePlayer);

    // Highlight overlay group (rebuilt when config changes)
    const highlightGroup = new THREE.Group();
    highlightGroup.renderOrder = 10;
    worldGroup.add(highlightGroup);

    // Subtle chunk perimeter frame on bedrock bottom
    const frameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(SIZE_X + 0.08, 0.12, SIZE_Z + 0.08));
    disposables.push(frameGeo);
    const frameLine = new THREE.LineSegments(
      frameGeo,
      new THREE.LineBasicMaterial({ color: '#334155', transparent: true, opacity: 0.45 }),
    );
    frameLine.position.set(0, -0.52, 0);
    worldGroup.add(frameLine);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Camera transition state
    let transitionActive = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;

        if (transitionActive) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, 7, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, 7, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, 7, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLookAt.x, 7, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLookAt.y, 7, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLookAt.z, 7, dt);

          const donePos = camera.position.distanceTo(_targetCamPos) < 0.08;
          const doneLook = controls.target.distanceTo(_targetLookAt) < 0.05;
          if (donePos && doneLook) {
            transitionActive = false;
          } else {
            renderDirty = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    const setCameraPreset = (preset: CameraPreset) => {
      if (preset === 'iso') {
        _targetCamPos.set(22, 18, 22);
        _targetLookAt.set(0, 6.2, 0);
      } else if (preset === 'side') {
        _targetCamPos.set(0.2, 8.2, 26);
        _targetLookAt.set(0, 6.2, 0);
      } else {
        _targetCamPos.set(0.2, 30, 8);
        _targetLookAt.set(0, 5.5, 0);
      }
      transitionActive = true;
      requestRender();
    };

    const handleControlStart = () => {
      transitionActive = false;
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', requestRender);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const rebuildHighlights = (cfg: ModConfig) => {
      // Clear previous overlay children and dispose their temporary materials
      while (highlightGroup.children.length > 0) {
        const child = highlightGroup.children[0] as THREE.Mesh | THREE.LineSegments;
        highlightGroup.remove(child);
        if (child.material && !Array.isArray(child.material)) {
          child.material.dispose();
        }
      }

      let highlightedCount = 0;
      let skippedSurfaceCount = 0;
      let totalMatchingOres = 0;

      if (cfg.modEnabled) {
        const fillMatCache = new Map<string, THREE.MeshBasicMaterial>();
        const lineMatCache = new Map<string, THREE.LineBasicMaterial>();

        for (const item of targetMeshes) {
          const entry = cfg.blocks[item.target.blockId];
          if (!entry || !entry.enabled) continue;
          totalMatchingOres++;

          if (!isTargetUnderground(item.target, cfg)) {
            if (item.target.isSurfaceExposed) skippedSurfaceCount++;
            continue;
          }
          highlightedCount++;

          const hex = entry.color.toUpperCase();
          const showFill = cfg.highlightStyle === 'filled' || cfg.highlightStyle === 'both';
          const showLine = cfg.highlightStyle === 'outline' || cfg.highlightStyle === 'both';

          if (showFill) {
            let fMat = fillMatCache.get(hex);
            if (!fMat) {
              fMat = new THREE.MeshBasicMaterial({
                color: new THREE.Color(hex),
                transparent: true,
                opacity: cfg.fillOpacity,
                depthTest: !cfg.throughWalls,
                depthWrite: false,
                side: THREE.FrontSide,
              });
              fillMatCache.set(hex, fMat);
            }
            const box = new THREE.Mesh(highlightBoxGeo, fMat);
            box.position.copy(item.mesh.position);
            box.renderOrder = 10;
            highlightGroup.add(box);
          }

          if (showLine) {
            let lMat = lineMatCache.get(hex);
            if (!lMat) {
              lMat = new THREE.LineBasicMaterial({
                color: new THREE.Color(hex),
                transparent: true,
                opacity: 0.96,
                depthTest: !cfg.throughWalls,
                depthWrite: false,
              });
              lineMatCache.set(hex, lMat);
            }
            const line = new THREE.LineSegments(edgesGeo, lMat);
            line.position.copy(item.mesh.position);
            line.renderOrder = 11;
            highlightGroup.add(line);
          }
        }
      }

      // Highlight players independently (visible through walls when throughWalls is true)
      if (cfg.highlightPlayers) {
        const pColor = new THREE.Color(cfg.playersColor.toUpperCase());
        const showFill = cfg.highlightStyle === 'filled' || cfg.highlightStyle === 'both';
        const showLine = cfg.highlightStyle === 'outline' || cfg.highlightStyle === 'both';
        const expand = Math.max(0, Math.min(1, cfg.playerBoxExpand ?? 0.06));
        const maxPlayerDist = Math.max(8, Math.min(128, cfg.playerScanRadius ?? 64));

        for (const p of playerMeshes) {
          if (Math.hypot(p.group.position.x, p.group.position.z) > maxPlayerDist) continue;
          const pGeo = new THREE.BoxGeometry(
            p.width + expand * 2,
            p.height + expand * 2,
            p.width * 0.78 + expand * 2,
          );
          if (showFill) {
            const pfMat = new THREE.MeshBasicMaterial({
              color: pColor,
              transparent: true,
              opacity: Math.max(0.14, cfg.fillOpacity),
              depthTest: !cfg.throughWalls,
              depthWrite: false,
            });
            const pBox = new THREE.Mesh(pGeo, pfMat);
            pBox.position.set(p.group.position.x, p.group.position.y + p.height / 2, p.group.position.z);
            pBox.renderOrder = 12;
            highlightGroup.add(pBox);
          }
          if (showLine) {
            const peGeo = new THREE.EdgesGeometry(pGeo);
            const plMat = new THREE.LineBasicMaterial({
              color: pColor,
              transparent: true,
              opacity: 1,
              depthTest: !cfg.throughWalls,
              depthWrite: false,
            });
            const pLine = new THREE.LineSegments(peGeo, plMat);
            pLine.position.set(p.group.position.x, p.group.position.y + p.height / 2, p.group.position.z);
            pLine.renderOrder = 13;
            highlightGroup.add(pLine);
          }
          pGeo.dispose();
        }
      }

      const nextStats = { highlightedCount, skippedSurfaceCount, totalMatchingOres };
      setStats(nextStats);
      onStatsChangeRef.current(nextStats);
      requestRender();
    };

    rebuildHighlightsRef.current = rebuildHighlights;
    sceneStateRef.current = {
      terrainMaterials,
      highlightGroup,
      playerMeshes,
      requestRender,
      setCameraPreset,
      chunk,
      targetMeshes,
      edgesGeo,
      boxGeo: highlightBoxGeo,
    };

    rebuildHighlights(config);
    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      while (highlightGroup.children.length > 0) {
        const child = highlightGroup.children[0] as THREE.Mesh | THREE.LineSegments;
        highlightGroup.remove(child);
        if (child.material && !Array.isArray(child.material)) child.material.dispose();
        if (child.geometry && child.geometry !== highlightBoxGeo && child.geometry !== edgesGeo) {
          child.geometry.dispose();
        }
      }
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneStateRef.current = null;
    };
    // Intentionally initialize WebGL once on mount; live updates use refs below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-apply highlights whenever mod config changes
  useEffect(() => {
    rebuildHighlightsRef.current(config);
  }, [config]);

  // Apply terrain opacity slider smoothly
  useEffect(() => {
    const state = sceneStateRef.current;
    if (!state) return;
    for (const mat of state.terrainMaterials) {
      mat.opacity = terrainOpacity;
      mat.depthWrite = terrainOpacity > 0.85;
      mat.needsUpdate = true;
    }
    state.requestRender();
  }, [terrainOpacity]);

  const handlePresetClick = (preset: CameraPreset) => {
    setActivePreset(preset);
    sceneStateRef.current?.setCameraPreset(preset);
  };

  const setStyle = (style: HighlightStyle) => {
    onConfigChange((prev) => ({ ...prev, highlightStyle: style }));
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#111316]">
      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="h-full w-full" />

      {webglError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#111316] p-6 text-center">
          <div className="max-w-md rounded-xl border border-white/10 bg-[#181b20] p-6">
            <h2 className="font-display text-lg font-semibold text-white">Podgląd 3D niedostępny</h2>
            <p className="mt-2 text-sm text-[#98a2b3]">{webglError}</p>
            <button
              type="button"
              onClick={onOpenGui}
              className="mt-4 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-[#082018] transition-colors hover:bg-emerald-400"
            >
              Otwórz GUI moda
            </button>
          </div>
        </div>
      )}

      {/* Quiet top-left unboxed viewport caption (zero pills, zero status dots) */}
      <div className="pointer-events-none absolute top-5 left-6 z-10 max-w-lg select-none">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-white [text-wrap:balance]">
          Podgląd podziemnego chunka
        </h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#98a2b3] tabular-nums">
          <span>Bloki: {config.modEnabled ? stats.highlightedCount : 'wył.'}</span>
          <span aria-hidden="true">·</span>
          <span>Pominięte na powierzchni: {stats.skippedSurfaceCount}</span>
          <span aria-hidden="true">·</span>
          <span>Gracze: {config.highlightPlayers ? '2 podświetleni' : 'wył.'}</span>
        </p>
      </div>

      {/* Collapsible bottom control dock (solid rgba surface, no backdrop-filter over WebGL) */}
      <div
        className={`fixed bottom-5 left-1/2 z-20 w-[min(920px,94vw)] -translate-x-1/2 transition-transform duration-200 ${
          dockCollapsed ? 'translate-y-[calc(100%-30px)]' : 'translate-y-0'
        }`}
      >
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/10 bg-[#181b20]/95 px-3 py-1 text-xs font-medium text-[#cbd5e1] transition-colors hover:text-white whitespace-nowrap shrink-0"
          >
            {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {dockCollapsed ? 'Pokaż panel' : 'Ukryj panel'}
          </button>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#181b20]/95 px-4 py-3 shadow-2xl shadow-black/50">
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Open built-in Mod GUI trigger */}
            <button
              type="button"
              onClick={onOpenGui}
              className="flex items-center gap-2 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-[#062017] transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Otwórz GUI moda [{config.openGuiKey}]
            </button>

            {/* Terrain opacity slider */}
            <label className="flex min-w-[165px] flex-1 items-center gap-2.5 text-xs text-[#cbd5e1]">
              <Layers className="h-3.5 w-3.5 shrink-0 text-[#98a2b3]" />
              <span className="whitespace-nowrap shrink-0">Ziemia</span>
              <input
                type="range"
                min={0.08}
                max={1}
                step={0.02}
                value={terrainOpacity}
                onChange={(e) => setTerrainOpacity(Number(e.target.value))}
                className="studio-range flex-1"
              />
              <span className="w-8 text-right font-mono text-[11px] tabular-nums text-[#98a2b3]">
                {Math.round(terrainOpacity * 100)}%
              </span>
            </label>

            {/* Highlight style segmented control */}
            <div className="flex items-center gap-1 rounded-lg bg-black/30 p-0.5">
              {(
                [
                  ['outline', 'Obrys'],
                  ['filled', 'Box'],
                  ['both', 'Oba'],
                ] as Array<[HighlightStyle, string]>
              ).map(([style, label]) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => setStyle(style)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    config.highlightStyle === style
                      ? 'bg-[#2a303a] text-white'
                      : 'text-[#98a2b3] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Camera preset buttons */}
            <div className="flex items-center gap-1 rounded-lg bg-black/30 p-0.5">
              {(
                [
                  ['iso', 'Izometria'],
                  ['side', 'Bok'],
                  ['top', 'Góra'],
                ] as Array<[CameraPreset, string]>
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handlePresetClick(preset)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    activePreset === preset
                      ? 'bg-[#2a303a] text-white'
                      : 'text-[#98a2b3] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Block highlighting toggle */}
            <button
              type="button"
              onClick={() => onConfigChange((prev) => ({ ...prev, modEnabled: !prev.modEnabled }))}
              title={`Skrót w grze: ${config.toggleModKey}`}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                config.modEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-white/10 bg-black/25 text-[#98a2b3] hover:text-white'
              }`}
            >
              {config.modEnabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              Bloki: {config.modEnabled ? 'WŁ' : 'WYŁ'}
            </button>

            {/* Player highlighting toggle */}
            <button
              type="button"
              onClick={() =>
                onConfigChange((prev) => ({ ...prev, highlightPlayers: !prev.highlightPlayers }))
              }
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                config.highlightPlayers
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                  : 'border-white/10 bg-black/25 text-[#98a2b3] hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Gracze: {config.highlightPlayers ? 'WŁ' : 'WYŁ'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
