package pl.deepglow.auto;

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
