// The viewer and headless checks use the same motion history and A/B switch.
// Render-only changes must be undone before the next native spring step.
import { createClothMotion } from './cloth-skin.mjs';
import { skirtPatches } from './live-skirt.mjs';
import { hoodiePatches } from './live-hoodie.mjs';

export function createLiveContact(scene) {
  const skirt = skirtPatches(scene);
  const patches = [...skirt, ...hoodiePatches(scene)];
  if (!patches.length) return null;
  const solver = createClothMotion({ patches }, { compact: true, extraProjections: 48 });
  const zones = patches.map(patch => skirt.includes(patch) ? 'skirt' : patch.name);
  const fitted = patches.some(patch => patch.prepare);
  let frame, original;
  let enabled = true, strength = 0;
  function restore() {
    solver.restore();
    for (const p of patches) p.restore?.();
  }
  function reset() {
    restore();
    solver.reset();
    frame = original = undefined;
  }
  function prepare() {
    for (const p of patches) p.prepare?.();
  }
  function input(patch) {
    const base = patch.sample(), target = base.slice();
    if (strength) patch.stress?.(target, strength);
    return { base, target, positions: target };
  }
  function displayRaw() {
    restore();
    if (!strength) return;
    // A forced fold on a fitted rig has to use the original inverse skin
    // transforms, which can differ from those used by the corrected pose.
    const raw = original ? solver.offsets(original) : frame.outputs;
    solver.display(raw, false);
  }
  function sample() {
    const start = performance.now();
    restore();
    original = fitted ? patches.map(input) : undefined;
    prepare();
    frame = solver.update({ strength });
    const stats = frame.states.map((s, i) => {
      const target = original?.[i].target;
      let correction = s.correction;
      if (target) {
        correction = 0;
        const p = s.positions;
        for (let j = 0; j < p.length; j += 3)
          correction = Math.max(correction, Math.hypot(p[j]-target[j], p[j+1]-target[j+1], p[j+2]-target[j+2]));
      }
      return {
        zone: zones[i], before: (target ? solver.measure(i, target) : s.before).count,
        after: s.after.count, swept: s.swept, correctionMm: correction * 1000,
        selfMm: s.selfCorrection * 1000, depthMm: s.after.maxDepth * 1000,
      };
    });
    if (!enabled) displayRaw();
    return { ms: performance.now() - start, stats };
  }
  return {
    zones, sample, reset, restore,
    show(active) {
      enabled = active;
      if (!frame) return;
      if (!enabled) return displayRaw();
      restore();
      prepare();
      solver.display(frame.outputs, true);
    },
    // The pose stays put during a pinch. Retain the last solved surface so
    // the sweep knows which side of the supporting cloth each panel is on.
    // A change of pose sequence, in contrast, calls reset().
    pressure(amount) {
      if (amount !== strength) {
        if (!Number.isFinite(amount) || amount < 0 || amount > 1) throw Error('Invalid cloth pressure');
        restore();
        frame = original = undefined;
        strength = amount;
      }
    },
  };
}
