// Asks the game to draw its entities and special blocks, and writes down what it draws.
//
// The renderers run without a window or a graphics card: they only hand boxes and textures to a
// "collector", and this file is that collector. The result is exactly the game's own geometry.
//   java -cp client.jar:libs/* Dump.java <out.json> <special-items.json>
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import java.lang.reflect.*;
import java.nio.file.*;
import java.util.*;
import net.minecraft.client.ClientBootstrap;
import net.minecraft.client.model.Model;
import net.minecraft.client.model.geom.EntityModelSet;
import net.minecraft.client.renderer.*;
import net.minecraft.client.color.block.*;
import net.minecraft.client.renderer.block.*;
import net.minecraft.client.renderer.entity.*;
import net.minecraft.client.renderer.entity.state.*;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.special.*;
import net.minecraft.client.renderer.state.level.CameraRenderState;
import net.minecraft.client.renderer.texture.UvMapping;
import net.minecraft.client.resources.model.sprite.*;
import net.minecraft.core.*;
import net.minecraft.core.registries.*;
import net.minecraft.resources.Identifier;
import net.minecraft.server.Bootstrap;
import net.minecraft.world.entity.EntityType;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.state.BlockState;
import org.joml.*;

@SuppressWarnings({ "unchecked", "rawtypes" })
public class Dump {
  static final sun.misc.Unsafe UNSAFE = unsafe();
  static sun.misc.Unsafe unsafe() { try { Field f = sun.misc.Unsafe.class.getDeclaredField("theUnsafe"); f.setAccessible(true); return (sun.misc.Unsafe) f.get(null); } catch (Exception e) { throw new RuntimeException(e); } }
  @SuppressWarnings("unchecked") static <T> T blank(Class<T> c) { try { return (T) UNSAFE.allocateInstance(c); } catch (Exception e) { throw new RuntimeException(e); } }
  static Field field(Class<?> c, String n) { for (Class<?> k = c; k != null; k = k.getSuperclass()) try { Field f = k.getDeclaredField(n); f.setAccessible(true); return f; } catch (NoSuchFieldException e) { } return null; }
  static Object statics(Class<?> c, String n) { try { return field(c, n).get(null); } catch (Exception e) { throw new RuntimeException(e); } }
  static Object get(Object o, String n) { try { return field(o.getClass(), n).get(o); } catch (Exception e) { return null; } }
  static void set(Object o, String n, Object x) { try { Field f = field(o.getClass(), n); if (f != null) f.set(o, x); } catch (Exception e) { throw new RuntimeException(e); } }

  /** One texture and the corners drawn with it: x y z u v, four per face. */
  static class Mesh { String tex; int colour; boolean blend, glow; List<float[]> v = new ArrayList<>(); }
  static class Shape { List<Mesh> meshes = new ArrayList<>(); List<String> blocks = new ArrayList<>(); }

  static class Pen implements VertexConsumer {
    final Mesh m; float[] cur; Pen(Mesh m) { this.m = m; }
    public VertexConsumer addVertex(float x, float y, float z) { cur = new float[] { x, y, z, 0, 0 }; m.v.add(cur); return this; }
    public VertexConsumer setColor(int r, int g, int b, int a) { return this; }
    public VertexConsumer setColor(int c) { return this; }
    public VertexConsumer setUv(float u, float v) { cur[3] = u; cur[4] = v; return this; }
    public VertexConsumer setUv1(int u, int v) { return this; }
    public VertexConsumer setUv2(int u, int v) { return this; }
    public VertexConsumer setUv3(float u, float v) { return this; }
    public VertexConsumer setNormal(float x, float y, float z) { return this; }
    public VertexConsumer setLineWidth(float w) { return this; }
  }

