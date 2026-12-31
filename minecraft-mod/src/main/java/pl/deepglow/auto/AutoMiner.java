package pl.deepglow.auto;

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

        // Nie kop gdy otwarte jest inne okno (ekwipunek/GUI/czat)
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

        // 2. Jeśli stoimy zbyt blisko lawy, cofnij się / zatrzymaj ruch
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
            // Podejdź bliżej do rudy, sprawdzając lawę pod/przed sobą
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

        // W zasięgu — zatrzymaj się i kop blok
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

        // W każdym trybie priorytetowo zgarniamy pobliskie rudy w zasięgu
        if ("nearest_ore".equals(mode)) {
            BlockPos ore = findNearestOre(world, player, config, ORE_SCAN_RADIUS);
            if (ore != null) return ore;
            return pickTunnelBlock(world, player, config, false);
        }

        // Najpierw pobliskie widoczne rudy tuż przy graczu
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

        // Domyślnie: "strip_mine" — prosty bezpieczny tunel 1x2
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

        // Jeśli w głównym ekwipunku (9..35) jest wyraźnie lepszy kilof, podmień na pasek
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
                int targetHotbar = bestHotbarSlot >= 0 ? bestHotbarSlot : player.getInventory().getSelectedSlot();
                client.interactionManager.clickSlot(
                        player.playerScreenHandler.syncId,
                        bestInvSlot,
                        targetHotbar,
                        SlotActionType.SWAP,
                        player
                );
                player.getInventory().setSelectedSlot(targetHotbar);
                swapCooldown = 12;
                return;
            }
        }

        if (bestHotbarSlot >= 0 && bestHotbarSlot != player.getInventory().getSelectedSlot()) {
            player.getInventory().setSelectedSlot(bestHotbarSlot);
        }
    }

    private static float scorePickaxe(ItemStack stack, BlockState targetState) {
        if (stack == null || stack.isEmpty()) return -1.0f;
        String path = Registries.ITEM.getId(stack.getItem()).getPath();
        boolean isPickaxe = stack.isIn(ItemTags.PICKAXES) || path.endsWith("_pickaxe");
        if (!isPickaxe) return -1.0f;

        if (stack.isDamageable()) {
            int remaining = stack.getMaxDamage() - stack.getDamage();
            if (remaining <= 4) return -1.0f; // oszczędź kilof tuż przed zniszczeniem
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
