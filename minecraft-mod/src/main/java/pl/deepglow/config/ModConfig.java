package pl.deepglow.config;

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
    public boolean enabled = true;
    public boolean highlightPlayers = true;
    public String playersColor = "#FF4D6D";
    /** Powiększenie wizualnej ramki (hitboxa ESP) wokół graczy w blokach (0.00 - 1.00) */
    public float playerBoxExpand = 0.06f;
    /** "buried" = brak dostępu do nieba, "below_y" = poniżej maxY, "both" = obie zasady, "all" = wszędzie */
    public String undergroundMode = "buried";
    public int maxY = 64;
    /** Zasięg wykrywania bloków (w kratkach) */
    public int scanRadius = 32;
    /** Zasięg wykrywania graczy (w kratkach) */
    public int playerScanRadius = 64;
    /** "outline", "filled", "both" */
    public String highlightStyle = "both";
    public boolean throughWalls = true;
    public float lineWidth = 2.5f;
    public float fillOpacity = 0.24f;
    public int scanIntervalTicks = 10;

    // --- Kopacz (Auto Miner) ---
    public boolean minerEnabled = false;
    /** "nearest_ore", "strip_mine", "branch_mine", "tunnel_3x3" */
    public String minerMode = "nearest_ore";
    public boolean minerAutoPickaxe = true;
    public boolean minerAvoidLava = true;
    public boolean minerLogoutOnDamage = true;
    /** Próg obrażeń w sercach (3.0 = 3 serca = 6 HP) */
    public float minerMaxDamageHearts = 3.0f;
    public List<String> minerTargets = new ArrayList<>(defaultMinerTargets());

    // --- Auto Log ---
    public boolean autoLogEnabled = false;
    /** Od ilu kratek ma automatycznie wylogować przy wykryciu obcego gracza */
    public int autoLogRadius = 24;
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