  static Shape shape; static boolean nan;
  static final Map<Object, String> SPRITES = new IdentityHashMap<>();
  static String texture(RenderType t) {
    Map<?, ?> tex = (Map<?, ?>) get(get(t, "state"), "textures");
    for (Map.Entry<?, ?> e : tex.entrySet()) if (e.getKey().equals("Sampler0")) return ((Identifier) get(e.getValue(), "location")).toString();
    return tex.isEmpty() ? null : ((Identifier) get(tex.values().iterator().next(), "location")).toString();
  }
  static Mesh mesh(RenderType t, String tex, int colour) {
    Mesh m = new Mesh(); m.tex = tex; m.colour = colour; m.blend = t != null && t.hasBlending(); m.glow = t != null && (t.toString().contains("eyes") || t.toString().contains("emissive") || t.toString().contains("energy"));
    shape.meshes.add(m); return m;
  }
  static final Object COLLECTOR = Proxy.newProxyInstance(Dump.class.getClassLoader(), new Class<?>[] { SubmitNodeCollector.class }, (self, m, a) -> {
    switch (m.getName()) {
      case "order": return self;
      case "submitModel": {
        Model<Object> model = (Model<Object>) a[0]; PoseStack p = (PoseStack) a[2]; int colour; String tex; RenderType t = null;
        if (a.length == 9 && a[3] instanceof RenderType) { t = (RenderType) a[3]; colour = (Integer) a[6]; tex = texture(t); if (a[7] != null) tex = SPRITES.get(a[7]); }
        else if (a.length == 7 && a[3] instanceof RenderType) { t = (RenderType) a[3]; colour = -1; tex = texture(t); }
        else if (a[3] instanceof Identifier) { t = model.renderType((Identifier) a[3]); colour = -1; tex = a[3].toString(); }
        else { colour = (Integer) a[5]; tex = sprite((SpriteId) a[6]); }
        model.setupAnim(a[1]);
        model.renderToBuffer(p, new Pen(mesh(t, tex, colour)), 0, 0, colour);
        return null;
      }
      case "submitCustomGeometry": { if (a[1].toString().contains("lines")) return null; RenderType t = (RenderType) a[1]; ((SubmitNodeCollector.CustomGeometryRenderer) a[2]).render(((PoseStack) a[0]).last(), new Pen(mesh(t, texture(t), -1))); return null; }
      default: if (m.isDefault()) return InvocationHandler.invokeDefault(self, m, a); return null;
    }
  });
  static String sprite(SpriteId id) { String s = id.texture().toString(); return s.replace(":", ":textures/") + ".png"; }

  /** A block inside an entity, such as the TNT in a minecart. Its shape comes from the block models. */
  static class Block extends BlockModelRenderState {
    BlockState state; Block(BlockState s) { state = s; }
    @Override public void submit(PoseStack p, SubmitNodeCollector c, int a, int b, int o) { Matrix4f m = p.last().pose(); StringBuilder s = new StringBuilder("{\"block\":\"" + name(state) + "\",\"at\":["); float[] f = m.get(new float[16]); for (int i = 0; i < 16; i++) s.append(i == 0 ? "" : ",").append(num(f[i])); shape.blocks.add(s + "]}"); }
    @Override public boolean isEmpty() { return false; }
  }
  static String name(BlockState s) { String t = s.toString(); return t.replaceAll("^Block\\{(.*?)\\}", "$1").replace("minecraft:", ""); }
  static String num(float f) { if (Float.isNaN(f)) { nan = true; f = 0; } String s = String.format(Locale.ROOT, "%.4f", f); s = s.contains(".") ? s.replaceAll("0+$", "").replaceAll("\\.$", "") : s; return s.equals("-0") ? "0" : s; }

