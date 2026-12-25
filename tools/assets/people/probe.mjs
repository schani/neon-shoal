import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
THREE.ImageLoader.prototype.load = () => ({});
THREE.TextureLoader.prototype.load = function (url) { const t = new THREE.Texture(); t.name = url; return t; };
const f = process.argv[2];
const b = readFileSync(f);
const o = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
console.log('scale', o.scale, 'anims', o.animations.map((a) => [a.name, a.duration, a.tracks.length]));
o.traverse((x) => {
  if (x.isMesh) console.log('MESH', x.name, x.type, 'v', x.geometry.attributes.position.count, Object.keys(x.geometry.attributes), 'groups', x.geometry.groups, [].concat(x.material).map((m) => [m.name, m.map?.name, m.normalMap?.name, m.type]), x.skeleton?.bones.length, x.position, x.rotation, x.scale);
});
if (process.argv[3]) { const p = (x, d) => { console.log(' '.repeat(d) + x.name + ' ' + x.type + ' ' + x.position.toArray().map((v) => v.toFixed(2)) + ' q ' + x.quaternion.toArray().map((v) => v.toFixed(3))); x.children.forEach((c) => p(c, d + 1)); }; p(o, 0); }
