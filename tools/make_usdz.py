"""
Converts a .glb model into a .usdz file for AR Quick Look (iPhone / iPad).

Usage (one model):
    blender -b --factory-startup -P tools/make_usdz.py -- in.glb out.usdz

glTF and USD both use metres here, so the furniture keeps its real size in AR.
"""
import sys
import bpy

source, target = sys.argv[sys.argv.index("--") + 1:][:2]

# Start from an empty scene, so the default cube and light are not exported.
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=source)

bpy.ops.wm.usd_export(
    filepath=target,
    export_animation=False,
    export_lights=False,
    export_cameras=False,
    convert_world_material=False,
    generate_preview_surface=True,
    generate_materialx_network=False,
    export_textures_mode="NEW",
    # Blender is Z-up, AR Quick Look expects Y-up.
    convert_orientation=True,
    export_global_forward_selection="NEGATIVE_Z",
    export_global_up_selection="Y",
)

# Print the real size, used to check the catalogue in js/catalog.js.
points = [o.matrix_world @ v.co for o in bpy.data.objects if o.type == "MESH" for v in o.data.vertices]
low = [min(p[i] for p in points) for i in range(3)]
high = [max(p[i] for p in points) for i in range(3)]
print("SIZE", source.split("/")[-1],
      "w=%.3f d=%.3f h=%.3f" % tuple(high[i] - low[i] for i in range(3)),
      "floor=%.3f" % low[2],
      "centre=(%.3f, %.3f)" % ((low[0] + high[0]) / 2, (low[1] + high[1]) / 2))
