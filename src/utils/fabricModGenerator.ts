import type { GeneratedFile, MinecraftVersion, ModConfig } from '../types/mod';

interface VersionSpec {
  minecraft: string;
  yarn: string;
  loader: string;
  fabricApi: string;
  loom: string;
  java: number;
  javaEnum: string;
  useIdentifierOf: boolean;
  useShaderProgramKeys: boolean;
}

const VERSION_SPECS: Record<MinecraftVersion, VersionSpec> = {
  '1.21.11': {
    minecraft: '1.21.11',
    yarn: '1.21.11+build.4',
    loader: '0.18.4',
    fabricApi: '0.141.1+1.21.11',
    loom: '1.14-SNAPSHOT',
    java: 21,
    javaEnum: 'VERSION_21',
    useIdentifierOf: true,
    useShaderProgramKeys: false,
  },
  '1.21.4': {
    minecraft: '1.21.4',
    yarn: '1.21.4+build.8',
    loader: '0.16.10',
    fabricApi: '0.119.2+1.21.4',
    loom: '1.9-SNAPSHOT',
    java: 21,
    javaEnum: 'VERSION_21',
    useIdentifierOf: true,
    useShaderProgramKeys: true,
  },
  '1.21.1': {
    minecraft: '1.21.1',
    yarn: '1.21.1+build.3',
    loader: '0.16.9',
    fabricApi: '0.115.0+1.21.1',
    loom: '1.7-SNAPSHOT',
    java: 21,
    javaEnum: 'VERSION_21',
    useIdentifierOf: true,
    useShaderProgramKeys: false,
  },
  '1.20.4': {
    minecraft: '1.20.4',
    yarn: '1.20.4+build.3',
    loader: '0.15.11',
    fabricApi: '0.97.2+1.20.4',
    loom: '1.6-SNAPSHOT',
    java: 17,
    javaEnum: 'VERSION_17',
    useIdentifierOf: false,
    useShaderProgramKeys: false,
  },
};

export function buildConfigJsonObject(config: ModConfig) {
  const highlightedBlocks: Record<string, string> = {};
  for (const [id, entry] of Object.entries(config.blocks)) {
    if (entry.enabled) {
      highlightedBlocks[id] = entry.color.toUpperCase();
    }
  }
  return {
    enabled: config.modEnabled,
    highlightPlayers: config.highlightPlayers,
    playersColor: config.playersColor.toUpperCase(),
    playerBoxExpand: Number(Math.max(0, Math.min(1, config.playerBoxExpand ?? 0.06)).toFixed(2)),
    undergroundMode: config.undergroundMode,
    maxY: config.maxY,
    scanRadius: Math.max(8, Math.min(64, config.scanRadius)),
    playerScanRadius: Math.max(8, Math.min(128, config.playerScanRadius ?? 64)),
    highlightStyle: config.highlightStyle,
    throughWalls: config.throughWalls,
    lineWidth: Number(config.lineWidth.toFixed(1)),
    fillOpacity: Number(config.fillOpacity.toFixed(2)),
    scanIntervalTicks: config.scanIntervalTicks,
    minerEnabled: config.minerEnabled ?? false,
    minerMode: config.minerMode ?? 'nearest_ore',
    minerAutoPickaxe: config.minerAutoPickaxe ?? true,
    minerAvoidLava: config.minerAvoidLava ?? true,
    minerLogoutOnDamage: config.minerLogoutOnDamage ?? true,
    minerMaxDamageHearts: Number(Math.max(0.5, Math.min(9.5, config.minerMaxDamageHearts ?? 3.0)).toFixed(1)),
    minerTargets: Array.isArray(config.minerTargets) ? config.minerTargets : [],
    autoLogEnabled: config.autoLogEnabled ?? false,
    autoLogRadius: Math.max(4, Math.min(128, config.autoLogRadius ?? 24)),
    autoLogWhitelist: Array.isArray(config.autoLogWhitelist) ? config.autoLogWhitelist : [],
    highlightedBlocks,
  };
}

export function buildConfigJsonString(config: ModConfig): string {
  return JSON.stringify(buildConfigJsonObject(config), null, 2);
}

function getGlfwKey(key: string): string {
  const upper = key.toUpperCase();
  return `GLFW.GLFW_KEY_${upper}`;
}

