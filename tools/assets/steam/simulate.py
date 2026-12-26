"""Blender's fluid solver (Mantaflow): steam that leaves the holes of a cover. blender -b --factory-startup -t 8 -P simulate.py -- <cache dir> 128 240, about an hour, 1.5 GB"""
import math, random, sys, time
import bpy

out, res, frames = sys.argv[sys.argv.index('--') + 1:][:3]
res, frames = int(res), int(frames)
FPS = 24
WIDE, TALL = 2.0, 3.2

scene = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 1, frames

bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, TALL / 2 - 0.05))
box = bpy.context.object
box.scale = (WIDE, WIDE, TALL)
bpy.ops.object.transform_apply(location=False, scale=True)
box.modifiers.new('fluid', 'FLUID').fluid_type = 'DOMAIN'
d = box.modifiers['fluid'].domain_settings
d.domain_type = 'GAS'
d.resolution_max = res
d.use_adaptive_domain = False
d.use_collision_border_bottom = True
for side in ('front', 'back', 'left', 'right', 'top'):
    setattr(d, f'use_collision_border_{side}', False)
d.alpha = 0
d.beta = 3
d.vorticity = 0.18
d.use_noise = False
d.use_dissolve_smoke = False
d.cfl_condition = 3
d.timesteps_min, d.timesteps_max = 1, 4
d.cache_directory = out
d.cache_type = 'ALL'
d.cache_data_format = 'OPENVDB'
d.openvdb_cache_compress_type = 'BLOSC'
d.cache_frame_start, d.cache_frame_end = 1, frames

random.seed(5)
# Holes in two rings, each with its own breath.
for ring, n in ((0.1, 4), (0.24, 9)):
    for i in range(n):
        a = (i + random.uniform(-0.2, 0.2)) / n * math.tau
        bpy.ops.mesh.primitive_uv_sphere_add(radius=random.uniform(0.026, 0.04), segments=12, ring_count=8, location=(ring * math.cos(a), ring * math.sin(a), 0.0))
        hole = bpy.context.object
        hole.modifiers.new('fluid', 'FLUID').fluid_type = 'FLOW'
        f = hole.modifiers['fluid'].flow_settings
        f.flow_type = 'SMOKE'
        f.flow_behavior = 'INFLOW'
        f.flow_source = 'MESH'
        f.surface_distance = 0.8
        f.density = 1
        f.temperature = 1
        f.use_initial_velocity = True
        f.velocity_normal = 0
        phase, pace = random.uniform(0, math.tau), random.uniform(0.7, 1.6)
        for k in range(1, frames + 1, 6):
            gust = 0.5 + 0.5 * math.sin(phase + k / FPS * pace * 2) * math.sin(phase * 3 + k / FPS * pace * 3.7)
            f.velocity_coord = (random.uniform(-0.12, 0.12), random.uniform(-0.12, 0.12), 0.5 + 1.2 * gust)
            f.keyframe_insert('velocity_coord', frame=k)
            f.temperature = 0.75 + 0.5 * gust
            f.keyframe_insert('temperature', frame=k)

bpy.ops.object.effector_add(type='TURBULENCE', location=(0, 0, 0))
t = bpy.context.object
t.field.strength = 0.5
t.field.size = 0.5
t.field.flow = 0
for k in range(1, frames + 1, 12):
    t.location = (0.3 * math.sin(k / 24), 0.3 * math.cos(k / 31), k / FPS * 0.5)
    t.keyframe_insert('location', frame=k)

bpy.context.view_layer.objects.active = box
box.select_set(True)
t0 = time.time()
bpy.ops.fluid.bake_all()
print('baked', frames, 'frames in', round(time.time() - t0, 1), 's')
