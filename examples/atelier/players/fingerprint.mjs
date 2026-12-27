/** Compare portable v1 controls without changing the bytes read by the players.
 * Different libm builds leave different residues in nominally zero rotations.
 * Only those components are canonicalised, on a private copy of the buffer.
 */
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

export function rotationFingerprint(bytes) {
  const copy = Buffer.from(bytes)
  const length = copy.readUInt32LE(12)
  const doc = JSON.parse(copy.subarray(20, 20 + length))
  for (const animation of doc.animations) {
    for (const channel of animation.channels) {
      if (channel.target.path !== 'rotation') continue
      const accessor = doc.accessors[animation.samplers[channel.sampler].output]
      const view = doc.bufferViews[accessor.bufferView]
      assert.equal(accessor.type, 'VEC4')
      assert.equal(accessor.componentType, 5126)
      assert(!accessor.sparse && !view.byteStride && view.byteLength === 16 * accessor.count)
      const start = 28 + length + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
      for (let cursor = start; cursor < start + view.byteLength; cursor += 4) {
        if (Math.abs(copy.readFloatLE(cursor)) < 1e-12) copy.writeFloatLE(0, cursor)
      }
    }
  }
  return createHash('sha256').update(copy).digest('hex')
}

// Derived from the four-clip dressA in players/report.json.
export const v1Fingerprint = 'd8e1b66220e30a21207ff9103155ef6e9fa59f6561dffdfaf48159f0f6fc074f'
