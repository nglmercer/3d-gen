"""Preparar una copia pintable de los patrones y comprobarla en otra sesión.

Desde examples/atelier, con Blender 5.3 y después de generar el paquete:
  blender -b --factory-startup -t 1 --python-exit-code 1 --python src/pintura.py
  blender -b --factory-startup -t 1 --python-exit-code 1 --python src/pintura.py -- --check
"""
import hashlib
import json
from pathlib import Path
import sys

import bpy
from mathutils import Quaternion
import numpy as np


SOURCE = Path(__file__).resolve().parent
PACK = SOURCE.parent / "pack"
OUTPUT = PACK / "Pintura.blend"
SEAMS = json.loads((SOURCE / "costuras.json").read_text(encoding="utf-8"))
SPATIAL = {34, 42, 82, 157, 163}
UV = "Atlas Ara"
NOTE = "Pintar Camelia"
GUIDE = """CAMELIA  /  Pintar el uniforme

La falda está seleccionada. En Texture Paint usa el modo Material y la UV «Atlas Ara».
Para cambiar de pieza vuelve al modo Objeto, selecciona una pieza y entra en Texture Paint.
El color ya incluye las sombras. La emisión muestra la pintura sin iluminarla dos veces.

Cada objeto conserva el nombre y los datos del patrón. Busca «Panel Ara» y «Tipo de UV»
en sus propiedades personalizadas. Los números de panel empiezan en cero en cada atlas.

uniforme.png   2048 × 2048
  34 y 42     Esclavina derecha e izquierda.
  82          Falda de 22 tablas. Ocupa el bloque inferior izquierdo de 1024 × 512.
  157 y 163   Seda de la manga derecha e izquierda.
Estos cinco paneles admiten trazos locales. En la falda, los extremos horizontales
del desarrollo se cosen entre sí. Conviene revisar la unión tras pintar.

El resto del uniforme y todo botines.png (512 × 512) usan UV de paleta.
Varios puntos comparten el mismo color. Pintar un píxel puede cambiar zonas distantes.

En modo Edición usa los grupos de vértices de la falda para seleccionar «Oro superior»,
«Oro inferior» o «Vuelta del bajo». El panel 105 tiene «Fijación de la enagua».
Son selecciones del patrón. No son pesos de esqueleto.

Guarda el atlas editado en Imagen > Guardar como, en un PNG aparte y a tamaño original.
Para llevar la pintura en el .blend, empaqueta la imagen editada y guarda una copia.
No sobrescribas pack/origen. Este archivo no modifica los personajes ya exportados.
"""


def require(ok, message):
    if not ok:
        raise ValueError(message)


def obj_parts(path):
    """Leer el dialecto de patron.py. Los índices de vt cruzan los límites de objeto."""
    texels = []
    start = 1
    number = -1
    with path.open(encoding="utf-8") as stream:
        for line in stream:
            if line.startswith("#") or not line.strip():
                continue
            op, *values = line.split()
            if op == "o":
                if number >= 0:
                    yield vertices, sizes, indices, corners
                    start += len(vertices)
                number += 1
                require(values == [f"part_{number:03}"], f"{path.name} tiene otro orden de paneles")
                vertices, sizes, indices, corners = [], [], [], []
            elif op == "v":
                vertices.append(tuple(map(float, values)))
            elif op == "vt":
                # El OBJ ya escribió 1-v. Blender también toma el origen abajo a la izquierda.
                texels.append(tuple(map(float, values)))
            elif op == "f":
                sizes.append(len(values))
                for value in values:
                    vertex, uv = map(int, value.split("/"))
                    require(1 <= uv <= len(texels), f"Índice UV fuera del OBJ en {path.name}")
                    indices.append(vertex - start)
                    corners.append(texels[uv-1])
            else:
                raise ValueError(f"Registro inesperado en {path.name}: {op}")
    if number >= 0:
        yield vertices, sizes, indices, corners


def match(obj, part, label):
    """Comparar antes de copiar. La misma nube de puntos no garantiza esquinas idénticas."""
    vertices, sizes, indices, corners = part
    require(obj.type == "MESH" and obj.data.users == 1, f"{label} debe tener una malla propia")
    mesh = obj.data
    require(len(vertices) == len(mesh.vertices) and len(sizes) == len(mesh.polygons)
            and len(indices) == len(mesh.loops), f"{label} cambió de tamaño")
    xyz = np.empty((len(vertices), 3), np.float32)
    mesh.vertices.foreach_get("co", xyz.ravel())
    transform = np.array(obj.matrix_world)
    world = xyz @ transform[:3, :3].T + transform[:3, 3]
    error = np.max(np.abs(world[:, [0, 2, 1]] * [1, 1, -1] - vertices))
    # El OBJ se escribe con seis decimales en metros.
    require(error <= 0.500001e-6, f"{label} posición distinta en {error * 1e6:.3f} µm")
    lengths = np.empty(len(sizes), np.int32)
    loops = np.empty(len(indices), np.int32)
    mesh.polygons.foreach_get("loop_total", lengths)
    mesh.loops.foreach_get("vertex_index", loops)
    require(np.array_equal(lengths, sizes) and np.array_equal(loops, indices),
            f"{label} no respeta las caras y su orden de vértices")
    return np.asarray(corners, np.float64), error


