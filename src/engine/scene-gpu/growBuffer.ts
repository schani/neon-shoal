/** Bytes gathered before they go to the GPU in one piece. */
const BATCH = 1 << 20;

/** A GPU buffer that grows when written beyond its end. Writes that follow each other go up together, at the latest on flush(). */
export class GrowBuffer {
  buffer: GPUBuffer;
  /** Called when `buffer` was replaced. */
  onGrow: () => void = () => {};
  /** Bytes this GPU can bind at once. */
  readonly limit: number;
  private readonly batch = new Uint8Array(BATCH);
  private from = 0;
  private filled = 0;

  constructor(
    private readonly device: GPUDevice,
    private readonly label: string,
    private readonly usage: GPUBufferUsageFlags,
    size: number,
    /** By this factor it grows at least. */
    private readonly ahead = 1.2,
  ) {
    const { maxBufferSize, maxStorageBufferBindingSize } = device.limits;
    const most = usage & GPUBufferUsage.STORAGE ? Math.min(maxBufferSize, maxStorageBufferBindingSize) : maxBufferSize;
    this.limit = most - (most % 256);
    this.buffer = this.create(Math.min(size, this.limit));
  }

  write(offset: number, data: ArrayBufferView): void {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (offset !== this.from + this.filled || this.filled + bytes.length > BATCH) this.flush();
    if (bytes.length > BATCH) {
      this.reserve(offset + bytes.length);
      this.device.queue.writeBuffer(this.buffer, offset, bytes as Uint8Array<ArrayBuffer>);
      return;
    }
    if (!this.filled) this.from = offset;
    this.batch.set(bytes, this.filled);
    this.filled += bytes.length;
  }

  flush(): void {
    if (!this.filled) return;
    this.reserve(this.from + this.filled);
    this.device.queue.writeBuffer(this.buffer, this.from, this.batch, 0, this.filled);
    this.filled = 0;
  }

  reserve(size: number): void {
    const old = this.buffer;
    if (size <= old.size) return;
    this.buffer = this.create(Math.max(size, Math.min(this.limit, old.size * this.ahead)));
    const encoder = this.device.createCommandEncoder({ label: `${this.label} grows` });
    encoder.copyBufferToBuffer(old, 0, this.buffer, 0, old.size);
    this.device.queue.submit([encoder.finish()]);
    old.destroy();
    this.onGrow();
  }

  private create(size: number): GPUBuffer {
    return this.device.createBuffer({ label: this.label, size: Math.ceil(size / 256) * 256, usage: this.usage | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  }
}
