"""Check the exported Camellia ornament and sweep hair and jewel limits.
Run with Python 3, NumPy and SciPy after building the offline viewer.
The island order is specific to the full-detail Aster demonstration.
"""

import itertools
from hashlib import sha256
import json
from pathlib import Path
from struct import unpack_from
import numpy as np
from scipy.sparse import coo_array, csgraph

root = Path(__file__).resolve().parents[1] / "modelo"
data = (root / "Atelier.glb").read_bytes()
report = json.loads((root / "Aster-fisica.json").read_text())
assert sha256(data).hexdigest() == report["sourceSha256"]
size = unpack_from("<I", data, 12)[0]
glb = json.loads(data[20 : 20 + size])


def accessor(id):
    a = glb["accessors"][id]
    b = glb["bufferViews"][a["bufferView"]]
    n = 28 + size + b.get("byteOffset", 0) + a.get("byteOffset", 0)
    return np.frombuffer(
        data,
        {5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]],
        count=a["count"] * {"SCALAR": 1, "VEC3": 3, "VEC2": 2, "VEC4": 4}[a["type"]],
        offset=n,
    ).reshape(a["count"], -1)


prims = {glb["materials"][p["material"]]["name"]: p for p in glb["meshes"][0]["primitives"]}
hair = prims["Camellia hair"]
face = prims["Camellia face"]
attrs = hair["attributes"]
p = 1000 * accessor(attrs["POSITION"]).astype(float)
uv = 1024 * accessor(attrs["TEXCOORD_0"])
norm = accessor(attrs["NORMAL"])
tri = accessor(hair["indices"]).reshape(-1, 3)
face_tri = accessor(face["indices"]).reshape(-1, 3)
n, cc = csgraph.connected_components(
    coo_array(
        (np.ones(tri.size), (tri.flatten(), np.roll(tri, 1, axis=1).flatten())), shape=(len(p), len(p))
    ),
    directed=False,
)
v = np.unique(tri)
groups = [np.where(cc == i)[0] for i in np.unique(cc[v])]
idx = {cc[a[0]]: i for i, a in enumerate(groups)}
ci = np.array([idx.get(k, -1) for k in cc])
ct = ci[tri[:, 0]]
np.set_printoptions(precision=2, suppress=True)


def mesh(lo, hi=None):
    return tri[(ct >= lo) & (ct <= (lo if hi is None else hi))]


def pts(lo, hi=None):
    return np.unique(mesh(lo, hi))


data = (root / "Aster-fisica.glb").read_bytes()
assert sha256(data).hexdigest() == report["sha256"]
size = unpack_from("<I", data, 12)[0]
glb = json.loads(data[20 : 20 + size])
b = 1000 * accessor(attrs["POSITION"]).astype(float)
joints = accessor(attrs["JOINTS_0"])
weights = accessor(attrs["WEIGHTS_0"])
G = []
for idx, node in enumerate(glb["skins"][0]["joints"]):
    name = glb["nodes"][node]["name"]
    if not name.startswith(("Hair", "Gem")):
        continue
    g = report["groups"][name]
    vertices, slots = np.where((joints == idx) & (weights > 0))
    assert len(vertices) == g["vertices"] and np.isin(vertices, v).all()
    G.append(
        dict(
            name=name,
            axis=g["axis"],
            pivot=g["pivot"],
            minAngle=g["minRad"],
            maxAngle=g["maxRad"],
            vertices=np.column_stack((vertices, weights[vertices, slots])),
        )
    )
gmap = {g["name"]: g for g in G}
assert len(G) == 13


def rot(g, ang, q):
    pivot = 1000 * np.array(g["pivot"])
    v = q - pivot
    axis = np.array(g["axis"])
    a = ang
    return q + (np.cos(a) - 1) * (v - (v @ axis[:, None]) * axis) + np.sin(a) * np.cross(axis, v)


# Exact intersections for noncoplanar triangles using separating axes; duplicate edges ignored.
def ix(q, triA, triB):
    A, B = q[triA], q[triB]
    keep = ((A.max((0, 1)) >= B.min(1)) & (A.min((0, 1)) <= B.max(1))).all(1)
    B2 = B[keep]
    if len(B2) == 0:
        return np.zeros((0, 2), int)

    def aabb(x):
        return x.min(1), x.max(1)

    m, M = aabb(B2)
    a, X = aabb(A)
    broad = ((X >= m.min(0)) & (a <= M.max(0))).all(1)
    pairs = []
    ii, bb = np.where(broad)[0], np.where(keep)[0]
    for k in range(0, len(ii), 128):
        ids = ii[k : k + 128]
        rows, cols = np.where(
            np.logical_and((X[ids, None, :] >= m).all(2), (a[ids, None, :] <= M).all(2))
        )
        if len(rows) == 0:
            continue
        r, c = ids[rows], bb[cols]
        A1 = A[r]
        B1 = B[c]
        ea = np.roll(A1, 1, 1) - A1
        eb = np.roll(B1, 1, 1) - B1
        axes = [np.cross(ea[:, 0], ea[:, 1]), np.cross(eb[:, 0], eb[:, 1])]
        axes.extend([np.cross(ea[:, x], eb[:, y]) for x, y in itertools.product(range(3), repeat=2)])
        axes = np.stack(axes, axis=-1)
        aa = A1 @ axes
        ab = B1 @ axes
        intersects = np.logical_and(aa.max(1) >= ab.min(1) - 1e-7, aa.min(1) <= ab.max(1) + 1e-7).all(1)
        pairs.extend(zip(r[intersects], c[intersects]))
    return np.array(pairs, dtype=int).reshape(-1, 2)


