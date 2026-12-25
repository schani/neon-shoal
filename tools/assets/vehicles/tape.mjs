/** Lines of a `Program` as a flat list of operations for net.c. Constants are folded, equal operations are shared. */
const OPS = ['const', 'x', 'y', 'z', 'add', 'addk', 'sub', 'ksub', 'mul', 'mulk', 'square', 'min', 'mink', 'max', 'maxk', 'abs', 'sqrt', 'floor', 'less', 'atmost', 'pick'];
const CODE = Object.fromEntries(OPS.map((o, i) => [o, i]));
/** Size of one operation: code, three operands, constant. */
export const STRIDE = 5;

export function tape(lines, result) {
  const ops = [];
  const known = new Map();
  const add = (op, a = 0, b = 0, c = 0, k = 0) => {
    const key = `${op},${a},${b},${c},${k}`;
    let i = known.get(key);
    if (i === undefined) known.set(key, (i = ops.push([CODE[op], a, b, c, k]) - 1));
    return i;
  };
  const constant = (k) => add('const', 0, 0, 0, k);
  const isConst = (i) => ops[i][0] === 0;
  const value = (i) => ops[i][4];
  const plus = (i, k) => (k === 0 ? i : isConst(i) ? constant(value(i) + k) : add('addk', i, 0, 0, k));
  const times = (i, k) => (k === 1 ? i : k === 0 ? constant(0) : isConst(i) ? constant(value(i) * k) : add('mulk', i, 0, 0, k));
  const most = (op, f) => (a, b) => {
    if (isConst(a)) [a, b] = [b, a];
    if (isConst(a)) return constant(f(value(a), value(b)));
    return isConst(b) ? add(op + 'k', a, 0, 0, value(b)) : a === b ? a : add(op, Math.min(a, b), Math.max(a, b));
  };
  const one = (op, f) => (a) => (isConst(a) ? constant(f(value(a))) : add(op, a));
  const calls = { min: most('min', Math.min), max: most('max', Math.max), abs: one('abs', Math.abs), sqrt: one('sqrt', Math.sqrt), floor: one('floor', Math.floor) };
  const names = new Map([['x', add('x')], ['y', add('y')], ['z', add('z')]]);

  let [tokens, at] = [[], 0];
  const eat = (t) => tokens[at] === t && ++at;
  const must = (t) => {
    if (!eat(t)) throw new Error(`expected ${t}, found ${tokens[at]} in ${tokens.join(' ')}`);
  };
  const atom = () => {
    if (eat('-')) return times(atom(), -1);
    if (eat('(')) {
      const v = choice();
      must(')');
      return v;
    }
    const t = tokens[at++];
    if (/^[\d.]/.test(t)) return constant(Number(t));
    if (!eat('(')) {
      if (!names.has(t)) throw new Error(`unknown name ${t}`);
      return names.get(t);
    }
    const args = [choice()];
    while (eat(',')) args.push(choice());
    must(')');
    return calls[t](...args);
  };
  const product = () => {
    let a = atom();
    for (;;) {
      if (eat('*')) {
        const b = atom();
        a = isConst(b) ? times(a, value(b)) : isConst(a) ? times(b, value(a)) : a === b ? add('square', a) : add('mul', Math.min(a, b), Math.max(a, b));
      } else if (eat('/')) a = times(a, 1 / value(atom()));
      else return a;
    }
  };
  const sum = () => {
    let a = product();
    for (;;) {
      if (eat('+')) {
        const b = product();
        a = isConst(b) ? plus(a, value(b)) : isConst(a) ? plus(b, value(a)) : add('add', Math.min(a, b), Math.max(a, b));
      } else if (eat('-')) {
        const b = product();
        a = isConst(b) ? plus(a, -value(b)) : isConst(a) ? add('ksub', b, 0, 0, value(a)) : add('sub', a, b);
      } else return a;
    }
  };
  const compare = () => {
    const a = sum();
    if (eat('<')) return add('less', a, sum());
    if (eat('>=')) return add('atmost', sum(), a);
    return a;
  };
  const choice = () => {
    const c = compare();
    if (!eat('?')) return c;
    const a = choice();
    must(':');
    const b = choice();
    return a === b ? a : add('pick', c, a, b);
  };
  const parse = (text) => {
    tokens = text.match(/[\d.]+(?:e[+-]?\d+)?|[a-z]\w*|>=|[-+*/(),?:<]/gi);
    at = 0;
    const v = choice();
    if (at < tokens.length) throw new Error(`left over: ${tokens.slice(at).join(' ')}`);
    return v;
  };
  for (const l of lines) {
    const cut = l.indexOf('=');
    names.set(l.slice(0, cut).trim(), parse(l.slice(cut + 1).replace(/;\s*$/, '')));
  }
  const last = names.get(result);
  // Only what the result needs, in order.
  const used = new Uint8Array(ops.length);
  used[last] = 1;
  const arity = ([op]) => (op < 4 ? 0 : op === CODE.pick ? 3 : [CODE.add, CODE.sub, CODE.mul, CODE.min, CODE.max, CODE.less, CODE.atmost].includes(op) ? 2 : 1);
  for (let i = last; i >= 0; i--) if (used[i]) for (let k = 1; k <= arity(ops[i]); k++) used[ops[i][k]] = 1;
  const map = new Int32Array(ops.length);
  const out = [];
  for (let i = 0; i <= last; i++) {
    if (!used[i]) continue;
    const o = ops[i];
    map[i] = out.push([o[0], ...[1, 2, 3].map((k) => (k <= arity(o) ? map[o[k]] : 0)), o[4]]) - 1;
  }
  const data = Buffer.alloc(out.length * STRIDE * 4);
  out.forEach((o, i) => {
    for (let k = 0; k < 4; k++) data.writeInt32LE(o[k], (i * STRIDE + k) * 4);
    data.writeFloatLE(o[4], (i * STRIDE + 4) * 4);
  });
  return { length: out.length, data };
}
