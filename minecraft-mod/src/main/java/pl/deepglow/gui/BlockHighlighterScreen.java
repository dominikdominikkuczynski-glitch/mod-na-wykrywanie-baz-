package pl.deepglow.gui;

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

        // 3 główne zakładki: Wyświetlacz | Kopacz | Auto Log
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

        // Szybki przełącznik podrzędny lub status po prawej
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

        // Zasięg bloków (- / +)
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

        // Zasięg graczy (- / +)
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

        // Tryb podziemi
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

        // Maksymalna wysokość Y (- / +)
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

        // Styl + Przez ściany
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

        // Przezroczystość boxa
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

        // Wizualna ramka graczy (ESP)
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

        // Tryb kopania
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(minerModeLabel(c.minerMode)),
                btn -> {
                    c.minerMode = nextMinerMode(c.minerMode);
                    c.save();
                    btn.setMessage(Text.literal(minerModeLabel(c.minerMode)));
                }
        ).dimensions(rightCtrlX, y, 140, 20).build());
        y += step;

        // Najlepszy kilof z EQ
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.minerAutoPickaxe ? "WŁ" : "WYŁ"),
                btn -> {
                    c.minerAutoPickaxe = !c.minerAutoPickaxe;
                    c.save();
                    btn.setMessage(Text.literal(c.minerAutoPickaxe ? "WŁ" : "WYŁ"));
                }
        ).dimensions(rightCtrlX, y, 140, 20).build());
        y += step;

        // Unikanie lawy
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.minerAvoidLava ? "WŁ" : "WYŁ"),
                btn -> {
                    c.minerAvoidLava = !c.minerAvoidLava;
                    c.save();
                    btn.setMessage(Text.literal(c.minerAvoidLava ? "WŁ" : "WYŁ"));
                }
        ).dimensions(rightCtrlX, y, 140, 20).build());
        y += step;

        // Auto-log przy obrażeniach
        this.addDrawableChild(ButtonWidget.builder(
                Text.literal(c.minerLogoutOnDamage ? "WŁ" : "WYŁ"),
                btn -> {
                    c.minerLogoutOnDamage = !c.minerLogoutOnDamage;
                    c.save();
                    btn.setMessage(Text.literal(c.minerLogoutOnDamage ? "WŁ" : "WYŁ"));
                }
        ).dimensions(rightCtrlX, y, 140, 20).build());
        y += step;

        // Próg serc (- / +)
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

        // Siatka rud do kopania (4 kolumny x 2 rzędy)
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

        // Z ilu kratek ma logać (- / +)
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

        // Pole dodawania nicku na białą listę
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

        // Scrollowana lista dozwolonych nicków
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
