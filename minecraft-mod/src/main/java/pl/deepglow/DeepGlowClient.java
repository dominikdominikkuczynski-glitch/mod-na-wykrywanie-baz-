package pl.deepglow;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import net.minecraft.text.Text;
import net.minecraft.util.Identifier;
import org.lwjgl.glfw.GLFW;
import pl.deepglow.auto.AutoLogout;
import pl.deepglow.auto.AutoMiner;
import pl.deepglow.config.ModConfig;
import pl.deepglow.gui.BlockHighlighterScreen;
import pl.deepglow.render.UndergroundHighlighter;

public class DeepGlowClient implements ClientModInitializer {
    public static final String MOD_ID = "deepglow";
    public static final KeyBinding.Category KEY_CATEGORY = KeyBinding.Category.create(Identifier.of(MOD_ID, "main"));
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
                GLFW.GLFW_KEY_G,
                KEY_CATEGORY
        ));

        toggleModKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.deepglow.toggle",
                InputUtil.Type.KEYSYM,
                GLFW.GLFW_KEY_O,
                KEY_CATEGORY
        ));

        toggleMinerKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.deepglow.toggle_miner",
                InputUtil.Type.KEYSYM,
                GLFW.GLFW_KEY_M,
                KEY_CATEGORY
        ));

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
