package pl.deepglow.render;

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

    /**
     * Leniwie inicjalizowane pipeline'y i warstwy dla Minecrafta 1.21.11 (Blaze3D RenderPipeline).
     */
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

        // Gdy włączono minecraft:chest — łap też skrzynie-pułapki i wszystkie warianty miedzianych skrzyń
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

        // Gdy włączono minecraft:shulker_box — łap wszystkie 17 kolorów shulkerów (niezależnie od nazwy w kowadle/NBT)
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

        // Skanowanie pierścieniami od gracza na zewnątrz — najbliższe skrzynie/shulkery/rudy zawsze mają priorytet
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

                        // Zapasowe wykrywanie shulkerów/skrzyń z niestandardową nazwą po BlockEntity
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

                        // Małe i duże (podwójne) skrzynie — jedna spójna ramka bez nakładania się połówek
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

        // 1. Wypelnienie szescianow (bloki + gracze)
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
                    addBoxQuads(fillConsumer, matrix,
                            (float) box.minX, (float) box.minY, (float) box.minZ,
                            (float) box.maxX, (float) box.maxY, (float) box.maxZ,
                            playerRgb[0], playerRgb[1], playerRgb[2], Math.max(0.14f, alpha));
                }
            }
            consumers.draw(fillLayer);
        }

        // 2. Obrys krawedzi (bloki + gracze)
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
                    addBoxEdges(lineConsumer, matrix,
                            (float) box.minX, (float) box.minY, (float) box.minZ,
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
        // Dół
        buf.vertex(matrix, x1, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x2, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x2, y1, z2).color(r, g, b, a);
        buf.vertex(matrix, x1, y1, z2).color(r, g, b, a);
        // Góra
        buf.vertex(matrix, x1, y2, z2).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z2).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z1).color(r, g, b, a);
        buf.vertex(matrix, x1, y2, z1).color(r, g, b, a);
        // Przód
        buf.vertex(matrix, x1, y1, z2).color(r, g, b, a);
        buf.vertex(matrix, x2, y1, z2).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z2).color(r, g, b, a);
        buf.vertex(matrix, x1, y2, z2).color(r, g, b, a);
        // Tył
        buf.vertex(matrix, x2, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x1, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x1, y2, z1).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z1).color(r, g, b, a);
        // Lewo
        buf.vertex(matrix, x1, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x1, y1, z2).color(r, g, b, a);
        buf.vertex(matrix, x1, y2, z2).color(r, g, b, a);
        buf.vertex(matrix, x1, y2, z1).color(r, g, b, a);
        // Prawo
        buf.vertex(matrix, x2, y1, z2).color(r, g, b, a);
        buf.vertex(matrix, x2, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z1).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z2).color(r, g, b, a);
    }
}
