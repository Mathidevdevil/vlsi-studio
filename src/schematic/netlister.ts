/**
 * Schematic connectivity extraction, junction dot computation, ERC, and SPICE/ExtractedNetlist generation.
 * Produces the exact same ExtractedNetlist structure as Phase 4 layout extraction for LVS.
 * Zero DOM or React dependencies.
 */

import type { ExtractedNet, ExtractedNetlist, MosfetDevice } from '../extract/types';
import { parseSpiceNumber } from '../spice/parserHelpers';
import { computeWireJunctions, getInstanceWorldPins, pointKey, pointOnWire } from './symbols';
import type { CustomSymbolDef, ErcIssue, SchematicProject, SchematicSheet } from './types';

export { computeWireJunctions };

export interface SchematicNetlistResult {
  readonly netlist: ExtractedNetlist;
  readonly fullSpiceSimText: string;
  readonly ercIssues: readonly ErcIssue[];
  readonly wireNetMap: Readonly<Record<string, string>>;
}

export function compileSchematicSheet(
  project: SchematicProject,
  sheetName = project.activeSheetName,
  visitedSheets: ReadonlySet<string> = new Set(),
): SchematicNetlistResult {
  const sheet = project.sheets[sheetName];
  if (!sheet) throw new Error(`Schematic sheet "${sheetName}" not found`);

  // Collect all nodes (endpoints of wires, pins, labels) and Union-Find them
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let cur = k;
    while (parent.get(cur) !== undefined && parent.get(cur) !== cur) {
      cur = parent.get(cur) ?? cur;
    }
    return cur;
  };
  const ensure = (k: string) => {
    if (!parent.has(k)) parent.set(k, k);
  };
  const union = (a: string, b: string) => {
    ensure(a);
    ensure(b);
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const w of sheet.wires) {
    const k1 = pointKey(w.x1, w.y1);
    const k2 = pointKey(w.x2, w.y2);
    union(k1, k2);
  }

  const allNodes: Array<{ x: number; y: number; key: string }> = [];
  const registerPt = (x: number, y: number) => {
    const k = pointKey(x, y);
    ensure(k);
    allNodes.push({ x, y, key: k });
  };
  for (const w of sheet.wires) {
    registerPt(w.x1, w.y1);
    registerPt(w.x2, w.y2);
  }
  for (const inst of sheet.instances) {
    for (const pin of getInstanceWorldPins(inst, project.customSymbols)) {
      registerPt(pin.x, pin.y);
    }
  }
  for (const lbl of sheet.labels) registerPt(lbl.x, lbl.y);

  // Union points sitting on any wire segment
  for (const pt of allNodes) {
    for (const w of sheet.wires) {
      if (pointOnWire(pt.x, pt.y, w.x1, w.y1, w.x2, w.y2)) {
        union(pt.key, pointKey(w.x1, w.y1));
      }
    }
  }

  // Union nets sharing the same net label or port name (named connectivity)
  const firstPtByNetName = new Map<string, string>();
  const unionByName = (name: string, ptKey: string) => {
    const prev = firstPtByNetName.get(name);
    if (prev) union(prev, ptKey);
    else firstPtByNetName.set(name, ptKey);
  };
  for (const inst of sheet.instances) {
    const pins = getInstanceWorldPins(inst, project.customSymbols);
    const firstPin = pins[0];
    if (!firstPin) continue;
    const k = pointKey(firstPin.x, firstPin.y);
    if (inst.kind === 'gnd') unionByName('VSS', k);
    else if (inst.kind === 'vdd') unionByName('VDD', k);
    else if (inst.kind === 'port') {
      const pName = (inst.properties.name ?? inst.refDes).trim() || inst.refDes;
      unionByName(pName, k);
    }
  }
  for (const lbl of sheet.labels) {
    unionByName(lbl.name, pointKey(lbl.x, lbl.y));
  }

  // Determine net names from gnd, vdd, ports, and labels
  const rootNames = new Map<string, string>();
  const portNames = new Set<string>();
  let hasGround = false;

  for (const inst of sheet.instances) {
    const pins = getInstanceWorldPins(inst, project.customSymbols);
    const firstPin = pins[0];
    if (!firstPin) continue;
    const root = find(pointKey(firstPin.x, firstPin.y));
    if (inst.kind === 'gnd') {
      hasGround = true;
      rootNames.set(root, 'VSS');
    } else if (inst.kind === 'vdd') {
      rootNames.set(root, 'VDD');
    } else if (inst.kind === 'port') {
      const pName = (inst.properties.name ?? inst.refDes).trim() || inst.refDes;
      portNames.add(pName);
      rootNames.set(root, pName);
    }
  }
  for (const lbl of sheet.labels) {
    const root = find(pointKey(lbl.x, lbl.y));
    if (!rootNames.has(root)) rootNames.set(root, lbl.name);
  }

  let autoNet = 0;
  const getNetName = (x: number, y: number): string => {
    const root = find(pointKey(x, y));
    const existing = rootNames.get(root);
    if (existing) return existing;
    const next = `n${++autoNet}`;
    rootNames.set(root, next);
    return next;
  };

  // Build devices & ERC checks
  const ercIssues: ErcIssue[] = [];
  let ercSeq = 0;
  const pushErc = (
    severity: ErcIssue['severity'],
    kind: ErcIssue['kind'],
    message: string,
    x?: number,
    y?: number,
  ) => {
    ercIssues.push({
      id: `erc_${++ercSeq}`,
      severity,
      kind,
      message,
      ...(x !== undefined ? { x } : {}),
      ...(y !== undefined ? { y } : {}),
    });
  };

  if (!hasGround) {
    pushErc('error', 'no_ground', 'Schematic has no GND symbol');
  }

  const seenRefs = new Set<string>();
  const pinCountByRoot = new Map<string, number>();
  for (const inst of sheet.instances) {
    if (inst.kind !== 'gnd' && inst.kind !== 'vdd') {
      if (seenRefs.has(inst.refDes)) {
        pushErc(
          'error',
          'duplicate_name',
          `Duplicate reference designator "${inst.refDes}"`,
          inst.x,
          inst.y,
        );
      }
      seenRefs.add(inst.refDes);
    }
    for (const p of getInstanceWorldPins(inst, project.customSymbols)) {
      const r = find(pointKey(p.x, p.y));
      pinCountByRoot.set(r, (pinCountByRoot.get(r) ?? 0) + 1);
    }
  }

  for (const inst of sheet.instances) {
    if (inst.kind === 'gnd' || inst.kind === 'vdd') continue;
    for (const p of getInstanceWorldPins(inst, project.customSymbols)) {
      const r = find(pointKey(p.x, p.y));
      const connectedWires = sheet.wires.some((w) => pointOnWire(p.x, p.y, w.x1, w.y1, w.x2, w.y2));
      if (!connectedWires && (pinCountByRoot.get(r) ?? 0) <= 1) {
        pushErc('warning', 'unconnected_pin', `Unconnected pin ${inst.refDes}.${p.name}`, p.x, p.y);
      }
    }
  }

  for (const [root, cnt] of pinCountByRoot.entries()) {
    if (cnt === 1 && !rootNames.has(root)) {
      pushErc('warning', 'floating_net', `Floating net with only 1 connected pin (${root})`);
    }
  }

  const devices: MosfetDevice[] = [];
  const spiceLines: string[] = [`* Schematic ${sheet.name} generated by VLSI Studio`];
  const subcktPorts = Array.from(new Set([...portNames, 'VDD', 'VSS'])).sort();
  const subcktBody: string[] = [];
  const extraSimLines: string[] = [];

  const expandInstance = (
    inst: SchematicSheet['instances'][number],
    prefix: string,
    pinNetFn: (x: number, y: number) => string,
  ) => {
    const pins = getInstanceWorldPins(inst, project.customSymbols);
    const isMos = inst.kind === 'nmos' || inst.kind === 'pmos';
    let bPinConnected = false;
    if (isMos) {
      const bPin = pins.find((p) => p.name === 'B');
      const bRoot = bPin ? find(pointKey(bPin.x, bPin.y)) : undefined;
      bPinConnected =
        bRoot !== undefined && ((pinCountByRoot.get(bRoot) ?? 0) > 1 || rootNames.has(bRoot));
    }
    const pinMap = new Map(
      pins
        .filter((p) => !isMos || p.name !== 'B' || bPinConnected)
        .map((p) => [p.name, pinNetFn(p.x, p.y)]),
    );
    if (isMos) {
      const wM = parseSpiceNumber(inst.properties.W ?? (inst.kind === 'pmos' ? '1.0u' : '0.8u'));
      const lM = parseSpiceNumber(inst.properties.L ?? '0.18u');
      const d = pinMap.get('D') ?? '0';
      const g = pinMap.get('G') ?? '0';
      const s = pinMap.get('S') ?? '0';
      const b = pinMap.get('B') ?? (inst.kind === 'pmos' ? 'VDD' : 'VSS');
      const id = prefix ? `${prefix}_${inst.refDes}` : inst.refDes;
      const model = inst.properties.model ?? (inst.kind === 'pmos' ? 'pmos_180' : 'nmos_180');
      devices.push({
        id,
        type: inst.kind,
        wNm: Math.round(wM * 1e9),
        lNm: Math.round(lM * 1e9),
        gateNet: g,
        sourceNet: s,
        drainNet: d,
        bodyNet: b,
        asUm2: 0,
        adUm2: 0,
        psUm: 0,
        pdUm: 0,
        gateBBox: { x1: 0, y1: 0, x2: 0, y2: 0 },
      });
      subcktBody.push(
        `${id} ${d} ${g} ${s} ${b} ${model} W=${inst.properties.W ?? '0.8u'} L=${inst.properties.L ?? '0.18u'}`,
      );
    } else if (inst.kind === 'res') {
      extraSimLines.push(
        `${inst.refDes} ${pinMap.get('P') ?? '0'} ${pinMap.get('N') ?? '0'} ${inst.properties.value ?? '1k'}`,
      );
    } else if (inst.kind === 'cap') {
      extraSimLines.push(
        `${inst.refDes} ${pinMap.get('P') ?? '0'} ${pinMap.get('N') ?? '0'} ${inst.properties.value ?? '50f'}`,
      );
    } else if (inst.kind === 'ind') {
      extraSimLines.push(
        `${inst.refDes} ${pinMap.get('P') ?? '0'} ${pinMap.get('N') ?? '0'} ${inst.properties.value ?? '1u'}`,
      );
    } else if (inst.kind === 'diode') {
      extraSimLines.push(
        `${inst.refDes} ${pinMap.get('A') ?? '0'} ${pinMap.get('K') ?? '0'} ${inst.properties.model ?? 'D1N4148'}`,
      );
    } else if (inst.kind === 'vsrc') {
      extraSimLines.push(
        `${inst.refDes} ${pinMap.get('P') ?? '0'} ${pinMap.get('N') ?? '0'} DC ${inst.properties.dc ?? '1.8'} AC ${inst.properties.ac ?? '0'}`,
      );
    } else if (inst.kind === 'isrc') {
      extraSimLines.push(
        `${inst.refDes} ${pinMap.get('P') ?? '0'} ${pinMap.get('N') ?? '0'} DC ${inst.properties.dc ?? '100u'} AC ${inst.properties.ac ?? '0'}`,
      );
    } else if (inst.kind === 'subckt' && inst.subcktName) {
      const sym: CustomSymbolDef | undefined = project.customSymbols[inst.subcktName];
      if (sym && project.sheets[sym.sheetName] && !visitedSheets.has(sym.sheetName)) {
        const nextVisited = new Set(visitedSheets);
        nextVisited.add(sheetName);
        const subCompiled = compileSchematicSheet(project, sym.sheetName, nextVisited);
        const mapSubNet = (n: string) => {
          if (pinMap.has(n)) return pinMap.get(n) ?? n;
          if (n === 'VDD' || n === 'VSS' || n === '0') return n;
          return `${inst.refDes}_${n}`;
        };
        for (const d of subCompiled.netlist.devices) {
          const dn = mapSubNet(d.drainNet);
          const gn = mapSubNet(d.gateNet);
          const sn = mapSubNet(d.sourceNet);
          const bn = mapSubNet(d.bodyNet);
          const rawDevId = `${inst.refDes}_${d.id}`;
          const devId = /^M/i.test(rawDevId) ? rawDevId : `M${rawDevId}`;
          devices.push({ ...d, id: devId, drainNet: dn, gateNet: gn, sourceNet: sn, bodyNet: bn });
          const model = d.type === 'pmos' ? 'pmos_180' : 'nmos_180';
          subcktBody.push(
            `${devId} ${dn} ${gn} ${sn} ${bn} ${model} W=${(d.wNm / 1000).toFixed(2)}u L=${(d.lNm / 1000).toFixed(2)}u`,
          );
        }
      }
    }
  };

  for (const inst of sheet.instances) {
    expandInstance(inst, '', getNetName);
  }

  const wireNetMap: Record<string, string> = {};
  const uniqueNets = new Set<string>();
  for (const w of sheet.wires) {
    const net = getNetName(w.x1, w.y1);
    wireNetMap[w.id] = net;
    uniqueNets.add(net);
  }
  for (const d of devices) {
    uniqueNets.add(d.gateNet);
    uniqueNets.add(d.sourceNet);
    uniqueNets.add(d.drainNet);
    uniqueNets.add(d.bodyNet);
  }

  const nets: ExtractedNet[] = Array.from(uniqueNets)
    .sort()
    .map((name) => ({
      name,
      isPower: name === 'VDD' || name === 'VSS' || name === '0',
      isPort: portNames.has(name) || name === 'VDD' || name === 'VSS',
      shapes: [],
      totalCapFf: 0,
      totalResOhm: 0,
    }));

  const spiceText = [
    ...spiceLines,
    `.subckt ${sheet.name} ${subcktPorts.join(' ')}`,
    ...subcktBody,
    `.ends ${sheet.name}`,
  ].join('\n');

  const inputPortNames = sheet.instances
    .filter((i) => i.kind === 'port' && (i.properties.direction ?? 'input') === 'input')
    .map((i) => i.properties.name ?? i.refDes);
  const stimLines = inputPortNames.map((nm, idx) => {
    const half = 2 + idx * 2;
    return `V_${nm} ${nm} 0 PULSE(0 1.8 0 50p 50p ${half}n ${half * 2}n)`;
  });
  const fallbackStim =
    stimLines.length > 0
      ? stimLines
      : [
          ...(portNames.has('A') ? ['Va_sim A 0 PULSE(0 1.8 0 50p 50p 2n 4n)'] : []),
          ...(portNames.has('B') ? ['Vb_sim B 0 DC 1.8'] : []),
        ];

  const fullSpiceSimText = [
    spiceText,
    '',
    ...extraSimLines,
    `Xtop ${subcktPorts.join(' ')} ${sheet.name}`,
    'Vdd_sim VDD 0 DC 1.8',
    'Vss_sim VSS 0 DC 0',
    ...fallbackStim,
    '.tran 50p 8n',
    '.end',
  ].join('\n');

  return {
    netlist: {
      cellName: sheet.name,
      ports: subcktPorts,
      devices,
      nets,
      parasiticsEnabled: false,
      spiceText,
      elapsedMs: 1,
    },
    fullSpiceSimText,
    ercIssues,
    wireNetMap,
  };
}
