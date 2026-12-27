import { body } from '../body.mjs';
import { INDEX } from '../../people/rig.mjs';
for (const s of ['m','f']) { const t=Date.now(); const b=await body(process.argv[2], process.argv[3], s); console.log(s,b.name,b.pos.length/3,b.tris.length/3,'walk',b.walk.length,(Date.now()-t)/1000);
 for (const n of ['Pelvis','Spine2','Neck','Head','LEye','L_Clavicle','L_UpperArm','L_Forearm','L_Hand','L_Finger2','L_Thigh','L_Calf','L_Foot']) console.log(n, b.bind[INDEX.get(n)].slice(0,3).join(' ')); }
