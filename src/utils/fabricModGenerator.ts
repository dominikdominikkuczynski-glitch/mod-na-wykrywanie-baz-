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
    undergroundMode: config.undergroundMode,
    maxY: config.maxY,
    scanRadius: config.scanRadius,
    highlightStyle: config.highlightStyle,
    throughWalls: config.throughWalls,
    lineWidth: Number(config.lineWidth.toFixed(1)),
    fillOpacity: Number(config.fillOpacity.toFixed(2)),
    scanIntervalTicks: config.scanIntervalTicks,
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
            if (drawPlayers) {
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    double px = MathHelper.lerp(tickDelta, p.prevX, p.getX());
                    double py = MathHelper.lerp(tickDelta, p.prevY, p.getY());
                    double pz = MathHelper.lerp(tickDelta, p.prevZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(0.06);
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
            if (drawPlayers) {
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    double px = MathHelper.lerp(tickDelta, p.prevX, p.getX());
                    double py = MathHelper.lerp(tickDelta, p.prevY, p.getY());
                    double pz = MathHelper.lerp(tickDelta, p.prevZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(0.06);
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
            if (drawPlayers) {
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    double px = MathHelper.lerp(tickDelta, p.prevX, p.getX());
                    double py = MathHelper.lerp(tickDelta, p.prevY, p.getY());
                    double pz = MathHelper.lerp(tickDelta, p.prevZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(0.06);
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
            if (drawPlayers) {
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    double px = MathHelper.lerp(tickDelta, p.prevX, p.getX());
                    double py = MathHelper.lerp(tickDelta, p.prevY, p.getY());
                    double pz = MathHelper.lerp(tickDelta, p.prevZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(0.06);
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
              'key.category.deepglow.main': 'DeepGlow — Podświetlanie bloków',
              'key.deepglow.open_gui': 'Otwórz GUI wyboru bloków',
              'key.deepglow.toggle': 'Włącz / wyłącz podświetlanie',
              'screen.deepglow.title': 'DeepGlow — Bloki pod ziemią',
            }
          : {
              'category.deepglow': 'DeepGlow — Podświetlanie bloków',
              'key.deepglow.open_gui': 'Otwórz GUI wyboru bloków',
              'key.deepglow.toggle': 'Włącz / wyłącz podświetlanie',
              'screen.deepglow.title': 'DeepGlow — Bloki pod ziemią',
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
              'key.category.deepglow.main': 'DeepGlow — Underground Highlighter',
              'key.deepglow.open_gui': 'Open Block Highlighter GUI',
              'key.deepglow.toggle': 'Toggle Highlighting',
              'screen.deepglow.title': 'DeepGlow — Underground Blocks',
            }
          : {
              'category.deepglow': 'DeepGlow — Underground Highlighter',
              'key.deepglow.open_gui': 'Open Block Highlighter GUI',
              'key.deepglow.toggle': 'Toggle Highlighting',
              'screen.deepglow.title': 'DeepGlow — Underground Blocks',
            },
        null,
        2,
      ),
    },
    {
      path: 'src/main/java/pl/deepglow/DeepGlowClient.java',
      language: 'java',
      description: `Główna klasa klienta — klawisz GUI [${config.openGuiKey}], skaner i renderer`,
      content: `package pl.deepglow;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import net.minecraft.text.Text;${config.mcVersion === '1.21.11' ? '\nimport net.minecraft.util.Identifier;' : ''}
import org.lwjgl.glfw.GLFW;
import pl.deepglow.config.ModConfig;
import pl.deepglow.gui.BlockHighlighterScreen;
import pl.deepglow.render.UndergroundHighlighter;

public class DeepGlowClient implements ClientModInitializer {
    public static final String MOD_ID = "deepglow";${config.mcVersion === '1.21.11' ? '\n    public static final KeyBinding.Category KEY_CATEGORY = KeyBinding.Category.create(Identifier.of(MOD_ID, "main"));' : ''}
    public static ModConfig CONFIG;

    private static KeyBinding openGuiKey;
    private static KeyBinding toggleModKey;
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
${config.mcVersion === '1.21.11' ? '' : '\n        UndergroundHighlighter.register();\n'}

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (client.player == null || client.world == null) return;

            while (openGuiKey.wasPressed()) {
                client.setScreen(new BlockHighlighterScreen(client.currentScreen));
            }

            while (toggleModKey.wasPressed()) {
                CONFIG.enabled = !CONFIG.enabled;
                CONFIG.save();
                UndergroundHighlighter.invalidateCache();
                client.player.sendMessage(
                        Text.literal("§8[§aDeepGlow§8] Podświetlanie: " + (CONFIG.enabled ? "§aWŁĄCZONE" : "§cWYŁĄCZONE")),
                        true
                );
            }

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
      description: 'Zapis/odczyt konfiguracji deepglow.json z Twoimi wybranymi blokami i kolorami',
      content: `package pl.deepglow.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;

public class ModConfig {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final Path CONFIG_PATH = FabricLoader.getInstance()
            .getConfigDir()
            .resolve("deepglow.json");

    public boolean enabled = ${config.modEnabled};
    public boolean highlightPlayers = ${config.highlightPlayers};
    public String playersColor = "${config.playersColor.toUpperCase()}";
    /** "buried" = brak dostępu do nieba, "below_y" = poniżej maxY, "both" = obie zasady, "all" = wszędzie (także na powierzchni) */
    public String undergroundMode = "${config.undergroundMode}";
    public int maxY = ${config.maxY};
    public int scanRadius = ${config.scanRadius};
    /** "outline", "filled", "both" */
    public String highlightStyle = "${config.highlightStyle}";
    public boolean throughWalls = ${config.throughWalls};
    public float lineWidth = ${config.lineWidth.toFixed(1)}f;
    public float fillOpacity = ${config.fillOpacity.toFixed(2)}f;
    public int scanIntervalTicks = ${config.scanIntervalTicks};

    /** Mapa ID bloku -> kolor HEX, np. "minecraft:diamond_ore": "#22D3EE" */
    public Map<String, String> highlightedBlocks = new LinkedHashMap<>();

    public static ModConfig createDefault() {
        ModConfig config = new ModConfig();
${defaultBlocksMapJava}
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
                    return loaded;
                }
            } catch (IOException ignored) {
            }
        }
        ModConfig def = createDefault();
        def.save();
        return def;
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
            if (drawPlayers) {
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    double px = MathHelper.lerp(tickProgress, p.lastX, p.getX());
                    double py = MathHelper.lerp(tickProgress, p.lastY, p.getY());
                    double pz = MathHelper.lerp(tickProgress, p.lastZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(0.06);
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
            if (drawPlayers) {
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    double px = MathHelper.lerp(tickProgress, p.lastX, p.getX());
                    double py = MathHelper.lerp(tickProgress, p.lastY, p.getY());
                    double pz = MathHelper.lerp(tickProgress, p.lastZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(0.06);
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
      description: 'Wbudowane GUI w grze: wyszukiwarka, lista wszystkich bloków, wybór koloru',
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

    private final Screen parent;
    private final List<BlockEntryData> allBlocks = new ArrayList<>();
    private TextFieldWidget searchField;
    private TextFieldWidget colorField;
    private BlockListWidget blockList;
    private boolean onlySelected = false;
    private String selectedBlockId = null;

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

    @Override
    protected void init() {
        int panelWidth = Math.min(480, this.width - 28);
        int left = (this.width - panelWidth) / 2;

        this.searchField = new TextFieldWidget(this.textRenderer, left, 32, panelWidth - 118, 20, Text.literal("Szukaj bloku"));
        this.searchField.setPlaceholder(Text.literal("Szukaj (np. diamond, złoto, skrzynia)..."));
        this.searchField.setChangedListener(text -> rebuildList());
        this.addDrawableChild(this.searchField);

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(onlySelected ? "Wybrane: TAK" : "Wybrane: WSZ."),
                btn -> {
                    onlySelected = !onlySelected;
                    btn.setMessage(Text.literal(onlySelected ? "Wybrane: TAK" : "Wybrane: WSZ."));
                    rebuildList();
                }
        ).dimensions(left + panelWidth - 112, 32, 112, 20).build());

        this.blockList = new BlockListWidget(this.client, this.width, this.height - 134, 58, 26);
        this.addSelectableChild(this.blockList);
        rebuildList();

        int bottomY = this.height - 68;
        this.colorField = new TextFieldWidget(this.textRenderer, left, bottomY, 84, 20, Text.literal("Kolor HEX"));
        this.colorField.setText("#22D3EE");
        this.colorField.setChangedListener(hex -> {
            if (selectedBlockId != null && hex.matches("^#?[0-9a-fA-F]{6}$")) {
                String normalized = (hex.startsWith("#") ? hex : "#" + hex).toUpperCase();
                if (DeepGlowClient.CONFIG.highlightedBlocks.containsKey(selectedBlockId)) {
                    DeepGlowClient.CONFIG.highlightedBlocks.put(selectedBlockId, normalized);
                    DeepGlowClient.CONFIG.save();
                }
            }
        });
        this.addDrawableChild(this.colorField);

        for (int i = 0; i < COLOR_PRESETS.length; i++) {
            final String hex = COLOR_PRESETS[i];
            int bx = left + 92 + i * 22;
            this.addDrawableChild(ButtonWidget.builder(Text.literal(""), btn -> {
                this.colorField.setText(hex);
                if (selectedBlockId != null) {
                    DeepGlowClient.CONFIG.highlightedBlocks.put(selectedBlockId, hex);
                    DeepGlowClient.CONFIG.save();
                }
            }).dimensions(bx, bottomY, 18, 20).build());
        }

        int actionsY = this.height - 38;
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Bloki: " + (DeepGlowClient.CONFIG.enabled ? "WŁ" : "WYŁ")),
                btn -> {
                    ModConfig c = DeepGlowClient.CONFIG;
                    c.enabled = !c.enabled;
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                    btn.setMessage(Text.literal("Bloki: " + (c.enabled ? "WŁ" : "WYŁ")));
                }
        ).dimensions(left, actionsY, 68, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gracze: " + (DeepGlowClient.CONFIG.highlightPlayers ? "WŁ" : "WYŁ")),
                btn -> {
                    ModConfig c = DeepGlowClient.CONFIG;
                    c.highlightPlayers = !c.highlightPlayers;
                    c.save();
                    btn.setMessage(Text.literal("Gracze: " + (c.highlightPlayers ? "WŁ" : "WYŁ")));
                }
        ).dimensions(left + 72, actionsY, 76, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Ziemia: " + modeLabel(DeepGlowClient.CONFIG.undergroundMode)),
                btn -> {
                    ModConfig c = DeepGlowClient.CONFIG;
                    c.undergroundMode = switch (c.undergroundMode) {
                        case "buried" -> "below_y";
                        case "below_y" -> "both";
                        case "both" -> "all";
                        default -> "buried";
                    };
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                    btn.setMessage(Text.literal("Ziemia: " + modeLabel(c.undergroundMode)));
                }
        ).dimensions(left + 152, actionsY, 100, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Styl: " + styleLabel(DeepGlowClient.CONFIG.highlightStyle)),
                btn -> {
                    ModConfig c = DeepGlowClient.CONFIG;
                    c.highlightStyle = switch (c.highlightStyle) {
                        case "outline" -> "filled";
                        case "filled" -> "both";
                        default -> "outline";
                    };
                    c.save();
                    btn.setMessage(Text.literal("Styl: " + styleLabel(c.highlightStyle)));
                }
        ).dimensions(left + 256, actionsY, 68, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Wyczyść"),
                btn -> {
                    DeepGlowClient.CONFIG.highlightedBlocks.clear();
                    DeepGlowClient.CONFIG.save();
                    UndergroundHighlighter.invalidateCache();
                    rebuildList();
                }
        ).dimensions(left + panelWidth - 134, actionsY, 64, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gotowe"),
                btn -> {
                    DeepGlowClient.CONFIG.save();
                    if (this.client != null) {
                        UndergroundHighlighter.rescan(this.client);
                        this.client.setScreen(this.parent);
                    }
                }
        ).dimensions(left + panelWidth - 66, actionsY, 66, 20).build());

        this.setInitialFocus(this.searchField);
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

    private String familyHint(String id) {
        return switch (id) {
            case "minecraft:chest" -> "małe, duże, pułapki, miedziane";
            case "minecraft:trapped_chest" -> "małe i duże";
            case "minecraft:shulker_box" -> "wszystkie kolory i nazwy";
            default -> "";
        };
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        super.render(context, mouseX, mouseY, delta);
        this.blockList.render(context, mouseX, mouseY, delta);

        context.drawCenteredTextWithShadow(this.textRenderer, this.title, this.width / 2, 12, 0xFFFFFF);

        int panelWidth = Math.min(480, this.width - 28);
        int left = (this.width - panelWidth) / 2;
        int bottomY = this.height - 68;

        for (int i = 0; i < COLOR_PRESETS.length; i++) {
            int bx = left + 92 + i * 22 + 2;
            context.fill(bx, bottomY + 2, bx + 14, bottomY + 18, ModConfig.hexToInt(COLOR_PRESETS[i]));
        }

        String info = "Wybranych: " + DeepGlowClient.CONFIG.highlightedBlocks.size();
        context.drawTextWithShadow(this.textRenderer, info, left + panelWidth - this.textRenderer.getWidth(info), bottomY + 6, 0xA0AEC0);
    }

    @Override
    public void close() {
        DeepGlowClient.CONFIG.save();
        if (this.client != null) {
            UndergroundHighlighter.rescan(this.client);
            this.client.setScreen(this.parent);
        }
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
            return Math.min(460, BlockHighlighterScreen.this.width - 44);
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
            }

            int checkColor = enabled ? 0xFF10B981 : 0xFF475569;
            context.fill(x + 4, y + 6, x + 16, y + 18, checkColor);
            if (enabled) {
                context.drawText(BlockHighlighterScreen.this.textRenderer, "✓", x + 7, y + 8, 0xFFFFFFFF, false);
            }

            Item asItem = data.block.asItem();
            if (asItem != Items.AIR) {
                context.drawItem(new ItemStack(asItem), x + 22, y + 3);
            } else if (BlockHighlighterScreen.this.client != null) {
                Sprite sprite = BlockHighlighterScreen.this.client.getBlockRenderManager()
                        .getModels()
                        .getModelParticleSprite(data.block.getDefaultState());
                if (sprite != null) {
                    context.drawSpriteStretched(RenderPipelines.GUI_TEXTURED, sprite, x + 22, y + 3, 16, 16);
                }
            }

            context.drawTextWithShadow(BlockHighlighterScreen.this.textRenderer, data.displayName, x + 44, y + 4, enabled ? 0xFFFFFF : 0xCBD5E1);
            String hint = familyHint(data.id);
            String subtitle = hint.isEmpty() ? data.id : data.id + " (" + hint + ")";
            context.drawText(BlockHighlighterScreen.this.textRenderer, subtitle, x + 44, y + 14, 0x64748B, false);

            if (enabled) {
                int swX = x + entryWidth - 58;
                context.fill(swX, y + 5, swX + 14, y + 19, ModConfig.hexToInt(hex));
                context.drawText(BlockHighlighterScreen.this.textRenderer, hex, swX + 18, y + 8, 0xE2E8F0, false);
            }
        }

        @Override
        public boolean mouseClicked(Click click, boolean doubled) {
            selectedBlockId = data.id;
            if (DeepGlowClient.CONFIG.highlightedBlocks.containsKey(data.id)) {
                DeepGlowClient.CONFIG.highlightedBlocks.remove(data.id);
            } else {
                String color = BlockHighlighterScreen.this.colorField.getText();
                if (!color.matches("^#[0-9a-fA-F]{6}$")) color = "#22D3EE";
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

    private final Screen parent;
    private final List<BlockEntryData> allBlocks = new ArrayList<>();
    private TextFieldWidget searchField;
    private TextFieldWidget colorField;
    private BlockListWidget blockList;
    private boolean onlySelected = false;
    private String selectedBlockId = null;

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

    @Override
    protected void init() {
        int panelWidth = Math.min(460, this.width - 28);
        int left = (this.width - panelWidth) / 2;

        // Pole wyszukiwania bloków po nazwie lub ID
        this.searchField = new TextFieldWidget(this.textRenderer, left, 32, panelWidth - 118, 20, Text.literal("Szukaj bloku"));
        this.searchField.setPlaceholder(Text.literal("Szukaj (np. diamond, złoto, skrzynia)..."));
        this.searchField.setChangedListener(text -> rebuildList());
        this.addDrawableChild(this.searchField);

        // Filtr "Tylko wybrane"
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(onlySelected ? "Wybrane: TAK" : "Wybrane: WSZ."),
                btn -> {
                    onlySelected = !onlySelected;
                    btn.setMessage(Text.literal(onlySelected ? "Wybrane: TAK" : "Wybrane: WSZ."));
                    rebuildList();
                }
        ).dimensions(left + panelWidth - 112, 32, 112, 20).build());

        // Scrollowana lista bloków
        this.blockList = new BlockListWidget(this.client, this.width, this.height - 134, 58, 26);
        this.addSelectableChild(this.blockList);
        rebuildList();

        // Pole koloru HEX dla zaznaczonego bloku
        int bottomY = this.height - 68;
        this.colorField = new TextFieldWidget(this.textRenderer, left, bottomY, 84, 20, Text.literal("Kolor HEX"));
        this.colorField.setText("#22D3EE");
        this.colorField.setChangedListener(hex -> {
            if (selectedBlockId != null && hex.matches("^#?[0-9a-fA-F]{6}$")) {
                String normalized = (hex.startsWith("#") ? hex : "#" + hex).toUpperCase();
                if (DeepGlowClient.CONFIG.highlightedBlocks.containsKey(selectedBlockId)) {
                    DeepGlowClient.CONFIG.highlightedBlocks.put(selectedBlockId, normalized);
                    DeepGlowClient.CONFIG.save();
                }
            }
        });
        this.addDrawableChild(this.colorField);

        // Szybkie przyciski presetów kolorów
        for (int i = 0; i < COLOR_PRESETS.length; i++) {
            final String hex = COLOR_PRESETS[i];
            int bx = left + 92 + i * 22;
            this.addDrawableChild(ButtonWidget.builder(Text.literal(""), btn -> {
                this.colorField.setText(hex);
                if (selectedBlockId != null) {
                    DeepGlowClient.CONFIG.highlightedBlocks.put(selectedBlockId, hex);
                    DeepGlowClient.CONFIG.save();
                }
            }).dimensions(bx, bottomY, 18, 20).build());
        }

        // Dolny pasek przycisków: Bloki WŁ/WYŁ, Gracze WŁ/WYŁ, tryb podziemi, styl, zapis
        int actionsY = this.height - 38;
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Bloki: " + (DeepGlowClient.CONFIG.enabled ? "WŁ" : "WYŁ")),
                btn -> {
                    ModConfig c = DeepGlowClient.CONFIG;
                    c.enabled = !c.enabled;
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                    btn.setMessage(Text.literal("Bloki: " + (c.enabled ? "WŁ" : "WYŁ")));
                }
        ).dimensions(left, actionsY, 72, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gracze: " + (DeepGlowClient.CONFIG.highlightPlayers ? "WŁ" : "WYŁ")),
                btn -> {
                    ModConfig c = DeepGlowClient.CONFIG;
                    c.highlightPlayers = !c.highlightPlayers;
                    c.save();
                    btn.setMessage(Text.literal("Gracze: " + (c.highlightPlayers ? "WŁ" : "WYŁ")));
                }
        ).dimensions(left + 76, actionsY, 80, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Ziemia: " + modeLabel(DeepGlowClient.CONFIG.undergroundMode)),
                btn -> {
                    ModConfig c = DeepGlowClient.CONFIG;
                    c.undergroundMode = switch (c.undergroundMode) {
                        case "buried" -> "below_y";
                        case "below_y" -> "both";
                        case "both" -> "all";
                        default -> "buried";
                    };
                    c.save();
                    UndergroundHighlighter.invalidateCache();
                    btn.setMessage(Text.literal("Ziemia: " + modeLabel(c.undergroundMode)));
                }
        ).dimensions(left + 160, actionsY, 102, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Styl: " + styleLabel(DeepGlowClient.CONFIG.highlightStyle)),
                btn -> {
                    ModConfig c = DeepGlowClient.CONFIG;
                    c.highlightStyle = switch (c.highlightStyle) {
                        case "outline" -> "filled";
                        case "filled" -> "both";
                        default -> "outline";
                    };
                    c.save();
                    btn.setMessage(Text.literal("Styl: " + styleLabel(c.highlightStyle)));
                }
        ).dimensions(left + 266, actionsY, 68, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Wyczyść"),
                btn -> {
                    DeepGlowClient.CONFIG.highlightedBlocks.clear();
                    DeepGlowClient.CONFIG.save();
                    UndergroundHighlighter.invalidateCache();
                    rebuildList();
                }
        ).dimensions(left + panelWidth - 150, actionsY, 70, 20).build());

        this.addDrawableChild(ButtonWidget.builder(
                Text.literal("Gotowe"),
                btn -> {
                    DeepGlowClient.CONFIG.save();
                    if (this.client != null) {
                        UndergroundHighlighter.rescan(this.client);
                        this.client.setScreen(this.parent);
                    }
                }
        ).dimensions(left + panelWidth - 74, actionsY, 74, 20).build());

        this.setInitialFocus(this.searchField);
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

    private String familyHint(String id) {
        return switch (id) {
            case "minecraft:chest" -> "małe, duże, pułapki, miedziane";
            case "minecraft:trapped_chest" -> "małe i duże";
            case "minecraft:shulker_box" -> "wszystkie kolory i nazwy";
            default -> "";
        };
    }

    @Override
    public void render(DrawContext context, int mouseX, int mouseY, float delta) {
        this.renderBackground(context, mouseX, mouseY, delta);
        this.blockList.render(context, mouseX, mouseY, delta);
        super.render(context, mouseX, mouseY, delta);

        context.drawCenteredTextWithShadow(this.textRenderer, this.title, this.width / 2, 12, 0xFFFFFF);

        int panelWidth = Math.min(460, this.width - 28);
        int left = (this.width - panelWidth) / 2;
        int bottomY = this.height - 68;

        // Kolorowe kwadraciki na przyciskach presetów
        for (int i = 0; i < COLOR_PRESETS.length; i++) {
            int bx = left + 92 + i * 22 + 2;
            context.fill(bx, bottomY + 2, bx + 14, bottomY + 18, ModConfig.hexToInt(COLOR_PRESETS[i]));
        }

        // Etykieta liczby zaznaczonych bloków
        String info = "Wybranych: " + DeepGlowClient.CONFIG.highlightedBlocks.size();
        context.drawTextWithShadow(this.textRenderer, info, left + panelWidth - this.textRenderer.getWidth(info), bottomY + 6, 0xA0AEC0);
    }

    @Override
    public void close() {
        DeepGlowClient.CONFIG.save();
        if (this.client != null) {
            UndergroundHighlighter.rescan(this.client);
            this.client.setScreen(this.parent);
        }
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
            return Math.min(440, BlockHighlighterScreen.this.width - 44);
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
            }

            // Pole wyboru (checkbox)
            int checkColor = enabled ? 0xFF10B981 : 0xFF475569;
            context.fill(x + 4, y + 6, x + 16, y + 18, checkColor);
            if (enabled) {
                context.drawText(BlockHighlighterScreen.this.textRenderer, "✓", x + 7, y + 8, 0xFFFFFFFF, false);
            }

            // Prawdziwa tekstura bloku z paczki zasobów Minecraft (item lub sprite modelu)
            Item asItem = data.block.asItem();
            if (asItem != Items.AIR) {
                context.drawItem(new ItemStack(asItem), x + 22, y + 3);
            } else if (BlockHighlighterScreen.this.client != null) {
                Sprite sprite = BlockHighlighterScreen.this.client.getBlockRenderManager().getModel(data.block.getDefaultState()).getParticleSprite();
                if (sprite != null) {
                    ${config.mcVersion === '1.21.4'
                      ? 'context.drawSpriteStretched(RenderLayer::getGuiTextured, sprite, x + 22, y + 3, 16, 16);'
                      : 'context.drawSprite(x + 22, y + 3, 0, 16, 16, sprite);'}
                }
            }

            // Nazwa i ID bloku
            context.drawTextWithShadow(BlockHighlighterScreen.this.textRenderer, data.displayName, x + 44, y + 4, enabled ? 0xFFFFFF : 0xCBD5E1);
            String hint = familyHint(data.id);
            String subtitle = hint.isEmpty() ? data.id : data.id + " (" + hint + ")";
            context.drawText(BlockHighlighterScreen.this.textRenderer, subtitle, x + 44, y + 14, 0x64748B, false);

            // Podgląd koloru podświetlenia po prawej stronie
            if (enabled) {
                int swX = x + entryWidth - 58;
                context.fill(swX, y + 5, swX + 14, y + 19, ModConfig.hexToInt(hex));
                context.drawText(BlockHighlighterScreen.this.textRenderer, hex, swX + 18, y + 8, 0xE2E8F0, false);
            }
        }

        @Override
        public boolean mouseClicked(double mouseX, double mouseY, int button) {
            selectedBlockId = data.id;
            if (DeepGlowClient.CONFIG.highlightedBlocks.containsKey(data.id)) {
                if (mouseX < (BlockHighlighterScreen.this.width / 2.0 - 150)) {
                    DeepGlowClient.CONFIG.highlightedBlocks.remove(data.id);
                } else {
                    BlockHighlighterScreen.this.colorField.setText(DeepGlowClient.CONFIG.highlightedBlocks.get(data.id));
                }
            } else {
                String color = BlockHighlighterScreen.this.colorField.getText();
                if (!color.matches("^#[0-9a-fA-F]{6}$")) color = "#22D3EE";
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
