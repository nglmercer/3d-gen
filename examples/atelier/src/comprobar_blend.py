"""Comprobar el archivo guardado en un proceso nuevo de Blender."""
import bpy
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comprobar_malla import triangulos_glb

s=bpy.context.scene
assert s.camera and s.camera.data.type=='ORTHO'
assert len(bpy.data.actions)==5 and all(a in bpy.data.actions for a in ('Walk','Wave','Idle','Run','Reference'))
rig=next(o for o in s.objects if o.type=='ARMATURE')
mesh=next(o for o in s.objects if o.type=='MESH' and o.data.shape_keys)
keys=mesh.data.shape_keys
assert all(a in keys.key_blocks for a in ('eyeBlinkLeft','eyeBlinkRight','viseme_aa','mouthSmile'))
assert len(keys.key_blocks)==35 and len(rig.data.bones)==89
assert len(mesh.data.polygons)==triangulos_glb()
embedded=[im for im in bpy.data.images if im.type=='IMAGE' and im.source=='FILE']
assert all(im.packed_file for im in embedded) and len(embedded)>2
assert mesh.find_armature()==rig
assert rig.animation_data.action.name=='Idle'
assert keys.animation_data.action.name=='Idle'
s.frame_set(0)
a=rig.pose.bones['Head'].head.copy()
s.frame_set(28)
assert (a-rig.pose.bones['Head'].head).length>1e-5
print('OK. Aster.blend', len(embedded),'texturas incluidas, 5 acciones, 34 formas, 89 huesos,',len(mesh.data.polygons),'triángulos. Movimiento en Idle comprobado.')
