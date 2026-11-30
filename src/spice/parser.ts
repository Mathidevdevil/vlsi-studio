/**
 * SPICE Netlist Parser. Zero DOM or React dependencies.
 */

import {
  expandSubcktCall,
  parseSourceSpec,
  parseSpiceNumber,
  preprocessLines,
  tokAt,
  tokenizeLine,
} from './parserHelpers';
import type {
  AnalysisCmd,
  MeasCmd,
  ParsedCircuit,
  SpiceElement,
  SpiceModelDef,
  SubcktCall,
  SubcktDef,
} from './types';

export { parseSpiceNumber } from './parserHelpers';

function parseElementLine(
  tokens: readonly string[],
  params: Readonly<Record<string, number>>,
): SpiceElement | null {
  const name = tokens[0];
  if (!name) return null;
  const kind = name[0]?.toUpperCase();

  if (kind === 'R' && tokens.length >= 4) {
    return {
      kind: 'R',
      name,
      n1: tokAt(tokens, 1),
      n2: tokAt(tokens, 2),
      value: parseSpiceNumber(tokAt(tokens, 3), params),
    };
  }
  if (kind === 'C' && tokens.length >= 4) {
    return {
      kind: 'C',
      name,
      n1: tokAt(tokens, 1),
      n2: tokAt(tokens, 2),
      value: parseSpiceNumber(tokAt(tokens, 3), params),
    };
  }
  if (kind === 'L' && tokens.length >= 4) {
    return {
      kind: 'L',
      name,
      n1: tokAt(tokens, 1),
      n2: tokAt(tokens, 2),
      value: parseSpiceNumber(tokAt(tokens, 3), params),
    };
  }
  if ((kind === 'V' || kind === 'I') && tokens.length >= 4) {
    return {
      kind,
      name,
      nPlus: tokAt(tokens, 1),
      nMinus: tokAt(tokens, 2),
      spec: parseSourceSpec(tokens.slice(3), params),
    };
  }
  if (kind === 'D' && tokens.length >= 4) {
    return {
      kind: 'D',
      name,
      anode: tokAt(tokens, 1),
      cathode: tokAt(tokens, 2),
      model: tokAt(tokens, 3),
    };
  }
  if (kind === 'E' && tokens.length >= 6) {
    return {
      kind: 'E',
      name,
      nOutPlus: tokAt(tokens, 1),
      nOutMinus: tokAt(tokens, 2),
      nInPlus: tokAt(tokens, 3),
      nInMinus: tokAt(tokens, 4),
      gain: parseSpiceNumber(tokAt(tokens, 5), params),
    };
  }
  if (kind === 'G' && tokens.length >= 6) {
    return {
      kind: 'G',
      name,
      nOutPlus: tokAt(tokens, 1),
      nOutMinus: tokAt(tokens, 2),
      nInPlus: tokAt(tokens, 3),
      nInMinus: tokAt(tokens, 4),
      gm: parseSpiceNumber(tokAt(tokens, 5), params),
    };
  }
  if (kind === 'M' && tokens.length >= 6) {
    const kv: Record<string, number> = {};
    for (const tok of tokens.slice(6)) {
      const eq = tok.indexOf('=');
      if (eq > 0) kv[tok.slice(0, eq).toUpperCase()] = parseSpiceNumber(tok.slice(eq + 1), params);
    }
    const w = kv.W ?? 1e-6;
    const l = kv.L ?? 0.18e-6;
    return {
      kind: 'M',
      name,
      drain: tokAt(tokens, 1),
      gate: tokAt(tokens, 2),
      source: tokAt(tokens, 3),
      body: tokAt(tokens, 4),
      model: tokAt(tokens, 5),
      w,
      l,
      as: kv.AS ?? w * 0.4e-6,
      ad: kv.AD ?? w * 0.4e-6,
      ps: kv.PS ?? 2 * w + 0.8e-6,
      pd: kv.PD ?? 2 * w + 0.8e-6,
    };
  }
  return null;
}

