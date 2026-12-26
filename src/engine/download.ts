/** Milliseconds between one try and the next. */
const PAUSES = [500, 2000, 6000];

/** Fetch a file and `read` it. A lost connection or a server in trouble gets a few more tries, a file that is not there gets none. */
export async function download<T>(url: string, read: (r: Response) => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    let refused = false;
    try {
      const r = await fetch(url);
      refused = r.status >= 400 && r.status < 500;
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return await read(r);
    } catch (e) {
      if (refused || i === PAUSES.length) throw e;
      await new Promise((next) => setTimeout(next, PAUSES[i]));
    }
  }
}

export const unzip = (r: Response): Promise<ArrayBuffer> => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
