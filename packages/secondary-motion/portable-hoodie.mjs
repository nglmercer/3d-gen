// VRMC_springBone 1.0 approximation for a specific mirrored, rigged hoodie.
// All dimensions below are derived from the measured bind pose in millimetres.
// This only gives the native springs solid support. It is not a mesh solver.
export function fitHoodie(doc) {
  const ext = doc.extensions?.VRMC_springBone;
  const chest = doc.extensions?.VRMC_vrm?.humanoid?.humanBones?.upperChest?.node;
  if (ext?.specVersion !== '1.0' || !Number.isInteger(chest) || !Array.isArray(doc.nodes) ||
      !Array.isArray(ext.springs) || !Array.isArray(ext.colliders) || !Array.isArray(ext.colliderGroups)) return null;
  const root = doc.nodes[chest];
  if (root?.name !== 'upperChest' || !Array.isArray(root.children) ||
      ext.colliderGroups.some(g => g.name === 'Ara hoodie · back')) return null;
  const byName = name => doc.nodes.find(n => n.name === name);
  if (!['Pullover_Ink','Hood_L','Hood_R','Drawcord_L_Ink','Drawcord_R_Ink'].every(name =>
    Number.isInteger(byName(name)?.mesh))) return null;
  // Guard the bind geometry, joint orientation and order. A coincidental
  // match on the name of a material or a bone is insufficient.
  function chain(prefix, offsets) {
    const matches = ext.springs.filter(s => doc.nodes[s.joints?.[0]?.node]?.name === prefix + '_0');
    if (matches.length !== 1) return;
    const s = matches[0];
    if (!Array.isArray(s.colliderGroups) || s.joints.length !== offsets.length) return;
    let parent = root;
    for (const [i, pos] of offsets.entries()) {
      const id = s.joints[i].node, n = doc.nodes[id];
      if (!parent.children?.includes(id) || n?.name !== prefix + '_' + i ||
          n.matrix || n.rotation || n.scale || !Array.isArray(n.translation) ||
          !pos.every((v,j) => Math.abs(n.translation[j] * 1000 - v) < 0.1)) return;
      parent = n;
    }
    return s;
  }
  const hoods = [chain('Hood_C', [[0,124.1,-76.65],[0,-76.65,-32.85],[0,-73,7.3]])], cords = [];
  for (const [side, sign] of [['L',1],['R',-1]]) {
    hoods.push(chain('Hood_' + side, [
      [73*sign,127.75,-43.8],[32.85*sign,-47.45,-25.55],[-18.25*sign,-62.05,-3.65],
    ]));
    cords.push(chain('Cord_' + side, [
      [43.44*sign,71.91,100.74],[.47*sign,-48.55,2.01],
      [side === 'L' ? -.33 : -1.72,-56.21,1.83],
      [side === 'L' ? -.15 : -.58,side === 'L' ? -53.03 : -55.01,2.01],[0,-34.49,1.28],
    ]));
  }
  if (![...hoods, ...cords].every(Boolean)) return null;
  const initial = ext.colliders.length;
  function support(name, springs, spans) {
    const colliders = spans.map(([x,y,z,r]) => ext.colliders.push({
      node: chest, shape: { capsule: {
        offset: [-x/1000, y/1000, z/1000], tail: [x/1000, y/1000, z/1000], radius: r/1000,
      } },
    }) - 1);
    const group = ext.colliderGroups.push({ name: 'Ara hoodie · ' + name, colliders }) - 1;
    for (const spring of springs) spring.colliderGroups.push(group);
  }
  support('back', hoods, [[95,16,-9,81],[56,-25,-10,85]]);
  support('front', cords, [
    [89,25.55,10.99,87.6],[89,-32.85,13.3625,87.6],
    [89,-83.95,15.808,87.6],[89,-120.45,17.414,87.6],
  ]);
  // Keep the existing loose tails behind the hood as the rear panel lifts.
  const hair = ext.springs.filter(s => /^Tail_[0-2]_0$/.test(doc.nodes[s.joints?.[0]?.node]?.name) &&
    s.joints.length === 5 && Array.isArray(s.colliderGroups));
  if (hair.length === 3) support('rim', hair, [[90,0,-85,55]]);
  return { chains: 5 + (hair.length === 3 ? 3 : 0), capsules: ext.colliders.length - initial };
}
