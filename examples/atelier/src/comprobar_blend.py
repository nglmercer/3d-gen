"""Comprobar el archivo guardado en un proceso nuevo de Blender."""
import bpy
import sys
import json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from comprobar_malla import triangulos_glb

s=bpy.context.scene
assert s.camera and s.camera.data.type=='ORTHO'
dynamic='--fisica' in sys.argv
info=json.loads(Path(bpy.data.filepath).with_suffix('.json').read_text()) if dynamic else {}
assert len(bpy.data.actions)==(6 if dynamic else 5) and all(a in bpy.data.actions for a in ('Walk','Wave','Idle','Run','Reference'))
rig=next(o for o in s.objects if o.type=='ARMATURE')
mesh=next(o for o in s.objects if o.type=='MESH' and o.data.shape_keys)
keys=mesh.data.shape_keys
assert all(a in keys.key_blocks for a in ('eyeBlinkLeft','eyeBlinkRight','viseme_aa','mouthSmile'))
assert len(keys.key_blocks)==35 and len(rig.data.bones)==info.get('joints',89)
assert len(mesh.data.polygons)==triangulos_glb()
embedded=[im for im in bpy.data.images if im.type=='IMAGE' and im.source=='FILE']
assert all(im.packed_file for im in embedded) and len(embedded)>2
assert mesh.find_armature()==rig
expected='Breeze' if dynamic else 'Idle'
assert rig.animation_data.action.name==expected
assert keys.animation_data.action.name==expected
if dynamic:
    for name in info['groups']:
        values=[]
        for frame in (0,12,18,22,27,30,36,44,55,63,75,80,90,119,143):
            s.frame_set(frame)
            values.append(rig.pose.bones[name].matrix_basis.to_quaternion().copy())
        assert max(v.rotation_difference(values[0]).angle for v in values)>.0001, name
s.frame_set(0)
a=rig.pose.bones['Head'].head.copy()
s.frame_set(28)
assert (a-rig.pose.bones['Head'].head).length>1e-5
print('OK', Path(bpy.data.filepath).name, len(embedded),'texturas',len(bpy.data.actions),'acciones',len(keys.key_blocks)-1,'formas',len(rig.data.bones),'huesos',len(mesh.data.polygons),'triángulos',expected)