export function generateFabricModFiles(config: ModConfig): GeneratedFile[] {
  const spec = VERSION_SPECS[config.mcVersion];
  const enabledEntries = Object.entries(config.blocks).filter(([, v]) => v.enabled);

  const defaultBlocksMapJava = enabledEntries.length
    ? enabledEntries
        .map(([id, entry]) => `        config.highlightedBlocks.put("${id}", "${entry.color.toUpperCase()}");`)
        .join('\n')
    : '        config.highlightedBlocks.put("minecraft:diamond_ore", "#22D3EE");';

  const escapeJava = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const minerTargetsJava = (config.minerTargets ?? []).length
    ? (config.minerTargets ?? []).map((id) => `        config.minerTargets.add("${escapeJava(id)}");`).join('\n')
    : '';
  const whitelistJava = (config.autoLogWhitelist ?? []).length
    ? (config.autoLogWhitelist ?? []).map((nick) => `        config.autoLogWhitelist.add("${escapeJava(nick)}");`).join('\n')
    : '';
  const getSelectedSlotExpr =
    config.mcVersion === '1.21.11' ? 'player.getInventory().getSelectedSlot()' : 'player.getInventory().selectedSlot';
  const setSelectedSlotStmt = (slotVar: string) =>
    config.mcVersion === '1.21.11'
      ? `player.getInventory().setSelectedSlot(${slotVar});`
      : `player.getInventory().selectedSlot = ${slotVar};`;

  const idExpr = (ns: string, path: string) =>
    spec.useIdentifierOf ? `Identifier.of("${ns}", "${path}")` : `new Identifier("${ns}", "${path}")`;

  const parseIdExpr = (varName: string) =>
    spec.useIdentifierOf ? `Identifier.tryParse(${varName})` : `Identifier.tryParse(${varName})`;

  const shaderImports = spec.useShaderProgramKeys
    ? `import net.minecraft.client.gl.ShaderProgramKeys;`
    : `import net.minecraft.client.render.GameRenderer;`;

  const setShaderLine = spec.useShaderProgramKeys
    ? `RenderSystem.setShader(ShaderProgramKeys.POSITION_COLOR);`
    : `RenderSystem.setShader(GameRenderer::getPositionColorProgram);`;

  const tickDeltaExpr =
    config.mcVersion === '1.20.4' ? 'context.tickDelta()' : 'context.tickCounter().getTickDelta(true)';

  const renderLinesAndBoxes = `    private static void renderHighlightedBlocks(WorldRenderContext context) {
        MinecraftClient client = MinecraftClient.getInstance();
        ModConfig config = DeepGlowClient.CONFIG;
        boolean drawBlocks = config.enabled && !CACHED_BLOCKS.isEmpty();
        boolean drawPlayers = config.highlightPlayers && client.world != null && client.world.getPlayers().size() > 1;
        if (client.world == null || (!drawBlocks && !drawPlayers)) {
            return;
        }

        Camera camera = context.camera();
        Vec3d camPos = camera.getPos();
        MatrixStack matrices = context.matrixStack();
        if (matrices == null) return;

        matrices.push();
        matrices.translate(-camPos.x, -camPos.y, -camPos.z);
        Matrix4f matrix = matrices.peek().getPositionMatrix();

        RenderSystem.enableBlend();
        RenderSystem.defaultBlendFunc();
        RenderSystem.disableCull();
        if (config.throughWalls) {
            RenderSystem.disableDepthTest();
            RenderSystem.depthMask(false);
        }
        ${setShaderLine}

        Tessellator tessellator = Tessellator.getInstance();
        float tickDelta = ${tickDeltaExpr};
        float[] playerRgb = ModConfig.hexToRgb(config.playersColor);

        // 1. Wypelnienie szescianow (bloki + gracze)
        if ("filled".equals(config.highlightStyle) || "both".equals(config.highlightStyle)) {
            BufferBuilder fillBuffer = tessellator.begin(VertexFormat.DrawMode.QUADS, VertexFormats.POSITION_COLOR);
            float alpha = Math.max(0.05f, Math.min(0.65f, config.fillOpacity));
            if (drawBlocks) {
                for (CachedBox entry : CACHED_BLOCKS) {
                    float[] rgb = entry.rgb;
                    addBoxQuads(fillBuffer, matrix, entry.minX - 0.002f, entry.minY - 0.002f, entry.minZ - 0.002f,
                            entry.maxX + 0.002f, entry.maxY + 0.002f, entry.maxZ + 0.002f, rgb[0], rgb[1], rgb[2], alpha);
                }
            }
            if (drawPlayers && client.player != null) {
                double maxDistSq = (double) config.playerScanRadius * config.playerScanRadius;
                double expand = Math.max(0.0f, Math.min(1.0f, config.playerBoxExpand));
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    if (client.player.squaredDistanceTo(p) > maxDistSq) continue;
                    double px = MathHelper.lerp(tickDelta, p.prevX, p.getX());
                    double py = MathHelper.lerp(tickDelta, p.prevY, p.getY());
                    double pz = MathHelper.lerp(tickDelta, p.prevZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(expand);
                    addBoxQuads(fillBuffer, matrix, (float) box.minX, (float) box.minY, (float) box.minZ,
                            (float) box.maxX, (float) box.maxY, (float) box.maxZ,
                            playerRgb[0], playerRgb[1], playerRgb[2], Math.max(0.14f, alpha));
                }
            }
            BufferRenderer.drawWithGlobalProgram(fillBuffer.end());
        }

        // 2. Obrys krawedzi (bloki + gracze)
        if ("outline".equals(config.highlightStyle) || "both".equals(config.highlightStyle)) {
            RenderSystem.lineWidth(config.lineWidth);
            BufferBuilder lineBuffer = tessellator.begin(VertexFormat.DrawMode.DEBUG_LINES, VertexFormats.POSITION_COLOR);
            if (drawBlocks) {
                for (CachedBox entry : CACHED_BLOCKS) {
                    float[] rgb = entry.rgb;
                    addBoxEdges(lineBuffer, matrix, entry.minX - 0.004f, entry.minY - 0.004f, entry.minZ - 0.004f,
                            entry.maxX + 0.004f, entry.maxY + 0.004f, entry.maxZ + 0.004f, rgb[0], rgb[1], rgb[2], 0.95f);
                }
            }
            if (drawPlayers && client.player != null) {
                double maxDistSq = (double) config.playerScanRadius * config.playerScanRadius;
                double expand = Math.max(0.0f, Math.min(1.0f, config.playerBoxExpand));
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    if (client.player.squaredDistanceTo(p) > maxDistSq) continue;
                    double px = MathHelper.lerp(tickDelta, p.prevX, p.getX());
                    double py = MathHelper.lerp(tickDelta, p.prevY, p.getY());
                    double pz = MathHelper.lerp(tickDelta, p.prevZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(expand);
                    addBoxEdges(lineBuffer, matrix, (float) box.minX, (float) box.minY, (float) box.minZ,
                            (float) box.maxX, (float) box.maxY, (float) box.maxZ,
                            playerRgb[0], playerRgb[1], playerRgb[2], 1.0f);
                }
            }
            BufferRenderer.drawWithGlobalProgram(lineBuffer.end());
        }

        if (config.throughWalls) {
            RenderSystem.depthMask(true);
            RenderSystem.enableDepthTest();
        }
        RenderSystem.enableCull();
        RenderSystem.disableBlend();
        matrices.pop();
    }`;

  // For MC 1.20.4 VertexConsumer uses .vertex(...).color(...).next(), for 1.21+ it uses .vertex(...).color(...)
  const addVertexCall = (
    buf: string,
    x: string,
    y: string,
    z: string,
    r: string,
    g: string,
    b: string,
    a: string,
  ) =>
    config.mcVersion === '1.20.4'
      ? `${buf}.vertex(matrix, ${x}, ${y}, ${z}).color(${r}, ${g}, ${b}, ${a}).next();`
      : `${buf}.vertex(matrix, ${x}, ${y}, ${z}).color(${r}, ${g}, ${b}, ${a});`;

  const renderBlock1204Note = config.mcVersion === '1.20.4'
    ? `        Tessellator tessellator = Tessellator.getInstance();
        BufferBuilder buffer = tessellator.getBuffer();
        float tickDelta = ${tickDeltaExpr};
        float[] playerRgb = ModConfig.hexToRgb(config.playersColor);

        if ("filled".equals(config.highlightStyle) || "both".equals(config.highlightStyle)) {
            buffer.begin(VertexFormat.DrawMode.QUADS, VertexFormats.POSITION_COLOR);
            float alpha = Math.max(0.05f, Math.min(0.65f, config.fillOpacity));
            if (drawBlocks) {
                for (CachedBox entry : CACHED_BLOCKS) {
                    float[] rgb = entry.rgb;
                    addBoxQuads(buffer, matrix, entry.minX - 0.002f, entry.minY - 0.002f, entry.minZ - 0.002f,
                            entry.maxX + 0.002f, entry.maxY + 0.002f, entry.maxZ + 0.002f, rgb[0], rgb[1], rgb[2], alpha);
                }
            }
            if (drawPlayers && client.player != null) {
                double maxDistSq = (double) config.playerScanRadius * config.playerScanRadius;
                double expand = Math.max(0.0f, Math.min(1.0f, config.playerBoxExpand));
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    if (client.player.squaredDistanceTo(p) > maxDistSq) continue;
                    double px = MathHelper.lerp(tickDelta, p.prevX, p.getX());
                    double py = MathHelper.lerp(tickDelta, p.prevY, p.getY());
                    double pz = MathHelper.lerp(tickDelta, p.prevZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(expand);
                    addBoxQuads(buffer, matrix, (float) box.minX, (float) box.minY, (float) box.minZ,
                            (float) box.maxX, (float) box.maxY, (float) box.maxZ,
                            playerRgb[0], playerRgb[1], playerRgb[2], Math.max(0.14f, alpha));
                }
            }
            BufferRenderer.drawWithGlobalProgram(buffer.end());
        }

        if ("outline".equals(config.highlightStyle) || "both".equals(config.highlightStyle)) {
            RenderSystem.lineWidth(config.lineWidth);
            buffer.begin(VertexFormat.DrawMode.DEBUG_LINES, VertexFormats.POSITION_COLOR);
            if (drawBlocks) {
                for (CachedBox entry : CACHED_BLOCKS) {
                    float[] rgb = entry.rgb;
                    addBoxEdges(buffer, matrix, entry.minX - 0.004f, entry.minY - 0.004f, entry.minZ - 0.004f,
                            entry.maxX + 0.004f, entry.maxY + 0.004f, entry.maxZ + 0.004f, rgb[0], rgb[1], rgb[2], 0.95f);
                }
            }
            if (drawPlayers && client.player != null) {
                double maxDistSq = (double) config.playerScanRadius * config.playerScanRadius;
                double expand = Math.max(0.0f, Math.min(1.0f, config.playerBoxExpand));
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    if (client.player.squaredDistanceTo(p) > maxDistSq) continue;
                    double px = MathHelper.lerp(tickDelta, p.prevX, p.getX());
                    double py = MathHelper.lerp(tickDelta, p.prevY, p.getY());
                    double pz = MathHelper.lerp(tickDelta, p.prevZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(expand);
                    addBoxEdges(buffer, matrix, (float) box.minX, (float) box.minY, (float) box.minZ,
                            (float) box.maxX, (float) box.maxY, (float) box.maxZ,
                            playerRgb[0], playerRgb[1], playerRgb[2], 1.0f);
                }
            }
            BufferRenderer.drawWithGlobalProgram(buffer.end());
        }`
    : '';

  const finalRenderMethod = config.mcVersion === '1.20.4'
    ? `    private static void renderHighlightedBlocks(WorldRenderContext context) {
        MinecraftClient client = MinecraftClient.getInstance();
        ModConfig config = DeepGlowClient.CONFIG;
        boolean drawBlocks = config.enabled && !CACHED_BLOCKS.isEmpty();
        boolean drawPlayers = config.highlightPlayers && client.world != null && client.world.getPlayers().size() > 1;
        if (client.world == null || (!drawBlocks && !drawPlayers)) {
            return;
        }

        Camera camera = context.camera();
        Vec3d camPos = camera.getPos();
        MatrixStack matrices = context.matrixStack();
        if (matrices == null) return;

        matrices.push();
        matrices.translate(-camPos.x, -camPos.y, -camPos.z);
        Matrix4f matrix = matrices.peek().getPositionMatrix();

        RenderSystem.enableBlend();
        RenderSystem.defaultBlendFunc();
        RenderSystem.disableCull();
        if (config.throughWalls) {
            RenderSystem.disableDepthTest();
            RenderSystem.depthMask(false);
        }
        ${setShaderLine}

${renderBlock1204Note}

        if (config.throughWalls) {
            RenderSystem.depthMask(true);
            RenderSystem.enableDepthTest();
        }
        RenderSystem.enableCull();
        RenderSystem.disableBlend();
        matrices.pop();
    }`
    : renderLinesAndBoxes;

  const files: GeneratedFile[] = [
    {
      path: 'gradle.properties',
      language: 'properties',
      description: `Wersje Gradle / Fabric dla Minecraft ${spec.minecraft}`,
      content: `org.gradle.jvmargs=-Xmx2G
org.gradle.parallel=true

minecraft_version=${spec.minecraft}
yarn_mappings=${spec.yarn}
loader_version=${spec.loader}

mod_version=1.0.0
maven_group=pl.deepglow
archives_base_name=deepglow

fabric_version=${spec.fabricApi}
`,
    },
    {
      path: 'settings.gradle',
      language: 'gradle',
      description: 'Konfiguracja repozytorium Fabric Loom',
      content: `pluginManagement {
    repositories {
        maven {
            name = 'Fabric'
            url = 'https://maven.fabricmc.net/'
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

rootProject.name = 'deepglow'
`,
    },
    {
      path: 'build.gradle',
      language: 'gradle',
      description: 'Skrypt budowania moda (gradlew build)',
      content: `plugins {
    id 'fabric-loom' version '${spec.loom}'
    id 'maven-publish'
}

version = project.mod_version
group = project.maven_group

base {
    archivesName = project.archives_base_name
}

dependencies {
    minecraft "com.mojang:minecraft:\${project.minecraft_version}"
    mappings "net.fabricmc:yarn:\${project.yarn_mappings}:v2"
    modImplementation "net.fabricmc:fabric-loader:\${project.loader_version}"
    modImplementation "net.fabricmc.fabric-api:fabric-api:\${project.fabric_version}"
}

processResources {
    inputs.property "version", project.version

    filesMatching("fabric.mod.json") {
        expand "version": project.version
    }
}

tasks.withType(JavaCompile).configureEach {
    it.options.release = ${spec.java}
}

java {
    withSourcesJar()
    sourceCompatibility = JavaVersion.${spec.javaEnum}
    targetCompatibility = JavaVersion.${spec.javaEnum}
}
`,
    },
    {
      path: 'src/main/resources/fabric.mod.json',
      language: 'json',
      description: 'Metadane moda odczytywane przez Fabric Loader',
      content: JSON.stringify(
        {
          schemaVersion: 1,
          id: 'deepglow',
          version: '${version}',
          name: 'DeepGlow',
          description: 'Wbudowane GUI do wyszukiwania i podświetlania wybranych bloków pod ziemią w wybranym kolorze.',
          authors: ['DeepGlow'],
          environment: 'client',
          entrypoints: {
            client: ['pl.deepglow.DeepGlowClient'],
          },
          ...(config.mcVersion === '1.21.11' ? { mixins: ['deepglow.mixins.json'] } : {}),
          depends: {
            fabricloader: `>=${config.mcVersion === '1.21.11' ? '0.18.1' : spec.loader}`,
            minecraft: `~${spec.minecraft}`,
            java: `>=${spec.java}`,
            'fabric-api': '*',
          },
        },
        null,
        2,
      ),
    },
    ...(config.mcVersion === '1.21.11'
      ? [
          {
            path: 'src/main/resources/deepglow.mixins.json',
            language: 'json' as const,
            description: 'Konfiguracja Mixina WorldRendererMixin (wymagana w MC 1.21.11)',
            content: JSON.stringify(
              {
                required: true,
                package: 'pl.deepglow.mixin',
                compatibilityLevel: 'JAVA_21',
                client: ['WorldRendererMixin'],
                injectors: { defaultRequire: 1 },
              },
              null,
              2,
            ),
          },
        ]
      : []),
    {
      path: 'src/main/resources/assets/deepglow/lang/pl_pl.json',
      language: 'json',
      description: 'Polskie tłumaczenia klawiszy i interfejsu moda',
      content: JSON.stringify(
        config.mcVersion === '1.21.11'
          ? {
              'key.category.deepglow.main': 'DeepGlow — Wyświetlacz, Kopacz i Auto Log',
              'key.deepglow.open_gui': 'Otwórz GUI DeepGlow',
              'key.deepglow.toggle': 'Włącz / wyłącz podświetlanie bloków',
              'key.deepglow.toggle_miner': 'Włącz / wyłącz Kopacza',
              'screen.deepglow.title': 'DeepGlow',
            }
          : {
              'category.deepglow': 'DeepGlow — Wyświetlacz, Kopacz i Auto Log',
              'key.deepglow.open_gui': 'Otwórz GUI DeepGlow',
              'key.deepglow.toggle': 'Włącz / wyłącz podświetlanie bloków',
              'key.deepglow.toggle_miner': 'Włącz / wyłącz Kopacza',
              'screen.deepglow.title': 'DeepGlow',
            },
        null,
        2,
      ),
    },
    {
      path: 'src/main/resources/assets/deepglow/lang/en_us.json',
      language: 'json',
      description: 'Angielskie tłumaczenia klawiszy i interfejsu',
      content: JSON.stringify(
        config.mcVersion === '1.21.11'
          ? {
              'key.category.deepglow.main': 'DeepGlow — Display, Miner & Auto Log',
              'key.deepglow.open_gui': 'Open DeepGlow GUI',
              'key.deepglow.toggle': 'Toggle Block Highlighting',
              'key.deepglow.toggle_miner': 'Toggle Auto Miner',
              'screen.deepglow.title': 'DeepGlow',
            }
          : {
              'category.deepglow': 'DeepGlow — Display, Miner & Auto Log',
              'key.deepglow.open_gui': 'Open DeepGlow GUI',
              'key.deepglow.toggle': 'Toggle Block Highlighting',
              'key.deepglow.toggle_miner': 'Toggle Auto Miner',
              'screen.deepglow.title': 'DeepGlow',
            },
        null,
        2,
      ),
    },
    {
      path: 'src/main/java/pl/deepglow/DeepGlowClient.java',
      language: 'java',
      description: `Główna klasa klienta — klawisz GUI [${config.openGuiKey}], Kopacz [M], Auto Log i renderer`,
      content: `package pl.deepglow;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import net.minecraft.text.Text;${config.mcVersion === '1.21.11' ? '\nimport net.minecraft.util.Identifier;' : ''}
import org.lwjgl.glfw.GLFW;
import pl.deepglow.auto.AutoLogout;
import pl.deepglow.auto.AutoMiner;
import pl.deepglow.config.ModConfig;
import pl.deepglow.gui.BlockHighlighterScreen;
import pl.deepglow.render.UndergroundHighlighter;

public class DeepGlowClient implements ClientModInitializer {
    public static final String MOD_ID = "deepglow";${config.mcVersion === '1.21.11' ? '\n    public static final KeyBinding.Category KEY_CATEGORY = KeyBinding.Category.create(Identifier.of(MOD_ID, "main"));' : ''}
    public static ModConfig CONFIG;

    private static KeyBinding openGuiKey;
    private static KeyBinding toggleModKey;
    private static KeyBinding toggleMinerKey;
    private int tickCounter = 0;

    @Override
    public void onInitializeClient() {
        CONFIG = ModConfig.load();

        openGuiKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.deepglow.open_gui",
                InputUtil.Type.KEYSYM,
                ${getGlfwKey(config.openGuiKey)},
                ${config.mcVersion === '1.21.11' ? 'KEY_CATEGORY' : '"category.deepglow"'}
        ));

        toggleModKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.deepglow.toggle",
                InputUtil.Type.KEYSYM,
                ${getGlfwKey(config.toggleModKey)},
                ${config.mcVersion === '1.21.11' ? 'KEY_CATEGORY' : '"category.deepglow"'}
        ));

        toggleMinerKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.deepglow.toggle_miner",
                InputUtil.Type.KEYSYM,
                GLFW.GLFW_KEY_M,
                ${config.mcVersion === '1.21.11' ? 'KEY_CATEGORY' : '"category.deepglow"'}
        ));
${config.mcVersion === '1.21.11' ? '' : '\n        UndergroundHighlighter.register();\n'}

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (client.player == null || client.world == null) {
                AutoMiner.reset(client);
                AutoLogout.reset();
                return;
            }

            while (openGuiKey.wasPressed()) {
                client.setScreen(new BlockHighlighterScreen(client.currentScreen));
            }

            while (toggleModKey.wasPressed()) {
                CONFIG.enabled = !CONFIG.enabled;
                CONFIG.save();
                UndergroundHighlighter.invalidateCache();
                client.player.sendMessage(
                        Text.literal("§8[§aDeepGlow§8] Podświetlanie bloków: " + (CONFIG.enabled ? "§aWŁĄCZONE" : "§cWYŁĄCZONE")),
                        true
                );
            }

            while (toggleMinerKey.wasPressed()) {
                CONFIG.minerEnabled = !CONFIG.minerEnabled;
                CONFIG.save();
                if (!CONFIG.minerEnabled) {
                    AutoMiner.stop(client);
                }
                client.player.sendMessage(
                        Text.literal("§8[§aDeepGlow§8] Kopacz: " + (CONFIG.minerEnabled ? "§aWŁĄCZONY" : "§cWYŁĄCZONY")),
                        true
                );
            }

            // Bezpieczne wylogowanie przy zbliżeniu się obcego gracza
            AutoLogout.tick(client);

            // Automatyczny kopacz rud + ochrona przed lawą i obrażeniami
            AutoMiner.tick(client);

            tickCounter++;
            if (CONFIG.enabled && tickCounter >= Math.max(2, CONFIG.scanIntervalTicks)) {
                tickCounter = 0;
                UndergroundHighlighter.rescan(client);
            }
        });
    }
}
`,
    },
    {
      path: 'src/main/java/pl/deepglow/config/ModConfig.java',
      language: 'java',
      description: 'Zapis/odczyt konfiguracji deepglow.json (Wyświetlacz, Kopacz, Auto Log)',
      content: `package pl.deepglow.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class ModConfig {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final Path CONFIG_PATH = FabricLoader.getInstance()
            .getConfigDir()
            .resolve("deepglow.json");

    // --- Wyświetlacz ---
    public boolean enabled = ${config.modEnabled};
    public boolean highlightPlayers = ${config.highlightPlayers};
    public String playersColor = "${config.playersColor.toUpperCase()}";
    /** Powiększenie wizualnej ramki (ESP) wokół graczy w blokach (nie wpływa na serwerowy zasięg bicia) */
    public float playerBoxExpand = ${Math.max(0, Math.min(1, config.playerBoxExpand ?? 0.06)).toFixed(2)}f;
    /** "buried" = brak dostępu do nieba, "below_y" = poniżej maxY, "both" = obie zasady, "all" = wszędzie */
    public String undergroundMode = "${config.undergroundMode}";
    public int maxY = ${config.maxY};
    /** Zasięg wykrywania bloków (w kratkach) */
    public int scanRadius = ${Math.max(8, Math.min(64, config.scanRadius))};
    /** Zasięg wykrywania graczy (w kratkach) */
    public int playerScanRadius = ${Math.max(8, Math.min(128, config.playerScanRadius ?? 64))};
    /** "outline", "filled", "both" */
    public String highlightStyle = "${config.highlightStyle}";
    public boolean throughWalls = ${config.throughWalls};
    public float lineWidth = ${config.lineWidth.toFixed(1)}f;
    public float fillOpacity = ${config.fillOpacity.toFixed(2)}f;
    public int scanIntervalTicks = ${config.scanIntervalTicks};

    // --- Kopacz (Auto Miner) ---
    public boolean minerEnabled = ${config.minerEnabled ?? false};
    /** "nearest_ore", "strip_mine", "branch_mine", "tunnel_3x3" */
    public String minerMode = "${config.minerMode ?? 'nearest_ore'}";
    public boolean minerAutoPickaxe = ${config.minerAutoPickaxe ?? true};
    public boolean minerAvoidLava = ${config.minerAvoidLava ?? true};
    public boolean minerLogoutOnDamage = ${config.minerLogoutOnDamage ?? true};
    /** Próg obrażeń w sercach (3.0 = 3 serca = 6 HP) */
    public float minerMaxDamageHearts = ${Math.max(0.5, Math.min(9.5, config.minerMaxDamageHearts ?? 3.0)).toFixed(1)}f;
    public List<String> minerTargets = new ArrayList<>(defaultMinerTargets());

    // --- Auto Log ---
    public boolean autoLogEnabled = ${config.autoLogEnabled ?? false};
    /** Od ilu kratek ma automatycznie wylogować przy wykryciu obcego gracza */
    public int autoLogRadius = ${Math.max(4, Math.min(128, config.autoLogRadius ?? 24))};
    /** Lista nicków graczy, od których NIE ma logać */
    public List<String> autoLogWhitelist = new ArrayList<>();

    /** Mapa ID bloku -> kolor HEX, np. "minecraft:diamond_ore": "#22D3EE" */
    public Map<String, String> highlightedBlocks = new LinkedHashMap<>();

    public static List<String> defaultMinerTargets() {
        return Arrays.asList(
                "minecraft:diamond_ore",
                "minecraft:deepslate_diamond_ore",
                "minecraft:emerald_ore",
                "minecraft:deepslate_emerald_ore",
                "minecraft:gold_ore",
                "minecraft:deepslate_gold_ore",
                "minecraft:iron_ore",
                "minecraft:deepslate_iron_ore",
                "minecraft:ancient_debris"
        );
    }

    public static ModConfig createDefault() {
        ModConfig config = new ModConfig();
${defaultBlocksMapJava}
        config.minerTargets = new ArrayList<>();
${minerTargetsJava}
        config.autoLogWhitelist = new ArrayList<>();
${whitelistJava}
        return config;
    }

    public static ModConfig load() {
        if (Files.exists(CONFIG_PATH)) {
            try {
                String json = Files.readString(CONFIG_PATH);
                ModConfig loaded = GSON.fromJson(json, ModConfig.class);
                if (loaded != null) {
                    if (loaded.highlightedBlocks == null) {
                        loaded.highlightedBlocks = new LinkedHashMap<>();
                    }
                    if (loaded.playersColor == null || loaded.playersColor.isBlank()) {
                        loaded.playersColor = "#FF4D6D";
                    }
                    loaded.playerBoxExpand = Math.max(0.0f, Math.min(1.0f, loaded.playerBoxExpand));
                    loaded.scanRadius = Math.max(8, Math.min(64, loaded.scanRadius));
                    if (loaded.playerScanRadius <= 0) {
                        loaded.playerScanRadius = 64;
                    }
                    loaded.playerScanRadius = Math.max(8, Math.min(128, loaded.playerScanRadius));

                    if (loaded.minerMode == null || loaded.minerMode.isBlank()) {
                        loaded.minerMode = "nearest_ore";
                    }
                    if (loaded.minerMaxDamageHearts <= 0.0f) {
                        loaded.minerMaxDamageHearts = 3.0f;
                    }
                    loaded.minerMaxDamageHearts = Math.max(0.5f, Math.min(9.5f, loaded.minerMaxDamageHearts));
                    if (loaded.minerTargets == null) {
                        loaded.minerTargets = new ArrayList<>(defaultMinerTargets());
                    }

                    if (loaded.autoLogRadius <= 0) {
                        loaded.autoLogRadius = 24;
                    }
                    loaded.autoLogRadius = Math.max(4, Math.min(128, loaded.autoLogRadius));
                    if (loaded.autoLogWhitelist == null) {
                        loaded.autoLogWhitelist = new ArrayList<>();
                    }
                    return loaded;
                }
            } catch (IOException ignored) {
            }
        }
        ModConfig def = createDefault();
        def.save();
        return def;
    }

    public boolean isWhitelisted(String playerName) {
        if (playerName == null || playerName.isBlank()) return false;
        for (String nick : autoLogWhitelist) {
            if (nick != null && nick.trim().equalsIgnoreCase(playerName.trim())) {
                return true;
            }
        }
        return false;
    }

    public void save() {
        try {
            Files.createDirectories(CONFIG_PATH.getParent());
            Files.writeString(CONFIG_PATH, GSON.toJson(this));
        } catch (IOException ignored) {
        }
    }

    public static float[] hexToRgb(String hex) {
        if (hex == null) return new float[]{0.13f, 0.83f, 0.93f};
        String clean = hex.startsWith("#") ? hex.substring(1) : hex;
        if (clean.length() != 6) return new float[]{0.13f, 0.83f, 0.93f};
        try {
            int val = Integer.parseInt(clean, 16);
            return new float[]{
                    ((val >> 16) & 0xFF) / 255.0f,
                    ((val >> 8) & 0xFF) / 255.0f,
                    (val & 0xFF) / 255.0f
            };
        } catch (NumberFormatException e) {
            return new float[]{0.13f, 0.83f, 0.93f};
        }
    }

    public static int hexToInt(String hex) {
        String clean = (hex != null && hex.startsWith("#")) ? hex.substring(1) : hex;
        try {
            return 0xFF000000 | Integer.parseInt(clean, 16);
        } catch (Exception e) {
            return 0xFF22D3EE;
        }
    }
}
`,
    },
    {
      path: 'src/main/java/pl/deepglow/auto/AutoLogout.java',
      language: 'java',
      description: 'Automatyczne wylogowanie przy zbliżeniu się obcego gracza (z białą listą nicków)',
      content: `package pl.deepglow.auto;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.text.Text;
import pl.deepglow.DeepGlowClient;
import pl.deepglow.config.ModConfig;

import java.util.Locale;

public final class AutoLogout {
    private static boolean disconnecting = false;

    private AutoLogout() {}

    public static void reset() {
        disconnecting = false;
    }

    public static void tick(MinecraftClient client) {
        ModConfig config = DeepGlowClient.CONFIG;
        if (config == null || !config.autoLogEnabled || client.player == null || client.world == null) {
            return;
        }
        if (disconnecting) return;

        double maxDist = Math.max(4, Math.min(128, config.autoLogRadius));
        double maxDistSq = maxDist * maxDist;

        for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
            if (p == client.player) continue;

            String scoreboardName = p.getNameForScoreboard();
            String displayName = p.getName().getString();
            if (config.isWhitelisted(scoreboardName) || config.isWhitelisted(displayName)) {
                continue;
            }

            double distSq = client.player.squaredDistanceTo(p);
            if (distSq <= maxDistSq) {
                double dist = Math.sqrt(distSq);
                String reason = String.format(
                        Locale.ROOT,
                        "§c[DeepGlow Auto Log] §fWykryto gracza §e%s §f(%.1f kr. ≤ %d kr.)",
                        scoreboardName,
                        dist,
                        config.autoLogRadius
                );
                disconnect(client, reason);
                return;
            }
        }
    }

    public static void disconnect(MinecraftClient client, String reason) {
        disconnecting = true;
        AutoMiner.releaseMovementKeys(client);
        if (client.getNetworkHandler() != null && client.getNetworkHandler().getConnection() != null) {
            client.getNetworkHandler().getConnection().disconnect(Text.literal(reason));
        }
    }
}
`,
    },
    {
      path: 'src/main/java/pl/deepglow/auto/AutoMiner.java',
      language: 'java',
      description: 'Automatyczny kopacz rud: wybór najlepszego kilofa, unikanie lawy, auto-log po obrażeniach, 4 tryby',
      content: `package pl.deepglow.auto;

import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.network.ClientPlayerEntity;
import net.minecraft.client.world.ClientWorld;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.Registries;
import net.minecraft.registry.tag.FluidTags;
import net.minecraft.registry.tag.ItemTags;
import net.minecraft.screen.slot.SlotActionType;
import net.minecraft.util.Hand;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;
import pl.deepglow.DeepGlowClient;
import pl.deepglow.config.ModConfig;

import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

public final class AutoMiner {
    private static final double REACH_DISTANCE = 4.3;
    private static final int DAMAGE_WINDOW_TICKS = 30;
    private static final int ORE_SCAN_RADIUS = 10;

    private static BlockPos currentTarget = null;
    private static BlockPos anchorPos = null;
    private static Direction miningDirection = Direction.NORTH;
    private static int branchTimer = 0;
    private static int branchSide = 1;
    private static int swapCooldown = 0;
    private static int stuckTicks = 0;
    private static Vec3d lastPlayerPos = null;

    private static ClientWorld trackedWorld = null;
    private static float lastHealth = -1.0f;
    private static float windowDamage = 0.0f;
    private static int damageWindowTimer = 0;

    private AutoMiner() {}

    public static void reset(MinecraftClient client) {
        currentTarget = null;
        anchorPos = null;
        lastPlayerPos = null;
        trackedWorld = null;
        lastHealth = -1.0f;
        windowDamage = 0.0f;
        damageWindowTimer = 0;
        stuckTicks = 0;
        swapCooldown = 0;
        branchTimer = 0;
        releaseMovementKeys(client);
    }

    public static void stop(MinecraftClient client) {
        currentTarget = null;
        anchorPos = null;
        stuckTicks = 0;
        releaseMovementKeys(client);
    }

    public static void releaseMovementKeys(MinecraftClient client) {
        if (client == null || client.options == null) return;
        client.options.forwardKey.setPressed(false);
        client.options.jumpKey.setPressed(false);
        client.options.sneakKey.setPressed(false);
    }

    public static void tick(MinecraftClient client) {
        ModConfig config = DeepGlowClient.CONFIG;
        if (config == null || client.player == null || client.world == null || client.interactionManager == null) {
            releaseMovementKeys(client);
            return;
        }

        if (trackedWorld != client.world) {
            trackedWorld = client.world;
            lastHealth = client.player.getHealth() + client.player.getAbsorptionAmount();
            windowDamage = 0.0f;
            damageWindowTimer = 0;
            anchorPos = null;
            currentTarget = null;
        }

        if (swapCooldown > 0) swapCooldown--;

        if (!config.minerEnabled) {
            if (currentTarget != null || anchorPos != null) {
                stop(client);
            }
            lastHealth = client.player.getHealth() + client.player.getAbsorptionAmount();
            return;
        }

        // 1. Ochrona przed obrażeniami (np. > 3 serca = 6 HP)
        if (checkDamageLogout(client, config)) {
            return;
        }

        if (client.currentScreen != null) {
            releaseMovementKeys(client);
            return;
        }

        ClientPlayerEntity player = client.player;
        ClientWorld world = client.world;

        if (anchorPos == null) {
            anchorPos = player.getBlockPos();
            miningDirection = player.getHorizontalFacing();
            branchTimer = 0;
        }

        // 2. Jeśli stoimy zbyt blisko lawy, zatrzymaj ruch
        if (config.minerAvoidLava && isLavaHazardAt(world, player.getBlockPos())) {
            releaseMovementKeys(client);
            currentTarget = null;
            return;
        }

        // 3. Wybierz cel kopania zgodnie z aktywnym trybem
        if (currentTarget == null || !isMineableTarget(world, currentTarget, config)) {
            currentTarget = pickNextTarget(world, player, config);
        }

        if (currentTarget == null) {
            if (!"nearest_ore".equals(config.minerMode) && (!config.minerAvoidLava || !isForwardUnsafe(world, player))) {
                client.options.forwardKey.setPressed(true);
                client.options.jumpKey.setPressed(player.horizontalCollision);
                checkStuck(player);
            } else {
                releaseMovementKeys(client);
            }
            return;
        }

        // 4. Wybierz najlepszy kilof z ekwipunku (pasek + plecak)
        if (config.minerAutoPickaxe) {
            selectBestPickaxe(client, world.getBlockState(currentTarget));
        }

        // 5. Obróć się w stronę celu
        Vec3d targetCenter = Vec3d.ofCenter(currentTarget);
        lookAt(player, targetCenter);

        double dist = player.getEyePos().distanceTo(targetCenter);
        if (dist > REACH_DISTANCE) {
            if (config.minerAvoidLava && isForwardUnsafe(world, player)) {
                releaseMovementKeys(client);
                currentTarget = null;
                return;
            }
            client.options.forwardKey.setPressed(true);
            client.options.jumpKey.setPressed(player.horizontalCollision);
            checkStuck(player);
            return;
        }

        releaseMovementKeys(client);
        stuckTicks = 0;

        Direction hitDir = getBestFace(player.getEyePos(), targetCenter);
        client.interactionManager.updateBlockBreakingProgress(currentTarget, hitDir);
        player.swingHand(Hand.MAIN_HAND);
    }

    private static boolean checkDamageLogout(MinecraftClient client, ModConfig config) {
        ClientPlayerEntity player = client.player;
        float currentHp = player.getHealth() + player.getAbsorptionAmount();

        if (damageWindowTimer > 0) {
            damageWindowTimer--;
            if (damageWindowTimer == 0) {
                windowDamage = 0.0f;
            }
        }

        if (lastHealth > 0.0f && currentHp < lastHealth) {
            float delta = lastHealth - currentHp;
            windowDamage += delta;
            damageWindowTimer = DAMAGE_WINDOW_TICKS;

            float thresholdHp = Math.max(0.5f, config.minerMaxDamageHearts) * 2.0f;
            if (config.minerLogoutOnDamage && (delta > thresholdHp || windowDamage > thresholdHp)) {
                float heartsLost = Math.max(delta, windowDamage) / 2.0f;
                config.minerEnabled = false;
                config.save();
                String reason = String.format(
                        Locale.ROOT,
                        "§c[DeepGlow Kopacz] §fOtrzymano %.1f serc obrażeń (limit: %.1f) — wylogowano dla bezpieczeństwa.",
                        heartsLost,
                        config.minerMaxDamageHearts
                );
                lastHealth = currentHp;
                windowDamage = 0.0f;
                AutoLogout.disconnect(client, reason);
                return true;
            }
        }

        lastHealth = currentHp;
        return false;
    }

    private static BlockPos pickNextTarget(ClientWorld world, ClientPlayerEntity player, ModConfig config) {
        String mode = config.minerMode != null ? config.minerMode : "nearest_ore";

        if ("nearest_ore".equals(mode)) {
            BlockPos ore = findNearestOre(world, player, config, ORE_SCAN_RADIUS);
            if (ore != null) return ore;
            return pickTunnelBlock(world, player, config, false);
        }

        BlockPos closeOre = findNearestOre(world, player, config, 4);
        if (closeOre != null) return closeOre;

        if ("tunnel_3x3".equals(mode)) {
            return pickTunnelBlock(world, player, config, true);
        }

        if ("branch_mine".equals(mode)) {
            branchTimer++;
            if (branchTimer >= 18) {
                branchTimer = 0;
                Direction branchDir = branchSide > 0 ? miningDirection.rotateYClockwise() : miningDirection.rotateYCounterclockwise();
                branchSide = -branchSide;
                BlockPos feet = player.getBlockPos().offset(branchDir, 1);
                BlockPos head = feet.up();
                if (isMineableTarget(world, head, config)) return head;
                if (isMineableTarget(world, feet, config)) return feet;
            }
            return pickTunnelBlock(world, player, config, false);
        }

        return pickTunnelBlock(world, player, config, false);
    }

    private static BlockPos findNearestOre(ClientWorld world, ClientPlayerEntity player, ModConfig config, int radius) {
        Set<String> targetIds = new HashSet<>(config.minerTargets);
        if (targetIds.isEmpty()) return null;

        BlockPos origin = player.getBlockPos();
        BlockPos best = null;
        double bestDistSq = Double.MAX_VALUE;
        BlockPos.Mutable cursor = new BlockPos.Mutable();

        for (int dx = -radius; dx <= radius; dx++) {
            for (int dy = -Math.min(6, radius); dy <= Math.min(6, radius); dy++) {
                for (int dz = -radius; dz <= radius; dz++) {
                    cursor.set(origin.getX() + dx, origin.getY() + dy, origin.getZ() + dz);
                    if (!world.isChunkLoaded(cursor.getX() >> 4, cursor.getZ() >> 4)) continue;

                    BlockState state = world.getBlockState(cursor);
                    if (state.isAir()) continue;
                    Identifier id = Registries.BLOCK.getId(state.getBlock());
                    if (!targetIds.contains(id.toString())) continue;
                    if (config.minerAvoidLava && hasAdjacentLava(world, cursor)) continue;

                    double distSq = player.getEyePos().squaredDistanceTo(Vec3d.ofCenter(cursor));
                    if (distSq < bestDistSq) {
                        bestDistSq = distSq;
                        best = cursor.toImmutable();
                    }
                }
            }
        }
        return best;
    }

    private static BlockPos pickTunnelBlock(ClientWorld world, ClientPlayerEntity player, ModConfig config, boolean wide3x3) {
        BlockPos base = player.getBlockPos();
        Direction forward = miningDirection;
        Direction right = forward.rotateYClockwise();

        int maxDepth = wide3x3 ? 2 : 3;
        for (int d = 1; d <= maxDepth; d++) {
            if (wide3x3) {
                for (int dy = 2; dy >= 0; dy--) {
                    for (int side = -1; side <= 1; side++) {
                        BlockPos pos = base.offset(forward, d).offset(right, side).up(dy);
                        if (isMineableTarget(world, pos, config)) return pos;
                    }
                }
            } else {
                BlockPos head = base.offset(forward, d).up();
                BlockPos feet = base.offset(forward, d);
                if (isMineableTarget(world, head, config)) return head;
                if (isMineableTarget(world, feet, config)) return feet;
            }
        }

        return null;
    }

    private static boolean isMineableTarget(ClientWorld world, BlockPos pos, ModConfig config) {
        if (!world.isChunkLoaded(pos.getX() >> 4, pos.getZ() >> 4)) return false;
        BlockState state = world.getBlockState(pos);
        if (state.isAir()) return false;
        Block block = state.getBlock();
        if (block == Blocks.BEDROCK || block == Blocks.WATER || block == Blocks.LAVA) return false;
        if (!state.getFluidState().isEmpty()) return false;
        if (state.getHardness(world, pos) < 0.0f) return false;
        if (config.minerAvoidLava && hasAdjacentLava(world, pos)) return false;
        return true;
    }

    private static boolean hasAdjacentLava(ClientWorld world, BlockPos pos) {
        for (Direction dir : Direction.values()) {
            BlockPos neighbor = pos.offset(dir);
            if (!world.isChunkLoaded(neighbor.getX() >> 4, neighbor.getZ() >> 4)) continue;
            if (world.getFluidState(neighbor).isIn(FluidTags.LAVA)
                    || world.getBlockState(neighbor).getBlock() == Blocks.LAVA) {
                return true;
            }
        }
        return false;
    }

    private static boolean isLavaHazardAt(ClientWorld world, BlockPos pos) {
        return world.getFluidState(pos).isIn(FluidTags.LAVA)
                || world.getFluidState(pos.down()).isIn(FluidTags.LAVA)
                || world.getFluidState(pos.up()).isIn(FluidTags.LAVA);
    }

    private static boolean isForwardUnsafe(ClientWorld world, ClientPlayerEntity player) {
        Direction dir = player.getHorizontalFacing();
        BlockPos front = player.getBlockPos().offset(dir);
        return isLavaHazardAt(world, front)
                || hasAdjacentLava(world, front)
                || (world.isAir(front.down()) && world.isAir(front.down(2)) && world.isAir(front.down(3)));
    }

    private static void checkStuck(ClientPlayerEntity player) {
        Vec3d current = new Vec3d(player.getX(), player.getY(), player.getZ());
        if (lastPlayerPos != null && current.squaredDistanceTo(lastPlayerPos) < 0.002) {
            stuckTicks++;
            if (stuckTicks > 35) {
                currentTarget = null;
                stuckTicks = 0;
            }
        } else {
            stuckTicks = 0;
        }
        lastPlayerPos = current;
    }

    private static void selectBestPickaxe(MinecraftClient client, BlockState targetState) {
        ClientPlayerEntity player = client.player;
        if (player == null || client.interactionManager == null) return;

        int bestHotbarSlot = -1;
        float bestHotbarScore = -1.0f;

        for (int i = 0; i < 9; i++) {
            float score = scorePickaxe(player.getInventory().getStack(i), targetState);
            if (score > bestHotbarScore) {
                bestHotbarScore = score;
                bestHotbarSlot = i;
            }
        }

        if (swapCooldown <= 0) {
            int bestInvSlot = -1;
            float bestInvScore = bestHotbarScore + 1.0f;
            for (int i = 9; i < 36; i++) {
                float score = scorePickaxe(player.getInventory().getStack(i), targetState);
                if (score > bestInvScore) {
                    bestInvScore = score;
                    bestInvSlot = i;
                }
            }
            if (bestInvSlot != -1) {
                int targetHotbar = bestHotbarSlot >= 0 ? bestHotbarSlot : ${getSelectedSlotExpr};
                client.interactionManager.clickSlot(
                        player.playerScreenHandler.syncId,
                        bestInvSlot,
                        targetHotbar,
                        SlotActionType.SWAP,
                        player
                );
                ${setSelectedSlotStmt('targetHotbar')}
                swapCooldown = 12;
                return;
            }
        }

        if (bestHotbarSlot >= 0 && bestHotbarSlot != ${getSelectedSlotExpr}) {
            ${setSelectedSlotStmt('bestHotbarSlot')}
        }
    }

    private static float scorePickaxe(ItemStack stack, BlockState targetState) {
        if (stack == null || stack.isEmpty()) return -1.0f;
        String path = Registries.ITEM.getId(stack.getItem()).getPath();
        boolean isPickaxe = stack.isIn(ItemTags.PICKAXES) || path.endsWith("_pickaxe");
        if (!isPickaxe) return -1.0f;

        if (stack.isDamageable()) {
            int remaining = stack.getMaxDamage() - stack.getDamage();
            if (remaining <= 4) return -1.0f;
        }

        float speed = stack.getMiningSpeedMultiplier(targetState);
        float tierBonus = switch (path) {
            case "netherite_pickaxe" -> 120.0f;
            case "diamond_pickaxe" -> 90.0f;
            case "iron_pickaxe" -> 60.0f;
            case "copper_pickaxe" -> 45.0f;
            case "stone_pickaxe" -> 35.0f;
            case "golden_pickaxe" -> 25.0f;
            case "wooden_pickaxe" -> 15.0f;
            default -> 40.0f;
        };

        float durabilityBonus = stack.isDamageable()
                ? (stack.getMaxDamage() - stack.getDamage()) / (float) Math.max(1, stack.getMaxDamage())
                : 1.0f;
        return tierBonus + speed + durabilityBonus * 2.0f;
    }

    private static void lookAt(ClientPlayerEntity player, Vec3d target) {
        double dx = target.x - player.getX();
        double dy = target.y - player.getEyeY();
        double dz = target.z - player.getZ();
        double distXZ = Math.sqrt(dx * dx + dz * dz);
        float yaw = (float) (Math.toDegrees(Math.atan2(dz, dx)) - 90.0);
        float pitch = (float) -Math.toDegrees(Math.atan2(dy, distXZ));
        player.setYaw(yaw);
        player.setPitch(MathHelper.clamp(pitch, -90.0f, 90.0f));
    }

    private static Direction getBestFace(Vec3d eye, Vec3d blockCenter) {
        double dx = eye.x - blockCenter.x;
        double dy = eye.y - blockCenter.y;
        double dz = eye.z - blockCenter.z;
        double ax = Math.abs(dx);
        double ay = Math.abs(dy);
        double az = Math.abs(dz);
        if (ay >= ax && ay >= az) {
            return dy >= 0 ? Direction.UP : Direction.DOWN;
        }
        if (ax >= az) {
            return dx >= 0 ? Direction.EAST : Direction.WEST;
        }
        return dz >= 0 ? Direction.SOUTH : Direction.NORTH;
    }
}
`,
    },
    ...(config.mcVersion === '1.21.11'
      ? [
          {
            path: 'src/main/java/pl/deepglow/mixin/WorldRendererMixin.java',
            language: 'java' as const,
            description: 'Mixin podpinający renderer podświetlenia pod WorldRenderer.render w MC 1.21.11',
            content: `package pl.deepglow.mixin;

import com.mojang.blaze3d.buffers.GpuBufferSlice;
import net.minecraft.client.render.Camera;
import net.minecraft.client.render.RenderTickCounter;
import net.minecraft.client.render.WorldRenderer;
import net.minecraft.client.util.ObjectAllocator;
import org.joml.Matrix4f;
import org.joml.Vector4f;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import pl.deepglow.render.UndergroundHighlighter;

@Mixin(WorldRenderer.class)
public class WorldRendererMixin {
    @Inject(method = "render", at = @At("RETURN"))
    private void deepglow$renderHighlights(
            ObjectAllocator allocator,
            RenderTickCounter tickCounter,
            boolean renderBlockOutline,
            Camera camera,
            Matrix4f positionMatrix,
            Matrix4f basicProjectionMatrix,
            Matrix4f projectionMatrix,
            GpuBufferSlice fogBuffer,
            Vector4f fogColor,
            boolean renderSky,
            CallbackInfo ci
    ) {
        UndergroundHighlighter.render(tickCounter, camera, positionMatrix);
    }
}
`,
          },
        ]
      : []),
    {
      path: 'src/main/java/pl/deepglow/render/UndergroundHighlighter.java',
      language: 'java',
      description: 'Skaner bloków pod ziemią i renderer X-ray (obrys / wypełnienie)',
      content:
        config.mcVersion === '1.21.11'
          ? `package pl.deepglow.render;

import com.mojang.blaze3d.pipeline.BlendFunction;
import com.mojang.blaze3d.pipeline.RenderPipeline;
import com.mojang.blaze3d.platform.DepthTestFunction;
import com.mojang.blaze3d.vertex.VertexFormat;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.ChestBlock;
import net.minecraft.block.ShulkerBoxBlock;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.block.entity.ChestBlockEntity;
import net.minecraft.block.entity.ShulkerBoxBlockEntity;
import net.minecraft.block.enums.ChestType;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gl.RenderPipelines;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.render.Camera;
import net.minecraft.client.render.RenderLayer;
import net.minecraft.client.render.RenderSetup;
import net.minecraft.client.render.RenderTickCounter;
import net.minecraft.client.render.VertexConsumer;
import net.minecraft.client.render.VertexConsumerProvider;
import net.minecraft.client.render.VertexFormats;
import net.minecraft.client.util.math.MatrixStack;
import net.minecraft.client.world.ClientWorld;
import net.minecraft.registry.Registries;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.Heightmap;
import org.joml.Matrix4f;
import pl.deepglow.DeepGlowClient;
import pl.deepglow.config.ModConfig;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class UndergroundHighlighter {
    private static final List<CachedBox> CACHED_BLOCKS = new ArrayList<>();
    private static final int MAX_CACHED_BOXES = 6000;

    private record CachedBox(float minX, float minY, float minZ, float maxX, float maxY, float maxZ, float[] rgb) {}

    private static final class Layers {
        private static final RenderPipeline FILL_XRAY_PIPELINE = RenderPipelines.register(
                RenderPipeline.builder(RenderPipelines.POSITION_COLOR_SNIPPET)
                        .withLocation(Identifier.of(DeepGlowClient.MOD_ID, "pipeline/box_fill_xray"))
                        .withVertexFormat(VertexFormats.POSITION_COLOR, VertexFormat.DrawMode.QUADS)
                        .withBlend(BlendFunction.TRANSLUCENT)
                        .withCull(false)
                        .withDepthWrite(false)
                        .withDepthTestFunction(DepthTestFunction.NO_DEPTH_TEST)
                        .build()
        );

        private static final RenderPipeline FILL_DEPTH_PIPELINE = RenderPipelines.register(
                RenderPipeline.builder(RenderPipelines.POSITION_COLOR_SNIPPET)
                        .withLocation(Identifier.of(DeepGlowClient.MOD_ID, "pipeline/box_fill_depth"))
                        .withVertexFormat(VertexFormats.POSITION_COLOR, VertexFormat.DrawMode.QUADS)
                        .withBlend(BlendFunction.TRANSLUCENT)
                        .withCull(false)
                        .withDepthWrite(false)
                        .withDepthTestFunction(DepthTestFunction.LEQUAL_DEPTH_TEST)
                        .build()
        );

        private static final RenderPipeline LINES_XRAY_PIPELINE = RenderPipelines.register(
                RenderPipeline.builder(RenderPipelines.POSITION_COLOR_SNIPPET)
                        .withLocation(Identifier.of(DeepGlowClient.MOD_ID, "pipeline/box_lines_xray"))
                        .withVertexFormat(VertexFormats.POSITION_COLOR, VertexFormat.DrawMode.DEBUG_LINES)
                        .withBlend(BlendFunction.TRANSLUCENT)
                        .withCull(false)
                        .withDepthWrite(false)
                        .withDepthTestFunction(DepthTestFunction.NO_DEPTH_TEST)
                        .build()
        );

        private static final RenderPipeline LINES_DEPTH_PIPELINE = RenderPipelines.register(
                RenderPipeline.builder(RenderPipelines.POSITION_COLOR_SNIPPET)
                        .withLocation(Identifier.of(DeepGlowClient.MOD_ID, "pipeline/box_lines_depth"))
                        .withVertexFormat(VertexFormats.POSITION_COLOR, VertexFormat.DrawMode.DEBUG_LINES)
                        .withBlend(BlendFunction.TRANSLUCENT)
                        .withCull(false)
                        .withDepthWrite(false)
                        .withDepthTestFunction(DepthTestFunction.LEQUAL_DEPTH_TEST)
                        .build()
        );

        static final RenderLayer FILL_XRAY = RenderLayer.of(
                "deepglow_fill_xray",
                RenderSetup.builder(FILL_XRAY_PIPELINE).expectedBufferSize(1 << 16).translucent().build()
        );

        static final RenderLayer FILL_DEPTH = RenderLayer.of(
                "deepglow_fill_depth",
                RenderSetup.builder(FILL_DEPTH_PIPELINE).expectedBufferSize(1 << 16).translucent().build()
        );

        static final RenderLayer LINES_XRAY = RenderLayer.of(
                "deepglow_lines_xray",
                RenderSetup.builder(LINES_XRAY_PIPELINE).expectedBufferSize(1 << 16).translucent().build()
        );

        static final RenderLayer LINES_DEPTH = RenderLayer.of(
                "deepglow_lines_depth",
                RenderSetup.builder(LINES_DEPTH_PIPELINE).expectedBufferSize(1 << 16).translucent().build()
        );
    }

    public static void invalidateCache() {
        CACHED_BLOCKS.clear();
    }

    public static boolean isUnderground(ClientWorld world, BlockPos pos, ModConfig config) {
        if ("all".equals(config.undergroundMode)) {
            return true;
        }
        boolean belowYLimit = pos.getY() <= config.maxY;
        if ("below_y".equals(config.undergroundMode)) {
            return belowYLimit;
        }
        int surfaceY = world.getTopY(Heightmap.Type.WORLD_SURFACE, pos.getX(), pos.getZ());
        boolean buriedUnderTerrain = pos.getY() < surfaceY - 1
                && !world.isSkyVisible(pos.up())
                && hasSolidCoverAbove(world, pos, surfaceY);
        if ("both".equals(config.undergroundMode)) {
            return belowYLimit && buriedUnderTerrain;
        }
        return buriedUnderTerrain;
    }

    private static boolean hasSolidCoverAbove(ClientWorld world, BlockPos pos, int surfaceY) {
        BlockPos.Mutable check = pos.mutableCopy();
        int maxWorldY = world.getTopYInclusive();
        int limitY = Math.min(surfaceY, maxWorldY);
        for (int y = pos.getY() + 1; y <= limitY; y++) {
            check.setY(y);
            BlockState above = world.getBlockState(check);
            if (above.isAir()) continue;
            if (above.isOpaqueFullCube()
                    || above.isSideSolidFullSquare(world, check, Direction.DOWN)
                    || isChestLike(above)
                    || above.getBlock() instanceof ShulkerBoxBlock) {
                return true;
            }
        }
        return false;
    }

    private static boolean isChestLike(BlockState state) {
        return state.getBlock() instanceof ChestBlock
                || (state.contains(ChestBlock.CHEST_TYPE) && state.contains(ChestBlock.FACING));
    }

    private static CachedBox createSingleChestBox(BlockPos pos, float[] rgb) {
        return new CachedBox(
                pos.getX() + 0.0625f, pos.getY(), pos.getZ() + 0.0625f,
                pos.getX() + 0.9375f, pos.getY() + 0.875f, pos.getZ() + 0.9375f,
                rgb
        );
    }

    private static CachedBox createDoubleChestBox(BlockPos first, BlockPos second, float[] rgb) {
        float minX = Math.min(first.getX(), second.getX()) + 0.0625f;
        float maxX = Math.max(first.getX(), second.getX()) + 0.9375f;
        float minZ = Math.min(first.getZ(), second.getZ()) + 0.0625f;
        float maxZ = Math.max(first.getZ(), second.getZ()) + 0.9375f;
        float minY = first.getY();
        float maxY = first.getY() + 0.875f;
        return new CachedBox(minX, minY, minZ, maxX, maxY, maxZ, rgb);
    }

    public static void rescan(MinecraftClient client) {
        ClientWorld world = client.world;
        ModConfig config = DeepGlowClient.CONFIG;
        if (world == null || client.player == null || config.highlightedBlocks.isEmpty()) {
            CACHED_BLOCKS.clear();
            return;
        }

        Map<Block, float[]> targets = new HashMap<>();
        float[] chestFallbackRgb = null;
        float[] shulkerFallbackRgb = null;

        for (Map.Entry<String, String> entry : config.highlightedBlocks.entrySet()) {
            String key = entry.getKey();
            float[] rgb = ModConfig.hexToRgb(entry.getValue());
            if ("minecraft:chest".equals(key)) {
                chestFallbackRgb = rgb;
            } else if ("minecraft:shulker_box".equals(key)) {
                shulkerFallbackRgb = rgb;
            }

            Identifier id = Identifier.tryParse(key);
            if (id == null) continue;
            Block block = Registries.BLOCK.get(id);
            if (block != null && block != Blocks.AIR) {
                targets.put(block, rgb);
            }
        }

        if (chestFallbackRgb != null) {
            targets.putIfAbsent(Blocks.CHEST, chestFallbackRgb);
            targets.putIfAbsent(Blocks.TRAPPED_CHEST, chestFallbackRgb);
            for (Block block : Registries.BLOCK) {
                Identifier id = Registries.BLOCK.getId(block);
                String path = id.getPath();
                if ("copper_chest".equals(path) || path.endsWith("_copper_chest")) {
                    targets.putIfAbsent(block, chestFallbackRgb);
                }
            }
        }

        if (shulkerFallbackRgb != null) {
            for (Block block : Registries.BLOCK) {
                if (block instanceof ShulkerBoxBlock) {
                    targets.putIfAbsent(block, shulkerFallbackRgb);
                }
            }
        }

        if (targets.isEmpty() && chestFallbackRgb == null && shulkerFallbackRgb == null) {
            CACHED_BLOCKS.clear();
            return;
        }

        int radius = Math.max(8, Math.min(64, config.scanRadius));
        BlockPos origin = client.player.getBlockPos();
        int minY = world.getBottomY();
        int maxWorldY = world.getTopYInclusive();
        boolean scanFullHeight = "buried".equals(config.undergroundMode) || "all".equals(config.undergroundMode);
        int maxY = Math.min(maxWorldY, scanFullHeight ? maxWorldY : config.maxY);

        List<CachedBox> found = new ArrayList<>();
        Set<BlockPos> visitedChests = new HashSet<>();
        BlockPos.Mutable cursor = new BlockPos.Mutable();

        for (int r = 0; r <= radius; r++) {
            for (int dx = -r; dx <= r; dx++) {
                int dzStep = (Math.abs(dx) == r) ? 1 : Math.max(1, 2 * r);
                for (int dz = -r; dz <= r; dz += dzStep) {
                    int wx = origin.getX() + dx;
                    int wz = origin.getZ() + dz;
                    if (!world.isChunkLoaded(wx >> 4, wz >> 4)) continue;

                    int top = Math.min(maxY, Math.max(minY, world.getTopY(Heightmap.Type.WORLD_SURFACE, wx, wz)));
                    for (int wy = minY; wy <= top; wy++) {
                        cursor.set(wx, wy, wz);
                        BlockState state = world.getBlockState(cursor);
                        if (state.isAir()) continue;

                        Block block = state.getBlock();
                        float[] rgb = targets.get(block);

                        if (rgb == null && state.hasBlockEntity()) {
                            if (shulkerFallbackRgb != null && block instanceof ShulkerBoxBlock) {
                                rgb = shulkerFallbackRgb;
                            } else if (shulkerFallbackRgb != null || chestFallbackRgb != null) {
                                BlockEntity be = world.getBlockEntity(cursor);
                                if (shulkerFallbackRgb != null && be instanceof ShulkerBoxBlockEntity) {
                                    rgb = shulkerFallbackRgb;
                                } else if (chestFallbackRgb != null && be instanceof ChestBlockEntity) {
                                    rgb = chestFallbackRgb;
                                }
                            }
                        }

                        if (rgb == null) continue;

                        if (isChestLike(state)) {
                            BlockPos posImmutable = cursor.toImmutable();
                            if (visitedChests.contains(posImmutable)) continue;

                            ChestType chestType = state.get(ChestBlock.CHEST_TYPE);
                            if (chestType != ChestType.SINGLE) {
                                Direction facing = state.get(ChestBlock.FACING);
                                Direction toOther = ChestBlock.getFacing(state);
                                BlockPos otherPos = posImmutable.offset(toOther);
                                ChestType oppositeType = (chestType == ChestType.LEFT) ? ChestType.RIGHT : ChestType.LEFT;

                                boolean paired = false;
                                if (world.isChunkLoaded(otherPos.getX() >> 4, otherPos.getZ() >> 4)) {
                                    BlockState otherState = world.getBlockState(otherPos);
                                    if (otherState.getBlock() == block
                                            && otherState.contains(ChestBlock.CHEST_TYPE)
                                            && otherState.contains(ChestBlock.FACING)
                                            && otherState.get(ChestBlock.CHEST_TYPE) == oppositeType
                                            && otherState.get(ChestBlock.FACING) == facing) {
                                        paired = true;
                                    }
                                }

                                if (paired) {
                                    visitedChests.add(posImmutable);
                                    visitedChests.add(otherPos);
                                    if (isUnderground(world, posImmutable, config) || isUnderground(world, otherPos, config)) {
                                        found.add(createDoubleChestBox(posImmutable, otherPos, rgb));
                                    }
                                } else if (isUnderground(world, posImmutable, config)) {
                                    visitedChests.add(posImmutable);
                                    found.add(createSingleChestBox(posImmutable, rgb));
                                }
                            } else if (isUnderground(world, posImmutable, config)) {
                                visitedChests.add(posImmutable);
                                found.add(createSingleChestBox(posImmutable, rgb));
                            }
                        } else if (isUnderground(world, cursor, config)) {
                            if (block == Blocks.ENDER_CHEST) {
                                found.add(createSingleChestBox(cursor, rgb));
                            } else {
                                found.add(new CachedBox(
                                        wx, wy, wz,
                                        wx + 1.0f, wy + 1.0f, wz + 1.0f,
                                        rgb
                                ));
                            }
                        }

                        if (found.size() >= MAX_CACHED_BOXES) {
                            CACHED_BLOCKS.clear();
                            CACHED_BLOCKS.addAll(found);
                            return;
                        }
                    }
                }
            }
        }

        CACHED_BLOCKS.clear();
        CACHED_BLOCKS.addAll(found);
    }

    public static void render(RenderTickCounter tickCounter, Camera camera, Matrix4f positionMatrix) {
        MinecraftClient client = MinecraftClient.getInstance();
        ModConfig config = DeepGlowClient.CONFIG;
        if (config == null || client.world == null || camera == null || positionMatrix == null) {
            return;
        }

        boolean drawBlocks = config.enabled && !CACHED_BLOCKS.isEmpty();
        boolean drawPlayers = config.highlightPlayers && client.world.getPlayers().size() > 1;
        if (!drawBlocks && !drawPlayers) {
            return;
        }

        Vec3d camPos = camera.getCameraPos();
        MatrixStack matrices = new MatrixStack();
        matrices.multiplyPositionMatrix(positionMatrix);
        matrices.translate(-camPos.x, -camPos.y, -camPos.z);
        Matrix4f matrix = matrices.peek().getPositionMatrix();

        VertexConsumerProvider.Immediate consumers = client.getBufferBuilders().getEntityVertexConsumers();
        float tickProgress = tickCounter.getTickProgress(true);
        float[] playerRgb = ModConfig.hexToRgb(config.playersColor);

        if ("filled".equals(config.highlightStyle) || "both".equals(config.highlightStyle)) {
            RenderLayer fillLayer = config.throughWalls ? Layers.FILL_XRAY : Layers.FILL_DEPTH;
            VertexConsumer fillConsumer = consumers.getBuffer(fillLayer);
            float alpha = Math.max(0.05f, Math.min(0.65f, config.fillOpacity));
            if (drawBlocks) {
                for (CachedBox entry : CACHED_BLOCKS) {
                    float[] rgb = entry.rgb;
                    addBoxQuads(fillConsumer, matrix,
                            entry.minX - 0.002f, entry.minY - 0.002f, entry.minZ - 0.002f,
                            entry.maxX + 0.002f, entry.maxY + 0.002f, entry.maxZ + 0.002f,
                            rgb[0], rgb[1], rgb[2], alpha);
                }
            }
            if (drawPlayers && client.player != null) {
                double maxDistSq = (double) config.playerScanRadius * config.playerScanRadius;
                double expand = Math.max(0.0f, Math.min(1.0f, config.playerBoxExpand));
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    if (client.player.squaredDistanceTo(p) > maxDistSq) continue;
                    double px = MathHelper.lerp(tickProgress, p.lastX, p.getX());
                    double py = MathHelper.lerp(tickProgress, p.lastY, p.getY());
                    double pz = MathHelper.lerp(tickProgress, p.lastZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(expand);
                    addBoxQuads(fillConsumer, matrix, (float) box.minX, (float) box.minY, (float) box.minZ,
                            (float) box.maxX, (float) box.maxY, (float) box.maxZ,
                            playerRgb[0], playerRgb[1], playerRgb[2], Math.max(0.14f, alpha));
                }
            }
            consumers.draw(fillLayer);
        }

        if ("outline".equals(config.highlightStyle) || "both".equals(config.highlightStyle)) {
            RenderLayer linesLayer = config.throughWalls ? Layers.LINES_XRAY : Layers.LINES_DEPTH;
            VertexConsumer lineConsumer = consumers.getBuffer(linesLayer);
            if (drawBlocks) {
                for (CachedBox entry : CACHED_BLOCKS) {
                    float[] rgb = entry.rgb;
                    addBoxEdges(lineConsumer, matrix,
                            entry.minX - 0.004f, entry.minY - 0.004f, entry.minZ - 0.004f,
                            entry.maxX + 0.004f, entry.maxY + 0.004f, entry.maxZ + 0.004f,
                            rgb[0], rgb[1], rgb[2], 0.95f);
                }
            }
            if (drawPlayers && client.player != null) {
                double maxDistSq = (double) config.playerScanRadius * config.playerScanRadius;
                double expand = Math.max(0.0f, Math.min(1.0f, config.playerBoxExpand));
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    if (client.player.squaredDistanceTo(p) > maxDistSq) continue;
                    double px = MathHelper.lerp(tickProgress, p.lastX, p.getX());
                    double py = MathHelper.lerp(tickProgress, p.lastY, p.getY());
                    double pz = MathHelper.lerp(tickProgress, p.lastZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(expand);
                    addBoxEdges(lineConsumer, matrix, (float) box.minX, (float) box.minY, (float) box.minZ,
                            (float) box.maxX, (float) box.maxY, (float) box.maxZ,
                            playerRgb[0], playerRgb[1], playerRgb[2], 1.0f);
                }
            }
            consumers.draw(linesLayer);
        }
    }

    private static void addBoxEdges(VertexConsumer buf, Matrix4f matrix,
                                    float x1, float y1, float z1,
                                    float x2, float y2, float z2,
                                    float r, float g, float b, float a) {
        line(buf, matrix, x1, y1, z1, x2, y1, z1, r, g, b, a);
        line(buf, matrix, x2, y1, z1, x2, y1, z2, r, g, b, a);
        line(buf, matrix, x2, y1, z2, x1, y1, z2, r, g, b, a);
        line(buf, matrix, x1, y1, z2, x1, y1, z1, r, g, b, a);

        line(buf, matrix, x1, y2, z1, x2, y2, z1, r, g, b, a);
        line(buf, matrix, x2, y2, z1, x2, y2, z2, r, g, b, a);
        line(buf, matrix, x2, y2, z2, x1, y2, z2, r, g, b, a);
        line(buf, matrix, x1, y2, z2, x1, y2, z1, r, g, b, a);

        line(buf, matrix, x1, y1, z1, x1, y2, z1, r, g, b, a);
        line(buf, matrix, x2, y1, z1, x2, y2, z1, r, g, b, a);
        line(buf, matrix, x2, y1, z2, x2, y2, z2, r, g, b, a);
        line(buf, matrix, x1, y1, z2, x1, y2, z2, r, g, b, a);
    }

    private static void line(VertexConsumer buf, Matrix4f matrix,
                             float x1, float y1, float z1,
                             float x2, float y2, float z2,
                             float r, float g, float b, float a) {
        buf.vertex(matrix, x1, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z2).color(r, g, b, a);
    }

    private static void addBoxQuads(VertexConsumer buf, Matrix4f matrix,
                                    float x1, float y1, float z1,
                                    float x2, float y2, float z2,
                                    float r, float g, float b, float a) {
        buf.vertex(matrix, x1, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x2, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x2, y1, z2).color(r, g, b, a);
        buf.vertex(matrix, x1, y1, z2).color(r, g, b, a);

        buf.vertex(matrix, x1, y2, z2).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z2).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z1).color(r, g, b, a);
        buf.vertex(matrix, x1, y2, z1).color(r, g, b, a);

        buf.vertex(matrix, x1, y1, z2).color(r, g, b, a);
        buf.vertex(matrix, x2, y1, z2).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z2).color(r, g, b, a);
        buf.vertex(matrix, x1, y2, z2).color(r, g, b, a);

        buf.vertex(matrix, x2, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x1, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x1, y2, z1).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z1).color(r, g, b, a);

        buf.vertex(matrix, x1, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x1, y1, z2).color(r, g, b, a);
        buf.vertex(matrix, x1, y2, z2).color(r, g, b, a);
        buf.vertex(matrix, x1, y2, z1).color(r, g, b, a);

        buf.vertex(matrix, x2, y1, z2).color(r, g, b, a);
        buf.vertex(matrix, x2, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z1).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z2).color(r, g, b, a);
    }
}
`
          : `package pl.deepglow.render;

import com.mojang.blaze3d.systems.RenderSystem;
import net.fabricmc.fabric.api.client.rendering.v1.WorldRenderContext;
import net.fabricmc.fabric.api.client.rendering.v1.WorldRenderEvents;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.block.ChestBlock;
import net.minecraft.block.ShulkerBoxBlock;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.block.entity.ChestBlockEntity;
import net.minecraft.block.entity.ShulkerBoxBlockEntity;
import net.minecraft.block.enums.ChestType;
import net.minecraft.client.MinecraftClient;
${shaderImports}
import net.minecraft.client.render.BufferBuilder;
import net.minecraft.client.render.BufferRenderer;
import net.minecraft.client.render.Camera;
import net.minecraft.client.render.Tessellator;
import net.minecraft.client.render.VertexFormat;
import net.minecraft.client.render.VertexFormats;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.util.math.MatrixStack;
import net.minecraft.client.world.ClientWorld;
import net.minecraft.registry.Registries;
import net.minecraft.util.Identifier;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Box;
import net.minecraft.util.math.Direction;
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.Heightmap;
import org.joml.Matrix4f;
import pl.deepglow.DeepGlowClient;
import pl.deepglow.config.ModConfig;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class UndergroundHighlighter {
    private static final List<CachedBox> CACHED_BLOCKS = new ArrayList<>();
    private static final int MAX_CACHED_BOXES = 6000;

    private record CachedBox(float minX, float minY, float minZ, float maxX, float maxY, float maxZ, float[] rgb) {}

    public static void register() {
        WorldRenderEvents.LAST.register(UndergroundHighlighter::renderHighlightedBlocks);
    }

    public static void invalidateCache() {
        CACHED_BLOCKS.clear();
    }

    /**
     * Sprawdza, czy blok znajduje się faktycznie pod ziemią zgodnie z regułą w configu.
     * Dzięki temu bloki odsłonięte na powierzchni (widzące niebo) są pomijane.
     */
    public static boolean isUnderground(ClientWorld world, BlockPos pos, ModConfig config) {
        if ("all".equals(config.undergroundMode)) {
            return true;
        }

        boolean belowYLimit = pos.getY() <= config.maxY;

        if ("below_y".equals(config.undergroundMode)) {
            return belowYLimit;
        }

        int surfaceY = world.getTopY(Heightmap.Type.WORLD_SURFACE, pos.getX(), pos.getZ());
        boolean buriedUnderTerrain = pos.getY() < surfaceY - 1
                && !world.isSkyVisible(pos.up())
                && hasSolidCoverAbove(world, pos, surfaceY);

        if ("both".equals(config.undergroundMode)) {
            return belowYLimit && buriedUnderTerrain;
        }

        // Tryb domyślny: "buried" — tylko zakopane bloki bez dostępu do nieba
        return buriedUnderTerrain;
    }

    private static boolean hasSolidCoverAbove(ClientWorld world, BlockPos pos, int surfaceY) {
        BlockPos.Mutable check = pos.mutableCopy();
        int maxWorldY = ${config.mcVersion === '1.21.4' ? 'world.getTopYInclusive()' : 'world.getTopY() - 1'};
        int limitY = Math.min(surfaceY, maxWorldY);
        for (int y = pos.getY() + 1; y <= limitY; y++) {
            check.setY(y);
            BlockState above = world.getBlockState(check);
            if (above.isAir()) continue;
            if (above.isOpaqueFullCube(${config.mcVersion === '1.21.4' ? '' : 'world, check'})
                    || above.isSideSolidFullSquare(world, check, Direction.DOWN)
                    || isChestLike(above)
                    || above.getBlock() instanceof ShulkerBoxBlock) {
                return true;
            }
        }
        return false;
    }

    private static boolean isChestLike(BlockState state) {
        return state.getBlock() instanceof ChestBlock
                || (state.contains(ChestBlock.CHEST_TYPE) && state.contains(ChestBlock.FACING));
    }

    private static CachedBox createSingleChestBox(BlockPos pos, float[] rgb) {
        return new CachedBox(
                pos.getX() + 0.0625f, pos.getY(), pos.getZ() + 0.0625f,
                pos.getX() + 0.9375f, pos.getY() + 0.875f, pos.getZ() + 0.9375f,
                rgb
        );
    }

    private static CachedBox createDoubleChestBox(BlockPos first, BlockPos second, float[] rgb) {
        float minX = Math.min(first.getX(), second.getX()) + 0.0625f;
        float maxX = Math.max(first.getX(), second.getX()) + 0.9375f;
        float minZ = Math.min(first.getZ(), second.getZ()) + 0.0625f;
        float maxZ = Math.max(first.getZ(), second.getZ()) + 0.9375f;
        float minY = first.getY();
        float maxY = first.getY() + 0.875f;
        return new CachedBox(minX, minY, minZ, maxX, maxY, maxZ, rgb);
    }

    public static void rescan(MinecraftClient client) {
        ClientWorld world = client.world;
        ModConfig config = DeepGlowClient.CONFIG;
        if (world == null || client.player == null || config.highlightedBlocks.isEmpty()) {
            CACHED_BLOCKS.clear();
            return;
        }

        Map<Block, float[]> targets = new HashMap<>();
        float[] chestFallbackRgb = null;
        float[] shulkerFallbackRgb = null;

        for (Map.Entry<String, String> entry : config.highlightedBlocks.entrySet()) {
            String key = entry.getKey();
            float[] rgb = ModConfig.hexToRgb(entry.getValue());
            if ("minecraft:chest".equals(key)) {
                chestFallbackRgb = rgb;
            } else if ("minecraft:shulker_box".equals(key)) {
                shulkerFallbackRgb = rgb;
            }

            Identifier id = ${parseIdExpr('key')};
            if (id == null) continue;
            Block block = Registries.BLOCK.get(id);
            if (block != null && block != Blocks.AIR) {
                targets.put(block, rgb);
            }
        }

        if (chestFallbackRgb != null) {
            targets.putIfAbsent(Blocks.CHEST, chestFallbackRgb);
            targets.putIfAbsent(Blocks.TRAPPED_CHEST, chestFallbackRgb);
            for (Block block : Registries.BLOCK) {
                Identifier id = Registries.BLOCK.getId(block);
                String path = id.getPath();
                if ("copper_chest".equals(path) || path.endsWith("_copper_chest")) {
                    targets.putIfAbsent(block, chestFallbackRgb);
                }
            }
        }

        if (shulkerFallbackRgb != null) {
            for (Block block : Registries.BLOCK) {
                if (block instanceof ShulkerBoxBlock) {
                    targets.putIfAbsent(block, shulkerFallbackRgb);
                }
            }
        }

        if (targets.isEmpty() && chestFallbackRgb == null && shulkerFallbackRgb == null) {
            CACHED_BLOCKS.clear();
            return;
        }

        int radius = Math.max(8, Math.min(64, config.scanRadius));
        BlockPos origin = client.player.getBlockPos();
        int minY = world.getBottomY();
        int maxWorldY = ${config.mcVersion === '1.21.4' ? 'world.getTopYInclusive()' : 'world.getTopY() - 1'};
        boolean scanFullHeight = "buried".equals(config.undergroundMode) || "all".equals(config.undergroundMode);
        int maxY = Math.min(maxWorldY, scanFullHeight ? maxWorldY : config.maxY);

        List<CachedBox> found = new ArrayList<>();
        Set<BlockPos> visitedChests = new HashSet<>();
        BlockPos.Mutable cursor = new BlockPos.Mutable();

        for (int r = 0; r <= radius; r++) {
            for (int dx = -r; dx <= r; dx++) {
                int dzStep = (Math.abs(dx) == r) ? 1 : Math.max(1, 2 * r);
                for (int dz = -r; dz <= r; dz += dzStep) {
                    int wx = origin.getX() + dx;
                    int wz = origin.getZ() + dz;
                    if (!world.isChunkLoaded(wx >> 4, wz >> 4)) continue;

                    int top = Math.min(maxY, Math.max(minY, world.getTopY(Heightmap.Type.WORLD_SURFACE, wx, wz)));
                    for (int wy = minY; wy <= top; wy++) {
                        cursor.set(wx, wy, wz);
                        BlockState state = world.getBlockState(cursor);
                        if (state.isAir()) continue;

                        Block block = state.getBlock();
                        float[] rgb = targets.get(block);

                        if (rgb == null && state.hasBlockEntity()) {
                            if (shulkerFallbackRgb != null && block instanceof ShulkerBoxBlock) {
                                rgb = shulkerFallbackRgb;
                            } else if (shulkerFallbackRgb != null || chestFallbackRgb != null) {
                                BlockEntity be = world.getBlockEntity(cursor);
                                if (shulkerFallbackRgb != null && be instanceof ShulkerBoxBlockEntity) {
                                    rgb = shulkerFallbackRgb;
                                } else if (chestFallbackRgb != null && be instanceof ChestBlockEntity) {
                                    rgb = chestFallbackRgb;
                                }
                            }
                        }

                        if (rgb == null) continue;

                        if (isChestLike(state)) {
                            BlockPos posImmutable = cursor.toImmutable();
                            if (visitedChests.contains(posImmutable)) continue;

                            ChestType chestType = state.get(ChestBlock.CHEST_TYPE);
                            if (chestType != ChestType.SINGLE) {
                                Direction facing = state.get(ChestBlock.FACING);
                                Direction toOther = ChestBlock.getFacing(state);
                                BlockPos otherPos = posImmutable.offset(toOther);
                                ChestType oppositeType = (chestType == ChestType.LEFT) ? ChestType.RIGHT : ChestType.LEFT;

                                boolean paired = false;
                                if (world.isChunkLoaded(otherPos.getX() >> 4, otherPos.getZ() >> 4)) {
                                    BlockState otherState = world.getBlockState(otherPos);
                                    if (otherState.getBlock() == block
                                            && otherState.contains(ChestBlock.CHEST_TYPE)
                                            && otherState.contains(ChestBlock.FACING)
                                            && otherState.get(ChestBlock.CHEST_TYPE) == oppositeType
                                            && otherState.get(ChestBlock.FACING) == facing) {
                                        paired = true;
                                    }
                                }

                                if (paired) {
                                    visitedChests.add(posImmutable);
                                    visitedChests.add(otherPos);
                                    if (isUnderground(world, posImmutable, config) || isUnderground(world, otherPos, config)) {
                                        found.add(createDoubleChestBox(posImmutable, otherPos, rgb));
                                    }
                                } else if (isUnderground(world, posImmutable, config)) {
                                    visitedChests.add(posImmutable);
                                    found.add(createSingleChestBox(posImmutable, rgb));
                                }
                            } else if (isUnderground(world, posImmutable, config)) {
                                visitedChests.add(posImmutable);
                                found.add(createSingleChestBox(posImmutable, rgb));
                            }
                        } else if (isUnderground(world, cursor, config)) {
                            if (block == Blocks.ENDER_CHEST) {
                                found.add(createSingleChestBox(cursor, rgb));
                            } else {
                                found.add(new CachedBox(
                                        wx, wy, wz,
                                        wx + 1.0f, wy + 1.0f, wz + 1.0f,
                                        rgb
                                ));
                            }
                        }

                        if (found.size() >= MAX_CACHED_BOXES) {
                            CACHED_BLOCKS.clear();
                            CACHED_BLOCKS.addAll(found);
                            return;
                        }
                    }
                }
            }
        }

        CACHED_BLOCKS.clear();
        CACHED_BLOCKS.addAll(found);
    }

${finalRenderMethod}

    private static void addBoxEdges(BufferBuilder buf, Matrix4f matrix,
                                    float x1, float y1, float z1,
                                    float x2, float y2, float z2,
                                    float r, float g, float b, float a) {
        // Dolna ramka
        line(buf, matrix, x1, y1, z1, x2, y1, z1, r, g, b, a);
        line(buf, matrix, x2, y1, z1, x2, y1, z2, r, g, b, a);
        line(buf, matrix, x2, y1, z2, x1, y1, z2, r, g, b, a);
        line(buf, matrix, x1, y1, z2, x1, y1, z1, r, g, b, a);

        // Górna ramka
        line(buf, matrix, x1, y2, z1, x2, y2, z1, r, g, b, a);
        line(buf, matrix, x2, y2, z1, x2, y2, z2, r, g, b, a);
        line(buf, matrix, x2, y2, z2, x1, y2, z2, r, g, b, a);
        line(buf, matrix, x1, y2, z2, x1, y2, z1, r, g, b, a);

        // Słupki pionowe
        line(buf, matrix, x1, y1, z1, x1, y2, z1, r, g, b, a);
        line(buf, matrix, x2, y1, z1, x2, y2, z1, r, g, b, a);
        line(buf, matrix, x2, y1, z2, x2, y2, z2, r, g, b, a);
        line(buf, matrix, x1, y1, z2, x1, y2, z2, r, g, b, a);
    }

    private static void line(BufferBuilder buf, Matrix4f matrix,
                             float x1, float y1, float z1,
                             float x2, float y2, float z2,
                             float r, float g, float b, float a) {
        ${addVertexCall('buf', 'x1', 'y1', 'z1', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x2', 'y2', 'z2', 'r', 'g', 'b', 'a')}
    }

    private static void addBoxQuads(BufferBuilder buf, Matrix4f matrix,
                                    float x1, float y1, float z1,
                                    float x2, float y2, float z2,
                                    float r, float g, float b, float a) {
        // Dół
        ${addVertexCall('buf', 'x1', 'y1', 'z1', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x2', 'y1', 'z1', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x2', 'y1', 'z2', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x1', 'y1', 'z2', 'r', 'g', 'b', 'a')}
        // Góra
        ${addVertexCall('buf', 'x1', 'y2', 'z2', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x2', 'y2', 'z2', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x2', 'y2', 'z1', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x1', 'y2', 'z1', 'r', 'g', 'b', 'a')}
        // Przód
        ${addVertexCall('buf', 'x1', 'y1', 'z2', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x2', 'y1', 'z2', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x2', 'y2', 'z2', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x1', 'y2', 'z2', 'r', 'g', 'b', 'a')}
        // Tył
        ${addVertexCall('buf', 'x2', 'y1', 'z1', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x1', 'y1', 'z1', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x1', 'y2', 'z1', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x2', 'y2', 'z1', 'r', 'g', 'b', 'a')}
        // Lewo
        ${addVertexCall('buf', 'x1', 'y1', 'z1', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x1', 'y1', 'z2', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x1', 'y2', 'z2', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x1', 'y2', 'z1', 'r', 'g', 'b', 'a')}
        // Prawo
        ${addVertexCall('buf', 'x2', 'y1', 'z2', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x2', 'y1', 'z1', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x2', 'y2', 'z1', 'r', 'g', 'b', 'a')}
        ${addVertexCall('buf', 'x2', 'y2', 'z2', 'r', 'g', 'b', 'a')}
    }
}
`,
    },
    {
      path: 'src/main/java/pl/deepglow/gui/BlockHighlighterScreen.java',
      language: 'java',
      description: 'Nowe 3-zakładkowe GUI w grze: Wyświetlacz, Kopacz, Auto Log',
      content:
        config.mcVersion === '1.21.11'
          ? `package pl.deepglow.gui;

import net.minecraft.block.Block;
import net.minecraft.block.Blocks;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gl.RenderPipelines;
import net.minecraft.client.gui.Click;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.AlwaysSelectedEntryListWidget;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.client.gui.widget.TextFieldWidget;
import net.minecraft.client.texture.Sprite;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.registry.Registries;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import pl.deepglow.DeepGlowClient;
import pl.deepglow.auto.AutoMiner;
import pl.deepglow.config.ModConfig;
import pl.deepglow.render.UndergroundHighlighter;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

public class BlockHighlighterScreen extends Screen {
    private static final String[] COLOR_PRESETS = {
            "#22D3EE", "#10B981", "#FACC15", "#FB923C", "#EF4444", "#A855F7", "#EC4899", "#3B82F6"
    };

    private static final String[][] MINER_ORE_PRESETS = {
            {"Diament", "minecraft:diamond_ore"},
            {"Łup. diament", "minecraft:deepslate_diamond_ore"},
            {"Szmaragd", "minecraft:emerald_ore"},
            {"Złoto", "minecraft:gold_ore"},
            {"Żelazo", "minecraft:iron_ore"},
            {"Szczątki", "minecraft:ancient_debris"},
            {"Miedź", "minecraft:copper_ore"},
            {"Redstone", "minecraft:redstone_ore"}
    };

    private final Screen parent;
    private final List<BlockEntryData> allBlocks = new ArrayList<>();

    private TextFieldWidget searchField;
    private TextFieldWidget colorField;
    private TextFieldWidget playerColorField;
    private TextFieldWidget whitelistField;

    private BlockListWidget blockList;
    private WhitelistWidget whitelistWidget;

    private boolean onlySelected = false;
    private int activeTab = 0; // 0 = Wyświetlacz, 1 = Kopacz, 2 = Auto Log
    private int displaySubTab = 0; // 0 = Bloki, 1 = Zasięgi i ESP
    private String selectedBlockId = null;
    private String lastSearch = "";
    private String lastNick = "";
    private String activeColorHex = "#22D3EE";

    private record BlockEntryData(Block block, String id, String displayName) {}

    public BlockHighlighterScreen(Screen parent) {
        super(Text.translatable("screen.deepglow.title"));
        this.parent = parent;

        for (Block block : Registries.BLOCK) {
            if (block == Blocks.AIR || block == Blocks.CAVE_AIR || block == Blocks.VOID_AIR) continue;
            Identifier id = Registries.BLOCK.getId(block);
            String name = block.getName().getString();
            allBlocks.add(new BlockEntryData(block, id.toString(), name));
        }
        allBlocks.sort(Comparator.comparing(BlockEntryData::displayName, String.CASE_INSENSITIVE_ORDER));
    }

    private void switchTab(int tab) {
        saveInputs();
        this.activeTab = tab;
        this.clearChildren();
        this.init();
    }

    private void switchDisplaySubTab(int subTab) {
        saveInputs();
        this.displaySubTab = subTab;
        this.clearChildren();
        this.init();
    }

    private void saveInputs() {
        if (this.searchField != null) this.lastSearch = this.searchField.getText();
        if (this.whitelistField != null) this.lastNick = this.whitelistField.getText();
    }

    private int panelWidth() {
        return Math.min(560, this.width - 28);
    }

    private int panelLeft() {
        return (this.width - panelWidth()) / 2;
    }

    @Override
    protected void init() {
        int pw = panelWidth();
        int left = panelLeft();
        ModConfig c = DeepGlowClient.CONFIG;

        int tabY = 26;
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(activeTab == 0 ? "▸ Wyświetlacz" : "Wyświetlacz"),
                btn -> switchTab(0)
        ).dimensions(left + 10, tabY, 106, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(activeTab == 1 ? "▸ Kopacz" : "Kopacz"),
                btn -> switchTab(1)
        ).dimensions(left + 120, tabY, 82, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(activeTab == 2 ? "▸ Auto Log" : "Auto Log"),
                btn -> switchTab(2)
        ).dimensions(left + 206, tabY, 84, 20).build());

        if (activeTab == 0) {
            this.addDrawableChild(ButtonWidget.builder(
                    Text.literal(displaySubTab == 0 ? "● Bloki (" + c.highlightedBlocks.size() + ")" : "Bloki (" + c.highlightedBlocks.size() + ")"),
                    btn -> switchDisplaySubTab(0)
            ).dimensions(left + pw - 204, tabY, 94, 20).build());

            this.addDrawableChild(ButtonWidget.builder(
                    Text.literal(displaySubTab == 1 ? "● Zasięgi / ESP" : "Zasięgi / ESP"),
                    btn -> switchDisplaySubTab(1)
            ).dimensions(left + pw - 106, tabY, 96, 20).build());
        } else if (activeTab == 1) {
            this.addDrawableChild(ButtonWidget.builder(
                    Text.literal("Kopacz: " + (c.minerEnabled ? "WŁ" : "WYŁ")),
                    btn -> {
                        c.minerEnabled = !c.minerEnabled;
                        if (!c.minerEnabled) AutoMiner.stop(this.client);
                        c.save();
                        btn.setMessage(Text.literal("Kopacz: " + (c.minerEnabled ? "WŁ" : "WYŁ")));
                    }
            ).dimensions(left + pw - 114, tabY, 104, 20).build());
        } else {
            this.addDrawableChild(ButtonWidget.builder(
                    Text.literal("Auto Log: " + (c.autoLogEnabled ? "WŁ" : "WYŁ")),
                    btn -> {
                        c.autoLogEnabled = !c.autoLogEnabled;
                        c.save();
                        btn.setMessage(Text.literal("Auto Log: " + (c.autoLogEnabled ? "WŁ" : "WYŁ")));
                    }
            ).dimensions(left + pw - 118, tabY, 108, 20).build());
        }

        if (activeTab == 0) {
            if (displaySubTab == 0) {
                initBlocksSubTab(left, pw, c);
            } else {
                initDisplaySettingsSubTab(left, pw, c);
            }
        } else if (activeTab == 1) {
            initMinerTab(left, pw, c);
        } else {
            initAutoLogTab(left, pw, c);
        }
    }

    private void initBlocksSubTab(int left, int pw, ModConfig c) {
        int searchY = 56;
        this.searchField = new TextFieldWidget(this.textRenderer, left + 10, searchY, pw - 196, 20, Text.literal("Szukaj bloku"));
        this.searchField.setPlaceholder(Text.literal("Szukaj bloku (diament, skrzynia, shulker)..."));
        this.searchField.setText(lastSearch);
        this.searchField.setChangedListener(text -> {
            lastSearch = text;
            rebuildList();
        });
        this.addDrawableChild(this.searchField);

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(onlySelected ? "Wybrane: TAK" : "Wybrane: WSZ."),
                btn -> {
                    onlySelected = !onlySelected;
                    btn.setMessage(Text.literal(onlySelected ? "Wybrane: TAK" : "Wybrane: WSZ."));
                    rebuildList();
                }
        ).dimensions(left + pw - 180, searchY, 102, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Wyczyść"),
                btn -> {
                    c.highlightedBlocks.clear();
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                    rebuildList();
                }
        ).dimensions(left + pw - 74, searchY, 64, 20).build());

        int listTop = 84;
        int listHeight = Math.max(80, this.height - 154);
        this.blockList = new BlockListWidget(this.client, pw - 20, listHeight, listTop, 28);
        this.blockList.setX(left + 10);
        this.addSelectableChild(this.blockList);
        rebuildList();

        int colorY = this.height - 62;
        this.colorField = new TextFieldWidget(this.textRenderer, left + 10, colorY, 78, 20, Text.literal("Kolor HEX"));
        this.colorField.setText(activeColorHex);
        this.colorField.setChangedListener(hex -> {
            if (hex.matches("^#?[0-9a-fA-F]{6}$")) {
                activeColorHex = (hex.startsWith("#") ? hex : "#" + hex).toUpperCase();
                if (selectedBlockId != null && c.highlightedBlocks.containsKey(selectedBlockId)) {
                    c.highlightedBlocks.put(selectedBlockId, activeColorHex);
                    c.save();
                }
            }
        });
        this.addDrawableChild(this.colorField);

        for (int i = 0; i < COLOR_PRESETS.length; i++) {
            final String hex = COLOR_PRESETS[i];
            int bx = left + 96 + i * 22;
            this.addDrawableChild(ButtonWidget.builder(Text.literal(""), btn -> {
                activeColorHex = hex;
                this.colorField.setText(hex);
                if (selectedBlockId != null) {
                    c.highlightedBlocks.put(selectedBlockId, hex);
                    c.save();
                }
            }).dimensions(bx, colorY, 18, 20).build());
        }

        int actionsY = this.height - 34;
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Bloki: " + (c.enabled ? "WŁ" : "WYŁ")),
                btn -> {
                    c.enabled = !c.enabled;
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                    btn.setMessage(Text.literal("Bloki: " + (c.enabled ? "WŁ" : "WYŁ")));
                }
        ).dimensions(left + 10, actionsY, 82, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gracze: " + (c.highlightPlayers ? "WŁ" : "WYŁ")),
                btn -> {
                    c.highlightPlayers = !c.highlightPlayers;
                    c.save();
                    btn.setMessage(Text.literal("Gracze: " + (c.highlightPlayers ? "WŁ" : "WYŁ")));
                }
        ).dimensions(left + 96, actionsY, 86, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Ziemia: " + modeLabel(c.undergroundMode)),
                btn -> {
                    c.undergroundMode = nextMode(c.undergroundMode);
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                    btn.setMessage(Text.literal("Ziemia: " + modeLabel(c.undergroundMode)));
                }
        ).dimensions(left + 186, actionsY, 118, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gotowe"),
                btn -> finishAndClose()
        ).dimensions(left + pw - 96, actionsY, 86, 20).build());

        this.setInitialFocus(this.searchField);
    }

    private void initDisplaySettingsSubTab(int left, int pw, ModConfig c) {
        int rightCtrlX = left + pw - 146;
        int y = 62;
        int step = 24;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.scanRadius = Math.max(8, c.scanRadius - 4);
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                }
        ).dimensions(rightCtrlX, y, 28, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.scanRadius = Math.min(64, c.scanRadius + 4);
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                }
        ).dimensions(rightCtrlX + 102, y, 28, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.playerScanRadius = Math.max(8, c.playerScanRadius - 8);
                    c.save();
                }
        ).dimensions(rightCtrlX, y, 28, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.playerScanRadius = Math.min(128, c.playerScanRadius + 8);
                    c.save();
                }
        ).dimensions(rightCtrlX + 102, y, 28, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(modeLabel(c.undergroundMode)),
                btn -> {
                    c.undergroundMode = nextMode(c.undergroundMode);
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                    btn.setMessage(Text.literal(modeLabel(c.undergroundMode)));
                }
        ).dimensions(rightCtrlX, y, 130, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.maxY = Math.max(-64, c.maxY - 8);
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                }
        ).dimensions(rightCtrlX, y, 28, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.maxY = Math.min(320, c.maxY + 8);
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                }
        ).dimensions(rightCtrlX + 102, y, 28, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Styl: " + styleLabel(c.highlightStyle)),
                btn -> {
                    c.highlightStyle = nextStyle(c.highlightStyle);
                    c.save();
                    btn.setMessage(Text.literal("Styl: " + styleLabel(c.highlightStyle)));
                }
        ).dimensions(rightCtrlX, y, 130, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.throughWalls ? "WŁ (X-Ray)" : "WYŁ"),
                btn -> {
                    c.throughWalls = !c.throughWalls;
                    c.save();
                    btn.setMessage(Text.literal(c.throughWalls ? "WŁ (X-Ray)" : "WYŁ"));
                }
        ).dimensions(rightCtrlX, y, 130, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.fillOpacity = Math.max(0.05f, Math.round((c.fillOpacity - 0.05f) * 100f) / 100f);
                    c.save();
                }
        ).dimensions(rightCtrlX, y, 28, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.fillOpacity = Math.min(0.65f, Math.round((c.fillOpacity + 0.05f) * 100f) / 100f);
                    c.save();
                }
        ).dimensions(rightCtrlX + 102, y, 28, 20).build());
        y += step + 6;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.playerBoxExpand = Math.max(0.0f, Math.round((c.playerBoxExpand - 0.05f) * 100f) / 100f);
                    c.save();
                }
        ).dimensions(rightCtrlX - 42, y, 26, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.playerBoxExpand = Math.min(1.0f, Math.round((c.playerBoxExpand + 0.05f) * 100f) / 100f);
                    c.save();
                }
        ).dimensions(rightCtrlX + 56, y, 26, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Reset"),
                btn -> {
                    c.playerBoxExpand = 0.06f;
                    c.save();
                }
        ).dimensions(rightCtrlX + 86, y, 44, 20).build());
        y += step;

        this.playerColorField = new TextFieldWidget(this.textRenderer, rightCtrlX, y, 130, 20, Text.literal("Kolor graczy"));
        this.playerColorField.setText(c.playersColor);
        this.playerColorField.setChangedListener(hex -> {
            if (hex.matches("^#?[0-9a-fA-F]{6}$")) {
                c.playersColor = (hex.startsWith("#") ? hex : "#" + hex).toUpperCase();
                c.save();
            }
        });
        this.addDrawableChild(this.playerColorField);

        int actionsY = this.height - 34;
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("← Lista bloków"),
                btn -> switchDisplaySubTab(0)
        ).dimensions(left + 10, actionsY, 118, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gotowe"),
                btn -> finishAndClose()
        ).dimensions(left + pw - 96, actionsY, 86, 20).build());
    }

    private void initMinerTab(int left, int pw, ModConfig c) {
        int rightCtrlX = left + pw - 156;
        int y = 62;
        int step = 25;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(minerModeLabel(c.minerMode)),
                btn -> {
                    c.minerMode = nextMinerMode(c.minerMode);
                    c.save();
                    btn.setMessage(Text.literal(minerModeLabel(c.minerMode)));
                }
        ).dimensions(rightCtrlX, y, 140, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.minerAutoPickaxe ? "WŁ" : "WYŁ"),
                btn -> {
                    c.minerAutoPickaxe = !c.minerAutoPickaxe;
                    c.save();
                    btn.setMessage(Text.literal(c.minerAutoPickaxe ? "WŁ" : "WYŁ"));
                }
        ).dimensions(rightCtrlX, y, 140, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.minerAvoidLava ? "WŁ" : "WYŁ"),
                btn -> {
                    c.minerAvoidLava = !c.minerAvoidLava;
                    c.save();
                    btn.setMessage(Text.literal(c.minerAvoidLava ? "WŁ" : "WYŁ"));
                }
        ).dimensions(rightCtrlX, y, 140, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.minerLogoutOnDamage ? "WŁ" : "WYŁ"),
                btn -> {
                    c.minerLogoutOnDamage = !c.minerLogoutOnDamage;
                    c.save();
                    btn.setMessage(Text.literal(c.minerLogoutOnDamage ? "WŁ" : "WYŁ"));
                }
        ).dimensions(rightCtrlX, y, 140, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.minerMaxDamageHearts = Math.max(0.5f, Math.round((c.minerMaxDamageHearts - 0.5f) * 10f) / 10f);
                    c.save();
                }
        ).dimensions(rightCtrlX, y, 28, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.minerMaxDamageHearts = Math.min(9.5f, Math.round((c.minerMaxDamageHearts + 0.5f) * 10f) / 10f);
                    c.save();
                }
        ).dimensions(rightCtrlX + 112, y, 28, 20).build());
        y += step + 18;

        int cols = 4;
        int gap = 6;
        int btnW = (pw - 32 - gap * (cols - 1)) / cols;
        for (int i = 0; i < MINER_ORE_PRESETS.length; i++) {
            final String label = MINER_ORE_PRESETS[i][0];
            final String oreId = MINER_ORE_PRESETS[i][1];
            int col = i % cols;
            int row = i / cols;
            int bx = left + 16 + col * (btnW + gap);
            int by = y + row * 24;
            boolean active = c.minerTargets.contains(oreId);

            this.addDrawableChild(ButtonWidget.builder(
                    Text.literal((active ? "✓ " : "") + label),
                    btn -> {
                        if (c.minerTargets.contains(oreId)) {
                            c.minerTargets.remove(oreId);
                        } else {
                            c.minerTargets.add(oreId);
                        }
                        c.save();
                        boolean nowActive = c.minerTargets.contains(oreId);
                        btn.setMessage(Text.literal((nowActive ? "✓ " : "") + label));
                    }
            ).dimensions(bx, by, btnW, 20).build());
        }

        int actionsY = this.height - 34;
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.minerEnabled ? "Zatrzymaj Kopacza [M]" : "Uruchom Kopacza [M]"),
                btn -> {
                    c.minerEnabled = !c.minerEnabled;
                    if (!c.minerEnabled) AutoMiner.stop(this.client);
                    c.save();
                    btn.setMessage(Text.literal(c.minerEnabled ? "Zatrzymaj Kopacza [M]" : "Uruchom Kopacza [M]"));
                }
        ).dimensions(left + 10, actionsY, 162, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gotowe"),
                btn -> finishAndClose()
        ).dimensions(left + pw - 96, actionsY, 86, 20).build());
    }

    private void initAutoLogTab(int left, int pw, ModConfig c) {
        int rightCtrlX = left + pw - 156;
        int y = 64;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.autoLogRadius = Math.max(4, c.autoLogRadius - 4);
                    c.save();
                }
        ).dimensions(rightCtrlX, y, 28, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.autoLogRadius = Math.min(128, c.autoLogRadius + 4);
                    c.save();
                }
        ).dimensions(rightCtrlX + 112, y, 28, 20).build());

        int addY = 104;
        this.whitelistField = new TextFieldWidget(this.textRenderer, left + 16, addY, pw - 122, 20, Text.literal("Nick gracza"));
        this.whitelistField.setPlaceholder(Text.literal("Wpisz nick gracza, od którego NIE ma logać..."));
        this.whitelistField.setText(lastNick);
        this.whitelistField.setChangedListener(text -> lastNick = text);
        this.addDrawableChild(this.whitelistField);

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+ Dodaj"),
                btn -> addWhitelistNick()
        ).dimensions(left + pw - 98, addY, 82, 20).build());

        int listTop = 136;
        int listHeight = Math.max(60, this.height - 186);
        this.whitelistWidget = new WhitelistWidget(this.client, pw - 32, listHeight, listTop, 22);
        this.whitelistWidget.setX(left + 16);
        this.addSelectableChild(this.whitelistWidget);
        rebuildWhitelist();

        int actionsY = this.height - 34;
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Wyczyść listę"),
                btn -> {
                    c.autoLogWhitelist.clear();
                    c.save();
                    rebuildWhitelist();
                }
        ).dimensions(left + 10, actionsY, 108, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gotowe"),
                btn -> finishAndClose()
        ).dimensions(left + pw - 96, actionsY, 86, 20).build());

        this.setInitialFocus(this.whitelistField);
    }

    private void addWhitelistNick() {
        if (this.whitelistField == null) return;
        String nick = this.whitelistField.getText().trim();
        if (nick.isEmpty()) return;
        ModConfig c = DeepGlowClient.CONFIG;
        if (!c.isWhitelisted(nick)) {
            c.autoLogWhitelist.add(nick);
            c.save();
        }
        this.lastNick = "";
        this.whitelistField.setText("");
        rebuildWhitelist();
    }

    private void finishAndClose() {
        DeepGlowClient.CONFIG.save();
        if (this.client != null) {
            UndergroundHighlighter.rescan(this.client);
            this.client.setScreen(this.parent);
        }
    }

    private String nextMode(String current) {
        return switch (current) {
            case "buried" -> "below_y";
            case "below_y" -> "both";
            case "both" -> "all";
            default -> "buried";
        };
    }

    private String nextStyle(String current) {
        return switch (current) {
            case "outline" -> "filled";
            case "filled" -> "both";
            default -> "outline";
        };
    }

    private String nextMinerMode(String current) {
        return switch (current) {
            case "nearest_ore" -> "strip_mine";
            case "strip_mine" -> "branch_mine";
            case "branch_mine" -> "tunnel_3x3";
            default -> "nearest_ore";
        };
    }

    private String minerModeLabel(String mode) {
        return switch (mode) {
            case "strip_mine" -> "Tunel 1×2";
            case "branch_mine" -> "Z odnogami";
            case "tunnel_3x3" -> "Tunel 3×3";
            default -> "Najbliższa ruda";
        };
    }

    private String modeLabel(String mode) {
        return switch (mode) {
            case "below_y" -> "Y ≤ " + DeepGlowClient.CONFIG.maxY;
            case "both" -> "Zak.+Y";
            case "all" -> "Wszędzie";
            default -> "Zakopane";
        };
    }

    private String styleLabel(String style) {
        return switch (style) {
            case "filled" -> "Box";
            case "both" -> "Oba";
            default -> "Obrys";
        };
    }

    private void rebuildList() {
        if (this.blockList == null) return;
        String query = this.searchField != null ? this.searchField.getText().trim().toLowerCase(Locale.ROOT) : "";
        this.blockList.clearItems();

        for (BlockEntryData item : this.allBlocks) {
            boolean enabled = DeepGlowClient.CONFIG.highlightedBlocks.containsKey(item.id);
            if (onlySelected && !enabled) continue;
            if (!query.isEmpty()
                    && !item.displayName.toLowerCase(Locale.ROOT).contains(query)
                    && !item.id.toLowerCase(Locale.ROOT).contains(query)
                    && !familyHint(item.id).toLowerCase(Locale.ROOT).contains(query)) {
                continue;
            }
            this.blockList.addItem(new BlockRow(item));
        }
    }

    private void rebuildWhitelist() {
        if (this.whitelistWidget == null) return;
        this.whitelistWidget.clearItems();
        for (String nick : DeepGlowClient.CONFIG.autoLogWhitelist) {
            this.whitelistWidget.addItem(new WhitelistRow(nick));
        }
    }

    private String familyHint(String id) {
        return switch (id) {
            case "minecraft:chest" -> "małe, duże, pułapki, miedziane";
            case "minecraft:trapped_chest" -> "małe i duże";
            case "minecraft:shulker_box" -> "wszystkie kolory i nazwy";
            default -> "";
        };
    }

    @Override
    public void renderBackground(DrawContext context, int mouseX, int mouseY, float delta) {
        super.renderBackground(context, mouseX, mouseY, delta);
        int pw = panelWidth();
        int left = panelLeft();
        int top = 6;
        int bottom = this.height - 8;

        context.fill(left, top, left + pw, bottom, 0xE6101318);
        context.fill(left, top, left + pw, top + 1, 0xFF2B3442);
        context.fill(left, bottom - 1, left + pw, bottom, 0xFF2B3442);
        context.fill(left, top, left + 1, bottom, 0xFF2B3442);
        context.fill(left + pw - 1, top, left + pw, bottom, 0xFF2B3442);

        context.fill(left + 1, top + 1, left + pw - 1, 50, 0xFF161B22);
        context.fill(left + 1, 50, left + pw - 1, 51, 0xFF262E3B);
        context.fill(left + 1, this.height - 40, left + pw - 1, bottom - 1, 0xFF161B22);
        context.fill(left + 1, this.height - 41, left + pw - 1, this.height - 40, 0xFF262E3B);
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        super.render(context, mouseX, mouseY, delta);

        int pw = panelWidth();
        int left = panelLeft();
        ModConfig c = DeepGlowClient.CONFIG;

        context.drawCenteredTextWithShadow(this.textRenderer, this.title, this.width / 2, 12, 0xFFFFFFFF);

        if (activeTab == 0) {
            if (displaySubTab == 0) {
                if (this.blockList != null) {
                    this.blockList.render(context, mouseX, mouseY, delta);
                }

                int colorY = this.height - 62;
                for (int i = 0; i < COLOR_PRESETS.length; i++) {
                    int bx = left + 96 + i * 22;
                    boolean active = COLOR_PRESETS[i].equalsIgnoreCase(activeColorHex);
                    if (active) {
                        context.fill(bx + 1, colorY + 1, bx + 17, colorY + 19, 0xFFFFFFFF);
                    }
                    context.fill(bx + 2, colorY + 2, bx + 16, colorY + 18, ModConfig.hexToInt(COLOR_PRESETS[i]));
                }

                String info = "Bloki: " + c.scanRadius + " kr. · Gracze: " + c.playerScanRadius + " kr.";
                context.drawTextWithShadow(this.textRenderer, info, left + pw - 10 - this.textRenderer.getWidth(info), colorY + 6, 0xFF94A3B8);
            } else {
                int labelX = left + 18;
                int rightCtrlX = left + pw - 146;
                int y = 68;
                int step = 24;

                context.drawTextWithShadow(this.textRenderer, "Zasięg wykrywania bloków", labelX, y, 0xFFE2E8F0);
                context.drawCenteredTextWithShadow(this.textRenderer, c.scanRadius + " kr.", rightCtrlX + 65, y, 0xFFFFFFFF);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Zasięg wykrywania graczy", labelX, y, 0xFFE2E8F0);
                context.drawCenteredTextWithShadow(this.textRenderer, c.playerScanRadius + " kr.", rightCtrlX + 65, y, 0xFFFFFFFF);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Tryb wykrywania bloków", labelX, y, 0xFFE2E8F0);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Maksymalna wysokość Y", labelX, y, 0xFFE2E8F0);
                context.drawCenteredTextWithShadow(this.textRenderer, "Y ≤ " + c.maxY, rightCtrlX + 65, y, 0xFFFFFFFF);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Styl podświetlenia", labelX, y, 0xFFE2E8F0);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Widoczne przez ściany", labelX, y, 0xFFE2E8F0);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Przezroczystość boxa", labelX, y, 0xFFE2E8F0);
                context.drawCenteredTextWithShadow(this.textRenderer, Math.round(c.fillOpacity * 100) + "%", rightCtrlX + 65, y, 0xFFFFFFFF);
                y += step + 6;

                context.fill(labelX, y - 5, left + pw - 18, y - 4, 0xFF262E3B);

                context.drawTextWithShadow(this.textRenderer, "Ramka graczy (ESP)", labelX, y, 0xFFFDA4AF);
                context.drawCenteredTextWithShadow(this.textRenderer, String.format(Locale.ROOT, "+%.2f", c.playerBoxExpand), rightCtrlX + 20, y, 0xFFFFFFFF);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Kolor podświetlenia graczy", labelX, y, 0xFFE2E8F0);
                context.fill(rightCtrlX - 24, y - 2, rightCtrlX - 6, y + 12, ModConfig.hexToInt(c.playersColor));
                y += step + 2;

                context.drawText(this.textRenderer, "Uwaga: ramka graczy jest tylko wizualna, nie zwiększa zasięgu bicia.", labelX, y, 0xFF94A3B8, false);
            }
        } else if (activeTab == 1) {
            int labelX = left + 18;
            int rightCtrlX = left + pw - 156;
            int y = 68;
            int step = 25;

            context.drawTextWithShadow(this.textRenderer, "Tryb kopania", labelX, y, 0xFFE2E8F0);
            y += step;

            context.drawTextWithShadow(this.textRenderer, "Automatycznie wybierz najlepszy kilof", labelX, y, 0xFFE2E8F0);
            y += step;

            context.drawTextWithShadow(this.textRenderer, "Unikaj lawy i przepaści", labelX, y, 0xFFE2E8F0);
            y += step;

            context.drawTextWithShadow(this.textRenderer, "Auto-log po obrażeniach", labelX, y, 0xFFE2E8F0);
            y += step;

            context.drawTextWithShadow(this.textRenderer, "Wyloguj gdy stracisz więcej niż", labelX, y, 0xFFE2E8F0);
            String heartsStr = String.format(Locale.ROOT, "%.1f serca", c.minerMaxDamageHearts);
            context.drawCenteredTextWithShadow(this.textRenderer, heartsStr, rightCtrlX + 70, y, 0xFFFDA4AF);
            y += step + 6;

            context.fill(labelX, y - 2, left + pw - 18, y - 1, 0xFF262E3B);
            context.drawTextWithShadow(this.textRenderer, "Rudy do automatycznego kopania:", labelX, y + 3, 0xFF94A3B8);
        } else {
            int labelX = left + 18;
            int rightCtrlX = left + pw - 156;
            context.drawTextWithShadow(this.textRenderer, "Wyloguj gdy obcy gracz podejdzie na", labelX, 70, 0xFFE2E8F0);
            context.drawCenteredTextWithShadow(this.textRenderer, c.autoLogRadius + " kratek", rightCtrlX + 70, 70, 0xFFFDA4AF);

            context.fill(labelX, 94, left + pw - 18, 95, 0xFF262E3B);

            if (this.whitelistWidget != null) {
                this.whitelistWidget.render(context, mouseX, mouseY, delta);
            }
            if (c.autoLogWhitelist.isEmpty()) {
                context.drawCenteredTextWithShadow(this.textRenderer, "Brak wyjątków — mod wyloguje od każdego gracza.", this.width / 2, 168, 0xFF64748B);
            }
        }
    }

    @Override
    public void close() {
        finishAndClose();
    }

    private class BlockListWidget extends AlwaysSelectedEntryListWidget<BlockRow> {
        public BlockListWidget(MinecraftClient client, int width, int height, int y, int itemHeight) {
            super(client, width, height, y, itemHeight);
        }

        public void clearItems() {
            this.clearEntries();
        }

        public void addItem(BlockRow row) {
            this.addEntry(row);
        }

        @Override
        public int getRowWidth() {
            return Math.max(200, BlockHighlighterScreen.this.panelWidth() - 40);
        }
    }

    private class BlockRow extends AlwaysSelectedEntryListWidget.Entry<BlockRow> {
        private final BlockEntryData data;

        public BlockRow(BlockEntryData data) {
            this.data = data;
        }

        @Override
        public void render(DrawContext context, int mouseX, int mouseY, boolean hovered, float deltaTicks) {
            int x = this.getContentX();
            int y = this.getContentY();
            int entryWidth = this.getContentWidth();
            int entryHeight = this.getContentHeight();

            String hex = DeepGlowClient.CONFIG.highlightedBlocks.get(data.id);
            boolean enabled = hex != null;

            if (hovered) {
                context.fill(x, y, x + entryWidth, y + entryHeight - 2, 0x22FFFFFF);
            } else if (enabled) {
                context.fill(x, y, x + entryWidth, y + entryHeight - 2, 0x1210B981);
            }

            int checkColor = enabled ? 0xFF10B981 : 0xFF334155;
            context.fill(x + 4, y + 7, x + 16, y + 19, checkColor);
            if (enabled) {
                context.drawText(BlockHighlighterScreen.this.textRenderer, "✓", x + 7, y + 9, 0xFFFFFFFF, false);
            }

            Item asItem = data.block.asItem();
            if (asItem != Items.AIR) {
                context.drawItem(new ItemStack(asItem), x + 23, y + 4);
            } else if (BlockHighlighterScreen.this.client != null) {
                Sprite sprite = BlockHighlighterScreen.this.client.getBlockRenderManager()
                        .getModels()
                        .getModelParticleSprite(data.block.getDefaultState());
                if (sprite != null) {
                    context.drawSpriteStretched(RenderPipelines.GUI_TEXTURED, sprite, x + 23, y + 4, 16, 16);
                }
            }

            context.drawTextWithShadow(BlockHighlighterScreen.this.textRenderer, data.displayName, x + 45, y + 4, enabled ? 0xFFFFFFFF : 0xFFCBD5E1);
            String hint = familyHint(data.id);
            String subtitle = hint.isEmpty() ? data.id : data.id + " · " + hint;
            context.drawText(BlockHighlighterScreen.this.textRenderer, subtitle, x + 45, y + 15, 0xFF64748B, false);

            if (enabled) {
                int swX = x + entryWidth - 64;
                context.fill(swX, y + 6, swX + 14, y + 20, ModConfig.hexToInt(hex));
                context.drawText(BlockHighlighterScreen.this.textRenderer, hex, swX + 18, y + 9, 0xFFE2E8F0, false);
            }
        }

        @Override
        public boolean mouseClicked(Click click, boolean doubled) {
            selectedBlockId = data.id;
            if (DeepGlowClient.CONFIG.highlightedBlocks.containsKey(data.id)) {
                DeepGlowClient.CONFIG.highlightedBlocks.remove(data.id);
            } else {
                String color = activeColorHex.matches("^#[0-9a-fA-F]{6}$") ? activeColorHex : "#22D3EE";
                DeepGlowClient.CONFIG.highlightedBlocks.put(data.id, color.toUpperCase());
            }
            DeepGlowClient.CONFIG.save();
            UndergroundHighlighter.invalidateCache();
            return true;
        }

        @Override
        public Text getNarration() {
            return Text.literal(data.displayName);
        }
    }

    private class WhitelistWidget extends AlwaysSelectedEntryListWidget<WhitelistRow> {
        public WhitelistWidget(MinecraftClient client, int width, int height, int y, int itemHeight) {
            super(client, width, height, y, itemHeight);
        }

        public void clearItems() {
            this.clearEntries();
        }

        public void addItem(WhitelistRow row) {
            this.addEntry(row);
        }

        @Override
        public int getRowWidth() {
            return Math.max(180, BlockHighlighterScreen.this.panelWidth() - 52);
        }
    }

    private class WhitelistRow extends AlwaysSelectedEntryListWidget.Entry<WhitelistRow> {
        private final String nick;

        public WhitelistRow(String nick) {
            this.nick = nick;
        }

        @Override
        public void render(DrawContext context, int mouseX, int mouseY, boolean hovered, float deltaTicks) {
            int x = this.getContentX();
            int y = this.getContentY();
            int entryWidth = this.getContentWidth();
            int entryHeight = this.getContentHeight();

            context.fill(x, y, x + entryWidth, y + entryHeight - 2, hovered ? 0x26EF4444 : 0x18FFFFFF);
            context.drawTextWithShadow(BlockHighlighterScreen.this.textRenderer, nick, x + 8, y + 6, 0xFFE2E8F0);
            String removeLabel = hovered ? "Kliknij, aby usunąć ×" : "×";
            context.drawText(BlockHighlighterScreen.this.textRenderer, removeLabel, x + entryWidth - 8 - BlockHighlighterScreen.this.textRenderer.getWidth(removeLabel), y + 6, hovered ? 0xFFFCA5A5 : 0xFF94A3B8, false);
        }

        @Override
        public boolean mouseClicked(Click click, boolean doubled) {
            DeepGlowClient.CONFIG.autoLogWhitelist.remove(nick);
            DeepGlowClient.CONFIG.save();
            rebuildWhitelist();
            return true;
        }

        @Override
        public Text getNarration() {
            return Text.literal(nick);
        }
    }
}
`
          : `package pl.deepglow.gui;

import net.minecraft.block.Block;
import net.minecraft.block.Blocks;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.AlwaysSelectedEntryListWidget;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.client.gui.widget.TextFieldWidget;
${config.mcVersion === '1.21.4' ? 'import net.minecraft.client.render.RenderLayer;\n' : ''}import net.minecraft.client.texture.Sprite;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.item.Items;
import net.minecraft.registry.Registries;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import pl.deepglow.DeepGlowClient;
import pl.deepglow.auto.AutoMiner;
import pl.deepglow.config.ModConfig;
import pl.deepglow.render.UndergroundHighlighter;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

public class BlockHighlighterScreen extends Screen {
    private static final String[] COLOR_PRESETS = {
            "#22D3EE", "#10B981", "#FACC15", "#FB923C", "#EF4444", "#A855F7", "#EC4899", "#3B82F6"
    };

    private static final String[][] MINER_ORE_PRESETS = {
            {"Diament", "minecraft:diamond_ore"},
            {"Łup. diament", "minecraft:deepslate_diamond_ore"},
            {"Szmaragd", "minecraft:emerald_ore"},
            {"Złoto", "minecraft:gold_ore"},
            {"Żelazo", "minecraft:iron_ore"},
            {"Szczątki", "minecraft:ancient_debris"},
            {"Miedź", "minecraft:copper_ore"},
            {"Redstone", "minecraft:redstone_ore"}
    };

    private final Screen parent;
    private final List<BlockEntryData> allBlocks = new ArrayList<>();

    private TextFieldWidget searchField;
    private TextFieldWidget colorField;
    private TextFieldWidget playerColorField;
    private TextFieldWidget whitelistField;

    private BlockListWidget blockList;
    private WhitelistWidget whitelistWidget;

    private boolean onlySelected = false;
    private int activeTab = 0; // 0 = Wyświetlacz, 1 = Kopacz, 2 = Auto Log
    private int displaySubTab = 0; // 0 = Bloki, 1 = Zasięgi i ESP
    private String selectedBlockId = null;
    private String lastSearch = "";
    private String lastNick = "";
    private String activeColorHex = "#22D3EE";

    private record BlockEntryData(Block block, String id, String displayName) {}

    public BlockHighlighterScreen(Screen parent) {
        super(Text.translatable("screen.deepglow.title"));
        this.parent = parent;

        for (Block block : Registries.BLOCK) {
            if (block == Blocks.AIR || block == Blocks.CAVE_AIR || block == Blocks.VOID_AIR) continue;
            Identifier id = Registries.BLOCK.getId(block);
            String name = block.getName().getString();
            allBlocks.add(new BlockEntryData(block, id.toString(), name));
        }
        allBlocks.sort(Comparator.comparing(BlockEntryData::displayName, String.CASE_INSENSITIVE_ORDER));
    }

    private void switchTab(int tab) {
        saveInputs();
        this.activeTab = tab;
        this.clearChildren();
        this.init();
    }

    private void switchDisplaySubTab(int subTab) {
        saveInputs();
        this.displaySubTab = subTab;
        this.clearChildren();
        this.init();
    }

    private void saveInputs() {
        if (this.searchField != null) this.lastSearch = this.searchField.getText();
        if (this.whitelistField != null) this.lastNick = this.whitelistField.getText();
    }

    private int panelWidth() {
        return Math.min(560, this.width - 28);
    }

    private int panelLeft() {
        return (this.width - panelWidth()) / 2;
    }

    @Override
    protected void init() {
        int pw = panelWidth();
        int left = panelLeft();
        ModConfig c = DeepGlowClient.CONFIG;

        int tabY = 26;
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(activeTab == 0 ? "▸ Wyświetlacz" : "Wyświetlacz"),
                btn -> switchTab(0)
        ).dimensions(left + 10, tabY, 106, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(activeTab == 1 ? "▸ Kopacz" : "Kopacz"),
                btn -> switchTab(1)
        ).dimensions(left + 120, tabY, 82, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(activeTab == 2 ? "▸ Auto Log" : "Auto Log"),
                btn -> switchTab(2)
        ).dimensions(left + 206, tabY, 84, 20).build());

        if (activeTab == 0) {
            this.addDrawableChild(ButtonWidget.builder(
                    Text.literal(displaySubTab == 0 ? "● Bloki (" + c.highlightedBlocks.size() + ")" : "Bloki (" + c.highlightedBlocks.size() + ")"),
                    btn -> switchDisplaySubTab(0)
            ).dimensions(left + pw - 204, tabY, 94, 20).build());

            this.addDrawableChild(ButtonWidget.builder(
                    Text.literal(displaySubTab == 1 ? "● Zasięgi / ESP" : "Zasięgi / ESP"),
                    btn -> switchDisplaySubTab(1)
            ).dimensions(left + pw - 106, tabY, 96, 20).build());
        } else if (activeTab == 1) {
            this.addDrawableChild(ButtonWidget.builder(
                    Text.literal("Kopacz: " + (c.minerEnabled ? "WŁ" : "WYŁ")),
                    btn -> {
                        c.minerEnabled = !c.minerEnabled;
                        if (!c.minerEnabled) AutoMiner.stop(this.client);
                        c.save();
                        btn.setMessage(Text.literal("Kopacz: " + (c.minerEnabled ? "WŁ" : "WYŁ")));
                    }
            ).dimensions(left + pw - 114, tabY, 104, 20).build());
        } else {
            this.addDrawableChild(ButtonWidget.builder(
                    Text.literal("Auto Log: " + (c.autoLogEnabled ? "WŁ" : "WYŁ")),
                    btn -> {
                        c.autoLogEnabled = !c.autoLogEnabled;
                        c.save();
                        btn.setMessage(Text.literal("Auto Log: " + (c.autoLogEnabled ? "WŁ" : "WYŁ")));
                    }
            ).dimensions(left + pw - 118, tabY, 108, 20).build());
        }

        if (activeTab == 0) {
            if (displaySubTab == 0) {
                initBlocksSubTab(left, pw, c);
            } else {
                initDisplaySettingsSubTab(left, pw, c);
            }
        } else if (activeTab == 1) {
            initMinerTab(left, pw, c);
        } else {
            initAutoLogTab(left, pw, c);
        }
    }

    private void initBlocksSubTab(int left, int pw, ModConfig c) {
        int searchY = 56;
        this.searchField = new TextFieldWidget(this.textRenderer, left + 10, searchY, pw - 196, 20, Text.literal("Szukaj bloku"));
        this.searchField.setPlaceholder(Text.literal("Szukaj bloku (diament, skrzynia, shulker)..."));
        this.searchField.setText(lastSearch);
        this.searchField.setChangedListener(text -> {
            lastSearch = text;
            rebuildList();
        });
        this.addDrawableChild(this.searchField);

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(onlySelected ? "Wybrane: TAK" : "Wybrane: WSZ."),
                btn -> {
                    onlySelected = !onlySelected;
                    btn.setMessage(Text.literal(onlySelected ? "Wybrane: TAK" : "Wybrane: WSZ."));
                    rebuildList();
                }
        ).dimensions(left + pw - 180, searchY, 102, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Wyczyść"),
                btn -> {
                    c.highlightedBlocks.clear();
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                    rebuildList();
                }
        ).dimensions(left + pw - 74, searchY, 64, 20).build());

        int listTop = 84;
        int listHeight = Math.max(80, this.height - 154);
        this.blockList = new BlockListWidget(this.client, pw - 20, listHeight, listTop, 28);
        this.blockList.setX(left + 10);
        this.addSelectableChild(this.blockList);
        rebuildList();

        int colorY = this.height - 62;
        this.colorField = new TextFieldWidget(this.textRenderer, left + 10, colorY, 78, 20, Text.literal("Kolor HEX"));
        this.colorField.setText(activeColorHex);
        this.colorField.setChangedListener(hex -> {
            if (hex.matches("^#?[0-9a-fA-F]{6}$")) {
                activeColorHex = (hex.startsWith("#") ? hex : "#" + hex).toUpperCase();
                if (selectedBlockId != null && c.highlightedBlocks.containsKey(selectedBlockId)) {
                    c.highlightedBlocks.put(selectedBlockId, activeColorHex);
                    c.save();
                }
            }
        });
        this.addDrawableChild(this.colorField);

        for (int i = 0; i < COLOR_PRESETS.length; i++) {
            final String hex = COLOR_PRESETS[i];
            int bx = left + 96 + i * 22;
            this.addDrawableChild(ButtonWidget.builder(Text.literal(""), btn -> {
                activeColorHex = hex;
                this.colorField.setText(hex);
                if (selectedBlockId != null) {
                    c.highlightedBlocks.put(selectedBlockId, hex);
                    c.save();
                }
            }).dimensions(bx, colorY, 18, 20).build());
        }

        int actionsY = this.height - 34;
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Bloki: " + (c.enabled ? "WŁ" : "WYŁ")),
                btn -> {
                    c.enabled = !c.enabled;
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                    btn.setMessage(Text.literal("Bloki: " + (c.enabled ? "WŁ" : "WYŁ")));
                }
        ).dimensions(left + 10, actionsY, 82, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gracze: " + (c.highlightPlayers ? "WŁ" : "WYŁ")),
                btn -> {
                    c.highlightPlayers = !c.highlightPlayers;
                    c.save();
                    btn.setMessage(Text.literal("Gracze: " + (c.highlightPlayers ? "WŁ" : "WYŁ")));
                }
        ).dimensions(left + 96, actionsY, 86, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Ziemia: " + modeLabel(c.undergroundMode)),
                btn -> {
                    c.undergroundMode = nextMode(c.undergroundMode);
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                    btn.setMessage(Text.literal("Ziemia: " + modeLabel(c.undergroundMode)));
                }
        ).dimensions(left + 186, actionsY, 118, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gotowe"),
                btn -> finishAndClose()
        ).dimensions(left + pw - 96, actionsY, 86, 20).build());

        this.setInitialFocus(this.searchField);
    }

    private void initDisplaySettingsSubTab(int left, int pw, ModConfig c) {
        int rightCtrlX = left + pw - 146;
        int y = 62;
        int step = 24;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.scanRadius = Math.max(8, c.scanRadius - 4);
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                }
        ).dimensions(rightCtrlX, y, 28, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.scanRadius = Math.min(64, c.scanRadius + 4);
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                }
        ).dimensions(rightCtrlX + 102, y, 28, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.playerScanRadius = Math.max(8, c.playerScanRadius - 8);
                    c.save();
                }
        ).dimensions(rightCtrlX, y, 28, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.playerScanRadius = Math.min(128, c.playerScanRadius + 8);
                    c.save();
                }
        ).dimensions(rightCtrlX + 102, y, 28, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(modeLabel(c.undergroundMode)),
                btn -> {
                    c.undergroundMode = nextMode(c.undergroundMode);
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                    btn.setMessage(Text.literal(modeLabel(c.undergroundMode)));
                }
        ).dimensions(rightCtrlX, y, 130, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.maxY = Math.max(-64, c.maxY - 8);
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                }
        ).dimensions(rightCtrlX, y, 28, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.maxY = Math.min(320, c.maxY + 8);
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                }
        ).dimensions(rightCtrlX + 102, y, 28, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Styl: " + styleLabel(c.highlightStyle)),
                btn -> {
                    c.highlightStyle = nextStyle(c.highlightStyle);
                    c.save();
                    btn.setMessage(Text.literal("Styl: " + styleLabel(c.highlightStyle)));
                }
        ).dimensions(rightCtrlX, y, 130, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.throughWalls ? "WŁ (X-Ray)" : "WYŁ"),
                btn -> {
                    c.throughWalls = !c.throughWalls;
                    c.save();
                    btn.setMessage(Text.literal(c.throughWalls ? "WŁ (X-Ray)" : "WYŁ"));
                }
        ).dimensions(rightCtrlX, y, 130, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.fillOpacity = Math.max(0.05f, Math.round((c.fillOpacity - 0.05f) * 100f) / 100f);
                    c.save();
                }
        ).dimensions(rightCtrlX, y, 28, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.fillOpacity = Math.min(0.65f, Math.round((c.fillOpacity + 0.05f) * 100f) / 100f);
                    c.save();
                }
        ).dimensions(rightCtrlX + 102, y, 28, 20).build());
        y += step + 6;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.playerBoxExpand = Math.max(0.0f, Math.round((c.playerBoxExpand - 0.05f) * 100f) / 100f);
                    c.save();
                }
        ).dimensions(rightCtrlX - 42, y, 26, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.playerBoxExpand = Math.min(1.0f, Math.round((c.playerBoxExpand + 0.05f) * 100f) / 100f);
                    c.save();
                }
        ).dimensions(rightCtrlX + 56, y, 26, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Reset"),
                btn -> {
                    c.playerBoxExpand = 0.06f;
                    c.save();
                }
        ).dimensions(rightCtrlX + 86, y, 44, 20).build());
        y += step;

        this.playerColorField = new TextFieldWidget(this.textRenderer, rightCtrlX, y, 130, 20, Text.literal("Kolor graczy"));
        this.playerColorField.setText(c.playersColor);
        this.playerColorField.setChangedListener(hex -> {
            if (hex.matches("^#?[0-9a-fA-F]{6}$")) {
                c.playersColor = (hex.startsWith("#") ? hex : "#" + hex).toUpperCase();
                c.save();
            }
        });
        this.addDrawableChild(this.playerColorField);

        int actionsY = this.height - 34;
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("← Lista bloków"),
                btn -> switchDisplaySubTab(0)
        ).dimensions(left + 10, actionsY, 118, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gotowe"),
                btn -> finishAndClose()
        ).dimensions(left + pw - 96, actionsY, 86, 20).build());
    }

    private void initMinerTab(int left, int pw, ModConfig c) {
        int rightCtrlX = left + pw - 156;
        int y = 62;
        int step = 25;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(minerModeLabel(c.minerMode)),
                btn -> {
                    c.minerMode = nextMinerMode(c.minerMode);
                    c.save();
                    btn.setMessage(Text.literal(minerModeLabel(c.minerMode)));
                }
        ).dimensions(rightCtrlX, y, 140, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.minerAutoPickaxe ? "WŁ" : "WYŁ"),
                btn -> {
                    c.minerAutoPickaxe = !c.minerAutoPickaxe;
                    c.save();
                    btn.setMessage(Text.literal(c.minerAutoPickaxe ? "WŁ" : "WYŁ"));
                }
        ).dimensions(rightCtrlX, y, 140, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.minerAvoidLava ? "WŁ" : "WYŁ"),
                btn -> {
                    c.minerAvoidLava = !c.minerAvoidLava;
                    c.save();
                    btn.setMessage(Text.literal(c.minerAvoidLava ? "WŁ" : "WYŁ"));
                }
        ).dimensions(rightCtrlX, y, 140, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.minerLogoutOnDamage ? "WŁ" : "WYŁ"),
                btn -> {
                    c.minerLogoutOnDamage = !c.minerLogoutOnDamage;
                    c.save();
                    btn.setMessage(Text.literal(c.minerLogoutOnDamage ? "WŁ" : "WYŁ"));
                }
        ).dimensions(rightCtrlX, y, 140, 20).build());
        y += step;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.minerMaxDamageHearts = Math.max(0.5f, Math.round((c.minerMaxDamageHearts - 0.5f) * 10f) / 10f);
                    c.save();
                }
        ).dimensions(rightCtrlX, y, 28, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.minerMaxDamageHearts = Math.min(9.5f, Math.round((c.minerMaxDamageHearts + 0.5f) * 10f) / 10f);
                    c.save();
                }
        ).dimensions(rightCtrlX + 112, y, 28, 20).build());
        y += step + 18;

        int cols = 4;
        int gap = 6;
        int btnW = (pw - 32 - gap * (cols - 1)) / cols;
        for (int i = 0; i < MINER_ORE_PRESETS.length; i++) {
            final String label = MINER_ORE_PRESETS[i][0];
            final String oreId = MINER_ORE_PRESETS[i][1];
            int col = i % cols;
            int row = i / cols;
            int bx = left + 16 + col * (btnW + gap);
            int by = y + row * 24;
            boolean active = c.minerTargets.contains(oreId);

            this.addDrawableChild(ButtonWidget.builder(
                    Text.literal((active ? "✓ " : "") + label),
                    btn -> {
                        if (c.minerTargets.contains(oreId)) {
                            c.minerTargets.remove(oreId);
                        } else {
                            c.minerTargets.add(oreId);
                        }
                        c.save();
                        boolean nowActive = c.minerTargets.contains(oreId);
                        btn.setMessage(Text.literal((nowActive ? "✓ " : "") + label));
                    }
            ).dimensions(bx, by, btnW, 20).build());
        }

        int actionsY = this.height - 34;
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.minerEnabled ? "Zatrzymaj Kopacza [M]" : "Uruchom Kopacza [M]"),
                btn -> {
                    c.minerEnabled = !c.minerEnabled;
                    if (!c.minerEnabled) AutoMiner.stop(this.client);
                    c.save();
                    btn.setMessage(Text.literal(c.minerEnabled ? "Zatrzymaj Kopacza [M]" : "Uruchom Kopacza [M]"));
                }
        ).dimensions(left + 10, actionsY, 162, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gotowe"),
                btn -> finishAndClose()
        ).dimensions(left + pw - 96, actionsY, 86, 20).build());
    }

    private void initAutoLogTab(int left, int pw, ModConfig c) {
        int rightCtrlX = left + pw - 156;
        int y = 64;

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("-"),
                btn -> {
                    c.autoLogRadius = Math.max(4, c.autoLogRadius - 4);
                    c.save();
                }
        ).dimensions(rightCtrlX, y, 28, 20).build());
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+"),
                btn -> {
                    c.autoLogRadius = Math.min(128, c.autoLogRadius + 4);
                    c.save();
                }
        ).dimensions(rightCtrlX + 112, y, 28, 20).build());

        int addY = 104;
        this.whitelistField = new TextFieldWidget(this.textRenderer, left + 16, addY, pw - 122, 20, Text.literal("Nick gracza"));
        this.whitelistField.setPlaceholder(Text.literal("Wpisz nick gracza, od którego NIE ma logać..."));
        this.whitelistField.setText(lastNick);
        this.whitelistField.setChangedListener(text -> lastNick = text);
        this.addDrawableChild(this.whitelistField);

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("+ Dodaj"),
                btn -> addWhitelistNick()
        ).dimensions(left + pw - 98, addY, 82, 20).build());

        int listTop = 136;
        int listHeight = Math.max(60, this.height - 186);
        this.whitelistWidget = new WhitelistWidget(this.client, pw - 32, listHeight, listTop, 22);
        this.whitelistWidget.setX(left + 16);
        this.addSelectableChild(this.whitelistWidget);
        rebuildWhitelist();

        int actionsY = this.height - 34;
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Wyczyść listę"),
                btn -> {
                    c.autoLogWhitelist.clear();
                    c.save();
                    rebuildWhitelist();
                }
        ).dimensions(left + 10, actionsY, 108, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gotowe"),
                btn -> finishAndClose()
        ).dimensions(left + pw - 96, actionsY, 86, 20).build());

        this.setInitialFocus(this.whitelistField);
    }

    private void addWhitelistNick() {
        if (this.whitelistField == null) return;
        String nick = this.whitelistField.getText().trim();
        if (nick.isEmpty()) return;
        ModConfig c = DeepGlowClient.CONFIG;
        if (!c.isWhitelisted(nick)) {
            c.autoLogWhitelist.add(nick);
            c.save();
        }
        this.lastNick = "";
        this.whitelistField.setText("");
        rebuildWhitelist();
    }

    private void finishAndClose() {
        DeepGlowClient.CONFIG.save();
        if (this.client != null) {
            UndergroundHighlighter.rescan(this.client);
            this.client.setScreen(this.parent);
        }
    }

    private String nextMode(String current) {
        return switch (current) {
            case "buried" -> "below_y";
            case "below_y" -> "both";
            case "both" -> "all";
            default -> "buried";
        };
    }

    private String nextStyle(String current) {
        return switch (current) {
            case "outline" -> "filled";
            case "filled" -> "both";
            default -> "outline";
        };
    }

    private String nextMinerMode(String current) {
        return switch (current) {
            case "nearest_ore" -> "strip_mine";
            case "strip_mine" -> "branch_mine";
            case "branch_mine" -> "tunnel_3x3";
            default -> "nearest_ore";
        };
    }

    private String minerModeLabel(String mode) {
        return switch (mode) {
            case "strip_mine" -> "Tunel 1×2";
            case "branch_mine" -> "Z odnogami";
            case "tunnel_3x3" -> "Tunel 3×3";
            default -> "Najbliższa ruda";
        };
    }

    private String modeLabel(String mode) {
        return switch (mode) {
            case "below_y" -> "Y ≤ " + DeepGlowClient.CONFIG.maxY;
            case "both" -> "Zak.+Y";
            case "all" -> "Wszędzie";
            default -> "Zakopane";
        };
    }

    private String styleLabel(String style) {
        return switch (style) {
            case "filled" -> "Box";
            case "both" -> "Oba";
            default -> "Obrys";
        };
    }

    private void rebuildList() {
        if (this.blockList == null) return;
        String query = this.searchField != null ? this.searchField.getText().trim().toLowerCase(Locale.ROOT) : "";
        this.blockList.clearItems();

        for (BlockEntryData item : this.allBlocks) {
            boolean enabled = DeepGlowClient.CONFIG.highlightedBlocks.containsKey(item.id);
            if (onlySelected && !enabled) continue;
            if (!query.isEmpty()
                    && !item.displayName.toLowerCase(Locale.ROOT).contains(query)
                    && !item.id.toLowerCase(Locale.ROOT).contains(query)
                    && !familyHint(item.id).toLowerCase(Locale.ROOT).contains(query)) {
                continue;
            }
            this.blockList.addItem(new BlockRow(item));
        }
    }

    private void rebuildWhitelist() {
        if (this.whitelistWidget == null) return;
        this.whitelistWidget.clearItems();
        for (String nick : DeepGlowClient.CONFIG.autoLogWhitelist) {
            this.whitelistWidget.addItem(new WhitelistRow(nick));
        }
    }

    private String familyHint(String id) {
        return switch (id) {
            case "minecraft:chest" -> "małe, duże, pułapki, miedziane";
            case "minecraft:trapped_chest" -> "małe i duże";
            case "minecraft:shulker_box" -> "wszystkie kolory i nazwy";
            default -> "";
        };
    }

    @Override
    public void renderBackground(DrawContext context, int mouseX, int mouseY, float delta) {
        super.renderBackground(context, mouseX, mouseY, delta);
        int pw = panelWidth();
        int left = panelLeft();
        int top = 6;
        int bottom = this.height - 8;

        context.fill(left, top, left + pw, bottom, 0xE6101318);
        context.fill(left, top, left + pw, top + 1, 0xFF2B3442);
        context.fill(left, bottom - 1, left + pw, bottom, 0xFF2B3442);
        context.fill(left, top, left + 1, bottom, 0xFF2B3442);
        context.fill(left + pw - 1, top, left + pw, bottom, 0xFF2B3442);

        context.fill(left + 1, top + 1, left + pw - 1, 50, 0xFF161B22);
        context.fill(left + 1, 50, left + pw - 1, 51, 0xFF262E3B);
        context.fill(left + 1, this.height - 40, left + pw - 1, bottom - 1, 0xFF161B22);
        context.fill(left + 1, this.height - 41, left + pw - 1, this.height - 40, 0xFF262E3B);
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        this.renderBackground(context, mouseX, mouseY, delta);
        super.render(context, mouseX, mouseY, delta);

        int pw = panelWidth();
        int left = panelLeft();
        ModConfig c = DeepGlowClient.CONFIG;

        context.drawCenteredTextWithShadow(this.textRenderer, this.title, this.width / 2, 12, 0xFFFFFFFF);

        if (activeTab == 0) {
            if (displaySubTab == 0) {
                if (this.blockList != null) {
                    this.blockList.render(context, mouseX, mouseY, delta);
                }

                int colorY = this.height - 62;
                for (int i = 0; i < COLOR_PRESETS.length; i++) {
                    int bx = left + 96 + i * 22;
                    boolean active = COLOR_PRESETS[i].equalsIgnoreCase(activeColorHex);
                    if (active) {
                        context.fill(bx + 1, colorY + 1, bx + 17, colorY + 19, 0xFFFFFFFF);
                    }
                    context.fill(bx + 2, colorY + 2, bx + 16, colorY + 18, ModConfig.hexToInt(COLOR_PRESETS[i]));
                }

                String info = "Bloki: " + c.scanRadius + " kr. · Gracze: " + c.playerScanRadius + " kr.";
                context.drawTextWithShadow(this.textRenderer, info, left + pw - 10 - this.textRenderer.getWidth(info), colorY + 6, 0xFF94A3B8);
            } else {
                int labelX = left + 18;
                int rightCtrlX = left + pw - 146;
                int y = 68;
                int step = 24;

                context.drawTextWithShadow(this.textRenderer, "Zasięg wykrywania bloków", labelX, y, 0xFFE2E8F0);
                context.drawCenteredTextWithShadow(this.textRenderer, c.scanRadius + " kr.", rightCtrlX + 65, y, 0xFFFFFFFF);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Zasięg wykrywania graczy", labelX, y, 0xFFE2E8F0);
                context.drawCenteredTextWithShadow(this.textRenderer, c.playerScanRadius + " kr.", rightCtrlX + 65, y, 0xFFFFFFFF);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Tryb wykrywania bloków", labelX, y, 0xFFE2E8F0);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Maksymalna wysokość Y", labelX, y, 0xFFE2E8F0);
                context.drawCenteredTextWithShadow(this.textRenderer, "Y ≤ " + c.maxY, rightCtrlX + 65, y, 0xFFFFFFFF);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Styl podświetlenia", labelX, y, 0xFFE2E8F0);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Widoczne przez ściany", labelX, y, 0xFFE2E8F0);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Przezroczystość boxa", labelX, y, 0xFFE2E8F0);
                context.drawCenteredTextWithShadow(this.textRenderer, Math.round(c.fillOpacity * 100) + "%", rightCtrlX + 65, y, 0xFFFFFFFF);
                y += step + 6;

                context.fill(labelX, y - 5, left + pw - 18, y - 4, 0xFF262E3B);

                context.drawTextWithShadow(this.textRenderer, "Ramka graczy (ESP)", labelX, y, 0xFFFDA4AF);
                context.drawCenteredTextWithShadow(this.textRenderer, String.format(Locale.ROOT, "+%.2f", c.playerBoxExpand), rightCtrlX + 20, y, 0xFFFFFFFF);
                y += step;

                context.drawTextWithShadow(this.textRenderer, "Kolor podświetlenia graczy", labelX, y, 0xFFE2E8F0);
                context.fill(rightCtrlX - 24, y - 2, rightCtrlX - 6, y + 12, ModConfig.hexToInt(c.playersColor));
                y += step + 2;

                context.drawText(this.textRenderer, "Uwaga: ramka graczy jest tylko wizualna, nie zwiększa zasięgu bicia.", labelX, y, 0xFF94A3B8, false);
            }
        } else if (activeTab == 1) {
            int labelX = left + 18;
            int rightCtrlX = left + pw - 156;
            int y = 68;
            int step = 25;

            context.drawTextWithShadow(this.textRenderer, "Tryb kopania", labelX, y, 0xFFE2E8F0);
            y += step;

            context.drawTextWithShadow(this.textRenderer, "Automatycznie wybierz najlepszy kilof", labelX, y, 0xFFE2E8F0);
            y += step;

            context.drawTextWithShadow(this.textRenderer, "Unikaj lawy i przepaści", labelX, y, 0xFFE2E8F0);
            y += step;

            context.drawTextWithShadow(this.textRenderer, "Auto-log po obrażeniach", labelX, y, 0xFFE2E8F0);
            y += step;

            context.drawTextWithShadow(this.textRenderer, "Wyloguj gdy stracisz więcej niż", labelX, y, 0xFFE2E8F0);
            String heartsStr = String.format(Locale.ROOT, "%.1f serca", c.minerMaxDamageHearts);
            context.drawCenteredTextWithShadow(this.textRenderer, heartsStr, rightCtrlX + 70, y, 0xFFFDA4AF);
            y += step + 6;

            context.fill(labelX, y - 2, left + pw - 18, y - 1, 0xFF262E3B);
            context.drawTextWithShadow(this.textRenderer, "Rudy do automatycznego kopania:", labelX, y + 3, 0xFF94A3B8);
        } else {
            int labelX = left + 18;
            int rightCtrlX = left + pw - 156;
            context.drawTextWithShadow(this.textRenderer, "Wyloguj gdy obcy gracz podejdzie na", labelX, 70, 0xFFE2E8F0);
            context.drawCenteredTextWithShadow(this.textRenderer, c.autoLogRadius + " kratek", rightCtrlX + 70, 70, 0xFFFDA4AF);

            context.fill(labelX, 94, left + pw - 18, 95, 0xFF262E3B);

            if (this.whitelistWidget != null) {
                this.whitelistWidget.render(context, mouseX, mouseY, delta);
            }
            if (c.autoLogWhitelist.isEmpty()) {
                context.drawCenteredTextWithShadow(this.textRenderer, "Brak wyjątków — mod wyloguje od każdego gracza.", this.width / 2, 168, 0xFF64748B);
            }
        }
    }

    @Override
    public void close() {
        finishAndClose();
    }

    private class BlockListWidget extends AlwaysSelectedEntryListWidget<BlockRow> {
        public BlockListWidget(MinecraftClient client, int width, int height, int y, int itemHeight) {
            super(client, width, height, y, itemHeight);
        }

        public void clearItems() {
            this.clearEntries();
        }

        public void addItem(BlockRow row) {
            this.addEntry(row);
        }

        @Override
        public int getRowWidth() {
            return Math.max(200, BlockHighlighterScreen.this.panelWidth() - 40);
        }
    }

    private class BlockRow extends AlwaysSelectedEntryListWidget.Entry<BlockRow> {
        private final BlockEntryData data;

        public BlockRow(BlockEntryData data) {
            this.data = data;
        }

        @Override
        public void render(DrawContext context, int index, int y, int x, int entryWidth, int entryHeight,
                           int mouseX, int mouseY, boolean hovered, float tickDelta) {
            String hex = DeepGlowClient.CONFIG.highlightedBlocks.get(data.id);
            boolean enabled = hex != null;

            if (hovered) {
                context.fill(x, y, x + entryWidth, y + entryHeight - 2, 0x22FFFFFF);
            } else if (enabled) {
                context.fill(x, y, x + entryWidth, y + entryHeight - 2, 0x1210B981);
            }

            int checkColor = enabled ? 0xFF10B981 : 0xFF334155;
            context.fill(x + 4, y + 7, x + 16, y + 19, checkColor);
            if (enabled) {
                context.drawText(BlockHighlighterScreen.this.textRenderer, "✓", x + 7, y + 9, 0xFFFFFFFF, false);
            }

            Item asItem = data.block.asItem();
            if (asItem != Items.AIR) {
                context.drawItem(new ItemStack(asItem), x + 23, y + 4);
            } else if (BlockHighlighterScreen.this.client != null) {
                Sprite sprite = BlockHighlighterScreen.this.client.getBlockRenderManager().getModel(data.block.getDefaultState()).getParticleSprite();
                if (sprite != null) {
                    ${config.mcVersion === '1.21.4'
                      ? 'context.drawSpriteStretched(RenderLayer::getGuiTextured, sprite, x + 23, y + 4, 16, 16);'
                      : 'context.drawSprite(x + 23, y + 4, 0, 16, 16, sprite);'}
                }
            }

            context.drawTextWithShadow(BlockHighlighterScreen.this.textRenderer, data.displayName, x + 45, y + 4, enabled ? 0xFFFFFFFF : 0xFFCBD5E1);
            String hint = familyHint(data.id);
            String subtitle = hint.isEmpty() ? data.id : data.id + " · " + hint;
            context.drawText(BlockHighlighterScreen.this.textRenderer, subtitle, x + 45, y + 15, 0xFF64748B, false);

            if (enabled) {
                int swX = x + entryWidth - 64;
                context.fill(swX, y + 6, swX + 14, y + 20, ModConfig.hexToInt(hex));
                context.drawText(BlockHighlighterScreen.this.textRenderer, hex, swX + 18, y + 9, 0xFFE2E8F0, false);
            }
        }

        @Override
        public boolean mouseClicked(double mouseX, double mouseY, int button) {
            selectedBlockId = data.id;
            if (DeepGlowClient.CONFIG.highlightedBlocks.containsKey(data.id)) {
                DeepGlowClient.CONFIG.highlightedBlocks.remove(data.id);
            } else {
                String color = activeColorHex.matches("^#[0-9a-fA-F]{6}$") ? activeColorHex : "#22D3EE";
                DeepGlowClient.CONFIG.highlightedBlocks.put(data.id, color.toUpperCase());
            }
            DeepGlowClient.CONFIG.save();
            UndergroundHighlighter.invalidateCache();
            return true;
        }

        @Override
        public Text getNarration() {
            return Text.literal(data.displayName);
        }
    }

    private class WhitelistWidget extends AlwaysSelectedEntryListWidget<WhitelistRow> {
        public WhitelistWidget(MinecraftClient client, int width, int height, int y, int itemHeight) {
            super(client, width, height, y, itemHeight);
        }

        public void clearItems() {
            this.clearEntries();
        }

        public void addItem(WhitelistRow row) {
            this.addEntry(row);
        }

        @Override
        public int getRowWidth() {
            return Math.max(180, BlockHighlighterScreen.this.panelWidth() - 52);
        }
    }

    private class WhitelistRow extends AlwaysSelectedEntryListWidget.Entry<WhitelistRow> {
        private final String nick;

        public WhitelistRow(String nick) {
            this.nick = nick;
        }

        @Override
        public void render(DrawContext context, int index, int y, int x, int entryWidth, int entryHeight,
                           int mouseX, int mouseY, boolean hovered, float tickDelta) {
            context.fill(x, y, x + entryWidth, y + entryHeight - 2, hovered ? 0x26EF4444 : 0x18FFFFFF);
            context.drawTextWithShadow(BlockHighlighterScreen.this.textRenderer, nick, x + 8, y + 6, 0xFFE2E8F0);
            String removeLabel = hovered ? "Kliknij, aby usunąć ×" : "×";
            context.drawText(BlockHighlighterScreen.this.textRenderer, removeLabel, x + entryWidth - 8 - BlockHighlighterScreen.this.textRenderer.getWidth(removeLabel), y + 6, hovered ? 0xFFFCA5A5 : 0xFF94A3B8, false);
        }

        @Override
        public boolean mouseClicked(double mouseX, double mouseY, int button) {
            DeepGlowClient.CONFIG.autoLogWhitelist.remove(nick);
            DeepGlowClient.CONFIG.save();
            rebuildWhitelist();
            return true;
        }

        @Override
        public Text getNarration() {
            return Text.literal(nick);
        }
    }
}
`,
    },
    {
      path: 'config/deepglow.json',
      language: 'json',
      description: 'Twoja zapisana konfiguracja do wrzucenia do .minecraft/config/',
      content: buildConfigJsonString(config),
    },
    {
      path: '.gitignore',
      language: 'ignore',
      description: 'Ignoruje pliki tymczasowe Gradle i IDE przed wysłaniem na GitHub',
      content: `.gradle/
build/
run/
.idea/
*.iml
.vscode/
.DS_Store
out/
`,
    },
    {
      path: '.github/workflows/build-jar.yml',
      language: 'yml',
      description: 'Automatycznie buduje plik deepglow-1.0.0.jar w GitHub Actions',
      content: `name: Build Minecraft Mod (.jar)

on:
  push:
    branches: [ main, master ]
    tags: [ 'v*' ]
  pull_request:
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build:
    runs-on: ubuntu-latest

    steps:
      - name: Pobierz kod repozytorium
        uses: actions/checkout@v4

      - name: Zainstaluj Java ${spec.java}
        uses: actions/setup-java@v4
        with:
          java-version: '${spec.java}'
          distribution: 'temurin'

      - name: Skonfiguruj Gradle
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '${config.mcVersion === '1.21.11' ? '9.2.1' : config.mcVersion === '1.21.4' ? '8.11.1' : config.mcVersion === '1.21.1' ? '8.10.2' : '8.7'}'

      - name: Zbuduj plik .jar moda
        run: gradle build --no-daemon

      - name: Zapisz gotowy plik .jar jako artefakt
        uses: actions/upload-artifact@v4
        with:
          name: deepglow-${spec.minecraft}-jar
          path: |
            build/libs/*.jar
            !build/libs/*-sources.jar
          if-no-files-found: error

      - name: Opublikuj Release na GitHubie (dla tagów v*)
        if: startsWith(github.ref, 'refs/tags/v')
        uses: softprops/action-gh-release@v2
        with:
          files: |
            build/libs/*.jar
            !build/libs/*-sources.jar
`,
    },
    {
      path: 'README.md',
      language: 'md',
      description: 'Instrukcja kompilacji pliku .jar na GitHubie oraz instalacji w Minecraft',
      content: `# DeepGlow — Mod Fabric do podświetlania bloków pod ziemią

Wygenerowany projekt dla **Minecraft ${spec.minecraft}** (Fabric Loader ${spec.loader}, Java ${spec.java}).

## Jak automatycznie zrobić plik .jar na GitHubie (bez instalowania Javy)?
1. Utwórz nowe repozytorium na GitHubie (np. \`deepglow\`).
2. Rozpakuj ten plik \`.zip\` i wrzuć całą zawartość do repozytorium (przez **Add file → Upload files** albo \`git push\`). Upewnij się, że plik \`.github/workflows/build-jar.yml\` również trafił do repozytorium.
3. Wejdź w zakładkę **Actions** na GitHubie — workflow **Build Minecraft Mod (.jar)** uruchomi się sam (możesz też kliknąć **Run workflow**).
4. Po około 1–2 minutach wejdź w zakończony bieg i pobierz gotowy plik \`.jar\` z sekcji **Artifacts → deepglow-${spec.minecraft}-jar**.

## Jak zbudować plik .jar lokalnie?
1. Rozpakuj ten folder i otwórz w terminalu (wymagane **Java ${spec.java}**).
2. Wygeneruj wrapper Gradle: \`gradle wrapper\`.
3. Uruchom \`./gradlew build\` (na Windows: \`gradlew.bat build\`).
4. Gotowy plik moda znajdziesz w \`build/libs/deepglow-1.0.0.jar\`.

## Instalacja w grze
1. Zainstaluj **Fabric Loader ${spec.loader}** dla Minecraft ${spec.minecraft}.
2. Wrzuć **Fabric API (${spec.fabricApi})** oraz \`deepglow-1.0.0.jar\` do folderu \`.minecraft/mods/\`.
3. Opcjonalnie skopiuj plik \`config/deepglow.json\` do \`.minecraft/config/deepglow.json\`.
4. W grze wciśnij **${config.openGuiKey}**, aby otworzyć GUI moda (${enabledEntries.length} zapisanych bloków).
`,
    },
  ];

  // Fix small identifier helper unused warning note cleanly
  void idExpr;
  return files;
}
