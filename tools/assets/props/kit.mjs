/** Surfaces of the code-modelled props: scans of plain materials, drawn pictures (art.mjs) and a palette of flat colours. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { KIND } from './lods.mjs';
import { LAMP } from './materials.mjs';
import { finish } from './shapes.mjs';

/** Flat colours for small parts: sRGB, roughness, metal. All share one picture of 8 × 8 cells. */
export const PALETTE = {
  red: ['#c01616', 0.15, 0], amber: ['#e8820c', 0.15, 0], black: ['#131416', 0.45, 0], chrome: ['#d5d8da', 0.12, 1], white: ['#e8e8e4', 0.4, 0], brass: ['#b58a3c', 0.3, 1],
  broth: ['#7a4315', 0.08, 0], noodle: ['#e6cf94', 0.35, 0], egg: ['#f4efe4', 0.35, 0], yolk: ['#e58a14', 0.25, 0], leek: ['#5f9a34', 0.5, 0], nori: ['#141c14', 0.6, 0],
  copper: ['#b8683c', 0.35, 1], clear: ['#cfd6d8', 0.08, 0], cream: ['#e4d9b8', 0.6, 0], blue: ['#1e4f8f', 0.3, 0], grey: ['#7f8588', 0.5, 0], tape: ['#b79a5c', 0.3, 0],
};

/** scan or art, colour factor, metres per picture. */
const SURFACES = {
  paint: { scan: 'Plastic018B', gain: 3.3, rough: 0.8, tile: 0.9, paint: 1 },
  /** Height above the ground by picture, see `lacquered` in vehicles.mjs. */
  lacquer: { art: 'lacquer', arm: 'lacquer_arm', tile: 1.5, paint: 1, tex: 1024 },
  carrier: { scan: 'Plastic018B', gain: [2.6, 0.2, 0.14], rough: 0.8, tile: 0.7 },
  orange: { scan: 'Plastic018B', gain: [4.3, 0.65, 0.09], tile: 0.7, paint: 1 },
  redPlastic: { scan: 'Plastic018B', gain: [3, 0.17, 0.12], rough: 0.8, tile: 0.7, paint: 1 },
  dark: { scan: 'Plastic018B', gain: 0.2, tile: 0.7 },
  rubber: { scan: 'Leather027', gain: 1.4, tile: 0.4 },
  steel: { scan: 'Metal009', metal: 1, tile: 0.7 },
  zinc: { scan: 'Metal037', gain: 1.5, metal: 1, tile: 0.7 },
  iron: { scan: 'Metal037', gain: 0.22, metal: 1, rough: 1.2, tile: 0.6 },
  rust: { scan: 'rusty_metal_04', metal: 1, tile: 0.8 },
  wood: { scan: 'rough_wood', tile: 1 },
  timber: { scan: 'weathered_brown_planks', tile: 1.6 },
  bamboo: { scan: 'plywood', gain: [2.3, 2.2, 1.8], tile: 0.5 },
  concrete: { scan: 'concrete_wall_008', tile: 1.2 },
  foam: { scan: 'Plastic018B', gain: 4.2, tile: 0.3 },
  card: { scan: 'Fabric082A', gain: [0.95, 0.63, 0.36], tile: 0.5 },
  canvas: { scan: 'Fabric036', tile: 0.35, paint: 1, tex: 256 },
  hull: { scan: 'green_rough_planks', tile: 1.1, paint: 1 },
  rope: { art: 'rope', normal: 'rope_normal', roughness: 0.85, tex: 256 },
  paper: { art: 'paper', emissive: 'paper_glow', roughness: 0.75, lamp: 'kit_paper', tex: 1024 },
  screen: { art: 'vending', emissive: 'vending_glow', roughness: 0.3, lamp: 'kit_vending', kind: KIND.screen, tex: 1024 },
  dial: { art: 'meter', roughness: 0.5, tex: 256 },
  palette: { art: 'palette', arm: 'palette_arm', tex: 256 },
  sodium: { lamp: 'kit_lamp_sodium', kind: KIND.bulb, roughness: 0.2, tex: 256 },
  bulb: { lamp: 'kit_lamp_warm', kind: KIND.bulb, roughness: 0.1, tex: 256 },
  /** Lamp of a vehicle: keeps its colour whatever the paint. */
  beam: { art: 'white', emissive: 'white', roughness: 0.1, lamp: 'kit_lamp_warm', kind: KIND.screen, tex: 256 },
  glass: { kind: KIND.glass },
  ivy: { scan: 'LeafSet017', kind: KIND.leaf, gain: [0.6, 0.75, 0.5] },
};
export const SCANS = Object.values(SURFACES).flatMap((s) => s.scan ?? []);

/** Material of one of these surfaces, as `material` gives for a scan. */
export function surface(raw, name) {
  const s = SURFACES[name];
  const at = (dir, names) => Object.fromEntries(Object.entries(names).map(([k, f]) => [k, join(raw, '..', dir, f)]).filter(([, f]) => existsSync(f)));
  const scan = s.scan && at(`kit/${s.scan}`, Object.fromEntries(['color', 'normal', 'arm', 'rough', 'metal', 'ao', 'alpha'].map((k) => [k, `${k}.jpg`])));
  const art = s.art && at('gen/kit', { color: `${s.art}.png`, normal: `${s.normal}.png`, arm: `${s.arm}.png`, emissive: `${s.emissive}.png` });
  if (scan && !scan.color) throw new Error(`run fetch.mjs: no pictures of ${s.scan}`);
  const g = s.gain ?? 1;
  const [tone, power] = LAMP[s.lamp] ?? [];
  const kind = s.kind ?? KIND.solid;
  return {
    key: `kit_${name}`, kind, cut: kind === KIND.glass || kind === KIND.leaf, files: scan ?? art ?? {}, factor: Array.isArray(g) ? g : [g, g, g],
    metal: s.metal ?? 0, rough: s.roughness ?? s.rough ?? 1, tex: s.tex ?? 512, paint: s.paint ?? 0, lamp: tone && tone.map((c) => c * power),
  };
}

/** Where the picture of the palette shows a colour. */
export const middle = (cell) => [((cell % 8) + 0.5) / 8, (Math.floor(cell / 8) + 0.5) / 8];

/** Parts for build.mjs from a list of [surface or '#palette colour', shape, crease in degrees]. */
export const dress = (raw, list) =>
  list.map(([name, shape, crease]) => {
    const cell = name[0] === '#' ? Object.keys(PALETTE).indexOf(name.slice(1)) : -1;
    if (name[0] === '#' && cell < 0) throw new Error(`no colour ${name}`);
    const s = cell < 0 ? name : 'palette';
    const part = finish(shape, SURFACES[s].tile ?? 1, crease);
    if (cell >= 0) for (let k = 0; k < part.uv.length; k += 2) part.uv.set(middle(cell), k);
    return { ...part, ...(shape.bend && { bend: Float32Array.from(part.index, (_, k) => shape.bend(part.position[k * 3], part.position[k * 3 + 1], part.position[k * 3 + 2])) }), material: surface(raw, s) };
  });
