// Fit a spring rig to Ara's final bind pose. This step runs after character
// generation so it sees the actual garment cuts and final body proportions.
import { Matrix4, Vector3 } from 'three';
import { readGLB, writeGLB } from './binary.mjs';
import { compileProfile, presets } from './profile.mjs';

export const avatarMotionDefaults = Object.freeze({
  hair: .8, accessories: .8, cloth: .35, stiffness: .5, drag: .5, gravity: .4,
});

// UVs are in glTF space, after Ara's vertical flip. Only the two illustrated
// hair materials use this automatic split. Other atlases can supply regions.
export function isIllustratedAtlas(name) {
  return typeof name === 'string' && /^(?:packs\/head_\d+_lantern_dawn_(?:female|male)|anime-[\w-]+)\.png$/.test(name);
}

export function isOrnamentUV(u, v) {
  return u > .5 && Math.abs(v - 880 / 1024) < .0001;
}

const roles = {
  hair:      { support: 'head',  control: 'hair',        preset: 'hair',    sectors: 6 },
  accessory: { support: 'head',  control: 'accessories', preset: 'pendant', sectors: 2 },
  hood:      { support: 'chest', control: 'cloth',       preset: 'hood',    sectors: 4 },
  cord:      { support: 'chest', control: 'cloth',       preset: 'cord',    sectors: 2 },
  hem:       { support: 'hips',  control: 'cloth',       preset: 'cloth',   sectors: 6 },
};

function check(ok, reason) {
  if (!ok) throw Error('Avatar motion: ' + reason);
}

/** Reuse the binder's limits when reading a saved project or a local region file. */
export function readMotionProfile(profile) {
  check(profile !== undefined, 'missing profile');
  return { regions: options({ profile }).regions };
}

function options(input) {
  const unit = x => Number.isFinite(x) && x >= 0 && x <= 1;
  const fields = (o, allowed) => check(o && typeof o === 'object' && !Array.isArray(o) &&
    Object.keys(o).every(k => allowed.includes(k)), 'invalid options or unknown field');
  fields(input, [...Object.keys(avatarMotionDefaults), 'profile']);
  const result = { ...avatarMotionDefaults };
  for (const k of Object.keys(result)) {
    if (input[k] === undefined) continue;
    check(unit(input[k]), k + ' must be between 0 and 1');
    result[k] = input[k];
  }
  if (input.profile !== undefined) {
    fields(input.profile, ['regions']);
    const { regions } = input.profile;
    check(Array.isArray(regions) && regions.length > 0 && regions.length <= 32, 'expected 1 to 32 regions');
    for (const r of regions) {
      fields(r, ['role', 'material', 'strength', 'uv', 'bounds', 'waist']);
      check(typeof r.role === 'string' && Object.hasOwn(roles, r.role), 'unknown region role');
      check(r.waist === undefined || (r.waist === true && r.role === 'hem' && r.bounds === undefined),
        'waist requires the hem role and supplies its own bounds');
      check(typeof r.material === 'string' && r.material.trim(), 'missing material');
      check(r.strength === undefined || unit(r.strength), 'invalid region strength');
      for (const [range, n] of [[r.uv, 2], [r.bounds, 3]]) {
        if (range === undefined) continue;
        check(Array.isArray(range) && range.length === n * 2 && Array.from(range).every(Number.isFinite) &&
          range.slice(0, n).every((v, i) => v < range[i + n]), 'invalid region bounds');
      }
    }
    result.regions = regions;
  }
  return result;
}

