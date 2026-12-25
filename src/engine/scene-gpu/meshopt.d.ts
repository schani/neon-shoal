declare module 'three/addons/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    /** Returns the new indices and the error reached. */
    simplifyWithAttributes(
      indices: Uint32Array, positions: Float32Array, positionStride: number, attributes: Float32Array, attributeStride: number, weights: number[],
      lock: Uint8Array | null, targetIndexCount: number, targetError: number, flags?: ('LockBorder' | 'Sparse' | 'ErrorAbsolute' | 'Prune' | 'Regularize' | 'Permissive')[],
    ): [Uint32Array, number];
  };
}
