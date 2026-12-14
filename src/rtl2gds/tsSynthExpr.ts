import type { GateInstance, StdCellType } from './types';

export type TokKind = 'ident' | 'num' | 'op' | 'eof';

export interface Tok {
  readonly kind: TokKind;
  readonly text: string;
  readonly bits?: readonly string[];
}

export class GateBuilder {
  readonly gates: GateInstance[] = [];
  readonly counts: Record<StdCellType, number> = { INV: 0, NAND2: 0, NOR2: 0, DFF: 0 };
  private seq = 0;

  private nextNet(prefix: string): string {
    return `${prefix}_${++this.seq}`;
  }

  private addGate(type: StdCellType, pins: Record<string, string>, tag: string): void {
    this.counts[type]++;
    this.gates.push({ id: `g_${++this.seq}_${tag}`, type, pins });
  }

  inv(a: string, out?: string): string {
    if (!out) {
      if (a === 'VDD') return 'VSS';
      if (a === 'VSS') return 'VDD';
    }
    const y = out ?? this.nextNet('inv');
    this.addGate('INV', { A: a, Y: y }, 'inv');
    return y;
  }

  nand2(a: string, b: string, out?: string): string {
    if (!out) {
      if (a === 'VSS' || b === 'VSS') return 'VDD';
      if (a === 'VDD') return this.inv(b);
      if (b === 'VDD') return this.inv(a);
    }
    const y = out ?? this.nextNet('nand');
    this.addGate('NAND2', { A: a, B: b, Y: y }, 'nand');
    return y;
  }

  nor2(a: string, b: string, out?: string): string {
    if (!out) {
      if (a === 'VDD' || b === 'VDD') return 'VSS';
      if (a === 'VSS') return this.inv(b);
      if (b === 'VSS') return this.inv(a);
    }
    const y = out ?? this.nextNet('nor');
    this.addGate('NOR2', { A: a, B: b, Y: y }, 'nor');
    return y;
  }

  and2(a: string, b: string): string {
    if (a === 'VSS' || b === 'VSS') return 'VSS';
    if (a === 'VDD') return b;
    if (b === 'VDD') return a;
    if (a === b) return a;
    return this.inv(this.nand2(a, b));
  }

  or2(a: string, b: string): string {
    if (a === 'VDD' || b === 'VDD') return 'VDD';
    if (a === 'VSS') return b;
    if (b === 'VSS') return a;
    if (a === b) return a;
    return this.inv(this.nor2(a, b));
  }

  xor2(a: string, b: string): string {
    if (a === 'VSS') return b;
    if (b === 'VSS') return a;
    if (a === 'VDD') return this.inv(b);
    if (b === 'VDD') return this.inv(a);
    if (a === b) return 'VSS';
    const t1 = this.nand2(a, b);
    const t2 = this.nand2(a, t1);
    const t3 = this.nand2(b, t1);
    return this.nand2(t2, t3);
  }

  mux2(sel: string, whenTrue: string, whenFalse: string): string {
    if (sel === 'VDD') return whenTrue;
    if (sel === 'VSS') return whenFalse;
    if (whenTrue === whenFalse) return whenTrue;
    const ns = this.inv(sel);
    const p1 = this.nand2(whenTrue, sel);
    const p2 = this.nand2(whenFalse, ns);
    return this.nand2(p1, p2);
  }

  dff(d: string, clk: string, q: string): void {
    this.addGate('DFF', { D: d, CLK: clk, Q: q }, 'dff');
  }

  bufTo(src: string, dst: string): void {
    const mid = this.inv(src);
    this.inv(mid, dst);
  }
}

function parseVerilogNumber(raw: string): string[] | null {
  const m = /^(\d+)?'([bBdDhH])([0-9a-fA-F_]+)$/.exec(raw);
  if (m) {
    const widthSpec = m[1] ? Number(m[1]) : undefined;
    const base = (m[2] ?? 'b').toLowerCase();
    const digits = (m[3] ?? '0').replace(/_/g, '');
    const radix = base === 'b' ? 2 : base === 'h' ? 16 : 10;
    const val = BigInt(
      `0${radix === 2 ? 'b' : radix === 16 ? 'x' : ''}${digits}`.replace(/^0([^bx])/i, '$1'),
    );
    const w = widthSpec ?? Math.max(1, val.toString(2).length);
    const bits: string[] = [];
    for (let i = 0; i < w; i++) {
      bits.push(((val >> BigInt(i)) & 1n) === 1n ? 'VDD' : 'VSS');
    }
    return bits;
  }
  if (/^\d+$/.test(raw)) {
    const val = BigInt(raw);
    const w = Math.max(1, val.toString(2).length);
    const bits: string[] = [];
    for (let i = 0; i < w; i++) {
      bits.push(((val >> BigInt(i)) & 1n) === 1n ? 'VDD' : 'VSS');
    }
    return bits;
  }
  return null;
}

const TWO_CHAR_OPS = ['~&', '~|', '~^', '^~', '<='];
const ONE_CHAR_OPS = new Set([
  '~',
  '!',
  '&',
  '|',
  '^',
  '+',
  '?',
  ':',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  ',',
  '=',
  ';',
]);

