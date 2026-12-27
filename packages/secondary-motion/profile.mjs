// All distances are in metres. The runtime and VRM writer consume the same
// resolved data. Nothing in this file depends on a renderer, joint naming
// convention, vertex order, material, or character.
const preset = (stiffness, dragForce, gravityPower, hitRadius) =>
  Object.freeze({ stiffness, dragForce, gravityPower, hitRadius });
export const presets = Object.freeze({
  hair:    preset(1.12, 0.34, 0.075, 0.006),
  fringe:  preset(2.1,  0.47, 0.015, 0.0028),
  hood:    preset(2.35, 0.58, 0.06,  0.005),
  cord:    preset(0.58, 0.28, 0.19,  0.004),
  cloth:   preset(1.45, 0.45, 0.12,  0.006),
  pendant: preset(0.47, 0.25, 0.32,  0.0025),
});

function check(value, message) {
  if (!value) throw new Error('Secondary motion: ' + message);
}
function fields(obj, allowed, path) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj), path + ' must be an object');
  for (const k of Object.keys(obj)) check(allowed.includes(k), path + ': unknown field ' + k);
}
function label(name, path) {
  check(typeof name === 'string' && name.trim(), path + ' needs a name');
  return name;
}
function number(value, path, max = Infinity) {
  check(Number.isFinite(value) && value >= 0 && value <= max, path + ' is out of range');
  return value;
}
function vector(v, path, scale = 1) {
  check(Array.isArray(v) && v.length === 3 && v.every(x => Number.isFinite(x * scale) && Number.isFinite(x)),
    path + ' must contain three finite numbers');
  return v.map(x => x * scale);
}

const controls = ['stiffness', 'hitRadius', 'dragForce', 'gravityPower', 'gravityDir'];
function parameters(data, path, scale) {
  const dir = vector(data.gravityDir ?? [0, -1, 0], path + '.gravityDir');
  const len = Math.hypot(...dir);
  check(len > 1e-8 && Number.isFinite(len), path + ': invalid gravity direction');
  const out = { gravityDir: dir.map(v => v / len), dragForce: number(data.dragForce, path + '.dragForce', 1) };
  for (const key of ['hitRadius', 'stiffness', 'gravityPower']) {
    out[key] = number(number(data[key], path + '.' + key) * scale, path + '.' + key);
  }
  return out;
}

