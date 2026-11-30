/**
 * SPICE tokenizing, SI number parsing, source spec parsing, and .subckt expansion helpers.
 * Zero DOM or React dependencies.
 */

import type { SourceSpec, SpiceElement, SubcktCall, SubcktDef, WaveformSpec } from './types';

const SI_MULTIPLIERS: Record<string, number> = {
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  m: 1e-3,
  k: 1e3,
  meg: 1e6,
  g: 1e9,
  t: 1e12,
};

export function tokAt(tokens: readonly string[], idx: number, ctx = 'token'): string {
  const v = tokens[idx];
  if (v === undefined) throw new Error(`Missing expected SPICE ${ctx} at index ${idx}`);
  return v;
}

export function parseSpiceNumber(
  raw: string,
  params: Readonly<Record<string, number>> = {},
): number {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    const inner = trimmed.slice(1, -1).trim();
    const direct = params[inner];
    if (direct !== undefined) return direct;
    const m = inner.match(/^([a-zA-Z_]\w*)\s*([+\-*/])\s*(.+)$/);
    if (m && m[1] && m[2] && m[3]) {
      const lhs = params[m[1]] ?? parseSpiceNumber(m[1], params);
      const rhs = parseSpiceNumber(m[3], params);
      if (m[2] === '+') return lhs + rhs;
      if (m[2] === '-') return lhs - rhs;
      if (m[2] === '*') return lhs * rhs;
      if (m[2] === '/') return lhs / rhs;
    }
  }
  const pVal = params[trimmed];
  if (pVal !== undefined) return pVal;
  const lower = trimmed.toLowerCase();
  const match = lower.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(meg|[fpnumkgt])?.*$/);
  if (!match || !match[1]) {
    throw new Error(`Invalid SPICE numeric value: "${raw}"`);
  }
  const base = Number(match[1]);
  const suffix = match[2];
  return suffix ? base * (SI_MULTIPLIERS[suffix] ?? 1) : base;
}

export function preprocessLines(text: string): string[] {
  const rawLines = text.split(/\r?\n/);
  const joined: string[] = [];
  for (const raw of rawLines) {
    const noInlineComment = raw.replace(/\s+\$.*$/, '').trim();
    if (!noInlineComment || noInlineComment.startsWith('*')) continue;
    if (noInlineComment.startsWith('+') && joined.length > 0) {
      joined[joined.length - 1] = `${joined[joined.length - 1]} ${noInlineComment.slice(1).trim()}`;
    } else {
      joined.push(noInlineComment);
    }
  }
  return joined;
}