export function tokenizeExpr(src: string): Tok[] | null {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i] ?? '';
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (TWO_CHAR_OPS.includes(two)) {
      toks.push({ kind: 'op', text: two });
      i += 2;
      continue;
    }
    if (ONE_CHAR_OPS.has(ch)) {
      toks.push({ kind: 'op', text: ch });
      i++;
      continue;
    }
    if (/\d/.test(ch)) {
      const m = /^(\d+'[bBdDhH][0-9a-fA-F_]+|\d+)/.exec(src.slice(i));
      if (!m) return null;
      const bits = parseVerilogNumber(m[1] ?? '0');
      if (!bits) return null;
      toks.push({ kind: 'num', text: m[1] ?? '0', bits });
      i += (m[1] ?? '').length;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const m = /^[a-zA-Z_][a-zA-Z0-9_$]*/.exec(src.slice(i));
      if (!m) return null;
      toks.push({ kind: 'ident', text: m[0] });
      i += m[0].length;
      continue;
    }
    return null;
  }
  toks.push({ kind: 'eof', text: '' });
  return toks;
}

export type ResolveSignalFn = (name: string, index?: number) => string[] | null;

export function evalBitExpr(
  src: string,
  gb: GateBuilder,
  resolveSig: ResolveSignalFn,
): string[] | null {
  const toks = tokenizeExpr(src);
  if (!toks) return null;
  let pos = 0;
  const peek = (): Tok => toks[pos] ?? { kind: 'eof', text: '' };
  const next = (): Tok => {
    const t = peek();
    pos++;
    return t;
  };
  const zipBits = (a: string[], b: string[], fn: (x: string, y: string) => string): string[] => {
    const w = Math.max(a.length, b.length);
    return Array.from({ length: w }, (_, idx) => fn(a[idx] ?? 'VSS', b[idx] ?? 'VSS'));
  };

  function parseTernary(): string[] | null {
    const c = parseOr();
    if (!c) return null;
    if (peek().text !== '?') return c;
    next();
    const t = parseTernary();
    if (!t || next().text !== ':') return null;
    const f = parseTernary();
    if (!f) return null;
    const sel = c.reduce((acc, b) => gb.or2(acc, b), 'VSS');
    return zipBits(t, f, (x, y) => gb.mux2(sel, x, y));
  }

  function parseOr(): string[] | null {
    let left = parseXor();
    while (left && (peek().text === '|' || peek().text === '~|')) {
      const op = next().text;
      const right = parseXor();
      if (!right) return null;
      left = zipBits(left, right, (x, y) => (op === '~|' ? gb.nor2(x, y) : gb.or2(x, y)));
    }
    return left;
  }

  function parseXor(): string[] | null {
    let left = parseAnd();
    while (left && (peek().text === '^' || peek().text === '~^' || peek().text === '^~')) {
      const op = next().text;
      const right = parseAnd();
      if (!right) return null;
      left = zipBits(left, right, (x, y) => {
        const xv = gb.xor2(x, y);
        return op === '^' ? xv : gb.inv(xv);
      });
    }
    return left;
  }

  function parseAnd(): string[] | null {
    let left = parseAdd();
    while (left && (peek().text === '&' || peek().text === '~&')) {
      const op = next().text;
      const right = parseAdd();
      if (!right) return null;
      left = zipBits(left, right, (x, y) => (op === '~&' ? gb.nand2(x, y) : gb.and2(x, y)));
    }
    return left;
  }

  function parseAdd(): string[] | null {
    let left = parseUnary();
    while (left && peek().text === '+') {
      next();
      const right = parseUnary();
      if (!right) return null;
      const w = Math.max(left.length, right.length);
      let cin = 'VSS';
      const sum: string[] = [];
      for (let i = 0; i < w; i++) {
        const a = left[i] ?? 'VSS';
        const b = right[i] ?? 'VSS';
        const axb = gb.xor2(a, b);
        sum.push(gb.xor2(axb, cin));
        cin = gb.or2(gb.and2(a, b), gb.and2(cin, axb));
      }
      left = sum;
    }
    return left;
  }

  function parseUnary(): string[] | null {
    const t = peek();
    if (t.text === '~') {
      next();
      const sub = parseUnary();
      return sub ? sub.map((b) => gb.inv(b)) : null;
    }
    if (t.text === '!') {
      next();
      const sub = parseUnary();
      if (!sub) return null;
      const anyOne = sub.reduce((acc, b) => gb.or2(acc, b), 'VSS');
      return [gb.inv(anyOne)];
    }
    return parsePrimary();
  }

  function parsePrimary(): string[] | null {
    const t = next();
    if (t.kind === 'num' && t.bits) return [...t.bits];
    if (t.text === '(') {
      const inner = parseTernary();
      if (!inner || next().text !== ')') return null;
      return inner;
    }
    if (t.text === '{') {
      const parts: string[][] = [];
      for (;;) {
        const item = parseTernary();
        if (!item) return null;
        parts.unshift(item); // MSB-first in Verilog concat -> prepend for LSB-first
        if (peek().text !== ',') break;
        next();
      }
      if (next().text !== '}') return null;
      return parts.flat();
    }
    if (t.kind === 'ident') {
      if (peek().text === '[') {
        next();
        const idxTok = next();
        if (idxTok.kind !== 'num' || !/^\d+$/.test(idxTok.text) || next().text !== ']') return null;
        return resolveSig(t.text, Number(idxTok.text));
      }
      return resolveSig(t.text);
    }
    return null;
  }

  const res = parseTernary();
  return res && peek().kind === 'eof' ? res : null;
}
