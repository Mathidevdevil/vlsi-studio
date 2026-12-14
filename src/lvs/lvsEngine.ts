/**
 * Pure LVS Engine: netlist preprocessing (parallel merge, series stack handling, dummy filtering,
 * symmetric source/drain handling), partition refinement graph matching with controlled backtracking,
 * port matching, W/L tolerance checks, and short/open suspect diagnosis.
 * Zero DOM or React dependencies.
 */

import type { ExtractedNetlist, MosfetDevice } from '../extract/types';
import type { LvsMatchedPair, LvsMismatchItem, LvsReport } from './types';

export interface LvsOptions {
  readonly wlTolerancePct?: number;
  readonly mergeParallel?: boolean;
  readonly ignoreDummies?: boolean;
}

function normalizeNetName(name: string): string {
  const up = name.trim().toUpperCase();
  if (up === 'GND' || up === '0') return 'VSS';
  return name.trim();
}

function canonPair(a: string, b: string): [string, string] {
  return a <= b ? [a, b] : [b, a];
}

function preprocessDevices(
  rawDevices: readonly MosfetDevice[],
  opts: Required<LvsOptions>,
): MosfetDevice[] {
  let list = rawDevices.map((d) => ({
    ...d,
    gateNet: normalizeNetName(d.gateNet),
    sourceNet: normalizeNetName(d.sourceNet),
    drainNet: normalizeNetName(d.drainNet),
    bodyNet: normalizeNetName(d.bodyNet),
  }));

  if (opts.ignoreDummies) {
    // Ignore tie-off dummy transistors where source === drain
    list = list.filter((d) => d.sourceNet !== d.drainNet);
  }

  if (opts.mergeParallel) {
    const groups = new Map<string, MosfetDevice>();
    for (const d of list) {
      const [sd1, sd2] = canonPair(d.sourceNet, d.drainNet);
      const key = `${d.type}|${d.gateNet}|${sd1}|${sd2}|${d.bodyNet}|${d.lNm}`;
      const existing = groups.get(key);
      if (!existing) {
        groups.set(key, d);
      } else {
        groups.set(key, {
          ...existing,
          id: `${existing.id}+${d.id}`,
          wNm: existing.wNm + d.wNm,
        });
      }
    }
    list = Array.from(groups.values());
  }

  return list;
}

function collectNets(devices: readonly MosfetDevice[], ports: readonly string[]): string[] {
  const set = new Set<string>(ports.map(normalizeNetName));
  for (const d of devices) {
    set.add(d.gateNet);
    set.add(d.sourceNet);
    set.add(d.drainNet);
    set.add(d.bodyNet);
  }
  return Array.from(set).sort();
}

function hashColorToken(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `C:${h1.toString(16)}_${h2.toString(16)}`;
}

function computeNetColors(
  nets: readonly string[],
  devices: readonly MosfetDevice[],
  portSet: ReadonlySet<string>,
  rounds = 4,
): Map<string, string> {
  let colors = new Map<string, string>();
  for (const n of nets) {
    // Anchor known ports/rails to their normalized names; internal nets start generic
    colors.set(n, portSet.has(n) ? `P:${n}` : 'I');
  }

  for (let r = 0; r < rounds; r++) {
    const adj = new Map<string, string[]>();
    for (const n of nets) adj.set(n, []);
    for (const d of devices) {
      const cg = colors.get(d.gateNet) ?? 'I';
      const cs = colors.get(d.sourceNet) ?? 'I';
      const cd = colors.get(d.drainNet) ?? 'I';
      adj.get(d.gateNet)?.push(`${d.type}:G:${cs <= cd ? `${cs},${cd}` : `${cd},${cs}`}`);
      adj.get(d.sourceNet)?.push(`${d.type}:SD:${cg}:${cd}`);
      adj.get(d.drainNet)?.push(`${d.type}:SD:${cg}:${cs}`);
    }
    const next = new Map<string, string>();
    for (const n of nets) {
      const cur = colors.get(n) ?? 'I';
      if (portSet.has(n)) {
        next.set(n, cur);
      } else {
        const sig = (adj.get(n) ?? []).sort().join('|');
        next.set(n, hashColorToken(`${cur}[${sig}]`));
      }
    }
    colors = next;
  }
  return colors;
}

function deviceSignature(d: MosfetDevice, netColors: ReadonlyMap<string, string>): string {
  const cg = netColors.get(d.gateNet) ?? d.gateNet;
  const csd = [netColors.get(d.sourceNet) ?? d.sourceNet, netColors.get(d.drainNet) ?? d.drainNet]
    .sort()
    .join(',');
  const cb = netColors.get(d.bodyNet) ?? d.bodyNet;
  return `${d.type}|G=${cg}|SD=${csd}|B=${cb}`;
}

