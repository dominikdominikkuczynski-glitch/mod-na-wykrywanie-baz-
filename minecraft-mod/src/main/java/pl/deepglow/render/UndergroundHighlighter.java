package pl.deepglow.render;

import com.mojang.blaze3d.systems.RenderSystem;
import net.fabricmc.fabric.api.client.rendering.v1.WorldRenderContext;
import net.fabricmc.fabric.api.client.rendering.v1.WorldRenderEvents;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.Blocks;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gl.ShaderProgramKeys;
import net.minecraft.client.network.AbstractClientPlayerEntity;
import net.minecraft.client.render.BufferBuilder;
import net.minecraft.client.render.BufferRenderer;
import net.minecraft.client.render.BuiltBuffer;
import net.minecraft.client.render.Camera;
import net.minecraft.client.render.Tessellator;
import net.minecraft.client.render.VertexFormat;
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

    public static void register() {
        WorldRenderEvents.LAST.register(UndergroundHighlighter::renderHighlightedBlocks);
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

    private static void renderHighlightedBlocks(WorldRenderContext context) {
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
        RenderSystem.setShader(ShaderProgramKeys.POSITION_COLOR);

        Tessellator tessellator = Tessellator.getInstance();
        float tickDelta = context.tickCounter().getTickDelta(true);
        float[] playerRgb = ModConfig.hexToRgb(config.playersColor);

        // 1. Wypelnienie szescianow (bloki + gracze)
        if ("filled".equals(config.highlightStyle) || "both".equals(config.highlightStyle)) {
            BufferBuilder fillBuffer = tessellator.begin(VertexFormat.DrawMode.QUADS, VertexFormats.POSITION_COLOR);
            float alpha = Math.max(0.05f, Math.min(0.65f, config.fillOpacity));
            if (drawBlocks) {
                for (CachedBlock entry : CACHED_BLOCKS) {
                    float[] rgb = entry.rgb;
                    addBoxQuads(fillBuffer, matrix,
                            entry.pos.getX() - 0.002f, entry.pos.getY() - 0.002f, entry.pos.getZ() - 0.002f,
                            entry.pos.getX() + 1.002f, entry.pos.getY() + 1.002f, entry.pos.getZ() + 1.002f,
                            rgb[0], rgb[1], rgb[2], alpha);
                }
            }
            if (drawPlayers) {
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    double px = MathHelper.lerp(tickDelta, p.prevX, p.getX());
                    double py = MathHelper.lerp(tickDelta, p.prevY, p.getY());
                    double pz = MathHelper.lerp(tickDelta, p.prevZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(0.06);
                    addBoxQuads(fillBuffer, matrix,
                            (float) box.minX, (float) box.minY, (float) box.minZ,
                            (float) box.maxX, (float) box.maxY, (float) box.maxZ,
                            playerRgb[0], playerRgb[1], playerRgb[2], Math.max(0.14f, alpha));
                }
            }
            BuiltBuffer builtFill = fillBuffer.endNullable();
            if (builtFill != null) {
                BufferRenderer.drawWithGlobalProgram(builtFill);
            }
        }

        // 2. Obrys krawedzi (bloki + gracze)
        if ("outline".equals(config.highlightStyle) || "both".equals(config.highlightStyle)) {
            RenderSystem.lineWidth(config.lineWidth);
            BufferBuilder lineBuffer = tessellator.begin(VertexFormat.DrawMode.DEBUG_LINES, VertexFormats.POSITION_COLOR);
            if (drawBlocks) {
                for (CachedBlock entry : CACHED_BLOCKS) {
                    float[] rgb = entry.rgb;
                    addBoxEdges(lineBuffer, matrix,
                            entry.pos.getX() - 0.004f, entry.pos.getY() - 0.004f, entry.pos.getZ() - 0.004f,
                            entry.pos.getX() + 1.004f, entry.pos.getY() + 1.004f, entry.pos.getZ() + 1.004f,
                            rgb[0], rgb[1], rgb[2], 0.95f);
                }
            }
            if (drawPlayers) {
                for (AbstractClientPlayerEntity p : client.world.getPlayers()) {
                    if (p == client.player) continue;
                    double px = MathHelper.lerp(tickDelta, p.prevX, p.getX());
                    double py = MathHelper.lerp(tickDelta, p.prevY, p.getY());
                    double pz = MathHelper.lerp(tickDelta, p.prevZ, p.getZ());
                    Box box = p.getBoundingBox().offset(px - p.getX(), py - p.getY(), pz - p.getZ()).expand(0.06);
                    addBoxEdges(lineBuffer, matrix,
                            (float) box.minX, (float) box.minY, (float) box.minZ,
                            (float) box.maxX, (float) box.maxY, (float) box.maxZ,
                            playerRgb[0], playerRgb[1], playerRgb[2], 1.0f);
                }
            }
            BuiltBuffer builtLines = lineBuffer.endNullable();
            if (builtLines != null) {
                BufferRenderer.drawWithGlobalProgram(builtLines);
            }
        }

        if (config.throughWalls) {
            RenderSystem.depthMask(true);
            RenderSystem.enableDepthTest();
        }
        RenderSystem.enableCull();
        RenderSystem.disableBlend();
        matrices.pop();
    }

    private static void addBoxEdges(BufferBuilder buf, Matrix4f matrix,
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

    private static void line(BufferBuilder buf, Matrix4f matrix,
                             float x1, float y1, float z1,
                             float x2, float y2, float z2,
                             float r, float g, float b, float a) {
        buf.vertex(matrix, x1, y1, z1).color(r, g, b, a);
        buf.vertex(matrix, x2, y2, z2).color(r, g, b, a);
    }

    private static void addBoxQuads(BufferBuilder buf, Matrix4f matrix,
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
