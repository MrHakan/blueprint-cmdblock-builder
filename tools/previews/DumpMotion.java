// Lets the game run its particles in a small empty world and writes down every picture they draw, tick by
// tick. Also writes how mobs hold their legs while walking, and the limits of game rules and attributes.
//
//   java -cp client.jar:libs/* DumpMotion.java <recipes.json> <out.json> <assets/minecraft>
import com.google.gson.*;
import java.lang.reflect.*;
import java.nio.file.*;
import java.util.*;
import net.minecraft.client.*;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.particle.*;
import net.minecraft.client.renderer.state.level.QuadParticleRenderState;
import net.minecraft.client.renderer.texture.TextureAtlasSprite;
import net.minecraft.core.*;
import net.minecraft.core.particles.*;
import net.minecraft.core.registries.*;
import net.minecraft.resources.*;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.material.*;
import net.minecraft.world.phys.*;
import net.minecraft.world.phys.shapes.*;
import org.joml.Quaternionf;

@SuppressWarnings({ "unchecked", "rawtypes" })
public class DumpMotion {
  static final sun.misc.Unsafe UNSAFE = unsafe();
  static sun.misc.Unsafe unsafe() { try { Field f = sun.misc.Unsafe.class.getDeclaredField("theUnsafe"); f.setAccessible(true); return (sun.misc.Unsafe) f.get(null); } catch (Exception e) { throw new RuntimeException(e); } }
  static <T> T blank(Class<T> c) { try { return (T) UNSAFE.allocateInstance(c); } catch (Exception e) { throw new RuntimeException(e); } }
  static Field field(Class<?> c, String n) { for (Class<?> k = c; k != null; k = k.getSuperclass()) try { Field f = k.getDeclaredField(n); f.setAccessible(true); return f; } catch (NoSuchFieldException e) { } throw new RuntimeException(c + " has no " + n); }
  static Object get(Object o, String n) { try { return field(o.getClass(), n).get(o); } catch (Exception e) { throw new RuntimeException(e); } }
  static void put(Object o, String n, Object x) { try { field(o.getClass(), n).set(o, x); } catch (Exception e) { throw new RuntimeException(e); } }

  static final RandomSource RANDOM = RandomSource.create(20261224L);
  static boolean water;
  static final List<Particle> LIVE = new ArrayList<>();
  static final VoxelShape FLOOR = Shapes.box(-40, -1, -40, 40, 0, 40);

  /** A flat world: stone below zero, and air or water above it. */
  static class Flat extends ClientLevel {
    Flat() { super(null, null, null, null, 0, 0, null, 0); }
    @Override public Iterable<VoxelShape> getBlockCollisions(net.minecraft.world.entity.Entity e, AABB b) { return b.minY < 0.001 ? List.of(FLOOR) : List.of(); }
    @Override public Iterable<VoxelShape> getBlockCollisionsFromContext(CollisionContext c, AABB b) { return b.minY < 0.001 ? List.of(FLOOR) : List.of(); }
    @Override public Iterable<VoxelShape> getCollisions(net.minecraft.world.entity.Entity e, AABB b) { return getBlockCollisions(e, b); }
    @Override public net.minecraft.world.level.border.WorldBorder getWorldBorder() { return new net.minecraft.world.level.border.WorldBorder(); }
    @Override public BlockState getBlockState(BlockPos p) { return p.getY() < 0 ? Blocks.STONE.defaultBlockState() : water && p.getY() < 3 ? Blocks.WATER.defaultBlockState() : Blocks.AIR.defaultBlockState(); }
    @Override public FluidState getFluidState(BlockPos p) { return getBlockState(p).getFluidState(); }
    @Override public boolean hasChunkAt(BlockPos p) { return false; }
    @Override public boolean hasChunk(int x, int z) { return false; }
    @Override public int getHeight(net.minecraft.world.level.levelgen.Heightmap.Types t, int x, int z) { return 0; }
    @Override public RandomSource getRandom() { return RANDOM; }
    @Override public void addParticle(ParticleOptions o, double x, double y, double z, double a, double b, double c) { spawn(o, x, y, z, a, b, c); }
    @Override public void addParticle(ParticleOptions o, boolean f, boolean g, double x, double y, double z, double a, double b, double c) { spawn(o, x, y, z, a, b, c); }
    @Override public void addAlwaysVisibleParticle(ParticleOptions o, double x, double y, double z, double a, double b, double c) { spawn(o, x, y, z, a, b, c); }
    @Override public List<net.minecraft.client.player.AbstractClientPlayer> players() { return List.of(); }
    @Override public void playLocalSound(double x, double y, double z, net.minecraft.sounds.SoundEvent s, net.minecraft.sounds.SoundSource c, float v, float p, boolean d) { }
  }
  static ClientLevel LEVEL; static ParticleResources RES;

