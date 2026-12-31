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

        // Scrollowana lista wszystkich bloków z prawdziwymi teksturami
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

        // Dolny pasek: Bloki WŁ/WYŁ, Gracze WŁ/WYŁ, tryb podziemi, styl, wyczyść, gotowe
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
