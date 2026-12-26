import { CodeNode, type NodeBuilder } from 'three/webgpu';

/** `half` numbers for colours: 16 bits where the GPU has them, which halves the registers a shader holds. */
class HalfFloats extends CodeNode {
  override generate(builder: NodeBuilder): string {
    const b = builder as unknown as { renderer: { hasFeature(name: string): boolean }; enableShaderF16(): void };
    const short = b.renderer.hasFeature('shader-f16');
    if (short) b.enableShaderF16();
    const t = short ? 'f16' : 'f32';
    this.code = `alias half = ${t}; alias half2 = vec2<${t}>; alias half3 = vec3<${t}>; alias half4 = vec4<${t}>;`;
    return super.generate(builder) as unknown as string;
  }
}

export const halfWgsl = new HalfFloats('', [], 'wgsl');