  // ---- pictures: every sprite gets a number, and its corners say which number it is
  static final List<String> NAMES = new ArrayList<>(); static final Map<String, TextureAtlasSprite> SPRITES = new HashMap<>();
  static TextureAtlasSprite sprite(String name) {
    return SPRITES.computeIfAbsent(name, n -> { TextureAtlasSprite s = blank(TextureAtlasSprite.class); int i = NAMES.size(); NAMES.add(n); put(s, "u0", (float) i * 2); put(s, "u1", (float) i * 2 + 1); put(s, "v0", 0f); put(s, "v1", 1f); put(s, "contents", CONTENTS); put(s, "atlasLocation", Identifier.withDefaultNamespace("textures/atlas/particles.png")); return s; });
  }
  static void spawn(ParticleOptions o, double x, double y, double z, double a, double b, double c) {
    if (o.getType() == ParticleTypes.ITEM || o.getType() == ParticleTypes.ITEM_SLIME || o.getType() == ParticleTypes.ITEM_COBWEB) { WAIT.add(crumb(o, x, y, z, a, b, c)); return; }
    Particle p = RES.getProvider(o).createParticle(o, LEVEL, x, y, z, a, b, c, RANDOM); if (p != null) WAIT.add(p); }
  static final List<Particle> WAIT = new ArrayList<>(); static String crumbs = "apple";
  /** Crumbs of an item. Their maker wants a loaded world, so they are made without it. */
  static Particle crumb(ParticleOptions o, double x, double y, double z, double a, double b, double c) {
    String id = o.getType() == ParticleTypes.ITEM_SLIME ? "slime_ball" : o.getType() == ParticleTypes.ITEM_COBWEB ? "cobweb" : crumbs; TextureAtlasSprite s = baked(id).sprite(); boolean plain = o.getType() != ParticleTypes.ITEM;
    try { for (Constructor<?> k : BreakingItemParticle.class.getDeclaredConstructors()) if (k.getParameterCount() == (plain ? 5 : 8)) { k.setAccessible(true); return (Particle) (plain ? k.newInstance(LEVEL, x, y, z, s) : k.newInstance(LEVEL, x, y, z, a, b, c, s)); } } catch (Exception e) { throw new RuntimeException(e); } return null;
  }

  static final Camera CAMERA = blank(Camera.class);
  /** One thing drawn in one tick. */
  record Shot(int tick, float x, float y, float z, float size, float qx, float qy, float qz, float qw, float u0, float u1, float v0, float v1, int colour) { }
  static class Pad extends QuadParticleRenderState { int tick; List<Shot> into; @Override public void add(SingleQuadParticle.Layer l, float x, float y, float z, float qx, float qy, float qz, float qw, float s, float u0, float u1, float v0, float v1, int c, int light) { into.add(new Shot(tick, x, y, z, s, qx, qy, qz, qw, u0, u1, v0, v1, c)); } }