export function compileProfile(doc, profile) {
  fields(profile, ['scale', 'chains', 'colliders'], 'profile');
  const { chains, colliders = [], scale = 1 } = profile;
  check(Number.isFinite(scale) && scale > 0, 'scale must be positive');
  check(Array.isArray(chains) && chains.length, 'expected at least one chain');
  check(Array.isArray(colliders), 'colliders must be an array');
  const nodes = doc.nodes;
  check(Array.isArray(nodes) && nodes.length, 'no nodes');
  const indices = new Map(), parent = new Map();
  for (const [i, n] of nodes.entries()) {
    if (n.name) indices.set(n.name, indices.has(n.name) ? -1 : i);
    for (const child of n.children ?? []) {
      check(Number.isInteger(child) && nodes[child] && !parent.has(child), 'invalid or shared child ' + child);
      parent.set(child, i);
    }
  }
  function find(name) {
    const id = indices.get(label(name, 'joint'));
    check(id !== undefined, 'missing node ' + name);
    check(id >= 0, 'ambiguous node ' + name);
    return id;
  }
  const fixed = new Set(Object.values(doc.extensions?.VRMC_vrm?.humanoid?.humanBones ?? {}).map(x => x.node));
  const used = new Set(), names = new Set(), groups = new Map();
  const result = { specVersion: '1.0', springs: [] };
  if (colliders.length) {
    result.colliders = colliders.map((c, i) => {
      fields(c, ['name', 'bone', 'offset', 'radius', 'tail'], 'collider ' + i);
      const name = label(c.name, 'collider ' + i);
      check(!groups.has(name), 'duplicate collider ' + name);
      groups.set(name, i);
      const offset = vector(c.offset ?? [0, 0, 0], name, scale);
      const radius = number(number(c.radius, name) * scale, name);
      check(radius > 0, 'empty collider ' + name);
      const node = find(c.bone);
      if (c.tail === undefined) return { node, shape: { sphere: { offset, radius } } };
      const tail = vector(c.tail, name, scale);
      check(tail.some((x, k) => x !== offset[k]), 'zero length capsule ' + name);
      return { node, shape: { capsule: { offset, tail, radius } } };
    });
    result.colliderGroups = colliders.map(({ name }, i) => ({ name, colliders: [i] }));
  }
  const skinned = new Set(doc.skins?.flatMap(s => s.joints));
  for (const chain of chains) {
    fields(chain, ['name', 'preset', 'joints', 'center', 'colliders', ...controls], 'chain');
    const name = label(chain.name, 'chain');
    check(!names.has(name), 'duplicate chain ' + name);
    names.add(name);
    const { joints, colliders: contacts = [], preset = 'cloth' } = chain;
    check(Object.hasOwn(presets, preset), 'unknown preset ' + preset);
    check(Array.isArray(joints) && joints.length >= 2, name + ' needs a root and an end');
    check(Array.isArray(contacts) && new Set(contacts).size === contacts.length, name + ': invalid colliders');
    const spring = { name, joints: [] };
    if (chain.center !== undefined) spring.center = find(chain.center);
    if (contacts.length) spring.colliderGroups = contacts.map(c => {
      check(groups.has(c), name + ': unknown collider ' + c);
      return groups.get(c);
    });
    for (const [i, joint] of joints.entries()) {
      const item = typeof joint === 'string' ? { bone: joint } : joint;
      fields(item, ['bone', ...controls], name + '[' + i + ']');
      const node = find(item.bone), n = nodes[node];
      check(!fixed.has(node), 'humanoid joint cannot be simulated: ' + item.bone);
      check(!used.has(node), 'shared spring joint ' + item.bone);
      check(!n.matrix, item.bone + ' must use translation, rotation and scale');
      if (i < joints.length - 1) {
        check(!skinned.size || skinned.has(node), 'missing skin joint ' + item.bone);
        check(n.children?.length === 1, name + ': expected one child of ' + item.bone);
      }
      used.add(node);
      if (i) {
        check(parent.get(node) === spring.joints.at(-1).node, name + ': not a direct child: ' + item.bone);
        check(Math.hypot(...vector(n.translation ?? [0, 0, 0], item.bone)) > 1e-7, 'zero length at ' + item.bone);
      }
      const settings = parameters({ ...presets[preset], ...chain, ...item }, item.bone, scale);
      spring.joints.push({ node, ...settings });
    }
    result.springs.push(spring);
  }
  for (const id of used) {
    // Corrupt skeletons must fail before a loader walks a cyclic tree.
    const visited = new Set();
    for (let k = id; k != null; k = parent.get(k)) {
      check(!visited.has(k), 'cycle in the node hierarchy');
      visited.add(k);
    }
  }
  // Exclude feedback through a collider or a center carried by a solved node.
  for (const id of [...(result.colliders ?? []).map(c => c.node), ...result.springs.map(s => s.center)]) {
    const visited = new Set();
    for (let k = id; k != null; k = parent.get(k)) {
      check(!visited.has(k), 'cycle in the node hierarchy');
      check(!used.has(k), 'moving center or collider depends on spring ' + nodes[k].name);
      visited.add(k);
    }
  }
  return result;
}

// Bind a free strip to the two neighbouring control joints. The final point
// defines direction only. A pin mask smoothly retains the support at the root.
export function stripWeights(joints, stations, distance, support, free = 1) {
  check(joints.length >= 2 && joints.length === stations.length && Number.isFinite(distance),
    'expected a finite coordinate and one station per joint');
  number(free, 'free', 1);
  let i = 0;
  for (let j = 0; j < stations.length; j++) {
    check(Number.isFinite(stations[j]) && (!j || stations[j] > stations[j - 1]), 'stations must increase');
    if (distance >= stations[j]) i = j;
  }
  i = Math.min(i, joints.length - 2);
  const t = i === joints.length - 2 ? 0 : Math.max(0, (distance - stations[i]) / (stations[i + 1] - stations[i]));
  return [[support, 1 - free], [joints[i], free * (1 - t)], [joints[i + 1], free * t]].filter(([, w]) => w > 0);
}
