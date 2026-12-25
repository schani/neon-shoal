/** Runs an exported function of a module over many argument lists, on several threads. */
import { isMainThread, parentPort, Worker } from 'node:worker_threads';

const SIZE = 8;
let workers = [];

if (!isMainThread)
  parentPort.on('message', async ({ module, name, args }) => {
    try {
      parentPort.postMessage({ result: await (await import(module))[name](...args) });
    } catch (error) {
      parentPort.postMessage({ error });
    }
  });

function start() {
  const thread = new Worker(new URL(import.meta.url));
  const w = { thread, answer: null };
  thread.on('message', (m) => w.answer(m));
  thread.on('error', (error) => w.answer({ error }));
  return w;
}

/** Results in the order of `jobs`; `module` is an import.meta.url. */
export async function parallel(module, name, jobs) {
  while (workers.length < SIZE) workers.push(start());
  const out = new Array(jobs.length);
  let next = 0;
  await Promise.all(
    workers.map(async (w) => {
      while (next < jobs.length) {
        const at = next++;
        const { result, error } = await new Promise((done) => {
          w.answer = done;
          w.thread.postMessage({ module, name, args: jobs[at] });
        });
        if (error) throw error;
        out[at] = result;
      }
    }),
  );
  return out;
}

export function rest() {
  for (const w of workers) w.thread.terminate();
  workers = [];
}