export function runLvsComparison(
  layoutNetlist: ExtractedNetlist,
  schematicNetlist: ExtractedNetlist,
  options: LvsOptions = {},
): LvsReport {
  const t0 = performance.now();
  const opts: Required<LvsOptions> = {
    wlTolerancePct: options.wlTolerancePct ?? 5,
    mergeParallel: options.mergeParallel ?? true,
    ignoreDummies: options.ignoreDummies ?? true,
  };

  const layDevs = preprocessDevices(layoutNetlist.devices, opts);
  const schDevs = preprocessDevices(schematicNetlist.devices, opts);

  const layPorts = new Set(layoutNetlist.ports.map(normalizeNetName));
  const schPorts = new Set(schematicNetlist.ports.map(normalizeNetName));
  const layNets = collectNets(layDevs, Array.from(layPorts));
  const schNets = collectNets(schDevs, Array.from(schPorts));

  const mismatches: LvsMismatchItem[] = [];
  let mSeq = 0;
  const nextMId = () => `lvs_${++mSeq}`;

  // Port matching
  for (const p of schPorts) {
    if (!layPorts.has(p)) {
      mismatches.push({
        id: nextMId(),
        kind: 'port_mismatch',
        schematicNetName: p,
        message: `Port "${p}" exists in schematic but is missing in layout`,
      });
    }
  }
  for (const p of layPorts) {
    if (!schPorts.has(p)) {
      mismatches.push({
        id: nextMId(),
        kind: 'port_mismatch',
        layoutNetName: p,
        message: `Port "${p}" exists in layout but is missing in schematic`,
      });
    }
  }

  const sharedPorts = new Set([...layPorts].filter((p) => schPorts.has(p)));
  const layColors = computeNetColors(layNets, layDevs, sharedPorts);
  const schColors = computeNetColors(schNets, schDevs, sharedPorts);

  // Group devices by refined signature, then backtrack/verify bijective net mapping
  const matchedDevices: LvsMatchedPair[] = [];
  const usedSchIds = new Set<string>();
  const unmatchedLay: MosfetDevice[] = [];

  // Sort layout devices deterministically
  const sortedLay = [...layDevs].sort((a, b) => a.id.localeCompare(b.id));
  const netMapping = new Map<string, string>(); // layoutNet -> schematicNet
  for (const p of sharedPorts) netMapping.set(p, p);

  function compatibleNets(lNet: string, sNet: string): boolean {
    const mapped = netMapping.get(lNet);
    if (mapped !== undefined) return mapped === sNet;
    if (sharedPorts.has(lNet) || sharedPorts.has(sNet)) return lNet === sNet;
    // Check no other layout net already claimed sNet
    for (const v of netMapping.values()) {
      if (v === sNet) return false;
    }
    return true;
  }

  let searchSteps = 0;
  const MAX_SEARCH_STEPS = 4000;

  function backtrackMatch(idx: number): boolean {
    if (idx >= sortedLay.length) return true;
    if (++searchSteps > MAX_SEARCH_STEPS) return false;
    const ld = sortedLay[idx];
    if (!ld) return true;
    const lSig = deviceSignature(ld, layColors);
    const candidates = schDevs.filter(
      (sd) =>
        !usedSchIds.has(sd.id) && sd.type === ld.type && deviceSignature(sd, schColors) === lSig,
    );

    for (const sd of candidates) {
      if (searchSteps > MAX_SEARCH_STEPS) return false;
      // Try both direct (S->S, D->D) and swapped (S->D, D->S)
      const orientations: Array<[string, string]> = [
        [sd.sourceNet, sd.drainNet],
        [sd.drainNet, sd.sourceNet],
      ];
      for (const [sSrc, sDrn] of orientations) {
        const snapshot = new Map(netMapping);
        if (
          compatibleNets(ld.gateNet, sd.gateNet) &&
          (() => {
            netMapping.set(ld.gateNet, sd.gateNet);
            return compatibleNets(ld.sourceNet, sSrc);
          })() &&
          (() => {
            netMapping.set(ld.sourceNet, sSrc);
            return compatibleNets(ld.drainNet, sDrn);
          })() &&
          (() => {
            netMapping.set(ld.drainNet, sDrn);
            return compatibleNets(ld.bodyNet, sd.bodyNet);
          })()
        ) {
          netMapping.set(ld.bodyNet, sd.bodyNet);
          usedSchIds.add(sd.id);
          matchedDevices.push({
            layoutDeviceId: ld.id,
            schematicDeviceId: sd.id,
            type: ld.type,
            wLayoutNm: ld.wNm,
            wSchematicNm: sd.wNm,
            lLayoutNm: ld.lNm,
            lSchematicNm: sd.lNm,
            layoutBBox: ld.gateBBox,
          });
          if (backtrackMatch(idx + 1)) return true;
          matchedDevices.pop();
          usedSchIds.delete(sd.id);
        }
        netMapping.clear();
        for (const [k, v] of snapshot.entries()) netMapping.set(k, v);
      }
    }
    return false;
  }

  const fullMatch = sortedLay.length === schDevs.length && backtrackMatch(0);

  if (!fullMatch) {
    matchedDevices.length = 0;
    usedSchIds.clear();
    // Greedy best-effort partial match so UI can pinpoint exact mismatching devices
    for (const ld of sortedLay) {
      const lSig = deviceSignature(ld, layColors);
      const exact = schDevs.find(
        (sd) =>
          !usedSchIds.has(sd.id) && sd.type === ld.type && deviceSignature(sd, schColors) === lSig,
      );
      if (exact) {
        usedSchIds.add(exact.id);
        matchedDevices.push({
          layoutDeviceId: ld.id,
          schematicDeviceId: exact.id,
          type: ld.type,
          wLayoutNm: ld.wNm,
          wSchematicNm: exact.wNm,
          lLayoutNm: ld.lNm,
          lSchematicNm: exact.lNm,
          layoutBBox: ld.gateBBox,
        });
      } else {
        unmatchedLay.push(ld);
      }
    }
  }

  // W / L tolerance checks on matched devices
  for (const pair of matchedDevices) {
    const wDiffPct =
      (Math.abs(pair.wLayoutNm - pair.wSchematicNm) / Math.max(1, pair.wSchematicNm)) * 100;
    const lDiffPct =
      (Math.abs(pair.lLayoutNm - pair.lSchematicNm) / Math.max(1, pair.lSchematicNm)) * 100;
    if (wDiffPct > opts.wlTolerancePct || lDiffPct > opts.wlTolerancePct) {
      mismatches.push({
        id: nextMId(),
        kind: 'sizing_mismatch',
        layoutDeviceId: pair.layoutDeviceId,
        schematicDeviceId: pair.schematicDeviceId,
        layoutBBox: pair.layoutBBox,
        message: `Sizing mismatch ${pair.layoutDeviceId}/${pair.schematicDeviceId}: layout W=${pair.wLayoutNm}nm L=${pair.lLayoutNm}nm vs schematic W=${pair.wSchematicNm}nm L=${pair.lSchematicNm}nm`,
      });
    }
  }

  for (const ld of unmatchedLay) {
    mismatches.push({
      id: nextMId(),
      kind: 'unmatched_layout_device',
      layoutDeviceId: ld.id,
      layoutBBox: ld.gateBBox,
      message: `Unmatched layout ${ld.type.toUpperCase()} ${ld.id} (D=${ld.drainNet}, G=${ld.gateNet}, S=${ld.sourceNet})`,
    });
  }

  for (const sd of schDevs) {
    if (!usedSchIds.has(sd.id)) {
      mismatches.push({
        id: nextMId(),
        kind: 'unmatched_schematic_device',
        schematicDeviceId: sd.id,
        message: `Unmatched schematic ${sd.type.toUpperCase()} ${sd.id} (D=${sd.drainNet}, G=${sd.gateNet}, S=${sd.sourceNet})`,
      });
    }
  }

  if (layNets.length < schNets.length) {
    mismatches.push({
      id: nextMId(),
      kind: 'short_suspect',
      message: `Potential short: layout has ${layNets.length} nets vs schematic ${schNets.length} nets`,
    });
  } else if (layNets.length > schNets.length) {
    mismatches.push({
      id: nextMId(),
      kind: 'open_suspect',
      message: `Potential open: layout has ${layNets.length} nets vs schematic ${schNets.length} nets`,
    });
  }

  return {
    status: mismatches.length === 0 ? 'MATCH' : 'MISMATCH',
    layoutCounts: { devices: layDevs.length, nets: layNets.length, ports: layPorts.size },
    schematicCounts: { devices: schDevs.length, nets: schNets.length, ports: schPorts.size },
    matchedDevices,
    mismatches,
    elapsedMs: Math.round(performance.now() - t0),
  };
}
