package pl.deepglow.config;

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

    public boolean enabled = true;
    public boolean highlightPlayers = true;
    public String playersColor = "#FF4D6D";
    /** "buried" = brak dostępu do nieba, "below_y" = poniżej maxY, "both" = obie zasady, "all" = wszędzie (także na powierzchni) */
    public String undergroundMode = "buried";
    public int maxY = 64;
    public int scanRadius = 32;
    /** "outline", "filled", "both" */
    public String highlightStyle = "both";
    public boolean throughWalls = true;
    public float lineWidth = 2.5f;
    public float fillOpacity = 0.24f;
    public int scanIntervalTicks = 10;

    /** Mapa ID bloku -> kolor HEX, np. "minecraft:diamond_ore": "#22D3EE" */
    public Map<String, String> highlightedBlocks = new LinkedHashMap<>();

    public static ModConfig createDefault() {
        ModConfig config = new ModConfig();
        config.highlightedBlocks.put("minecraft:diamond_ore", "#22D3EE");
        config.highlightedBlocks.put("minecraft:deepslate_diamond_ore", "#06B6D4");
        config.highlightedBlocks.put("minecraft:emerald_ore", "#10B981");
        config.highlightedBlocks.put("minecraft:gold_ore", "#FACC15");
        config.highlightedBlocks.put("minecraft:deepslate_gold_ore", "#EAB308");
        config.highlightedBlocks.put("minecraft:ancient_debris", "#F97316");
        config.highlightedBlocks.put("minecraft:chest", "#F59E0B");
        config.highlightedBlocks.put("minecraft:trapped_chest", "#EF4444");
        config.highlightedBlocks.put("minecraft:ender_chest", "#22D3EE");
        config.highlightedBlocks.put("minecraft:barrel", "#D97706");
        config.highlightedBlocks.put("minecraft:shulker_box", "#A855F7");
        config.highlightedBlocks.put("minecraft:spawner", "#EC4899");
        config.highlightedBlocks.put("minecraft:budding_amethyst", "#A855F7");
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
