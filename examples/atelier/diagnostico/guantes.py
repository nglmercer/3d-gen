"""Validar guantes de Camelia en la pose estática Reference, sin escribir archivos.

blender -b --factory-startup -t 1 --python-exit-code 1 --python examples/atelier/diagnostico/guantes.py
Por defecto comprueba Atelier y Lirio. Se pueden pasar otros GLB de Camelia tras --.
"""
from pathlib import Path
import sys

from mathutils.bvhtree import BVHTree
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from axilas import pose
from manga import Uniform, check


def contacts(path):
    model = Uniform(path.read_bytes())
    keys = model.matrices("Reference")
    _, matrices = next(keys)
    check(all(np.array_equal(matrices, m) for _, m in keys), "Reference ha dejado de ser estática")
    doc = model.doc
    parts = {doc["materials"][p["material"]]["name"]: p for p in doc["meshes"][0]["primitives"]}
    dress, gloves = parts["Dress"], parts["Gloves"]
    check(dress["attributes"] == gloves["attributes"], "Guantes y vestido no comparten atributos")
    hand = model.read(gloves["indices"]).reshape(-1, 3)
    cloth = model.read(dress["indices"]).reshape(-1, 3)
    for target in gloves.get("targets", []):
        if "POSITION" in target:
            sparse = doc["accessors"][target["POSITION"]]["sparse"]
            moved = model.array(sparse["indices"], sparse["count"], 1).ravel()
            check(not np.isin(moved, hand).any(), "Hay que evaluar morphs de posición en los guantes")

    def tree(triangles):
        check(len(triangles), "Faltan triángulos de Camelia")
        ids, inverse = np.unique(triangles, return_inverse=True)
        points = pose(model, ids)(matrices) * 1000
        bvh = BVHTree.FromPolygons(points.tolist(), inverse.reshape(-1, 3).tolist(), all_triangles=True)
        return bvh, points

    tile = model.panel[cloth[:, 0]]
    skirt, _ = tree(cloth[(tile >= 82) & (tile <= 156)])
    uniform, _ = tree(cloth)
    side = model.xyz[hand, 0] > 0
    check(np.all(side == side[:, :1]), "Un triángulo pertenece a las dos manos")
    total = 0
    for left, label in ((True, "izquierda"), (False, "derecha")):
        faces = hand[side[:, 0] == left]
        glove, points = tree(faces)
        # Excluir caras vecinas, incluidas las costuras UV duplicadas, antes de contar pares.
        _, weld = np.unique(model.xyz[faces].reshape(-1, 3).round(6), axis=0, return_inverse=True)
        vertices = [set(row) for row in weld.reshape(-1, 3).tolist()]
        internal = sum(i < j and vertices[i].isdisjoint(vertices[j]) for i, j in glove.overlap(glove))
        external = len(glove.overlap(uniform))
        # Muestreo vértice a superficie. No es la distancia continua entre los dos sólidos.
        gap = min(skirt.find_nearest(p)[3] for p in points)
        print(f"{path.name} mano {label}, pares internos {internal}, cruces con Dress {external}, "
              f"mínimo muestreado a falda {gap:.2f} mm", flush=True)
        total += internal + external
    return total


if __name__ == "__main__":
    files = [Path(p) for p in sys.argv[sys.argv.index("--")+1:]] if "--" in sys.argv else []
    paths = files or [HERE.parent / "modelo" / (n + ".glb") for n in ("Atelier", "Lirio")]
    check(sum(contacts(path) for path in paths) == 0, "Se encontraron intersecciones en los guantes")
