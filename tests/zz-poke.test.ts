import { readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import type { Avatar } from '../src/engine';
import { castFor, coloursOf } from '../src/scene/life/cast';
it('pokes', () => {
  const { avatars } = JSON.parse(readFileSync(process.env.CROWD ?? 'public/assets/people/crowd.json', 'utf8')) as { avatars: Avatar[] };
  const L = (c: readonly number[]): number => c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;
  const out: number[][] = [[], [], []];
  const roles: Record<string, number> = {};
  for (let i = 0; i < 4000; i++) {
    const look = castFor(avatars, 'walker', (i * 0.754877) % 1, process.env.WET === '1', (i * 0.56984) % 1);
    const a = avatars[look.avatar]!;
    const c = coloursOf(a, look, (i * 0.618034) % 1, null);
    roles[a.role] = (roles[a.role] ?? 0) + 1 / 4000;
    [c.upper, c.lower].forEach(({ rgb, w }, k) => out[k]!.push(L(rgb.map((v, j) => v * (w > 1 ? L(a.tones[k]!) : a.tones[k]![j]!)))));
    out[2]!.push(L(c.hair.rgb) * (c.hair.w ? L(a.tress ?? [1, 1, 1]) : 0));
  }
  const q = out.map((v) => [0.05, 0.25, 0.5, 0.75, 0.95].map((p) => v.sort((x, y) => x - y)[Math.floor(p * v.length)]!.toFixed(3)).join(' '));
  writeFileSync(process.env.OUT!, `${q.join('\n')}\n${JSON.stringify(roles)}\n`);
});
