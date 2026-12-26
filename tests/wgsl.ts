/**
 * Runs a compute shader without a GPU, for tests: WGSL becomes JavaScript. Vectors are arrays, matrices arrays of columns; numbers are doubles.
 * Knows what our own shaders use, and says so when it meets something else.
 */
type Type = string;
interface Expr {
  js: string;
  type: Type;
}

const VECTOR = /^vec([234])([fui])$/;
const size = (t: Type): number => Number(VECTOR.exec(t)?.[1] ?? 0);
const scalar = (t: Type): Type => ({ f: 'f32', u: 'u32', i: 'i32' })[VECTOR.exec(t)?.[2] ?? ''] ?? t;
const whole = (t: Type): boolean => ['i32', 'u32', 'int'].includes(scalar(t));
const element = (t: Type): Type => /^array<(.*)>$/.exec(t)?.[1]!.replace(/,[^<>]*$/, '').trim() ?? (t === 'mat3x3f' ? 'vec3f' : scalar(t));

type Num = number | Num[];
const map = (f: (...v: number[]) => number) => {
  const g = (...a: Num[]): Num => {
    const n = a.find(Array.isArray)?.length;
    if (n === undefined) return f(...(a as number[]));
    return Array.from({ length: n }, (_, i) => g(...a.map((v) => (Array.isArray(v) ? v[i]! : v))));
  };
  return g;
};
/** The four everyday ones, for speed. */
const quick = (f: (a: number, b: number) => number) => (a: number | number[], b: number | number[]): number[] => {
  const n = ((a as number[]).length ?? (b as number[]).length) as number;
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) out[i] = f(typeof a === 'number' ? a : a[i]!, typeof b === 'number' ? b : b[i]!);
  return out;
};
const dot = (a: number[], b: number[]): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};
const clamp = (x: number, a: number, b: number): number => Math.min(Math.max(x, a), b);
const HOST = {
  add: quick((a, b) => a + b), sub: quick((a, b) => a - b), mul: quick((a, b) => a * b), div: quick((a, b) => a / b), neg: map((a) => -a!),
  abs: map(Math.abs), sin: map(Math.sin), cos: map(Math.cos), asin: map(Math.asin), atan2: map(Math.atan2), sqrt: map(Math.sqrt), floor: map(Math.floor), pow: map(Math.pow),
  min: map(Math.min), max: map(Math.max), clamp: map(clamp as never), fract: map((a) => a! - Math.floor(a!)), step: map((e, x) => (x! >= e! ? 1 : 0)), exp: map(Math.exp),
  mix: map((a, b, t) => a! + (b! - a!) * t!), select: (a: unknown, b: unknown, c: boolean) => (c ? b : a),
  smoothstep: map((a, b, x) => { const t = clamp((x! - a!) / (b! - a!), 0, 1); return t * t * (3 - 2 * t); }),
  dot, length: (a: number[]) => Math.sqrt(dot(a, a)), distance: (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]!)),
  normalize: (a: number[]) => { const l = Math.sqrt(dot(a, a)); return a.map((v) => v / l); },
  cross: ([a, b, c]: number[], [x, y, z]: number[]) => [b! * z! - c! * y!, c! * x! - a! * z!, a! * y! - b! * x!],
  unpack2x16snorm: (v: number) => [(v << 16) >> 16, v >> 16].map((s) => Math.max(-1, s / 32767)),
  xyz: (v: number[]) => [v[0], v[1], v[2]],
  splat: (n: number, ...a: Num[]) => {
    if (a.length === n) return a;
    const v = a.flat() as number[];
    return v.length === 1 ? new Array(n).fill(v[0]) : v;
  },
};
/** What a built-in function returns, given its first argument; the others return what they get. */
const GIVES: Record<string, Type> = { dot: 'f32', length: 'f32', distance: 'f32', cross: 'vec3f', unpack2x16snorm: 'vec2f' };

const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];

/**
 * `storage`: per binding a function that reads an element, or for one that is written a list. Returns the entry point, which takes its first argument.
 */
