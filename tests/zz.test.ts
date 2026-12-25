import { it } from 'vitest';
import { farShore } from '../src/engine/farshore/layout';
it('x', () => {
  farShore();
  const t = performance.now();
  const k = farShore();
  const t1 = performance.now();
  const g = k.geometries();
  console.log('build', (t1 - t).toFixed(1), 'pack', (performance.now() - t1).toFixed(1), 'slices', g.length, 'tris', g.map((x) => x.index!.count / 3).join(' '), 'sum', g.reduce((s, x) => s + x.index!.count / 3, 0));
  console.log(g.map((x) => { const b = x.boundingBox!; return [b.max.y | 0, Math.hypot(b.min.x, b.min.z) | 0].join('/'); }).join(' '));
});