  static String n(double d, int k) { return Long.toString(Math.round(d * k)); }
  static String tracks(ParticleOptions o, JsonObject r) {
    double[] s = new double[3]; for (int i = 0; i < 3; i++) s[i] = r.getAsJsonArray("spread").get(i).getAsDouble(); double speed = r.get("speed").getAsDouble(); int count = r.get("count").getAsInt(); double y = r.get("y").getAsDouble();
    LIVE.clear(); WAIT.clear(); Map<Particle, List<Shot>> seen = new LinkedHashMap<>(); Pad pad = new Pad();
    // just what a client does with a /particle command
    if (count == 0) spawn(o, 0, y, 0, speed * s[0], speed * s[1], speed * s[2]); else for (int i = 0; i < count; i++) spawn(o, RANDOM.nextGaussian() * s[0], y + RANDOM.nextGaussian() * s[1], RANDOM.nextGaussian() * s[2], RANDOM.nextGaussian() * speed, RANDOM.nextGaussian() * speed, RANDOM.nextGaussian() * speed);
    for (int t = 0; t < 130; t++) {
      // the gas cloud only looks for free places before it does this
      if (o.getType() == ParticleTypes.NOXIOUS_GAS_CLOUD && t < 20 && t % 2 == 0) { double w = RANDOM.nextDouble() * 6.283, d = RANDOM.nextDouble() * 3; spawn(ParticleTypes.NOXIOUS_GAS, Math.cos(w) * d, y - 0.25, Math.sin(w) * d, 0, 0, 0); }
      LIVE.addAll(WAIT); WAIT.clear(); if (LIVE.isEmpty()) { if (t < 20 && o.getType() == ParticleTypes.NOXIOUS_GAS_CLOUD) continue; break; }
      for (Particle p : LIVE) if (p instanceof SingleQuadParticle q) { pad.tick = t; pad.into = seen.computeIfAbsent(p, k -> new ArrayList<>()); int before = pad.into.size(); q.extract(pad, CAMERA, 1f); while (pad.into.size() > before + 2) pad.into.remove(pad.into.size() - 1); }
      for (Particle p : List.copyOf(LIVE)) p.tick(); LIVE.removeIf(p -> !p.isAlive());
    }
    StringBuilder b = new StringBuilder("["); boolean first = true;
    for (List<Shot> l : seen.values()) {
      if (l.isEmpty()) continue; Shot a = l.get(0); boolean flat = l.stream().allMatch(q -> Math.abs(q.qx) < 1e-3 && Math.abs(q.qy) < 1e-3); int per = l.size() > 1 && l.get(1).tick == a.tick ? 2 : 1;
      b.append(first ? "" : ",").append("{\"t\":").append(a.tick); first = false; if (per == 2) b.append(",\"two\":1");
      String[] keys = { "x", "y", "z", "s", "p", "c", "a", "r" };
      for (int k = 0; k < keys.length; k++) {
        StringBuilder v = new StringBuilder(); boolean all = true; long one = 0; int i = 0; long prev = 0;
        for (Shot q : l) {
          int which = (int) Math.floor(Math.min(q.u0, q.u1) / 2);
          long x = switch (k) { case 0 -> Math.round(q.x * 100); case 1 -> Math.round(q.y * 100); case 2 -> Math.round(q.z * 100); case 3 -> Math.round(q.size * 1000); case 4 -> which; case 5 -> q.colour & 0xffffff; case 6 -> Math.round((q.colour >>> 24) / 2.55); default -> Math.round(2 * Math.atan2(q.qz, q.qw) * 57.3); };
          if (i == 0) one = x; else if (x != one) all = false; v.append(i == 0 ? "" : ",").append(k < 3 || k == 7 ? x - prev : x); prev = x; i++;
        }
        if (all) { if (k == 6 && one == 100 || k == 5 && one == 0xffffff || k == 7 && one == 0) continue; b.append(",\"").append(keys[k]).append("\":").append(one); } else b.append(",\"").append(keys[k]).append("\":[").append(v).append("]");
      }
      b.append(",\"n\":").append(l.size());
      if (a.u1 - a.u0 < 0.99f && a.u1 - a.u0 > -0.99f) { float base = (float) Math.floor(Math.min(a.u0, a.u1) / 2) * 2; b.append(",\"uv\":[").append(n(Math.min(a.u0, a.u1) - base, 16)).append(",").append(n(Math.min(a.v0, a.v1), 16)).append("]"); }
      if (!flat) { b.append(",\"q\":["); for (int i = 0; i < l.size(); i++) { Shot q = l.get(i); b.append(i == 0 ? "" : ",").append(n(q.qx, 100)).append(",").append(n(q.qy, 100)).append(",").append(n(q.qz, 100)).append(",").append(n(q.qw, 100)); } b.append("]"); }
      b.append("}");
    }
    return b.append("]").toString();
  }

