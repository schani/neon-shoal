/** three.js layer for meshes that also show in the sea's planar reflection. */
export const LAYER_REFLECT = 1;
/** For meshes that only throw shadows of lamps. */
export const LAYER_CASTER = 2;
/** For light that stands in one place for a single frame, like that of drops. The live picture adds it last, so that it leaves no trace in the next. */
export const LAYER_FLEETING = 3;