  static String json(Shape s) {
    StringBuilder b = new StringBuilder("{\"m\":["); boolean first = true;
    for (Mesh m : s.meshes) { if (m.v.isEmpty()) continue; b.append(first ? "" : ",").append("{\"t\":").append(m.tex == null ? "null" : "\"" + m.tex.replace("minecraft:", "") + "\""); first = false; if ((m.colour & 0xffffff) != 0xffffff) b.append(",\"c\":").append(m.colour & 0xffffff); if (m.blend) b.append(",\"b\":1"); if (m.glow) b.append(",\"g\":1"); b.append(",\"v\":["); for (int i = 0; i < m.v.size(); i++) for (int k = 0; k < 5; k++) b.append(i + k == 0 ? "" : ",").append(num(m.v.get(i)[k])); b.append("]}"); }
    b.append("]"); if (!s.blocks.isEmpty()) b.append(",\"blocks\":[").append(String.join(",", s.blocks)).append("]"); return b.append("}").toString();
  }

  static HolderLookup.Provider WORLD;
  static Object variant(net.minecraft.resources.ResourceKey reg, String name) { return ((Holder) WORLD.lookupOrThrow(reg).get(net.minecraft.resources.ResourceKey.create(reg, Identifier.withDefaultNamespace(name))).get()).value(); }
  static BlockState state(net.minecraft.world.level.block.Block b) { return b.defaultBlockState(); }

  /** What a freshly summoned one looks like, for the few that carry something or come in kinds. */
  static void fill(String id, EntityRenderState st) {
    String cart = id.endsWith("_minecart") ? id.substring(0, id.length() - 9) : null;
    if (cart != null) { String b = cart.equals("spawner") ? "spawner" : cart; set(st, "displayBlockModel", new Block(state(BuiltInRegistries.BLOCK.getValue(Identifier.withDefaultNamespace(b))))); set(st, "displayOffset", cart.equals("chest") ? 8 : cart.equals("hopper") ? 1 : 6); }
    switch (id) {
      case "cow": set(st, "variant", variant(Registries.COW_VARIANT, "temperate")); break;
      case "pig": set(st, "variant", variant(Registries.PIG_VARIANT, "temperate")); break;
      case "chicken": set(st, "variant", variant(Registries.CHICKEN_VARIANT, "temperate")); break;
      case "zombie_nautilus": set(st, "variant", variant(Registries.ZOMBIE_NAUTILUS_VARIANT, "temperate")); break;
      case "villager": case "zombie_villager": set(st, "villagerData", new net.minecraft.world.entity.npc.villager.VillagerData(BuiltInRegistries.VILLAGER_TYPE.get(Identifier.withDefaultNamespace("plains")).get(), BuiltInRegistries.VILLAGER_PROFESSION.get(Identifier.withDefaultNamespace("none")).get(), 1)); break;
      case "mooshroom": set(st, "mushroomModel", new Block(state(Blocks.RED_MUSHROOM))); break;
      case "snow_golem": set(st, "headBlock", new Block(state(Blocks.CARVED_PUMPKIN))); break;
      case "tnt": set(st, "blockState", new Block(state(Blocks.TNT))); set(st, "fuseRemainingInTicks", 80f); break;
      case "evoker_fangs": set(st, "biteProgress", 0.35f); break;
      case "boat": break;
    }
  }