# Input is the uncompressed Atelier.glb with the 90 two-faced windswept locks.
assert len(groups) == 276
locks = mesh(0, 180)
pin = mesh(181)
cup = mesh(182, 192)
fixed = mesh(182, 220)
earR = mesh(268, 270)
earL = mesh(273, 275)
short = mesh(221, 239)
long = mesh(240, 265)
chains = mesh(221, 265)
assert np.array_equal(p[pts(0, 180)], b[pts(0, 180)])
assert len(ix(b, pin, locks)) and len(ix(b, pin, cup))
assert not len(ix(b, pin, face_tri))
print("Pin joins hair and cup, clear of the head. Hair rest coordinates unchanged.")
print("Source right earring / lock intersections:", len(ix(p, earR, locks)))


def anim(q, f, g):
    idx, w = np.array(g["vertices"]).T
    idx = idx.astype(int)
    a = g["minAngle"] * (-f) if f < 0 else g["maxAngle"] * f
    q[idx] += w[:, None] * (rot(g, a, q[idx]) - q[idx])


def check(q, x, y, name):
    pairs = ix(q, x, y)
    if len(pairs):
        raise AssertionError(
            (
                name,
                len(pairs),
                np.unique(ci[x[pairs[:, 0], 0]]).tolist(),
                np.unique(ci[y[pairs[:, 1], 0]]).tolist(),
            )
        )


def union(*tris):
    return np.concatenate(tris, axis=0)


def inside(mesh, box0, box1):
    t = b[mesh]
    return mesh[((t.max(1) >= box0) & (t.min(1) <= box1)).all(1)]


# Restrict the swept volumes to a conservative region spanning the paths.
nearL = inside(locks, [27, 1400, -5], [150, 1585, 135])
nearR = inside(locks, [-118, 1440, 31], [-15, 1540, 123])
front = inside(face_tri, [-150, 1370, 27], [150, 1640, 210])
moving = set(
    int(i)
    for g in G
    if g["name"] in ("HairTempleR", "HairTempleL", "HairFringe", "HairSweepR")
    for i, w in g["vertices"]
)
frontHair = tri[np.isin(tri, list(moving)).any(1)]
# The limits include different signs for hair and jewellery.
for hair_frac in (-1, 0, 1):
    q = b.copy()
    for g in G:
        if g["name"].startswith("Hair"):
            anim(q, hair_frac, g)
    check(q, frontHair, front, "free locks vs face")
    check(q, fixed, nearL, "cup vs hair")
    for jewel_frac in (-1, -0.5, 0, 0.25, 0.5, 0.75, 1):
        r = q.copy()
        for g in G:
            if g["name"].startswith("Gem"):
                anim(r, jewel_frac, g)
        check(r, short, long, "chain vs chain")
        check(r, union(chains, earL), nearL, "chains/left earring vs hair")
        check(r, earR, nearR, "right earring vs hair")
        check(r, union(chains, earL, earR), front, "jewellery vs face")
        hits = ix(r, chains, cup)
        assert set(ci[chains[hits[:, 0], 0]]) == {222, 241}, (
            hair_frac,
            jewel_frac,
            "only first beads should seat in petals",
            np.unique(ci[chains[hits[:, 0], 0]]),
        )
    print("Hair", hair_frac, "tested at 7 jewellery angles")
print("21 combinations passed")

# Allow even independent response delays between chains.
for da in np.linspace(-3, 13, 9):
    for db in np.linspace(-3, 13, 9):
        r = b.copy()
        for name, ang in [("GemChain", da), ("GemDrop", db)]:
            g = gmap[name]
            ii = np.array(g["vertices"])[:, 0].astype(int)
            r[ii] = rot(g, np.deg2rad(ang), b[ii])
        check(r, short, long, "independent chain swing")
print("81 combinations of independent chain swing passed")
owners = {int(i): (g["name"], w) for g in G for i, w in g["vertices"]}
seams = {}
for k in range(1, 181):
    ii = groups[k]
    for i in ii[(uv[ii, 0] == 526) | (uv[ii, 0] == 1010)]:
        key = tuple(p[i])
        if key in seams:
            assert seams[key] == owners.get(i), i
        else:
            seams[key] = owners.get(i)
print("Matching seams:", len(seams))