// Ara has a single, untransformed, indexed skinned mesh with shared packed
// position, UV and skin attributes. Reject other layouts before writing.
function geometry(doc, data) {
  const skin = doc.skins?.[0], parts = doc.meshes?.[0]?.primitives;
  check(doc.skins?.length === 1 && doc.meshes?.length === 1 && parts?.length &&
    doc.nodes?.some(n => n.mesh === 0 && n.skin === 0), 'expected a single skinned Ara mesh');
  const get = (id, type, component) => {
    const a = doc.accessors?.[id], view = doc.bufferViews?.[a?.bufferView];
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const ArrayType = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array }[component];
    check(a && view && ArrayType && a.type === type && a.componentType === component &&
      !a.sparse && !a.normalized && view.buffer === 0 && !view.byteStride &&
      Number.isInteger(a.count) && a.count > 0, 'unsupported packed accessor ' + id);
    const offset = view.byteOffset ?? 0, bytes = a.count * size * ArrayType.BYTES_PER_ELEMENT;
    check(Number.isInteger(offset) && offset >= 0 && !(offset % ArrayType.BYTES_PER_ELEMENT) &&
      (a.byteOffset ?? 0) === 0 && Number.isInteger(view.byteLength) && bytes <= view.byteLength &&
      offset + view.byteLength <= doc.buffers[0].byteLength,
      'bad accessor bounds ' + id);
    return new ArrayType(data.buffer, data.byteOffset + offset, a.count * size);
  };
  const attr = parts[0].attributes;
  const xyz = get(attr.POSITION, 'VEC3', 5126), uv = get(attr.TEXCOORD_0, 'VEC2', 5126);
  const joints = get(attr.JOINTS_0, 'VEC4', 5123), weights = get(attr.WEIGHTS_0, 'VEC4', 5126);
  const ibm = get(skin.inverseBindMatrices, 'MAT4', 5126);
  const count = xyz.length / 3;
  check(uv.length === count * 2 && joints.length === count * 4 && weights.length === count * 4 &&
    ibm.length === skin.joints.length * 16, 'skin and geometry dimensions disagree');
  check([xyz, uv, weights, ibm].every(a => a.every(Number.isFinite)) &&
    joints.every(i => i < skin.joints.length) && weights.every(w => w >= 0 && w <= 1),
    'invalid coordinates or skin');
  const materials = parts.map(p => {
    check((p.mode ?? 4) === 4 && ['POSITION','TEXCOORD_0','JOINTS_0','WEIGHTS_0'].every(k =>
      p.attributes[k] === attr[k]), 'incompatible primitive attributes');
    const component = doc.accessors[p.indices]?.componentType;
    check(component === 5123 || component === 5125, 'expected unsigned indices');
    const indices = get(p.indices, 'SCALAR', component);
    check(indices.length % 3 === 0 && indices.every(i => i < count), 'bad triangle indices');
    const mat = doc.materials?.[p.material];
    const texture = mat?.pbrMetallicRoughness?.baseColorTexture?.index;
    const image = doc.images?.[doc.textures?.[texture]?.source];
    return { name: mat?.name ?? '', indices, illustrated: isIllustratedAtlas(image?.name) };
  });
  const bones = doc.extensions?.VRMC_vrm?.humanoid?.humanBones;
  const supports = {};
  for (const [role, names] of Object.entries({
    hips: ['Hips', 'root'], head: ['Head', 'head'], chest: ['Spine2', 'Chest', 'Spine1', 'spine02'],
  })) {
    let id = bones?.[role]?.node;
    for (const name of names) id ??= skin.joints.find(i => doc.nodes[i].name === name);
    const index = skin.joints.indexOf(id);
    check(index >= 0, 'missing ' + role + ' bone');
    const inverse = new Matrix4().fromArray(ibm, 16 * index);
    check(Math.abs(inverse.determinant() - 1) < .001, 'expected rigid bind transforms');
    const pos = new Vector3().setFromMatrixPosition(inverse.clone().invert());
    supports[role] = { name: doc.nodes[id].name, id, inverse, pos };
  }
  const span = supports.head.pos.y - supports.hips.pos.y;
  check(span > .05 && span < 5, 'unsupported stature');
  return { xyz, uv, joints, weights, ibm, skin, materials, supports, span };
}

function autoRegions(name, illustrated) {
  if (/^(Head · Hair|Camellia hair)$/i.test(name))
    return illustrated ? [{ role: 'accessory', ornament: true }, { role: 'hair' }] : [{ role: 'hair' }];
  if (/^(Head · )?(Hair|Fringe|Bangs|Ponytail|Braids|Locks)$/i.test(name)) return [{ role: 'hair' }];
  if (/^(Head · )?(Earrings?|Pendant|Jewellery|Jewelry)$/i.test(name)) return [{ role: 'accessory' }];
  if (/^(Hood|Hood lining)$/i.test(name)) return [{ role: 'hood' }];
  if (/^(Drawstrings?|Cords?)$/i.test(name)) return [{ role: 'cord' }];
  // A composite outfit also includes trousers. Never let the waist control
  // affect the knees, feet, sleeves or the inside of the waistband.
  if (/^(Outfit|Top|Jacket|Outer|Dress|Skirt|Hoodie|Shirt|Sweater)( inside)?$/i.test(name))
    return [{ role: 'hem', waist: true }];
  return [];
}

const waistBox = [-.335, -.105, -.43, .335, .185, .43];