export function tokenizeLine(line: string): string[] {
  const tokens: string[] = [];
  let cur = '';
  let depth = 0;
  for (const ch of line) {
    if (ch === '(' || ch === '{') depth++;
    else if ((ch === ')' || ch === '}') && depth > 0) depth--;
    if (depth === 0 && (ch === ' ' || ch === '\t' || ch === ',')) {
      if (cur) {
        tokens.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur) tokens.push(cur);
  return tokens;
}

export function parseSourceSpec(
  tokens: readonly string[],
  params: Readonly<Record<string, number>>,
): SourceSpec {
  let dc = 0;
  let acMag = 0;
  let acPhaseDeg = 0;
  let waveform: WaveformSpec = { kind: 'dc', value: 0 };

  let i = 0;
  while (i < tokens.length) {
    const tok = tokAt(tokens, i);
    const up = tok.toUpperCase();
    const nextTok = tokens[i + 1];
    if (up === 'DC' && nextTok !== undefined) {
      dc = parseSpiceNumber(nextTok, params);
      if (waveform.kind === 'dc') waveform = { kind: 'dc', value: dc };
      i += 2;
    } else if (up === 'AC') {
      acMag = nextTok !== undefined ? parseSpiceNumber(nextTok, params) : 1;
      const phaseTok = tokens[i + 2];
      const hasPhase = phaseTok !== undefined && !/^(PULSE|SIN|PWL|DC)/i.test(phaseTok);
      acPhaseDeg = hasPhase ? parseSpiceNumber(phaseTok, params) : 0;
      i += hasPhase ? 3 : 2;
    } else if (up.startsWith('PULSE(') || (up === 'PULSE' && nextTok?.startsWith('('))) {
      const argStr = up.startsWith('PULSE(') ? tok.slice(6, -1) : (tokens[++i] ?? '').slice(1, -1);
      const args = argStr
        .trim()
        .split(/[\s,]+/)
        .map((a) => parseSpiceNumber(a, params));
      const v1 = args[0] ?? 0;
      const v2 = args[1] ?? 1.8;
      dc = v1;
      waveform = {
        kind: 'pulse',
        v1,
        v2,
        td: args[2] ?? 0,
        tr: args[3] ?? 1e-11,
        tf: args[4] ?? 1e-11,
        pw: args[5] ?? 1e-9,
        per: args[6] ?? 2e-9,
      };
      i++;
    } else if (up.startsWith('SIN(') || (up === 'SIN' && nextTok?.startsWith('('))) {
      const argStr = up.startsWith('SIN(') ? tok.slice(4, -1) : (tokens[++i] ?? '').slice(1, -1);
      const args = argStr
        .trim()
        .split(/[\s,]+/)
        .map((a) => parseSpiceNumber(a, params));
      const vo = args[0] ?? 0;
      dc = vo;
      waveform = {
        kind: 'sin',
        vo,
        va: args[1] ?? 1,
        freq: args[2] ?? 1e6,
        td: args[3] ?? 0,
        theta: args[4] ?? 0,
      };
      i++;
    } else if (up.startsWith('PWL(') || (up === 'PWL' && nextTok?.startsWith('('))) {
      const argStr = up.startsWith('PWL(') ? tok.slice(4, -1) : (tokens[++i] ?? '').slice(1, -1);
      const args = argStr
        .trim()
        .split(/[\s,]+/)
        .map((a) => parseSpiceNumber(a, params));
      const points: Array<{ t: number; v: number }> = [];
      for (let j = 0; j + 1 < args.length; j += 2) {
        const ptT = args[j];
        const ptV = args[j + 1];
        if (ptT !== undefined && ptV !== undefined) points.push({ t: ptT, v: ptV });
      }
      dc = points[0]?.v ?? 0;
      waveform = { kind: 'pwl', points };
      i++;
    } else {
      dc = parseSpiceNumber(tok, params);
      if (waveform.kind === 'dc') waveform = { kind: 'dc', value: dc };
      i++;
    }
  }

  return { dc, acMag, acPhaseDeg, waveform };
}

export function expandSubcktCall(
  call: SubcktCall,
  subckts: Readonly<Record<string, SubcktDef>>,
  prefix: string,
  out: SpiceElement[],
  depth = 0,
): void {
  if (depth > 32) throw new Error(`Subcircuit nesting exceeded depth limit at ${call.subcktName}`);
  const def = subckts[call.subcktName];
  if (!def) throw new Error(`Undefined subcircuit "${call.subcktName}" in instance "${call.name}"`);
  if (def.ports.length !== call.nodes.length) {
    throw new Error(
      `Subcircuit "${def.name}" expects ${def.ports.length} ports, got ${call.nodes.length}`,
    );
  }
  const nodeMap = new Map<string, string>();
  def.ports.forEach((portName, i) => {
    const actual = call.nodes[i];
    if (actual !== undefined) nodeMap.set(portName, actual);
  });
  const mapNode = (n: string): string => {
    if (n === '0' || n.toUpperCase() === 'GND') return '0';
    return nodeMap.get(n) ?? `${prefix}.${n}`;
  };

  for (const el of def.elements) {
    const scopedName = `${prefix}.${el.name}`;
    switch (el.kind) {
      case 'R':
      case 'C':
      case 'L':
        out.push({ ...el, name: scopedName, n1: mapNode(el.n1), n2: mapNode(el.n2) });
        break;
      case 'V':
      case 'I':
        out.push({ ...el, name: scopedName, nPlus: mapNode(el.nPlus), nMinus: mapNode(el.nMinus) });
        break;
      case 'D':
        out.push({
          ...el,
          name: scopedName,
          anode: mapNode(el.anode),
          cathode: mapNode(el.cathode),
        });
        break;
      case 'E':
      case 'G':
        out.push({
          ...el,
          name: scopedName,
          nOutPlus: mapNode(el.nOutPlus),
          nOutMinus: mapNode(el.nOutMinus),
          nInPlus: mapNode(el.nInPlus),
          nInMinus: mapNode(el.nInMinus),
        });
        break;
      case 'M':
        out.push({
          ...el,
          name: scopedName,
          drain: mapNode(el.drain),
          gate: mapNode(el.gate),
          source: mapNode(el.source),
          body: mapNode(el.body),
        });
        break;
    }
  }
  for (const childCall of def.calls) {
    expandSubcktCall(
      { ...childCall, nodes: childCall.nodes.map(mapNode) },
      subckts,
      `${prefix}.${childCall.name}`,
      out,
      depth + 1,
    );
  }
}