export function compile(source: string, entry: string, storage: Record<string, unknown>): (id: readonly number[]) => void {
  const tokens = source.replace(/\/\*[^]*?\*\//g, ' ').replace(/\/\/.*/g, ' ').match(/0x[\da-f]+u?|\d+\.\d*(?:e-?\d+)?f?|\.\d+|\d+(?:e-?\d+)?[uif]?|\w+|&&|\|\||<<|>>|[-+*/%&|<>=!]=|->|\+\+|--|\S/gi)!;
  let at = 0;
  const peek = (k = 0): string => tokens[at + k] ?? '';
  const next = (): string => tokens[at++]!;
  const take = (t: string): boolean => peek() === t && !!next();
  const expect = (t: string): void => {
    if (!take(t)) throw new Error(`WGSL: ${t} expected at “${tokens.slice(at - 8, at + 8).join(' ')}”`);
  };

  const structs = new Map<string, [string, Type][]>();
  const functions = new Map<string, Type>();
  const scopes: Map<string, Type>[] = [new Map()];
  const find = (name: string): Type | undefined => scopes.findLast((s) => s.has(name))?.get(name);
  const put = (name: string, type: Type): string => (scopes.at(-1)!.set(name, type), `$${name}`);

  const type = (): Type => {
    let t = next();
    if (take('<')) {
      t += '<';
      while (peek() !== '>' && peek() !== '>>') t += peek() === ',' ? next() : type();
      if (peek() === '>>') tokens[at] = '>';
      else next();
      t += '>';
    }
    return t;
  };
  const attributes = (): void => {
    while (take('@')) if ((next(), take('('))) while (next() !== ')');
  };
  const list = (): Expr[] => {
    const out: Expr[] = [];
    expect('(');
    while (!take(')')) (out.push(expression()), take(','));
    return out;
  };

  const primary = (): Expr => {
    const t = next();
    if (t === '(') {
      const e = expression();
      expect(')');
      return { js: `(${e.js})`, type: e.type };
    }
    if (t === '-') {
      const e = postfix();
      return { js: size(e.type) ? `H.neg(${e.js})` : `(-${e.js})`, type: e.type };
    }
    if (t === '!') return { js: `!${postfix().js}`, type: 'bool' };
    if (/^[\d.]/.test(t)) return t.startsWith('0x') || !/[.ef]/.test(t) ? { js: t.replace(/[ui]$/, ''), type: t.endsWith('u') ? 'u32' : t.endsWith('i') ? 'i32' : 'int' } : { js: t.replace(/f$/, ''), type: 'f32' };
    if (t === 'true' || t === 'false') return { js: t, type: 'bool' };
    if (t === 'array') {
      at--;
      const made = type();
      return { js: `[${list().map((e) => e.js).join()}]`, type: made };
    }
    if (peek() !== '(') {
      const known = find(t);
      if (!known) throw new Error(`WGSL: ${t} is not known`);
      return { js: `$${t}`, type: known };
    }
    const args = list();
    const js = args.map((a) => a.js).join();
    if (size(t)) return { js: `H.splat(${size(t)},${js})`, type: t };
    if (t === 'mat3x3f') return { js: `[${js}]`, type: t };
    if (t === 'f32') return { js: args[0]!.type === 'bool' ? `(${js} ? 1 : 0)` : `(${js})`, type: t };
    if (t === 'u32' || t === 'i32') return { js: `Math.trunc(${js})`, type: t };
    if (structs.has(t)) return { js: `{${structs.get(t)!.map(([k], i) => `${k}: ${args[i]!.js}`).join()}}`, type: t };
    if (functions.has(t)) return { js: `$${t}(${js})`, type: functions.get(t)! };
    if (!(t in HOST)) throw new Error(`WGSL: no function ${t}`);
    return { js: `H.${t}(${js})`, type: GIVES[t] ?? args.map((a) => a.type).find((a) => a !== 'int') ?? 'f32' };
  };
  const postfix = (): Expr => {
    let e = primary();
    for (;;) {
      if (take('[')) {
        const i = expression();
        expect(']');
        e = { js: typeof storage[e.js.slice(1)] === 'function' && scopes[0]!.has(e.js.slice(1)) ? `${e.js}(${i.js})` : `${e.js}[${i.js}]`, type: element(e.type) };
      } else if (take('.')) {
        const k = next();
        const field = structs.get(e.type)?.find(([n]) => n === k);
        const parts = [...k].map((c) => 'xyzw'.indexOf(c));
        e = field ? { js: `${e.js}.${k}`, type: field[1] } : parts.length === 1 ? { js: `${e.js}[${parts[0]}]`, type: scalar(e.type) } : { js: k === 'xyz' ? `H.xyz(${e.js})` : `((v) => [${parts.map((p) => `v[${p}]`).join()}])(${e.js})`, type: `vec${parts.length}${e.type.at(-1)}` };
      } else return e;
    }
  };
  const binary = (level: number): Expr => {
    if (level === LEVELS.length) return postfix();
    let a = binary(level + 1);
    while (LEVELS[level]!.includes(peek())) {
      const op = next();
      const b = binary(level + 1);
      const mixed = size(a.type) ? a.type : size(b.type) ? b.type : a.type === 'int' ? b.type : a.type;
      const name = ({ '+': 'add', '-': 'sub', '*': 'mul', '/': 'div' } as Record<string, string>)[op];
      if (level === 0 || level === 1 || level === 5 || level === 6) a = { js: `(${a.js} ${op} ${b.js})`, type: 'bool' };
      else if (size(mixed)) a = { js: `H.${name!}(${a.js},${b.js})`, type: mixed };
      else if (a.type === 'bool') a = { js: `(${a.js} ${op} ${b.js}) > 0`, type: 'bool' };
      else if (op === '/' && whole(a.type) && whole(b.type)) a = { js: `Math.trunc(${a.js} / ${b.js})`, type: mixed };
      else a = { js: `(${a.js} ${op === '>>' ? '>>>' : op} ${b.js})`, type: mixed };
    }
    return a;
  };
  const expression = (): Expr => binary(0);

  /** Without its semicolon. */
  const simple = (): string => {
    if (peek() === 'let' || peek() === 'var' || peek() === 'const') {
      const kind = next();
      const name = next();
      const told = take(':') ? type() : null;
      const e = take('=') ? expression() : null;
      return `${kind === 'var' ? 'let' : 'const'} ${put(name, told ?? (e!.type === 'int' ? 'i32' : e!.type))} = ${e?.js ?? 'undefined'}`;
    }
    const to = postfix();
    const op = next();
    if (op === '++' || op === '--') return `${to.js}${op}`;
    if (op === '=') return `${to.js} = ${expression().js}`;
    if (/^[-+*/]=$/.test(op)) {
      const by = expression();
      const name = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div' }[op[0]!]!;
      return size(to.type) ? `${to.js} = H.${name}(${to.js},${by.js})` : `${to.js} ${op} ${by.js}`;
    }
    at--;
    return to.js;
  };
  const block = (): string => {
    expect('{');
    scopes.push(new Map());
    let js = '{';
    while (!take('}')) js += statement();
    scopes.pop();
    return `${js}}\n`;
  };
  const statement = (): string => {
    if (peek() === '{') return block();
    if (take(';')) return ';';
    if (take('if')) return `if (${expression().js}) ${block()}${take('else') ? `else ${peek() === 'if' ? statement() : block()}` : ''}`;
    if (take('for')) {
      expect('(');
      scopes.push(new Map());
      const first = simple();
      expect(';');
      const until = expression().js;
      expect(';');
      const then = simple();
      expect(')');
      const js = `for (${first}; ${until}; ${then}) ${block()}`;
      scopes.pop();
      return js;
    }
    if (take('switch')) {
      let js = `switch (${expression().js}) {`;
      expect('{');
      while (!take('}')) {
        js += take('default') ? 'default' : (expect('case'), `case ${expression().js}`);
        expect(':');
        js += `: ${block()} break;`;
      }
      return `${js}}\n`;
    }
    const js = take('return') ? `return ${peek() === ';' ? '' : expression().js}` : take('continue') ? 'continue' : simple();
    expect(';');
    return `${js};\n`;
  };

  // What functions return, and what everybody can see, is needed before it is read.
  for (const [, name, t] of source.matchAll(/var<private> (\w+): ([^;]+);/g)) put(name!, t!);
  for (const [, name, gives] of source.matchAll(/fn (\w+)\([^{]*?\)\s*(?:->\s*([^{]+?))?\s*\{/g)) functions.set(name!, gives ?? 'void');
  let js = '';
  while (at < tokens.length) {
    attributes();
    if (take(';')) continue;
    const what = next();
    if (what === 'struct') {
      const [name, fields] = [next(), [] as [string, Type][]];
      expect('{');
      while (!take('}')) {
        attributes();
        const k = next();
        expect(':');
        fields.push([k, type()]);
        take(',');
      }
      structs.set(name, fields);
    } else if (what === 'var') {
      const bound = take('<') && peek() !== 'private';
      while (peek(-1) !== '>') next();
      const name = next();
      expect(':');
      js += bound ? `const ${put(name, type())} = S.${name};\n` : ((t) => `let ${put(name, t)}${t.startsWith('array') ? ' = []' : ''};\n`)(type());
      expect(';');
    } else if (what === 'const') {
      at--;
      js += `${simple()};\n`;
    } else if (what === 'fn') {
      const name = next();
      scopes.push(new Map());
      const params: string[] = [];
      expect('(');
      while (!take(')')) {
        attributes();
        const k = next();
        expect(':');
        params.push(put(k, type()));
        take(',');
      }
      while (peek() !== '{') next();
      js += `function $${name}(${params.join()}) ${block()}`;
      scopes.pop();
    } else throw new Error(`WGSL: ${what} at the top`);
  }
  return new Function('H', 'S', `${js}return $${entry};`)(HOST, storage) as (id: readonly number[]) => void;
}