function cloud(mesh, config) {
  const { materials, xyz, uv, supports, span } = mesh;
  const groups = new Map(), seen = new Set();
  for (const { name, indices, illustrated } of materials) {
    const regions = config.regions?.filter(r => r.material === name) ?? autoRegions(name, illustrated);
    if (!regions.length) continue;
    for (const i of indices) {
      if (seen.has(i)) continue;
      seen.add(i);
      const p = new Vector3().fromArray(xyz, i * 3);
      const u = uv[i * 2], v = uv[i * 2 + 1];
      for (const region of regions) {
        const { role, uv: rect } = region;
        const box = region.waist ? waistBox : region.bounds;
        if (region.ornament && !isOrnamentUV(u, v)) continue;
        if (rect && (u < rect[0] || v < rect[1] || u > rect[2] || v > rect[3])) continue;
        const { support, control } = roles[role];
        const local = p.clone().sub(supports[support].pos).divideScalar(span);
        if (box && (local.x < box[0] || local.y < box[1] || local.z < box[2] ||
          local.x > box[3] || local.y > box[4] || local.z > box[5])) continue;
        const strength = config[control] * (region.strength ?? 1);
        if (!strength) break;
        // Group adjacent panels, including their inside material, together.
        const key = config.regions ? config.regions.indexOf(region) : role;
        if (!groups.has(key)) groups.set(key, { role, points: [] });
        groups.get(key).points.push({ i, p, local, strength, waist: region.waist });
        break;
      }
    }
  }
  return groups.values();
}

