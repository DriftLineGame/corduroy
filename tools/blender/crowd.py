"""Light versions of the finished skier and snowboarder, for guests.
blender -b --factory-startup --python crowd.py    reads .cache/skier.glb and boarder.glb, writes .cache/crowd_ski.glb and crowd_board.glb
Each holds two skinned meshes, 'near' and 'far'. The palette slot of every face is copied from the full model, so colours stay crisp.
"""
import bpy, os, sys
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import CACHE
for src, out in (('skier', 'crowd_ski'), ('boarder', 'crowd_board')):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(CACHE, src + '.glb'))
    rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    full = next(o for o in bpy.data.objects if o.type == 'MESH' and o.parent == rig)
    uv = full.data.uv_layers[1].data
    slot = [int(uv[p.loop_start].uv[0] * 16) for p in full.data.polygons]
    tree = BVHTree.FromPolygons([v.co for v in full.data.vertices], [tuple(p.vertices) for p in full.data.polygons])
    made = []
    for name, want in (('near', 6200), ('far', 1000)):
        o = full.copy(); o.data = full.data.copy(); o.name = o.data.name = name
        bpy.context.scene.collection.objects.link(o)
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.0004); bpy.ops.object.mode_set(mode='OBJECT')
        n = sum(len(p.vertices) - 2 for p in o.data.polygons)
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = want / n; m.use_collapse_triangulate = True
        while o.modifiers[0].name != 'd': bpy.ops.object.modifier_move_up(modifier='d')
        bpy.ops.object.modifier_apply(modifier='d')
        while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
        a = o.data.uv_layers.new(name='UVMap'); b = o.data.uv_layers.new(name='slot')
        for p in o.data.polygons:
            p.use_smooth = True
            _, _, i, _ = tree.find_nearest(p.center)
            for l in p.loop_indices: b.data[l].uv = ((slot[i] + .5) / 16, .5); a.data[l].uv = (0, 0)
        o.data.materials.clear(); o.data.materials.append(bpy.data.materials.new('crowd'))
        print(src, name, len(o.data.polygons), len(o.data.vertices), flush=True)
        made.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in made + [rig]: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(CACHE, out + '.glb'), export_format='GLB', use_selection=True, export_animations=False, export_skins=True, export_yup=True)