export function parseSpiceNetlist(netlistText: string): ParsedCircuit {
  const firstRawLine = netlistText.split(/\r?\n/)[0]?.trim() ?? 'SPICE Circuit';
  const title = firstRawLine.startsWith('*') ? firstRawLine.slice(1).trim() : 'SPICE Circuit';
  const lines = preprocessLines(netlistText);

  const params: Record<string, number> = {};
  const models: Record<string, SpiceModelDef> = {};
  const subckts: Record<string, SubcktDef> = {};
  const topElements: SpiceElement[] = [];
  const topCalls: SubcktCall[] = [];
  const analyses: AnalysisCmd[] = [];
  const printVars: string[] = [];
  const measCmds: MeasCmd[] = [];
  let currentSubckt: {
    name: string;
    ports: string[];
    elements: SpiceElement[];
    calls: SubcktCall[];
  } | null = null;

  for (const line of lines) {
    const tokens = tokenizeLine(line);
    const head = tokens[0]?.toUpperCase();
    if (!head) continue;

    if (head === '.END') break;
    if (head === '.PARAM') {
      for (const tok of tokens.slice(1)) {
        const eq = tok.indexOf('=');
        if (eq > 0) params[tok.slice(0, eq)] = parseSpiceNumber(tok.slice(eq + 1), params);
      }
      continue;
    }
    if (head === '.MODEL' && tokens.length >= 3) {
      const name = tokAt(tokens, 1);
      const rawType = tokAt(tokens, 2).replace(/\(.*$/, '').toLowerCase();
      const type: SpiceModelDef['type'] =
        rawType === 'pmos' ? 'pmos' : rawType === 'd' ? 'd' : 'nmos';
      const mParams: Record<string, number> = {};
      for (const tok of tokens.slice(2)) {
        const cleaned = tok.replace(/^[a-zA-Z]+\(/, '').replace(/[()]/g, '');
        const eq = cleaned.indexOf('=');
        if (eq > 0)
          mParams[cleaned.slice(0, eq).toUpperCase()] = parseSpiceNumber(
            cleaned.slice(eq + 1),
            params,
          );
      }
      models[name] = { name, type, params: mParams };
      continue;
    }
    if (head === '.SUBCKT' && tokens.length >= 2) {
      currentSubckt = { name: tokAt(tokens, 1), ports: tokens.slice(2), elements: [], calls: [] };
      continue;
    }
    if (head === '.ENDS') {
      if (currentSubckt) {
        subckts[currentSubckt.name] = currentSubckt;
        currentSubckt = null;
      }
      continue;
    }
    if (head === '.OP') {
      analyses.push({ kind: 'op' });
      continue;
    }
    if (head === '.DC' && tokens.length >= 5) {
      analyses.push({
        kind: 'dc',
        source: tokAt(tokens, 1),
        start: parseSpiceNumber(tokAt(tokens, 2), params),
        stop: parseSpiceNumber(tokAt(tokens, 3), params),
        step: parseSpiceNumber(tokAt(tokens, 4), params),
      });
      continue;
    }
    if (head === '.TRAN' && tokens.length >= 3) {
      const uic = tokens.some((t) => t.toUpperCase() === 'UIC');
      const third = tokens[3];
      analyses.push({
        kind: 'tran',
        tStep: parseSpiceNumber(tokAt(tokens, 1), params),
        tStop: parseSpiceNumber(tokAt(tokens, 2), params),
        tStart: third && third.toUpperCase() !== 'UIC' ? parseSpiceNumber(third, params) : 0,
        uic,
      });
      continue;
    }
    if (head === '.AC' && tokens.length >= 5) {
      const sw = tokAt(tokens, 1).toLowerCase();
      analyses.push({
        kind: 'ac',
        sweepType: sw === 'lin' ? 'lin' : sw === 'oct' ? 'oct' : 'dec',
        points: Math.max(1, Math.round(parseSpiceNumber(tokAt(tokens, 2), params))),
        fStart: parseSpiceNumber(tokAt(tokens, 3), params),
        fStop: parseSpiceNumber(tokAt(tokens, 4), params),
      });
      continue;
    }
    if (head === '.NOISE' && tokens.length >= 7) {
      const outRaw = tokAt(tokens, 1).replace(/^V\(/i, '').replace(/\)$/, '');
      const parts = outRaw.split(',');
      const sw = tokAt(tokens, 3).toLowerCase();
      analyses.push({
        kind: 'noise',
        outNode: parts[0] ?? 'out',
        refNode: parts[1] ?? '0',
        srcName: tokAt(tokens, 2),
        sweepType: sw === 'lin' ? 'lin' : sw === 'oct' ? 'oct' : 'dec',
        points: Math.max(1, Math.round(parseSpiceNumber(tokAt(tokens, 4), params))),
        fStart: parseSpiceNumber(tokAt(tokens, 5), params),
        fStop: parseSpiceNumber(tokAt(tokens, 6), params),
      });
      continue;
    }
    if (head === '.PRINT' || head === '.PLOT') {
      printVars.push(...tokens.slice(2));
      continue;
    }
    if (head === '.MEAS' && tokens.length >= 4) {
      const an = tokAt(tokens, 1).toLowerCase();
      measCmds.push({
        analysis: an === 'dc' ? 'dc' : an === 'ac' ? 'ac' : 'tran',
        name: tokAt(tokens, 2),
        expression: tokens.slice(3).join(' '),
      });
      continue;
    }
    if (head.startsWith('X') && tokens.length >= 3) {
      const call: SubcktCall = {
        name: tokAt(tokens, 0),
        nodes: tokens.slice(1, -1),
        subcktName: tokAt(tokens, tokens.length - 1),
      };
      if (currentSubckt) currentSubckt.calls.push(call);
      else topCalls.push(call);
      continue;
    }

    const el = parseElementLine(tokens, params);
    if (el) {
      if (currentSubckt) currentSubckt.elements.push(el);
      else topElements.push(el);
    }
  }

  const flattenedElements: SpiceElement[] = [...topElements];
  for (const call of topCalls) expandSubcktCall(call, subckts, call.name, flattenedElements);
  if (analyses.length === 0) analyses.push({ kind: 'op' });

  return {
    title,
    params,
    models,
    elements: flattenedElements,
    analyses,
    printVars,
    measCmds,
    options: {},
  };
}