  /** How a mob holds itself: name of the pose → what to change. Walking has eight steps. */
  static final String[] WALKERS = "player zombie skeleton creeper cow pig sheep chicken villager wandering_trader spider enderman wolf horse iron_golem pillager zombified_piglin warden witch husk fox cat".split(" ");
  static java.util.function.Consumer<EntityRenderState> POSE; static String HAND;
  static void pose(String id, EntityRenderer r, EntityType<?> type, String name, java.util.function.Consumer<EntityRenderState> how, StringBuilder out) { POSE = how; HAND = null; String j = draw(id, r, type, false); POSE = null; if (j != null) out.append(",\n\"" + id + "@" + name + "\":" + (HAND == null ? j : j.substring(0, j.length() - 1) + ",\"hand\":[" + HAND + "]}")); }
  static void poses(String id, EntityRenderer r, EntityType<?> type, StringBuilder out) {
    if (Arrays.asList(WALKERS).contains(id)) for (int k = 0; k < 8; k++) { final int s = k; pose(id, r, type, "walk" + k, st -> { set(st, "walkAnimationPos", (float) (s / 8.0 * java.lang.Math.PI * 2 / 0.6662)); set(st, "walkAnimationSpeed", 0.7f); }, out); }
    if (id.equals("phantom") || id.equals("bee")) for (int k = 0; k < 8; k++) { final int s = k; pose(id, r, type, "walk" + k, st -> { set(st, "flapTime", s * 45f / 7.448451f); st.ageInTicks = s * (id.equals("bee") ? 0.4f : 1f); set(st, "isOnGround", false); }, out); }
    if (id.equals("player")) {
      pose(id, r, type, "stand", st -> { }, out);
      for (int k = 0; k < 6; k++) { final int s = k; pose(id, r, type, "swing" + k, st -> { set(st, "swingAnimation", s / 6f); set(st, "currentSwing", new net.minecraft.world.entity.LivingEntity.SwingDescription(net.minecraft.world.InteractionHand.MAIN_HAND, net.minecraft.world.item.component.SwingAnimation.DEFAULT, 6)); set(st, "rightArmPose", net.minecraft.client.model.HumanoidModel.ArmPose.ITEM); }, out); }
      for (int k = 0; k < 8; k++) { final int s = k; pose(id, r, type, "sneak" + k, st -> { set(st, "isCrouching", true); set(st, "walkAnimationPos", (float) (s / 8.0 * java.lang.Math.PI * 2 / 0.6662)); set(st, "walkAnimationSpeed", 0.35f); }, out); }
      for (int k = 0; k < 8; k++) { final int s = k; pose(id, r, type, "swim" + k, st -> { set(st, "swimAmount", 1f); set(st, "isVisuallySwimming", true); set(st, "isInWater", true); set(st, "walkAnimationPos", s / 8f * 26f); set(st, "walkAnimationSpeed", 1f); }, out); }
      pose(id, r, type, "sit", st -> set(st, "isPassenger", true), out);
    }
  }

  static String draw(String id, EntityRenderer r, EntityType<?> type, boolean baby) {
    shape = new Shape(); String why = null;
    try {
      EntityRenderState st = r.createRenderState(); st.entityType = type; st.boundingBoxWidth = type.getWidth(); st.boundingBoxHeight = type.getHeight(); st.ageInTicks = 10;
      if (st instanceof AvatarRenderState a) { for (Object k : (Object[]) statics(net.minecraft.client.resources.DefaultPlayerSkin.class, "DEFAULT_SKINS")) if (k.toString().contains("wide/steve")) a.skin = (net.minecraft.world.entity.player.PlayerSkin) k; a.showHat = a.showJacket = a.showLeftPants = a.showRightPants = a.showLeftSleeve = a.showRightSleeve = true; }
      if (baby) { ((LivingEntityRenderState) st).isBaby = true; ((LivingEntityRenderState) st).ageScale = 0.5f; }
      fill(id, st); if (POSE != null) POSE.accept(st);
      r.submit(st, new PoseStack(), (SubmitNodeCollector) COLLECTOR, new CameraRenderState());
      if (id.equals("player") && r instanceof LivingEntityRenderer l && l.getModel() instanceof net.minecraft.client.model.ArmedModel a) { PoseStack p = new PoseStack(); p.mulPose(new Matrix4f().rotateY((float) java.lang.Math.PI)); p.scale(-1, -1, 1); p.scale(0.9375f, 0.9375f, 0.9375f); p.translate(0, -1.501f, 0); l.getModel().setupAnim(st); a.translateToHand(st, net.minecraft.world.entity.HumanoidArm.RIGHT, p); p.mulPose(new Matrix4f().rotateX((float) -java.lang.Math.PI / 2).rotateY((float) java.lang.Math.PI)); p.translate(1 / 16f, 0.125f, -0.625f); float[] f = p.last().pose().get(new float[16]); StringBuilder b = new StringBuilder(); for (float x : f) b.append(b.length() == 0 ? "" : ",").append(num(x)); HAND = b.toString(); }
    } catch (Throwable t) { Throwable c = t; while (c.getCause() != null) c = c.getCause(); why = c.getClass().getSimpleName() + " " + c.getMessage() + " @ " + (c.getStackTrace().length > 0 ? c.getStackTrace()[0] : null); }
    if (why != null && !baby && !(shape.meshes.isEmpty() && shape.blocks.isEmpty())) System.out.println("only partly drawn: " + id + "  " + why);
    if (shape.meshes.isEmpty() && shape.blocks.isEmpty()) { if (!baby) System.out.println("nothing drawn: " + id + (why == null ? "" : "  " + why)); return null; }
    return json(shape);
  }

