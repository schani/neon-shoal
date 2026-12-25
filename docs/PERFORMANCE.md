# Performance

Targets on an M2 Max, 'metropolis' (2 000 rooms) in the rain at night with full crowd and traffic, 2560×1440 output:

| | High | Ultra | Performance |
| --- | --- | --- | --- |
| Frame | 60 fps, GPU ≤ 12 ms | ≥ 45 fps | 60 fps on a base M1 (a quarter of the M2 Max) |

CPU ≤ 4 ms a frame, one-room edit ≤ 8 ms, no frame over 25 ms, GPU memory ≤ 2 GB.

## Measuring

`node tools/bench.mjs` (options in its header) builds the game, drives fixed cameras and paths, and prints GPU time per pass, CPU time per system, triangles, draws, uploads and pipelines compiled on the way. `--ab "js;;js"` toggles something and compares in the same run.

The GPU is usually shared. After every frame the bench times 20 G multiply-adds, 3 ms on an M2 Max nobody else uses, once as compute and once as a render pass, and a chain of passes that draw nothing. Others make work take longer (`×`) and every render pass wait for its turn (`wait`); both are taken out of all GPU times. Without that, short passes seem to cost a millisecond each. Absolute times are still rough: compare with `--ab`, in one run; triangles, draws and bytes do not depend on the machine.

## Where the time goes

Before optimisation, High, 1715×965 internal, on a machine shared with many other jobs. GPU figures are upper bounds.

| View | Triangles | Draws | Opaque | Transparent | Lamp shadows | CPU | of it three.js drawing |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Aerial 300 m | 3.2 M | 1 750 | 25 ms | 18 ms | 0 | 8.9 ms | 5.6 ms |
| Aerial 190 m | 3.8 M | 1 770 | 31 ms | 21 ms | 0 | 9.2 ms | 6.0 ms |
| Orbit 60 m | 4.6 M | 2 470 | 18 ms | 9 ms | 3 ms | 9.6 ms | 5.9 ms |
| Rooftop | 3.2 M | 2 170 | 13 ms | 11 ms | 5 ms | 9.8 ms | 5.7 ms |
| Street | 4.3 M | 2 640 | 20 ms | 6 ms | 5 ms | 9.4 ms | 5.9 ms |
| Face to face | 2.3 M | 1 760 | 14 ms | 7 ms | 5 ms | 8.0 ms | 4.5 ms |

- Lamps are 40 % (aerial) to 70 % (street) of the opaque pass.
- Two million triangles on 1.6 million pixels: most are smaller than a pixel, and nothing hidden is skipped.
- The transparent pass is torn into 14 by copies of the framebuffer.
- Props cost 550 indirect draws in every view, lamp shadow maps included.
