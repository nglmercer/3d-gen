"""Render the same exported Ara GLB from four cameras, with no manual model edits."""
import bpy,sys,math,os
from pathlib import Path
from mathutils import Vector
args=sys.argv[sys.argv.index('--')+1:]
path=Path(args[0]).resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.render.engine='CYCLES';s.cycles.samples=int(os.environ.get('SAMPLES','3'))
s.cycles.use_denoising=s.cycles.samples>=16
s.cycles.max_bounces=2;s.cycles.diffuse_bounces=1;s.cycles.transparent_max_bounces=14
s.render.resolution_percentage=100
s.render.image_settings.file_format='PNG'
s.render.image_settings.color_mode='RGB'
s.render.film_transparent=False
s.render.fps=30
s.view_settings.view_transform='Standard'
s.world=bpy.data.worlds.new("Pearl");s.world.use_nodes=True
node=s.world.node_tree.nodes.get("Background")
node.inputs[0].default_value=(.73,.75,.81,1)
node.inputs[1].default_value=.64
lightpath=s.world.node_tree.nodes.new('ShaderNodeLightPath')
new=s.world.node_tree.nodes.new("ShaderNodeMixShader")
back=s.world.node_tree.nodes.new('ShaderNodeBackground')
back.inputs[0].default_value=(.872,.895,.937,1)
for dst,src in [(new.inputs[0],lightpath.outputs[0]),(new.inputs[1],node.outputs[0]),(new.inputs[2],back.outputs[0]),(s.world.node_tree.nodes.get('World Output').inputs[0],new.outputs[0])]:
    s.world.node_tree.links.new(src,dst)
bpy.ops.import_scene.gltf(filepath=str(path))
target=bpy.data.collections.new('Subject')
s.collection.children.link(target)
for o in list(s.objects):
    print("NODE",o.name, o.type, [c.name for c in o.users_collection], o.hide_render, len(o.data.materials) if o.type=='MESH' else '', flush=True)
    # The glTF importer also creates a hidden mesh as bone display shape.
    if any(c.name=='glTF_not_exported' for c in o.users_collection):continue
    for col in list(o.users_collection):col.objects.unlink(o)
    target.objects.link(o)
base=next((o for o in target.objects if o.type=='ARMATURE'),None)
s.frame_set(int(os.environ.get('FRAME','0')))
if base and 'FRAME' not in os.environ and 'CLIPS' not in os.environ:
    base.data.pose_position='REST'
if base:
    print('Joints',[(b.name,tuple(round(k,3) for k in base.matrix_world@b.head_local)) for b in base.data.bones if b.name in ['Head','Neck','head','neck01','LeftEye','LeftArm','LeftHand','LeftUpLeg','LeftLeg','LeftFoot','Hips']])
s.view_layers[0].update()
points=[o.matrix_world@Vector(p) for o in target.objects if o.type=='MESH' for p in o.bound_box]
height=max(p.z for p in points)
print('HEIGHT',height,'m')
named=[]
poses={}
if 'CLIPS' in os.environ:
    assert base
    obj=next(o for o in target.objects if o.type=='MESH')
    keys=obj.data.shape_keys
    for ob in [base,keys]:
        if not ob or not ob.animation_data:continue
        print(ob.name,[(t.name,[(x.action.name,x.action_slot.identifier if x.action_slot else None) for x in t.strips]) for t in ob.animation_data.nla_tracks][:7],flush=True)
    print('Animations',[(t.name,[x.identifier for x in t.slots],tuple(t.frame_range))for t in bpy.data.actions][:7])
    for label in os.environ['CLIPS'].split(','):
        if label in poses:
            named.append(poses[label])
            continue
        clip,frame=label.split('@')
        action=bpy.data.actions[clip]
        for ob in [base,keys]:
            if not ob or not ob.animation_data:continue
            anim=ob.animation_data
            anim.use_nla=False
            anim.action=action
            if action.slots:
                sl=next((v for v in action.slots if v.target_id_type==ob.id_type and ('rmature' in v.identifier or ob==keys)),None)
                if not sl:sl=next((v for v in action.slots if v.target_id_type==ob.id_type),None)
                if sl:anim.action_slot=sl
                else:anim.action=None
        s.frame_set(int(frame))
        bpy.context.view_layer.update()
        depsgraph=bpy.context.evaluated_depsgraph_get()
        snap=bpy.data.meshes.new_from_object(obj.evaluated_get(depsgraph))
        actor=bpy.data.objects.new(label,snap)
        actor.matrix_world=obj.matrix_world.copy()
        print('FRAME',label, [(b, tuple(round(k,3) for k in base.matrix_world@base.pose.bones[b].head)) for b in ['LeftHand','LeftFoot']])
        # Retain only the evaluated mesh for that frame, with the original armature transformation.
        col=bpy.data.collections.new(label)
        col.objects.link(actor)
        named.append(col)
        poses[label]=col
s.collection.children.unlink(target)
isface=args[1]=='face'
span=float(args[2]) if len(args)>2 else (.39 if isface else 1.85)
z=float(args[3]) if len(args)>3 else (1.54 if isface else .845)
h=int(args[4]) if len(args)>4 else (600 if isface else 920)
angles=list(map(float,args[5:])) if len(args)>5 else [0,43,90,180]
scale=span*float(os.environ.get('PANEL_WIDTH',1 if isface else .64))
width=scale*len(angles)
s.render.resolution_x=round(h*width/span)
s.render.resolution_y=h
for i,ang in enumerate(angles):
    t=math.radians(ang)
    inst=bpy.data.objects.new('View '+str(ang),None)
    s.collection.objects.link(inst);inst.instance_type='COLLECTION';inst.instance_collection=named[i] if named else target
    inst.location=((i-(len(angles)-1)/2)*scale,0,0)
    inst.rotation_euler.z=-t
def sun(to,power):
    l=bpy.data.lights.new(name='Studio',type='SUN')
    l.energy=power;l.angle=math.radians(26)
    o=bpy.data.objects.new(l.name,l)
    s.collection.objects.link(o)
    o.rotation_euler=Vector(to).to_track_quat('-Z','Y').to_euler()
sun((.4,1,-.7),2.1);sun((-.6,-.3,-.65),1.15)
cd=bpy.data.cameras.new('Ortho')
cam=bpy.data.objects.new(cd.name,cd)
s.collection.objects.link(cam)
cam.location=(0,-4,z);cam.rotation_euler=(math.pi/2,0,0)
cd.type='ORTHO';cd.ortho_scale=max(span,width)
s.camera=cam
dest=Path(os.environ.get('OUTPUT_DIR', path.parent)).resolve()
dest.mkdir(exist_ok=True,parents=True)
s.render.filepath=str(dest / (os.environ.get('RENDER_NAME',path.stem+'-'+args[1])+'.png'))
bpy.ops.render.render(write_still=True)
