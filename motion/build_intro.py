"""Build the Personal OS print-studio ident in Blender 5.3 (see README.md)."""
import argparse
import json
import math
from pathlib import Path
import subprocess
import sys

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
HERE = Path(__file__).resolve().parent
FPS, END = 24, 240
PITCH = .20
GX, GY = 3.55, .38
CX = -3.95
FINAL_WIDTH, FINAL_AIM_Y = 10.8, .12
FOREST, INK, PAPER = "#315b43", "#202923", "#f3f4f0"
PINK, PETAL, LIME = "#c22d63", "#efb4c8", "#d5df83"


def args():
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, default=HERE / "Progress Takes Shape.blend")
    return p.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


def botanical():
    # Use the actual site generator. A new botanical seed or design flows into the master.
    js = """const fs=require('node:fs'),vm=require('node:vm');
const ctx={window:{POS:{}},document:{addEventListener(){}}};
vm.runInNewContext(fs.readFileSync(process.argv[1],'utf8'),ctx);
process.stdout.write(JSON.stringify(ctx.window.POS.mosaic.cells('botanical').filter(c=>c.color)));"""
    return json.loads(subprocess.check_output(["node", "-e", js, str(ROOT / "js/mosaic.js")]))


def rgba(value):
    nums = [int(value[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in nums) + (1,)


def surface(name, color, roughness=.64, coat=0, grain=0, metallic=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = rgba(color)
    m.use_nodes = True
    n, links = m.node_tree.nodes, m.node_tree.links
    p = next(node for node in n if node.type == "BSDF_PRINCIPLED")
    for key, val in {"Base Color": rgba(color), "Roughness": roughness, "Metallic": metallic,
                     "Specular IOR Level": .12 if name.startswith(("Type", "Ink", "Grid", "Rules")) else .32,
                     "Coat Weight": coat, "Coat Roughness": .26}.items():
        p.inputs[key].default_value = val
    if grain:
        coord = n.new("ShaderNodeTexCoord")
        tex = n.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = 165
        tex.inputs["Detail"].default_value = 2
        bump = n.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = grain
        bump.inputs["Distance"].default_value = .006
        links.new(coord.outputs["Object"], tex.inputs["Vector"])
        links.new(tex.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], p.inputs["Normal"])
    return m


def group(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c


def obj(name, data, col, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, data)
    col.objects.link(o)
    o.location = loc
    return o


def empty(name, col, loc=(0, 0, 0)):
    o = obj(name, None, col, loc)
    o.empty_display_type, o.empty_display_size = 'PLAIN_AXES', .14
    return o


def mesh(name, coords, faces):
    m = bpy.data.meshes.new(name)
    m.from_pydata(coords, [], faces)
    m.update()
    return m


def rounded(name, w, h, depth, radius=.045, seg=6):
    # Rounded XY silhouette, separate top face, bevel along the exposed lip.
    pts = []
    for sx, sy, angle in [(1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)]:
        for i in range(seg + 1):
            a = math.radians(angle + i * 90 / seg)
            pts.append((sx * (w / 2 - radius) + radius * math.cos(a),
                        sy * (h / 2 - radius) + radius * math.sin(a)))
    count = len(pts)
    coords = [(x, y, z) for z in (-depth / 2, depth / 2) for x, y in pts]
    faces = [tuple(reversed(range(count))), tuple(range(count, 2 * count))]
    faces += [(i, (i + 1) % count, count + (i + 1) % count, count + i) for i in range(count)]
    return mesh(name, coords, faces)


def bevel(o, amount, segments=3):
    mod = o.modifiers.new("Soft-cut edges", "BEVEL")
    mod.width, mod.segments, mod.limit_method = amount, segments, "ANGLE"
    mod.harden_normals = True
    normal = o.modifiers.new("Weighted face normals", "WEIGHTED_NORMAL")
    normal.keep_sharp = True


def block(name, col, x, y, z, w, h, d, mat, radius=.045, lip=.014):
    data = rounded(name, w, h, d, min(radius, w * .48, h * .48))
    data.materials.append(mat)
    o = obj(name, data, col, (x, y, z))
    if lip:
        bevel(o, min(lip, d * .35))
    return o


def stroke(name, col, points, mat, width=.009):
    c = bpy.data.curves.new(name, 'CURVE')
    c.dimensions, c.resolution_u, c.bevel_depth, c.bevel_resolution = '3D', 1, width, 2
    c.use_fill_caps = True
    s = c.splines.new('POLY')
    s.points.add(len(points) - 1)
    for p, co in zip(s.points, points):
        p.co = (*co, 1)
    c.materials.append(mat)
    return obj(name, c, col)


def text(name, col, body, font, size, xyz, material, align='LEFT', thickness=0):
    c = bpy.data.curves.new(name, 'FONT')
    c.body, c.font, c.size, c.align_x = body, font, size, align
    c.resolution_u, c.extrude = 10, thickness
    c.materials.append(material)
    return obj(name, c, col, xyz)


def key(o, attr, f, value):
    setattr(o, attr, value)
    o.keyframe_insert(data_path=attr, frame=f, group="Choreography")


def area(name, xyz, aim, power, size, hue=(1, 1, 1), shape='DISK', other=None):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy, data.shape, data.size, data.color = power, shape, size, hue
    if shape == 'RECTANGLE' and other:
        data.size_y = other
    o = obj(name, data, lights, xyz)
    o.rotation_euler = (Vector(aim) - o.location).to_track_quat('-Z', 'Y').to_euler()
    return o


def registration(col, x, y, z, dx, dy, mat, name):
    stroke(name, col, [(x + dx * .18, y, z), (x, y, z), (x, y + dy * .18, z)], mat, .008)


def shadow_material():
    # A soft transparent contact patch also works over the site's dark-mode paper.
    m = bpy.data.materials.new("Contact · feathered forest ink")
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    uv = n.new("ShaderNodeTexCoord")
    sub = n.new("ShaderNodeVectorMath"); sub.operation = "SUBTRACT"
    sub.inputs[1].default_value = (.5, .5, 0)
    l.new(uv.outputs["UV"], sub.inputs[0])
    sep = n.new("ShaderNodeSeparateXYZ"); l.new(sub.outputs[0], sep.inputs[0])
    def math_node(kind, left, right=None):
        v = n.new("ShaderNodeMath"); v.operation = kind
        l.new(left, v.inputs[0])
        if isinstance(right, (int, float)):
            v.inputs[1].default_value = right
        elif right is not None:
            l.new(right, v.inputs[1])
        return v.outputs[0]
    x, y = [math_node("POWER", math_node("ABSOLUTE", sep.outputs[i]), 5) for i in (0, 1)]
    radius = math_node("POWER", math_node("ADD", x, y), .2)
    ramp = n.new("ShaderNodeValToRGB"); ramp.color_ramp.interpolation = "EASE"
    a, b = ramp.color_ramp.elements
    a.position, a.color = .31, (.26, .26, .26, 1)
    b.position, b.color = .50, (0, 0, 0, 1)
    l.new(radius, ramp.inputs[0])
    mix = n.new('ShaderNodeMixShader')
    trans, pigment = n.new('ShaderNodeBsdfTransparent'), n.new('ShaderNodeEmission')
    pigment.inputs['Color'].default_value = rgba("#394539")
    l.new(ramp.outputs[0], mix.inputs[0]); l.new(trans.outputs[0], mix.inputs[1]); l.new(pigment.outputs[0], mix.inputs[2])
    out = n.new("ShaderNodeOutputMaterial"); l.new(mix.outputs[0], out.inputs["Surface"])
    m.surface_render_method = 'BLENDED'
    return m


def contact(name, x, y, w, h):
    coords = [(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)]
    data = mesh(name, coords, [(0, 1, 2, 3)])
    uv = data.uv_layers.new()
    for loop, xy in zip(data.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[loop.index].uv = xy
    data.materials.append(shadow)
    return obj(name, data, props, (x + .09, y - .13, .012))


def tile_meshes(cells):
    result = {}
    for col in sorted({c['color'] for c in cells}):
        face = surface("Glaze · " + col, col, .37, .23, .035)
        data = rounded("Glazed tessera · " + col, .181, .181, .085, .019, 5)
        data.materials.append(face)
        data.materials.append(bisque)
        # A naked ceramic lip on the underside is visible when the pieces roll.
        data.polygons[0].material_index = 1
        template = obj("Mould", data, tiles)
        bevel(template, .011)
        deps = bpy.context.evaluated_depsgraph_get()
        evaluated = template.evaluated_get(deps)
        result[col] = bpy.data.meshes.new_from_object(evaluated, depsgraph=deps)
        bpy.data.objects.remove(template, do_unlink=True)
    return result


def make_flight(cells):
    mould = tile_meshes(cells)
    for index, c in enumerate(cells):
        x, y, clr = c["x"], c["y"], c["color"]
        branch = (x + 2 * y) % 2
        seed = ((x * 47 + y * 83 + 19) % 101) / 100
        sway = ((x * 31 + y * 17) % 57) / 56 - .5
        ox, oy = CX - 2.11, (.035, -.81)[branch]
        ex, ey = GX + (x - 9.5) * PITCH, GY + (9.5 - y) * PITCH
        ez = .347
        if y >= 10:
            order = .04 + (19 - y) / 19 + seed * .07
        else:
            angle = (math.atan2(6 - y, x - 10) + math.pi) / (2 * math.pi)
            order = .42 + angle * .41 + seed * .07
        if (x - 10) ** 2 + (y - 6) ** 2 < 2.5:
            order = .97 + seed * .03
        launch = round(68 + order * 45)
        duration = round(42 + seed * 9)
        height = 1.15 + seed * 1.05
        o = obj(f"Tessera {x:02d}·{y:02d}", mould[clr], tiles)
        o['site_cell'] = y * 20 + x
        turn = (1 if branch else -1) * (1.5 + seed)
        def pose(f, t, cross, z, size, rot):
            key(o, 'location', f, (ox + (ex - ox) * t, oy + (ey - oy) * t + cross, z))
            key(o, 'scale', f, (size,) * 3)
            key(o, 'rotation_euler', f, rot)
        if (x, y) == (13, 6):
            # One tile is our visual thread: the check travels on its verso, then
            # turns face-down and becomes a raspberry petal on the page.
            o.name = "Hero · the travelling check"
            o.data = o.data.copy()
            o.data.materials[1] = berry
            tick = stroke("Hero · porcelain inlaid check", tiles,
                          [(-.049, -.002, -.045), (-.018, .035, -.045), (.054, -.043, -.045)], stock, .008)
            tick.parent = o
            for f, t, cross, h, sz, rot in [
                (61, 0, 0, .43, 0, (0, 0, 0)),
                (68, .015, -.02, .75, 1.55, (-.45, .05, -.12)),
                (82, .19, -.22, 1.45, 2.75, (-1.7, .17, -.19)),
                (101, .565, -.55, 1.74, 4.65, (-2.32, -.14, -.16)),
                (109, .69, -.39, 1.65, 3.75, (-2.74, -.20, .13)),
                (123, .89, .09, 1.29, 1.96, (-4.4, .18, .22)),
                (138, .985, .03, .60, 1.04, (-6.03, .05, .03)),
                (144, 1, 0, ez, 1, (-math.tau, 0, 0)),
                (147, 1, 0, ez + .04, 1, (-math.tau, 0, 0)),
                (151, 1, 0, ez, 1, (-math.tau, 0, 0)),
            ]:
                pose(f, t, cross, h, sz, rot)
            continue
        pose(launch - 1, 0, 0, .33, 0, (0, 0, 0))
        pose(launch + 5, .022, .06 * sway, .72, .73, (.66, -.4 * turn, .55 * sway))
        pose(launch + round(duration * .36), .285, (.54 if branch else -.54) + .62 * sway,
             height, 1.12, (turn, -.72 + sway, turn * .72))
        pose(launch + round(duration * .70), .73, (.48 if branch else -.48) + .5 * sway,
             .58 + height * .63, 1.02, (turn * .57, .45 + sway, -.65 * turn))
        pose(launch + duration - 5, .98, .022, .56, 1, (.17, -.2 * sway, .1 * turn))
        pose(launch + duration, 1, 0, ez, 1, (0, 0, 0))
        pose(launch + duration + 2, 1, 0, ez + .045, 1, (.055 * sway, 0, 0))
        pose(launch + duration + 5, 1, 0, ez, 1, (0, 0, 0))


def make_task():
    shade = contact("Contact · day sheet", CX, .05, 6.45, 4.6)
    block("Cover · forest book cloth", task, CX + .07, -.06, .095, 5.45, 3.80, .15, cloth, .18, .032)
    for i, (dx, dy, color) in enumerate([(.07, -.07, edge), (.037, -.03, stock), (.013, -.01, edge)]):
        block(f"Day sheet · leaf {i + 1}", task, CX + dx, dy, .194 + i * .029, 5.33, 3.65, .035, color, .125, .006)
    block("Day sheet · letterpress face", task, CX, .025, .278, 5.34, 3.65, .074, stock, .125, .012)
    z = .319
    for n, (x, y, m) in enumerate([(0, 1, forest), (1, 1, berry), (0, 0, lime)]):
        block(f"Printed mark · {n}", task, CX - 2.24 + x * .124, 1.32 + y * .124, z, .105, .105, .007, m, .002, 0)
    text("Masthead", task, "Personal OS", display, .33, (CX - 1.94, 1.31, z), ink)
    text("Section", task, "Today", ui, .215, (CX + 2.26, 1.34, z), forest, "RIGHT")
    stroke("Masthead rule", task, [(CX - 2.3, 1.15, z), (CX + 2.3, 1.15, z)], rule, .008)
    text("Heading", task, "One thing at a time.", display, .53, (CX - 2.3, .56, z), ink)
    for i, (label, duration, yy, f) in enumerate([
        ("Gather the references", "30 min", .035, 35), ("Sketch a first direction", "45 min", -.81, 58)
    ]):
        xx = CX - 2.11
        block(f"Well {i + 1}", task, xx, yy, z + .009, .435, .435, .021, forest, .064, .004)
        actuator = empty(f"Actuator {i + 1} · press", task, (xx, yy, z + .025))
        cap = block(f"Key {i + 1} · bone ceramic", task, 0, 0, .073, .37, .37, .134, keycap, .046, .018)
        cap.parent = actuator
        face = block(f"Key {i + 1} · forest enamel", task, 0, 0, .14, .357, .357, .012, forest, .046, .003)
        face.parent = actuator
        tick = stroke(f"Check {i + 1} · draw", task,
                      [(-.105, .005, .153), (-.03, -.073, .153), (.115, .086, .153)], stock, .022)
        tick.parent = actuator
        for frame, delta in [(1, 0), (f - 4, 0), (f, -.058), (f + 4, .021), (f + 9, 0)]:
            key(actuator, 'location', frame, (xx, yy, z + .025 + delta))
        for frame, size in [(1, .001), (f - 2, .001), (f + 3, 1)]:
            key(face, 'scale', frame, (size, size, 1))
        for frame, amount in [(1, 0), (f, 0), (f + 7, 1)]:
            key(tick.data, 'bevel_factor_end', frame, amount)
        label_obj = text(f"Task {i + 1}", task, label, ui, .30, (CX - 1.72, yy - .083, z), ink)
        text(f"Estimate {i + 1}", task, duration, ui, .216, (CX + 2.26, yy - .07, z), forest, "RIGHT")
        bpy.context.view_layer.update()
        strike = stroke(f"Task {i + 1} · mark complete", task, [(CX - 1.73, yy + .007, z + .006),
                         (CX - 1.71 + label_obj.dimensions.x, yy + .007, z + .006)], forest, .011)
        for frame, amount in [(1, 0), (f + 5, 0), (f + 14, 1)]:
            key(strike.data, 'bevel_factor_end', frame, amount)
        stroke("Row rule " + str(i), task, [(CX - 2.3, yy - .405, z), (CX + 2.3, yy - .405, z)], rule, .006)
    # Printed colour register on the bottom margin.
    for i, mat in enumerate((forest, leaf, lime, petal, rose, berry)):
        block("Ink register " + str(i), task, CX - 2.22 + i * .115, -1.49, z, .09, .066, .005, mat, .003, 0)
    roots = [o for o in task.objects if o.parent is None] + [shade]
    carriage = empty("Day sheet · release carriage", task)
    for o in roots:
        o.parent = carriage
    for f, x in [(1, 0), (108, 0), (143, -2.55), (184, -5.8), (240, -5.8)]:
        key(carriage, 'location', f, (x, 0, 0))


def make_forme():
    contact("Contact · print forme", GX, GY - .08, 5.65, 5.8)
    block("Forme · bound edge", bed, GX + .045, GY - .11, .089, 4.70, 4.94, .15, forest, .13, .035)
    block("Forme · exposed core", bed, GX + .018, GY - .075, .178, 4.66, 4.90, .09, bisque, .115, .015)
    block("Forme · rag paper", bed, GX, GY - .055, .246, 4.64, 4.88, .114, stock, .105, .017)
    for xx in (-1, 1):
        for yy in (-1, 1):
            registration(bed, GX + xx * 2.065, GY + yy * 2.07, .306, -xx, -yy, rule,
                         f"Registration · {xx},{yy}")
    # The grid is blind-scored into the printing forme, not a second field of tiles.
    for i in range(21):
        off = (i - 10) * PITCH
        stroke(f"Grid x{i:02d}", bed, [(GX + off, GY - 1.99, .305), (GX + off, GY + 1.99, .305)], grid, .0028)
        stroke(f"Grid y{i:02d}", bed, [(GX - 1.99, GY + off, .305), (GX + 1.99, GY + off, .305)], grid, .0028)
    text("Forme imprint", bed, "Personal OS", display, .203, (GX - 2.04, GY - 2.325, .307), forest)
    text("Forme title", bed, "My Mosaic", ui, .148, (GX + 2.04, GY - 2.31, .307), forest, "RIGHT")


def camera_rig():
    pivot = empty("RIG · dolly / crane / overhead", cameras)
    data = bpy.data.cameras.new("Print-studio lens")
    camera = obj("Camera · continuous take", data, cameras, (0, 0, 12))
    camera.parent, data.type = pivot, 'ORTHO'
    scene.camera = camera
    # Orthographic studio lens: text remains readable on the first oblique shot;
    # raised tiles separate in parallax, then register exactly with the real website.
    for f, x, y, z, tilt, yaw, width in [
        (1, CX - .05, -.02, .31, 38, -12, 7.5),
        (35, CX - .21, -.02, .31, 32, -7, 6.75),
        (59, CX - .22, -.25, .37, 30, -5, 6.73),
        (74, CX + .08, -.13, .47, 38, -5, 7.24),
        (98, -.87, .12, .86, 54, 7, 7.18),
        (120, 1.65, .30, .71, 40, 8, 8.02),
        (145, GX - .12, .38, .37, 16, 3, 9.48),
        (168, GX, FINAL_AIM_Y, .32, 0, 0, FINAL_WIDTH),
        (186, GX, FINAL_AIM_Y, .32, 0, 0, FINAL_WIDTH),
        (219, GX - 1.30, .03, .34, 4, -1, 12.1),
        (240, GX - 1.67, -.02, .34, 5, -1.5, 12.6),
    ]:
        key(pivot, 'location', f, (x, y, z))
        key(pivot, 'rotation_euler', f, (math.radians(tilt), 0, math.radians(yaw)))
        key(data, 'ortho_scale', f, width)
    return camera


def build():
    global scene, props, task, tiles, bed, lights, cameras, shadow, stock, forest, ink, edge
    global cloth, bisque, berry, rose, petal, leaf, lime, grid, rule, keycap, display, ui
    opts = args()
    cells = botanical()
    # This script runs in a separate factory-startup process, never in the user's open file.
    if not bpy.app.background:
        raise RuntimeError("Run in a separate Blender --background --factory-startup process.")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Personal OS · Progress takes shape"
    task, tiles, bed, props, cameras, lights, master = [group(n) for n in (
        "01 · Daily task sheet", "02 · Glazed botanical tesserae", "03 · Printing forme",
        "04 · Contact shadows", "05 · Camera", "06 · Softboxes", "07 · Master paper and closing type")]
    scene.frame_start, scene.frame_end, scene.render.fps = 1, END, FPS
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1440, 810, 100
    scene.eevee.taa_render_samples, scene.eevee.shadow_ray_count = 24, 3
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = 0
    scene.world = bpy.data.worlds.new("Studio · soft grey-green fill")
    scene.world.use_nodes = True
    bg = next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (.72, .78, .73, 1)
    bg.inputs['Strength'].default_value = .34
    display = bpy.data.fonts.load(str(ROOT / "assets/fonts/Milesdane Trial.otf"))
    ui = bpy.data.fonts.load(str(ROOT / "assets/fonts/NeueMontreal-Medium.otf"))
    stock = surface("Paper · warm cotton", "#f5f3e8", .88, grain=.18)
    edge = surface("Paper · cut edge", "#d8d8bc", .82)
    cloth = surface("Cover · forest cloth", FOREST, .75, grain=.14)
    ink = surface("Type · botanical black", "#14231b", .82)
    forest = surface("Ink · forest", FOREST, .47, .13)
    berry = surface("Ink · raspberry", PINK, .42, .12)
    rose = surface("Ink · rose", "#e05b87")
    petal = surface("Ink · petal", PETAL)
    lime = surface("Ink · chartreuse", LIME)
    leaf = surface("Ink · leaf", "#71935c")
    bisque = surface("Tiles · unglazed bisque", "#d2bba0", .84, grain=.10)
    rule = surface("Rules · sage", "#9aa99a", .75)
    grid = surface("Grid · blind impression", "#d9ded0", .86)
    keycap = surface("Keys · porcelain", "#dfe9d7", .29, .32)
    shadow = shadow_material()
    make_task()
    make_forme()
    make_flight(cells)
    camera_rig()
    ground = surface("Table · botanical paper", PAPER, .87, grain=.19)
    block("Studio sweep · paper", master, 0, 0, -.13, 100, 100, .22, ground, .08, 0)
    # In the website the same type is real HTML so that it can reflow on a phone.
    closing = empty("Closing lockup · reveal", master, (GX - 5.35, 1.09, .04))
    for n, (word, y) in enumerate([("Your progress", 0), ("takes shape", -.62)]):
        t = text("Closing type " + str(n + 1), master, word, display, .64, (0, y, 0), ink)
        t.parent = closing
    for f, size in [(1, .00001), (184, .00001), (213, 1), (240, 1)]:
        key(closing, 'scale', f, (size,) * 3)
    keylight = area("Key · north window", (-4.6, 3.7, 8), (0, 0, .3), 1040, 6.4, (1, .94, .84), 'RECTANGLE', 4.4)
    key(keylight, 'location', 1, (-4.6, 3.7, 8))
    key(keylight, 'location', 180, (-3.15, 4.5, 8.2))
    area("Fill · cool bounce", (3.5, -4.5, 6.5), (1, 0, .4), 650, 6, (.82, .91, 1))
    area("Rim · strip box", (4.4, 4.5, 4.6), (1, 0, .7), 780, 4.2, (1, .89, .78), 'RECTANGLE', 1.45)
    for frame, label in [(1, "01  Day sheet"), (35, "02  Research / press"), (58, "03  Sketch / press"),
                         (70, "04  Glaze in flight"), (128, "05  Botanical register"),
                         (168, "06  In register"), (188, "07  Handoff to the page")]:
        scene.timeline_markers.new(label, frame=frame)
    scene['Website handoff'] = "At 7 s: overhead, grid width 4.0, lens width 10.8, centre 0.26 above aim."
    scene['Art direction'] = "Two completed tasks release the very same botanical cells used by the Personal OS homepage."
    scene['Website cells'] = len(cells)
    scene.frame_set(1)
    for screen in bpy.data.screens:
        for a in screen.areas:
            if a.type == 'VIEW_3D':
                a.spaces.active.region_3d.view_perspective = 'CAMERA'
                a.spaces.active.shading.color_type = 'MATERIAL'
                a.spaces.active.overlay.show_overlays = False
    bpy.ops.file.pack_all()
    opts.out.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(opts.out.resolve()), compress=True)
    print(f"STUDIO MASTER: {opts.out} · {len(cells)} botanical tiles · {END} frames", flush=True)


if __name__ == "__main__":
    build()