def groups(obj, layout, create):
    width, rows = layout["columns"], layout["rows"]
    require(len(obj.data.vertices) == width * rows, f"Cuadrícula distinta en {obj.name}")
    for name, (first, last) in layout["groups"].items():
        require(0 <= first <= last < rows, f"Filas inválidas para {name}")
        expected = range(first * width, (last + 1) * width)
        if create:
            obj.vertex_groups.new(name=name).add(list(expected), 1., "REPLACE")
        index = obj.vertex_groups[name].index
        actual = [v.index for v in obj.data.vertices for g in v.groups if g.group == index]
        require(actual == list(expected) and all(obj.vertex_groups[name].weight(i) == 1 for i in actual),
                f"Selección incorrecta en {name}")
        print(f"{name} · {len(actual)} puntos, del {expected.start} al {expected.stop-1}")


def material(stem):
    path = PACK / "origen" / (stem + ".png")
    image = bpy.data.images.load(str(path), check_existing=False)
    image.colorspace_settings.name = "sRGB"
    image["SHA-256"] = hashlib.sha256(path.read_bytes()).hexdigest()
    image.pack()
    # No permitir que «Guardar» en el editor de imagen escriba sobre el atlas de origen.
    image.filepath_raw = f"//copia-{stem}.png"
    for item in image.packed_files:
        item.filepath = image.filepath_raw
    mat = bpy.data.materials.new("Ara · " + stem)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    uv = nodes.new("ShaderNodeUVMap")
    uv.location, uv.uv_map = (-650, 0), UV
    tex = nodes.new("ShaderNodeTexImage")
    tex.location, tex.image, tex.extension = (-410, 0), image, "EXTEND"
    shader = nodes.new("ShaderNodeEmission")
    shader.location = (-50, 0)
    output = nodes.new("ShaderNodeOutputMaterial")
    output.location = (200, 0)
    links.new(uv.outputs[0], tex.inputs[0])
    links.new(tex.outputs[0], shader.inputs[0])
    links.new(shader.outputs[0], output.inputs[0])
    for node in nodes:
        node.select = node == tex
    nodes.active = tex
    return mat


def validate_material(mat, stem, size):
    image = bpy.data.images[stem + ".png"]
    require(image.packed_file and image.colorspace_settings.name == "sRGB" and tuple(image.size) == (size, size),
            f"Falta la imagen sRGB incrustada de {stem}")
    require(hashlib.sha256(image.packed_file.data).hexdigest() == image["SHA-256"]
            and image.filepath == f"//copia-{stem}.png", f"Contenido o destino PNG incorrecto en {stem}")
    nodes = mat.node_tree.nodes
    out, = [node for node in nodes if node.type == "OUTPUT_MATERIAL" and node.is_active_output]
    shader = out.inputs[0].links[0].from_node
    tex = shader.inputs[0].links[0].from_node
    uv = tex.inputs[0].links[0].from_node
    require(shader.type == "EMISSION" and shader.inputs[1].default_value == 1.
            and tex == nodes.active and tex.type == "TEX_IMAGE" and tex.image == image
            and uv.type == "UVMAP" and uv.uv_map == UV, f"Nodos de pintura incorrectos en {stem}")


