import { Quaternion, Vector3 } from 'three';

const vector = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
const unscaled = node => node && !node.matrix && (!node.scale ||
  (vector(node.scale, 3) && node.scale.every(x => x === 1)));
const rotation = node => new Quaternion().fromArray(node.rotation);

// Directional thigh supports for the Camelia 16-rib skirt. A single round
// thigh can push two neighbouring tails in opposite directions. These
// overlapping capsules give each pleat a consistent side of the leg.
// They approximate the contact envelope, not mesh self-intersection.
export function fitSkirt(doc) {
  const ext = doc.extensions?.VRMC_springBone;
  const bones = doc.extensions?.VRMC_vrm?.humanoid?.humanBones;
  const nodes = doc.nodes, hips = nodes?.[bones?.hips?.node];
  if (ext?.specVersion !== '1.0' || !Array.isArray(ext.springs) ||
      !Array.isArray(ext.colliderGroups) || !Array.isArray(ext.colliders) ||
      !unscaled(hips) || !vector(hips.rotation, 4) || !Array.isArray(hips.children)) return null;

  // Restrict the fit to the authored bind frame and unmodified supports.
  // Use humanoid indices and local transforms, never fixed node numbers.
  const root = rotation(hips);
  if (root.angleTo(new Quaternion(-.292193444, 0, 0, .956359238)) > .001) return null;
  const legs = [];
  for (const side of ['left', 'right']) {
    const id = bones[side + 'UpperLeg']?.node, leg = nodes[id];
    if (!hips.children.includes(id) || !unscaled(leg) || !vector(leg.rotation, 4) ||
        !vector(leg.translation, 3)) return null;
    const group = ext.colliderGroups.findIndex(g => g.name === side + ' thigh');
    const ids = ext.colliderGroups[group]?.colliders;
    if (ids?.length !== 1) return null;
    const collider = ext.colliders[ids[0]], c = collider?.shape?.capsule;
    if (collider?.node !== id || c?.radius !== .073 ||
        c.offset?.join(',') !== '0,0.02,0' || c.tail?.join(',') !== '0,0.35,0') return null;
    const origin = new Vector3().fromArray(leg.translation).applyQuaternion(root);
    if (origin.distanceTo(new Vector3(side === 'left' ? .062 : -.062, -.010, -.004)) > .003) return null;
    legs.push({ node: id, origin, inverse: rotation(leg).premultiply(root).invert(), group });
  }

  const supports = [];
  for (let i = 0; i < 16; i++) {
    const name = 'Hem' + String(i + 1).padStart(2, '0');
    const chain = ext.springs.find(s => s.name === 'Skirt_' + name);
    if (chain?.joints?.length !== 2 || chain.colliderGroups?.length !== 2 ||
        !legs.every(l => chain.colliderGroups.includes(l.group))) return null;
    const [a, b] = chain.joints, base = nodes[a.node], end = nodes[b.node];
    if (base?.name !== name || end?.name !== name + '_tip' || !hips.children.includes(a.node) ||
        !base.children?.includes(b.node) || !unscaled(base) || !unscaled(end) ||
        !vector(base.rotation, 4) || !vector(base.translation, 3) || !vector(end.translation, 3) ||
        !(a.hitRadius > 0 && a.hitRadius < .1)) return null;
    const tip = new Vector3().fromArray(end.translation).applyQuaternion(rotation(base))
      .add(new Vector3().fromArray(base.translation)).applyQuaternion(root);
    const angle = i * Math.PI / 8, x = Math.sin(angle), z = Math.cos(angle);
    if (tip.distanceTo(new Vector3(.15 * x, -.165, .14 * z)) > .021) return null;
    // Lateral ribs keep their original contacts. On the front and back
    // the support recedes towards the side seam to allow the hem to flare.
    if (i === 4 || i === 12) continue;
    const radius = .19;
    const relief = .16 * (1 - Math.min(1, (Math.abs(z) + .1) ** .2));
    const normal = new Vector3(.125 * x, 0, Math.sign(z)).normalize();
    // Allow 8 mm for the inside of a pleat, including short strides.
    const centre = tip.addScaledVector(normal, .008 - radius - a.hitRadius - relief);
    const pair = legs.map(({ node, origin, inverse }) => {
      const local = y => centre.clone().setY(y).sub(origin).applyQuaternion(inverse).toArray();
      return { node, shape: { capsule: { offset: local(.03), tail: local(-.38), radius } } };
    });
    supports.push({ chain, pair });
  }

  // Commit only after validating the complete pattern. Preserve all joint
  // settings and leave existing collider indices valid for other chains.
  for (const { chain, pair } of supports) {
    const colliders = pair.map(c => ext.colliders.push(c) - 1);
    const group = { name: chain.name + ' supports', colliders };
    chain.colliderGroups = [ext.colliderGroups.push(group) - 1];
  }
  return { chains: supports.length, capsules: 2 * supports.length };
}