  /** Unwraps the game's block models until only the special parts, drawn by code, are left. */
  static void special(Object model, Matrix4f at, SpecialModelRenderer.BakingContext bake, List<String> out, Map<String, Integer> shapes) throws Exception {
    Optional<?> t = (Optional<?>) get(model, "transformation"); Matrix4f m = new Matrix4f(at); if (t != null && t.isPresent()) m.mul(((com.mojang.math.Transformation) t.get()).getMatrix());
    switch (model.getClass().getName().replaceAll(".*\\.", "")) {
      case "CompositeBlockModel$Unbaked": special(get(model, "normal"), m, bake, out, shapes); special(get(model, "custom"), m, bake, out, shapes); break;
      case "ConditionalBlockModel$Unbaked": special(get(model, "onFalse"), m, bake, out, shapes); break;
      case "SpecialBlockModelWrapper$Unbaked": {
        SpecialModelRenderer.Unbaked u = (SpecialModelRenderer.Unbaked) get(model, "model"); String j = render(u, bake); if (j == null) break;
        Integer n = shapes.computeIfAbsent(j, k -> shapes.size()); StringBuilder b = new StringBuilder("[" + n); float[] f = m.get(new float[16]); for (float x : f) b.append(",").append(num(x)); out.add(b + "]"); break;
      }
      default:
    }
  }
  static String render(SpecialModelRenderer.Unbaked u, SpecialModelRenderer.BakingContext bake) {
    shape = new Shape();
    try { SpecialModelRenderer r = u.bake(bake); if (r == null) return null; r.submit(null, new PoseStack(), (SubmitNodeCollector) COLLECTOR, 0, 0, false, 0); } catch (Throwable t) { System.out.println("special " + u + " " + t + " " + (t.getStackTrace().length > 0 ? t.getStackTrace()[0] : "")); }
    return shape.meshes.isEmpty() ? null : json(shape);
  }