def transfer(stem, cells, create):
    objects = bpy.data.collections[stem].objects
    parts = obj_parts(PACK / "origen" / (stem + ".obj"))
    mat = material(stem) if create else bpy.data.materials["Ara · " + stem]
    validate_material(mat, stem, cells * (128 if stem == "uniforme" else 64))
    max_xyz = max_uv = total = 0
    for k, (obj, part) in enumerate(zip(objects, parts, strict=True)):
        label = f"{stem} · {k} · {obj.name}"
        coords, error = match(obj, part, label)
        mesh = obj.data
        spatial = stem == "uniforme" and k in SPATIAL
        kind = "Espacial" if spatial else "Paleta compartida"
        if create:
            atlas = mesh.uv_layers.new(name=UV, do_init=False)
            atlas.uv.foreach_set("vector", np.asarray(coords, np.float32).ravel())
            mesh.uv_layers.active = atlas
            atlas.active_render = True
            mesh.materials.clear()
            mesh.materials.append(mat)
            obj["Panel Ara"] = k
            obj["Tipo de UV"] = kind
            mesh.update()
        require(obj["Panel Ara"] == k and obj["Tipo de UV"] == kind, label)
        require(len(mesh.materials) == 1 and obj.active_material == mat, f"Material distinto en {label}")
        layer = mesh.uv_layers[UV]
        require(mesh.uv_layers.active == layer and layer.active_render, f"UV inactiva en {label}")
        got = np.empty_like(coords, dtype=np.float32)
        layer.uv.foreach_get("vector", got.ravel())
        require(np.array_equal(got, coords.astype(np.float32)), f"UV por esquina distintas en {label}")
        # Leer la celda con el origen de Ara, arriba a la izquierda.
        col = np.floor(cells * got[:, 0])
        row = np.floor(cells * (1 - got[:, 1]))
        if stem == "uniforme" and k == 82:
            valid = (col >= 0) & (col < 8) & (row >= 12) & (row < 16)
        else:
            valid = (col == k % cells) & (row == k // cells)
        require(valid.all(), f"El panel sale de su zona de atlas en {label}")
        if stem == "uniforme" and str(k) in SEAMS:
            groups(obj, SEAMS[str(k)], create)
        max_xyz = max(max_xyz, error)
        max_uv = max(max_uv, np.max(np.abs(coords - got)))
        total += len(coords)
    print(f"{stem} · {len(objects)} mallas, {total} esquinas · error máximo {max_xyz*1e6:.3f} µm, UV {max_uv:.2g}")


def studio():
    scene = bpy.context.scene
    scene.view_settings.view_transform = "Standard"
    scene.tool_settings.image_paint.mode = "MATERIAL"
    scene.tool_settings.image_paint.seam_bleed = 2
    text = bpy.data.texts.new(NOTE)
    text.write(GUIDE)
    text.cursor_set(0, character=0)
    for screen in bpy.data.screens:
        for area in screen.areas:
            space = area.spaces.active
            if area.type == "VIEW_3D":
                space.shading.type = "SOLID"
                space.shading.color_type = "TEXTURE"
                space.shading.light = "FLAT"
                space.shading.show_object_outline = False
                space.overlay.show_floor = False
                space.overlay.show_ortho_grid = False
                space.overlay.show_cursor = False
                space.overlay.show_axis_x = False
                space.overlay.show_axis_y = False
                space.overlay.show_axis_z = False
                region = space.region_3d
                region.view_perspective = "ORTHO"
                region.view_rotation = Quaternion((1, 0, 0), np.pi/2)
                region.view_distance = 2.1
                region.view_location = (0, 0, .76)
            elif area.type == "TEXT_EDITOR":
                space.text = text
            elif area.type == "IMAGE_EDITOR" and screen.name in ("Texture Paint", "UV Editing"):
                space.image = bpy.data.images["uniforme.png"]
    paint("uniforme", 82)


def paint(stem, index):
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    for obj in bpy.context.selected_objects:
        obj.select_set(False)
    target = bpy.data.collections[stem].objects[index]
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode="TEXTURE_PAINT")


def validate_canvas(stem):
    obj = bpy.context.active_object
    require(obj.mode == "TEXTURE_PAINT" and bpy.context.tool_settings.image_paint.mode == "MATERIAL",
            "La escena debe estar en modo Pintura de texturas")
    mat = obj.active_material
    slot = mat.texture_paint_slots[mat.paint_active_slot]
    require(slot.is_valid and slot.uv_layer == UV
            and mat.texture_paint_images[mat.paint_active_slot] == bpy.data.images[stem + ".png"],
            f"No hay lienzo activo para {stem}")


def main(check):
    path = OUTPUT if check else PACK / "Patrones.blend"
    if check:
        # Comprobar el archivo guardado antes de que Blender cargue su pincel de fábrica.
        with bpy.data.libraries.load(str(path)) as (content, _):
            require(not content.libraries and sorted(content.images) == ["botines.png", "uniforme.png"],
                    "El archivo conserva vínculos o imágenes ajenos al atlas")
    bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=True, use_scripts=False)
    for stem, cells in [("uniforme", 16), ("botines", 8)]:
        transfer(stem, cells, not check)
    if not check:
        for blocks in (bpy.data.materials, bpy.data.images):
            for block in list(blocks):
                if not block.users:
                    blocks.remove(block)
        studio()
    require(bpy.data.texts[NOTE].as_string() == GUIDE, "Falta la nota de pintura")
    require(bpy.context.active_object == bpy.data.collections["uniforme"].objects[82], "Selecciona la falda")
    validate_canvas("uniforme")
    if check:
        paint("botines", 0)
        validate_canvas("botines")
    else:
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT), relative_remap=False)
    print(f"OK · {OUTPUT.name} · {bpy.context.mode}")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    require(args in ([], ["--check"]), "Sólo se admite --check")
    main(args == ["--check"])