function smooth(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

// Adjacent sectors share identical weights on the seam. This keeps a connected
// hood or hair shell continuous while allowing independent motion at the tips.
function strips(group, mesh) {
  const { role, points } = group;
  const { sectors } = roles[role];
  const loose = role === 'accessory' || role === 'cord';
  const buckets = Array.from({ length: sectors }, () => []);
  function add(k, point, factor) {
    if (factor > 0) buckets[k].push({ point, factor });
  }
  for (const point of points) {
    const { x, z } = point.local;
    if (loose) add(x < 0 ? 0 : 1, point, 1);
    else {
      const angle = (Math.atan2(x, z) / (2 * Math.PI) + 1) * sectors;
      const k = Math.floor(angle), t = smooth(angle - k);
      add(k % sectors, point, 1 - t);
      add((k + 1) % sectors, point, t);
    }
  }
  const result = [];
  for (const [index, vertices] of buckets.entries()) {
    if (!vertices.length) continue;
    const { pos } = mesh.supports[roles[role].support];
    const { span } = mesh;
    let top = -Infinity, bottom = Infinity;
    for (const { point: { local } } of vertices) {
      top = Math.max(top, local.y);
      bottom = Math.min(bottom, local.y);
    }
    if (top - bottom < .004) continue; // No vertical drop to simulate.
    const start = role === 'hair' ? Math.min(.129, top) : top;
    if (start - bottom < .004) continue;
    const center = new Vector3();
    let mass = 0;
    const attached = [];
    for (const { point, factor } of vertices) {
      const { local, strength, waist } = point;
      const depth = (start - local.y) / (start - bottom);
      if (depth <= 0) continue;
      let freedom = smooth((depth - .06) / .85);
      if (role === 'accessory') freedom = smooth((depth - .13) / .21);
      if (waist) {
        // Fade to the original leg weights well before the lower boundary.
        freedom *= smooth((local.y + .105) / .105) * smooth((.335 - Math.abs(local.x)) / .07);
        freedom *= smooth((Math.hypot(local.x, local.z) - .07) / .05);
      }
      if (freedom <= 0) continue;
      const w = factor * freedom * strength;
      const massHere = factor * freedom;
      center.addScaledVector(point.p, massHere);
      mass += massHere;
      attached.push([point.i, w]);
    }
    if (mass < .01) continue;
    center.divideScalar(mass);
    const root = center.clone(), end = center.clone();
    root.y = pos.y + span * start;
    end.y = pos.y + span * bottom;
    if (vertices[0].point.waist) end.y = Math.min(pos.y, root.y - .02 * span);
    result.push({ index, root, end, attached });
  }
  return result;
}

function buildSkeleton(doc, mesh, groups, cfg) {
  const { skin, supports, span } = mesh;
  const chains = [], colliders = [], matrices = [], bindings = new Map();
  const scale = span / .65;
  const collisions = new Map();
  function contacts(support) {
    if (collisions.has(support)) return collisions.get(support);
    const bone = supports[support], name = 'Contact_' + support;
    const radius = span * (support === 'head' ? .076 : .095);
    const point = bone.pos.clone();
    if (support === 'head') point.y += span * .041;
    const offset = point.applyMatrix4(bone.inverse).toArray();
    colliders.push({ name, bone: bone.name, offset, radius });
    collisions.set(support, [name]);
    return [name];
  }
  for (const { role, points } of groups) {
    const { support, preset } = roles[role], parent = supports[support];
    for (const { index, root, end, attached } of strips({ role, points }, mesh)) {
      const name = 'Motion_' + role + '_' + chains.length + '_' + index;
      const rootId = doc.nodes.length, joint = skin.joints.length;
      check(joint < 65535, 'skin has too many joints');
      // The swing joint inherits the parent's basis. Its inverse bind is the
      // parent inverse followed by the negative anchor displacement.
      const anchor = root.clone().applyMatrix4(parent.inverse);
      const delta = end.clone().applyMatrix4(parent.inverse).sub(anchor);
      const inverse = new Matrix4().makeTranslation(-anchor.x, -anchor.y, -anchor.z).multiply(parent.inverse);
      matrices.push(...inverse.elements);
      (doc.nodes[parent.id].children ??= []).push(rootId);
      doc.nodes.push({ name, translation: anchor.toArray(), children: [rootId + 1] },
        { name: name + '_end', translation: delta.toArray() });
      skin.joints.push(rootId);
      const base = presets[preset];
      chains.push({
        name, preset, joints: [name, name + '_end'], colliders: contacts(support),
        ...(support === 'hips' ? {} : { center: supports.hips.name }),
        stiffness: base.stiffness * (.25 + cfg.stiffness * 1.5) * scale,
        gravityPower: base.gravityPower * cfg.gravity * 2.5 * scale,
        dragForce: Math.min(.95, base.dragForce * (.3 + cfg.drag * 1.4)),
        hitRadius: base.hitRadius * scale,
      });
      for (const [v, w] of attached) {
        if (!bindings.has(v)) bindings.set(v, []);
        bindings.get(v).push([joint, w]);
      }
    }
  }
  return { chains, colliders, matrices, bindings };
}

function reweight(mesh, bindings) {
  const { joints, weights } = mesh;
  for (const [v, springs] of bindings) {
    const freedom = springs.reduce((s, [, w]) => s + w, 0);
    const base = [];
    for (let k = 4 * v; k < 4 * v + 4; k++) {
      if (weights[k] > 0) base.push([joints[k], weights[k]]);
      joints[k] = weights[k] = 0;
    }
    check(base.length > 0 && freedom <= 1 + 1e-6, 'invalid skin influence');
    // JOINTS_0 has room for four influences. Retain the strongest original
    // supports and normalize their share without amplifying the springs.
    const fixed = base.sort((a, b) => b[1] - a[1]).slice(0, 4 - springs.length);
    const sum = fixed.reduce((s, [, w]) => s + w, 0);
    const retained = Math.max(0, 1 - freedom);
    const all = [...springs, ...fixed.map(([j, w]) => [j, w / sum * retained])];
    let k = v * 4;
    for (const [j, w] of all) if (w > 0) {
      joints[k] = j;
      weights[k++] = w;
    }
  }
}

/** Add native spring bones to a rigged Ara GLB or VRM 1.0 in its rest pose.
 * No matching regions, or all strengths set to zero, leaves the bytes alone.
 */
export function bindAvatarMotion(input, settings = {}) {
  const config = options(settings);
  if (!config.hair && !config.accessories && !config.cloth) return input;
  const { doc, data: original } = readGLB(input);
  check(!doc.extensions?.VRMC_springBone, 'avatar already has spring bones');
  const data = new Uint8Array(original); // Buffer.slice() would alias the caller's bytes.
  const mesh = geometry(doc, data);
  const { chains, colliders, matrices, bindings } = buildSkeleton(doc, mesh, cloud(mesh, config), config);
  if (!chains.length) return input;
  const key = 'VRMC_springBone';
  (doc.extensions ??= {})[key] = compileProfile(doc, { chains, colliders });
  doc.extensionsUsed = [...new Set([...(doc.extensionsUsed ?? []), key])];
  reweight(mesh, bindings);

  // Keep all other accessors (including the sparse expression morphs) intact.
  const total = new Float32Array(mesh.ibm.length + matrices.length);
  total.set(mesh.ibm);
  total.set(matrices, mesh.ibm.length);
  const a = doc.accessors[mesh.skin.inverseBindMatrices];
  a.count = mesh.skin.joints.length;
  Object.assign(doc.bufferViews[a.bufferView], { byteOffset: data.byteLength, byteLength: total.byteLength });
  doc.buffers[0].byteLength = data.byteLength + total.byteLength;
  return writeGLB(doc, data, [new Uint8Array(total.buffer)]);
}