  /** args: <out.json> <special item models.json> */
  public static void main(String[] args) throws Exception {
    net.minecraft.SharedConstants.tryDetectVersion(); Bootstrap.bootStrap(); ClientBootstrap.bootstrap();
    WORLD = net.minecraft.data.registries.VanillaRegistries.createWorldLookup();
    EntityModelSet models = EntityModelSet.vanilla();
    SpriteGetter sprites = id -> { net.minecraft.client.renderer.texture.TextureAtlasSprite s = blank(net.minecraft.client.renderer.texture.TextureAtlasSprite.class); SPRITES.put(s, sprite(id)); return s; };
    EntityRendererProvider.Context ctx = blank(EntityRendererProvider.Context.class); set(ctx, "modelSet", models);
    set(ctx, "resourceManager", Proxy.newProxyInstance(Dump.class.getClassLoader(), new Class<?>[] { net.minecraft.server.packs.resources.ResourceManager.class }, (self, m, a) -> m.getReturnType() == Optional.class ? Optional.empty() : m.isDefault() ? InvocationHandler.invokeDefault(self, m, a) : null));
    AtlasManager atlas = blank(AtlasManager.class); set(atlas, "atlasById", new HashMap<>()); set(ctx, "atlasManager", atlas);
    StringBuilder out = new StringBuilder("{\"entities\":{"); boolean first = true; int count = 0;
    Map<?, ?> avatars = EntityRenderers.createAvatarRenderers(ctx);
    for (EntityType<?> type : BuiltInRegistries.ENTITY_TYPE) {
      String id = BuiltInRegistries.ENTITY_TYPE.getKey(type).getPath(); EntityRenderer r;
      try {
        EntityRendererProvider<?> p = net.minecraft.client.core.registries.BuiltInClientRegistries.ENTITY_RENDERER.getValue(BuiltInRegistries.ENTITY_TYPE.getKey(type));
        r = p == null ? (EntityRenderer) avatars.get(net.minecraft.world.entity.player.PlayerModelType.WIDE) : p.create(ctx);
      } catch (Throwable t) { System.out.println("no renderer: " + id + " " + t); continue; }
      nan = false; String j = draw(id, r, type, false); if (nan) System.out.println("not a number: " + id); if (j == null) continue;
      count++; out.append(first ? "" : ",\n").append("\"" + id + "\":" + j); first = false;
      if (r.createRenderState() instanceof LivingEntityRenderState) { String b = draw(id, r, type, true); if (b != null && !b.equals(j)) out.append(",\n\"" + id + "#baby\":" + b); }
      poses(id, r, type, out);
    }
    { // an open elytra, as a flying player wears it
      shape = new Shape(); Model<Object> wings = (Model<Object>) (Object) new net.minecraft.client.model.object.equipment.ElytraModel(models.bakeLayer(net.minecraft.client.model.geom.ModelLayers.ELYTRA)); net.minecraft.client.renderer.entity.state.AvatarRenderState st = new net.minecraft.client.renderer.entity.state.AvatarRenderState();
      st.elytraRotX = 0.35f; st.elytraRotY = 0; st.elytraRotZ = -1.4f; PoseStack p = new PoseStack(); p.mulPose(new Matrix4f().rotateY((float) java.lang.Math.PI)); p.scale(-1, -1, 1); p.scale(0.9375f, 0.9375f, 0.9375f); p.translate(0, -1.501f, 0.125f); wings.setupAnim(st); wings.renderToBuffer(p, new Pen(mesh(null, "minecraft:textures/entity/equipment/wings/elytra.png", -1)), 0, 0, -1); out.append(",\n\"elytra\":" + json(shape));
    }
    System.out.println(count + " entities");

    SpecialModelRenderer.BakingContext bake = (SpecialModelRenderer.BakingContext) Proxy.newProxyInstance(Dump.class.getClassLoader(), new Class<?>[] { SpecialModelRenderer.BakingContext.class }, (self, m, a) -> m.getName().equals("entityModelSet") ? models : m.getName().equals("sprites") ? sprites : SKINS);
    BlockColors colours = BlockColors.createDefault(); LinkedHashMap<String, Integer> shapes = new LinkedHashMap<>();
    Map<BlockState, ?> built = BuiltInBlockModels.createBlockModels(colours);
    out.append("},\n\"blocks\":{"); first = true;
    for (net.minecraft.world.level.block.Block b : BuiltInRegistries.BLOCK) for (BlockState st : b.getStateDefinition().getPossibleStates()) {
      Object m = built.get(st); if (m == null) continue; List<String> parts = new ArrayList<>(); special(m, new Matrix4f(), bake, parts, shapes);
      if (!parts.isEmpty()) { out.append(first ? "" : ",\n").append("\"" + name(st) + "\":[" + String.join(",", parts) + "]"); first = false; }
    }
    out.append("},\n\"items\":["); first = true;
    for (com.google.gson.JsonElement e : com.google.gson.JsonParser.parseString(Files.readString(Path.of(args[1]))).getAsJsonArray()) {
      SpecialModelRenderer.Unbaked u = (SpecialModelRenderer.Unbaked) SpecialModelRenderers.CODEC.parse(com.mojang.serialization.JsonOps.INSTANCE, e).getOrThrow(); String j = render(u, bake);
      out.append(first ? "" : ",").append(j == null ? -1 : shapes.computeIfAbsent(j, k -> shapes.size())); first = false;
    }
    out.append("],\n\"shapes\":[").append(String.join(",\n", shapes.keySet())).append("],\n\"tints\":{"); first = true;
    // which colour each tinted face takes: a biome's grass, foliage or water, or one of its own
    BlockAndTintGetter ask = (BlockAndTintGetter) Proxy.newProxyInstance(Dump.class.getClassLoader(), new Class<?>[] { BlockAndTintGetter.class }, (self, m, a) -> {
      if (m.getName().equals("getBlockTint")) return a[1] == BiomeColors.GRASS_COLOR_RESOLVER ? 0xff000001 : a[1] == BiomeColors.FOLIAGE_COLOR_RESOLVER ? 0xff000002 : a[1] == BiomeColors.DRY_FOLIAGE_COLOR_RESOLVER ? 0xff000003 : 0xff000004;
      if (m.getName().equals("getBlockState")) return Blocks.AIR.defaultBlockState();
      return m.isDefault() ? InvocationHandler.invokeDefault(self, m, a) : null;
    });
    String[] kinds = { "", "grass", "foliage", "dry_foliage", "water" };
    for (net.minecraft.world.level.block.Block b : BuiltInRegistries.BLOCK) {
      LinkedHashMap<String, String> seen = new LinkedHashMap<>();
      for (BlockState st : b.getStateDefinition().getPossibleStates()) {
        StringBuilder l = new StringBuilder("[");
        for (BlockTintSource t : colours.getTintSources(st)) { int c; try { c = t.colorInWorld(st, ask, net.minecraft.core.BlockPos.ZERO) & 0xffffff; } catch (Throwable x) { c = t.color(st) & 0xffffff; } l.append(l.length() > 1 ? "," : "").append(c >= 1 && c <= 4 ? "\"" + kinds[c] + "\"" : "" + c); }
        if (l.length() > 1) seen.put(name(st), l + "]");
      }
      if (seen.isEmpty()) continue; boolean one = new HashSet<>(seen.values()).size() == 1;
      if (one) { out.append(first ? "" : ",").append("\"" + BuiltInRegistries.BLOCK.getKey(b).getPath() + "\":" + seen.values().iterator().next()); first = false; }
      else for (Map.Entry<String, String> e : seen.entrySet()) { out.append(first ? "" : ",").append("\"" + e.getKey() + "\":" + e.getValue()); first = false; }
    }
    out.append("},\n\"solid\":["); first = true;
    for (net.minecraft.world.level.block.Block b : BuiltInRegistries.BLOCK) if (b.defaultBlockState().isSolidRender()) { out.append(first ? "" : ",").append("\"" + BuiltInRegistries.BLOCK.getKey(b).getPath() + "\""); first = false; }
    out.append("],\n\"potions\":{"); first = true;
    for (Holder.Reference<net.minecraft.world.item.alchemy.Potion> p : BuiltInRegistries.POTION.holders()) { out.append(first ? "" : ",").append("\"" + p.key().identifier().getPath() + "\":" + (new net.minecraft.world.item.alchemy.PotionContents(p).getColor() & 0xffffff)); first = false; }
    out.append("},\n\"effects\":{"); first = true;
    for (net.minecraft.world.effect.MobEffect e : BuiltInRegistries.MOB_EFFECT) { out.append(first ? "" : ",").append("\"" + BuiltInRegistries.MOB_EFFECT.getKey(e).getPath() + "\":" + (e.getColor() & 0xffffff)); first = false; }
    out.append("}}"); Files.writeString(Path.of(args[0]), out); System.out.println(shapes.size() + " special shapes"); System.exit(0);
  }
  static final Object SKINS = blank(net.minecraft.client.renderer.PlayerSkinRenderCache.class);
}
