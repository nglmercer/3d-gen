"""One additional control in the scene prepared by src/camaras.py."""
import json
import os
from pathlib import Path

import bpy

scene = bpy.context.scene
folder = Path(os.environ['OUTPUT_DIR'])
dress = next(m for m in bpy.data.materials if m.name == 'Dress')
nodes = dress.node_tree.nodes
types = sorted(n.type for n in nodes)
assert 'EMISSION' in types and 'TEX_IMAGE' in types, types
assert 'BSDF_PRINCIPLED' not in types, types
assert scene.view_settings.view_transform == 'Standard'
# Disable both suns and world illumination. Retain the camera-only background.
lamps = [o.data for o in scene.objects if o.type == 'LIGHT']
assert len(lamps) == 2 and all(l.energy > 0 for l in lamps)
for light in lamps:
    light.energy = 0
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
scene.render.filepath = str(folder / 'blender-off.png')
bpy.ops.render.render(write_still=True)
(folder / 'blender.json').write_text(json.dumps({
    'version': bpy.app.version_string,
    'view': scene.view_settings.view_transform,
    'nodes': types,
    'samples': scene.cycles.samples,
}))