  // ---- what particles ask the running game for
  public static void main(String[] args) throws Exception {
    net.minecraft.SharedConstants.tryDetectVersion(); net.minecraft.server.Bootstrap.bootStrap(); ClientBootstrap.bootstrap();
    Path assets = Path.of(args[2]); JsonObject recipes = JsonParser.parseString(Files.readString(Path.of(args[0]))).getAsJsonObject();
    HolderLookup.Provider world = net.minecraft.data.registries.VanillaRegistries.createWorldLookup();
    // the reader /particle itself uses
    Class<?> pa = net.minecraft.commands.arguments.ParticleArgument.class; Method read = Arrays.stream(pa.getDeclaredMethods()).filter(m -> m.getName().equals("readParticle")).findFirst().get(); read.setAccessible(true); Object tags = field(pa, "VALUE_PARSER").get(null);
    LEVEL = blank(Flat.class); for (String f : new String[] { "random" }) put(LEVEL, f, RANDOM); put(CAMERA, "position", Vec3.ZERO); put(CAMERA, "rotation", new Quaternionf());
    Minecraft mc = blank(Minecraft.class); Field inst = field(Minecraft.class, "instance"); inst.set(null, mc);
    put(mc, "blockColors", net.minecraft.client.color.block.BlockColors.createDefault()); put(mc, "modelManager", blank(Models.class)); put(mc, "itemModelResolver", blank(Items.class)); PICS = recipes.remove("_pics").getAsJsonObject();
    // without a world nobody has said yet that water is water, and bubbles die outside of it
    Method bind = Holder.Reference.class.getDeclaredMethod("bindTags", Collection.class); bind.setAccessible(true);
    for (Fluid f : BuiltInRegistries.FLUID) if (BuiltInRegistries.FLUID.getKey(f).getPath().contains("water")) bind.invoke(f.builtInRegistryHolder(), List.of(net.minecraft.tags.FluidTags.WATER));
    RES = new ParticleResources();
    // every particle's own list of pictures
    Map<?, ?> sets = (Map<?, ?>) field(ParticleResources.class, "SPRITE_SETS").get(null);
    for (Map.Entry<?, ?> e : sets.entrySet()) {
      Path f = assets.resolve("particles/" + ((ResourceKey<?>) e.getKey()).identifier().getPath() + ".json"); List<TextureAtlasSprite> l = new ArrayList<>();
      if (Files.exists(f)) for (JsonElement x : JsonParser.parseString(Files.readString(f)).getAsJsonObject().getAsJsonArray("textures")) l.add(sprite("particle/" + x.getAsString().replace("minecraft:", "")));
      Method m = e.getValue().getClass().getDeclaredMethod("rebind", List.class); m.setAccessible(true); m.invoke(e.getValue(), l);
    }
    StringBuilder out = new StringBuilder("{\"particles\":{"); boolean first = true;
    for (Map.Entry<String, JsonElement> e : recipes.entrySet()) {
      JsonObject r = e.getValue().getAsJsonObject(); String id = e.getKey(), line = id + r.get("opt").getAsString(), res = null; water = r.get("water").getAsBoolean();
      try {
        ParticleOptions o = (ParticleOptions) read.invoke(null, tags, new com.mojang.brigadier.StringReader(line.substring(id.length())), BuiltInRegistries.PARTICLE_TYPE.getValue(Identifier.withDefaultNamespace(id)), world); List<String> takes = new ArrayList<>(); for (int i = 0; i < r.get("takes").getAsInt(); i++) takes.add(tracks(o, r)); res = "[" + String.join(",", takes) + "]";
        if (takes.stream().allMatch(t -> t.equals("[]"))) System.out.println("nothing seen: " + id);
      } catch (Throwable t) { Throwable c = t; while (c.getCause() != null) c = c.getCause(); System.out.println("FAILED " + id + "  " + c.getClass().getSimpleName() + " " + String.valueOf(c.getMessage()).split("\n")[0] + " @ " + (c.getStackTrace().length > 0 ? c.getStackTrace()[0] : "")); }
      if (res != null) { out.append(first ? "" : ",\n").append("\"").append(id).append("\":").append(res); first = false; }
    }
    out.append("},\n\"sprites\":").append(new Gson().toJson(NAMES));
    // limits and starting values
    out.append(",\n\"rules\":{"); first = true;
    for (net.minecraft.world.level.gamerules.GameRule<?> g : BuiltInRegistries.GAME_RULE) { Object d = g.defaultValue(); out.append(first ? "" : ",").append("\"").append(BuiltInRegistries.GAME_RULE.getKey(g).getPath()).append("\":[").append(d); Object a = get(g, "argument"); if (a instanceof net.minecraft.commands.arguments.IntegerArgument i) { net.minecraft.advancements.predicates.MinMaxBounds.Bounds<Integer> b = (net.minecraft.advancements.predicates.MinMaxBounds.Bounds<Integer>) get(i, "bounds"); out.append(",").append(b.min().orElse(Integer.MIN_VALUE)).append(",").append(b.max().orElse(Integer.MAX_VALUE)); } out.append("]"); first = false; }
    out.append("},\n\"attributes\":{"); first = true; net.minecraft.world.entity.ai.attributes.AttributeSupplier player = net.minecraft.world.entity.ai.attributes.DefaultAttributes.getSupplier(net.minecraft.world.entity.EntityTypes.PLAYER);
    for (net.minecraft.world.entity.ai.attributes.Attribute a : BuiltInRegistries.ATTRIBUTE) { var ra = (net.minecraft.world.entity.ai.attributes.RangedAttribute) a; Holder<net.minecraft.world.entity.ai.attributes.Attribute> h = BuiltInRegistries.ATTRIBUTE.wrapAsHolder(a); out.append(first ? "" : ",").append("\"").append(BuiltInRegistries.ATTRIBUTE.getKey(a).getPath()).append("\":[").append(num(a.getDefaultValue())).append(",").append(num(ra.getMinValue())).append(",").append(num(ra.getMaxValue())).append(",").append(player.hasAttribute(h) ? num(player.getValue(h)) : "null").append("]"); first = false; }
    out.append("}}"); Files.writeString(Path.of(args[1]), out); System.out.println("done " + NAMES.size() + " pictures"); System.exit(0);
  }
  static String num(double d) { String s = String.format(Locale.ROOT, "%.4f", d); return s.replaceAll("0+$", "").replaceAll("\\.$", ""); }
  static JsonObject PICS; static net.minecraft.client.resources.model.sprite.Material.Baked baked(String id) { return new net.minecraft.client.resources.model.sprite.Material.Baked(sprite(PICS.has(id) ? PICS.get(id).getAsString() : "block/" + id), false); }
  static final Object CONTENTS = contents(); static Object contents() { Object c = blank(net.minecraft.client.renderer.texture.SpriteContents.class); put(c, "transparency", com.mojang.blaze3d.platform.Transparency.TRANSPARENT); return c; }
  static class Blockset extends net.minecraft.client.renderer.block.BlockStateModelSet { Blockset() { super(null, null); } @Override public net.minecraft.client.resources.model.sprite.Material.Baked getParticleMaterial(BlockState s) { return baked(BuiltInRegistries.BLOCK.getKey(s.getBlock()).getPath()); } }
  static class Models extends net.minecraft.client.resources.model.ModelManager { Models() { super(null, null, null); } @Override public net.minecraft.client.renderer.block.BlockStateModelSet getBlockStateModelSet() { return blank(Blockset.class); } }
  static class Items extends net.minecraft.client.renderer.item.ItemModelResolver { Items() { super(null); } @Override public void updateForTopItem(net.minecraft.client.renderer.item.ItemStackRenderState s, net.minecraft.world.item.ItemStack i, net.minecraft.world.item.ItemDisplayContext c, net.minecraft.world.level.Level l, net.minecraft.world.entity.ItemOwner o, int seed) { s.clear(); s.newLayer().setParticleMaterial(baked(BuiltInRegistries.ITEM.getKey(i.getItem()).getPath())); } }
}
