import { readFileSync, writeFileSync } from 'node:fs';
import './icons.mjs';

// A small offline encoder for the i32-only, folded WAT used by notebook.wat.
// The source is standard WebAssembly text and can also be built with wat2wasm.
function parse(text) {
  const stack = [[]];
  for (const token of text.replace(/;;.*/g, '').match(/\(|\)|[^\s()]+/g)) {
    if (token === '(') stack.push([]);
    else if (token === ')') {
      const node = stack.pop();
      stack.at(-1).push(node);
    } else stack.at(-1).push(token);
  }
  if (stack.length !== 1 || stack[0][0][0] !== 'module') throw Error('Invalid module');
  return stack[0][0].slice(1);
}

function leb(value, signed = false) {
  const rest = value >> 7;
  const low = value & 127;
  if (rest === (signed && (low & 64) ? -1 : 0)) return [low];
  return [low | 128, ...leb(rest, signed)];
}
const vector = items => [...leb(items.length), ...items.flat()];
const name = quoted => vector([...Buffer.from(JSON.parse(quoted))]);
const section = (id, items) => [id, ...vector(vector(items))];
const index = (items, key) => {
  const i = items.findIndex(item => item[1] === key);
  if (i === -1) throw Error('Unknown symbol ' + key);
  return leb(i);
};
const opcodes = {
  'i32.eqz': 0x45, 'i32.eq': 0x46, 'i32.lt_u': 0x49, 'i32.le_s': 0x4c,
  'i32.ge_s': 0x4e, 'i32.ge_u': 0x4f, 'i32.add': 0x6a, 'i32.mul': 0x6c,
  'i32.div_u': 0x6e, 'i32.and': 0x71, 'i32.or': 0x72, select: 0x1b
};

function compile(source) {
  const nodes = parse(source);
  const of = kind => nodes.filter(n => n[0] === kind);
  const imports = of('import'), globals = of('global'), defs = of('func');
  const funcs = [...imports.map(n => n[3]), ...defs];
  const types = funcs.map(fn => {
    const typesFor = kind => vector(fn.filter(item => item[0] === kind)
      .flatMap(item => item.filter(t => t === 'i32').map(() => 0x7f)));
    return [0x60, ...typesFor('param'), ...typesFor('result')];
  });

  function body(fn) {
    const locals = fn.filter(item => ['param', 'local'].includes(item[0]));
    const vars = locals.filter(item => item[0] === 'local');
    function emit([op, ...args]) {
      const [a, b, c] = args;
      switch (op) {
        case 'local': case 'param': case 'export': case 'result': return [];
        case 'then': case 'else': return args.flatMap(emit);
        case 'if': return [...emit(a), 0x04, 0x40, ...emit(b), ...(c ? [0x05, ...emit(c)] : []), 0x0b];
        case 'block': case 'loop': return [op === 'loop' ? 3 : 2, 0x40, ...args.flatMap(emit), 0x0b];
        case 'br': return [0x0c, ...leb(+a)];
        case 'br_if': return [...emit(b), 0x0d, ...leb(+a)];
        case 'call': return [...args.slice(1).flatMap(emit), 0x10, ...index(funcs, a)];
        case 'local.get': return [0x20, ...index(locals, a)];
        case 'local.set': return [...emit(b), 0x21, ...index(locals, a)];
        case 'global.get': return [0x23, ...index(globals, a)];
        case 'global.set': return [...emit(b), 0x24, ...index(globals, a)];
        case 'i32.const': return [0x41, ...leb(+a, true)];
        default:
          if (!opcodes[op]) throw Error('Unsupported opcode ' + op);
          return [...args.flatMap(emit), opcodes[op]];
      }
    }
    return vector([...vector(vars.map(() => [1, 0x7f])), ...fn.slice(2).flatMap(emit), 0x0b]);
  }

  const bytes = Buffer.from([
    0, 97, 115, 109, 1, 0, 0, 0,
    ...section(1, types),
    ...section(2, imports.map((n, i) => [...name(n[1]), ...name(n[2]), 0, ...leb(i)])),
    ...section(3, defs.map(n => index(funcs, n[1]))),
    ...section(6, globals.map(n => [0x7f, 1, 0x41, ...leb(+n[3][1], true), 0x0b])),
    ...section(7, defs.map(n => [...name(n[2][1]), 0, ...index(funcs, n[1])])),
    ...section(10, defs.map(body))
  ]);
  new WebAssembly.Module(bytes);
  return bytes;
}

const module = compile(readFileSync(new URL('./notebook.wat', import.meta.url), 'utf8'));
writeFileSync(new URL('./public/notebook.wasm', import.meta.url), module);
console.log('Built notebook.wasm (' + module.byteLength + ' bytes)');
