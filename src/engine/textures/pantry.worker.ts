/** Where something lies in the file, and how many pixels a channel of the picture is wide. */
export interface Jar {
  key: string;
  across: number;
  at: number;
  bytes: number;
}
export type PantryAsk = { open: string } | { id: number; read: readonly Jar[] } | { keep: readonly Omit<Jar, 'at'>[]; data: Uint8Array<ArrayBuffer> };
export type PantryAnswer = { jars: readonly Jar[] } | { id: number; data: Uint8Array<ArrayBuffer> | null };

/** Only workers have these, and TypeScript only knows them there. */
interface Handle {
  read(to: Uint8Array, options: { at: number }): number;
  write(from: Uint8Array, options: { at: number }): number;
  truncate(size: number): void;
  getSize(): number;
  flush(): void;
  close(): void;
}
type Openable = FileSystemFileHandle & { createSyncAccessHandle(): Promise<Handle> };

/** Bytes in all. Beyond, everything goes and the next visits begin anew. */
const MOST = 250e6;
/** How often to ask for the files, every 50 ms: the page before this one may still have them. */
const TRIES = 20;

let jars = new Map<string, Jar>();
let end = 0;
let files: { data: Handle; list: Handle } | undefined;
/** Another tab writes: this one reads what there is. */
let shared: File | undefined;

const post = (answer: PantryAnswer, moved: Transferable[] = []): void => (postMessage as (m: unknown, t: Transferable[]) => void)(answer, moved);

const listed = (text: string): Jar[] => {
  try {
    return JSON.parse(text) as Jar[];
  } catch {
    return [];
  }
};

/** One pair of files per version of the game; those of others go. */
async function open(version: string): Promise<void> {
  const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('pictures', { create: true });
  for await (const name of (folder as unknown as { keys(): AsyncIterable<string> }).keys()) if (!name.startsWith(version)) await folder.removeEntry(name).catch(() => {});
  const [blocks, list] = (await Promise.all([`${version}.blocks`, `${version}.json`].map((name) => folder.getFileHandle(name, { create: true })))) as [Openable, Openable];
  for (let i = 0; i < TRIES && !files; i++) {
    if (i) await new Promise((next) => setTimeout(next, 50));
    const data = await blocks.createSyncAccessHandle().catch(() => null);
    const names = data && (await list.createSyncAccessHandle().catch(() => data.close()));
    if (data && names) files = { data, list: names };
  }
  let text: string;
  if (files) {
    const bytes = new Uint8Array(files.list.getSize());
    files.list.read(bytes, { at: 0 });
    text = new TextDecoder().decode(bytes);
  } else {
    shared = await blocks.getFile();
    text = await (await list.getFile()).text();
  }
  const size = files?.data.getSize() ?? shared!.size;
  jars = new Map(listed(text).filter((j) => j.at + j.bytes <= size).map((j) => [j.key, j]));
  end = Math.max(0, ...[...jars.values()].map((j) => j.at + j.bytes));
}

async function read(wanted: readonly Jar[]): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Uint8Array(wanted.reduce((sum, j) => sum + j.bytes, 0));
  let to = 0;
  for (const { at, bytes } of wanted) {
    if (files) files.data.read(out.subarray(to, to + bytes), { at });
    else out.set(new Uint8Array(await shared!.slice(at, at + bytes).arrayBuffer()), to);
    to += bytes;
  }
  return out;
}

function keep(fresh: readonly Omit<Jar, 'at'>[], data: Uint8Array): void {
  if (!files) return;
  if (end + data.length > MOST) {
    jars.clear();
    end = 0;
  } else {
    files.data.write(data, { at: end });
    files.data.flush();
    for (const j of fresh) {
      jars.set(j.key, { ...j, at: end });
      end += j.bytes;
    }
  }
  const text = new TextEncoder().encode(JSON.stringify([...jars.values()]));
  files.list.truncate(0);
  files.list.write(text, { at: 0 });
  files.list.flush();
}

onmessage = ({ data }: MessageEvent<PantryAsk>) => {
  if ('open' in data) {
    // Private windows and some browsers have no such files.
    open(data.open).then(
      () => post({ jars: [...jars.values()] }),
      () => post({ jars: [] }),
    );
  } else if ('read' in data)
    read(data.read).then(
      (out) => post({ id: data.id, data: out }, [out.buffer]),
      () => post({ id: data.id, data: null }),
    );
  else
    try {
      keep(data.keep, data.data);
    } catch {
      // The disk is full. What is there stays.
      files = undefined;
    }
};
