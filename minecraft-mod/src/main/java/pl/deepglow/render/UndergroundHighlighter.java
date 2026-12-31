package pl.deepglow.render;

import com.mojang.blaze3d.pipeline.BlendFunction;
import com.mojang.blaze3d.pipeline.RenderPipeline;
import com.mojang.blaze3d.platform.DepthTestFunction;
import com.mojang.blaze3d.vertex.VertexFormat;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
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
import net.minecraft.util.math.MathHelper;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.Heightmap;
import org.joml.Matrix4f;
import pl.deepglow.DeepGlowClient;
import pl.deepglow.config.ModConfig;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class UndergroundHighlighter {
    private static final List<CachedBlock> CACHED_BLOCKS = new ArrayList<>();

    private record CachedBlock(BlockPos pos, float[] rgb) {}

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
     * Dzięki temu rudy odsłonięte na powierzchni (widzące niebo) są pomijane.
     */
    public static boolean isUnderground(ClientWorld world, BlockPos pos, ModConfig config) {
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
        int maxCheck = Math.min(surfaceY, pos.getY() + 12);
        BlockPos.Mutable check = pos.mutableCopy();
        for (int y = pos.getY() + 1; y <= maxCheck; y++) {
            check.setY(y);
            BlockState above = world.getBlockState(check);
            if (!above.isAir() && above.isOpaqueFullCube()) {
                return true;
            }
        }
        return false;
    }

    public static void rescan(MinecraftClient client) {
        ClientWorld world = client.world;
        ModConfig config = DeepGlowClient.CONFIG;
        if (world == null || client.player == null || config.highlightedBlocks.isEmpty()) {
            CACHED_BLOCKS.clear();
            return;
        }

        Map<Block, float[]> targets = new HashMap<>();
        for (Map.Entry<String, String> entry : config.highlightedBlocks.entrySet()) {
            Identifier id = Identifier.tryParse(entry.getKey());
            if (id == null) continue;
            Block block = Registries.BLOCK.get(id);
            if (block != null && block != Blocks.AIR) {
                targets.put(block, ModConfig.hexToRgb(entry.getValue()));
            }
        }

        if (targets.isEmpty()) {
            CACHED_BLOCKS.clear();
            return;
        }

        int radius = Math.max(8, Math.min(64, config.scanRadius));
        BlockPos origin = client.player.getBlockPos();
        int minY = world.getBottomY();
        int maxWorldY = world.getTopYInclusive();
        int maxY = Math.min(maxWorldY, "buried".equals(config.undergroundMode) ? maxWorldY : config.maxY);

        List<CachedBlock> found = new ArrayList<>();
        BlockPos.Mutable cursor = new BlockPos.Mutable();

        for (int dx = -radius; dx <= radius; dx++) {
            for (int dz = -radius; dz <= radius; dz++) {
                int wx = origin.getX() + dx;
                int wz = origin.getZ() + dz;
                if (!world.isChunkLoaded(wx >> 4, wz >> 4)) continue;

                int top = Math.min(maxY, world.getTopY(Heightmap.Type.WORLD_SURFACE, wx, wz));
                for (int wy = minY; wy <= top; wy++) {
                    cursor.set(wx, wy, wz);
                    Block block = world.getBlockState(cursor).getBlock();
                    float[] rgb = targets.get(block);
                    if (rgb != null && isUnderground(world, cursor, config)) {
                        found.add(new CachedBlock(cursor.toImmutable(), rgb));
                        if (found.size() >= 4000) {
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
                for (CachedBlock entry : CACHED_BLOCKS) {
                    float[] rgb = entry.rgb;
                    addBoxQuads(fillConsumer, matrix,
                            entry.pos.getX() - 0.002f, entry.pos.getY() - 0.002f, entry.pos.getZ() - 0.002f,
                            entry.pos.getX() + 1.002f, entry.pos.getY() + 1.002f, entry.pos.getZ() + 1.002f,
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
                for (CachedBlock entry : CACHED_BLOCKS) {
                    float[] rgb = entry.rgb;
                    addBoxEdges(lineConsumer, matrix,
                            entry.pos.getX() - 0.004f, entry.pos.getY() - 0.004f, entry.pos.getZ() - 0.004f,
                            entry.pos.getX() + 1.004f, entry.pos.getY() + 1.004f, entry.pos.getZ() + 1.004f,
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
