/** Why there is no picture: no WebGPU here, a chip that can do too little, one that does not answer, or one that went away. */
export type Trouble = 'no-webgpu' | 'gpu-weak' | 'gpu-silent' | 'gpu-lost';

/** Seconds after which a chip that owes an answer counts as stuck. */
const ANSWER = 45;

/** `tell` hears true when `heard` was not called for so many seconds, and false once it is after all. */
export function patience(seconds: number, tell: (silent: boolean) => void): { heard(): void; stop(): void } {
  let late = false;
  const wait = () => setTimeout(() => tell((late = true)), seconds * 1000);
  let timer = wait();
  const stop = () => {
    clearTimeout(timer);
    if (late) tell((late = false));
  };
  return {
    heard: () => {
      stop();
      timer = wait();
    },
    stop,
  };
}

/** Wait for the graphics chip, and tell when that takes too long. */
export async function ask<T>(work: Promise<T>, tell: (silent: boolean) => void): Promise<T> {
  const { stop } = patience(ANSWER, tell);
  return work.finally(stop);
}
