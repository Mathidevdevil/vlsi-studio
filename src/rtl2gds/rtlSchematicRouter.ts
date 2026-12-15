/**
 * Orthogonal Manhattan wire router and clean label placer for synthesized RTL schematics.
 * Zero DOM or React dependencies.
 */

import { getInstanceWorldPins } from '../schematic/symbols';
import type {
  CustomSymbolDef,
  SchematicInstance,
  SchematicNetLabel,
  SchematicSheet,
  WireSegment,
} from '../schematic/types';
import {
  MIN_SCH_COL_PITCH,
  SCH_OUTPUT_PINS,
  SCH_RAIL_PITCH,
  SCH_ROW_PITCH,
  SCH_START_X,
  SCH_START_Y,
  SCH_TRACK_PITCH,
  buildPlacementPlan,
  isPowerRtlNet,
  normalizeRtlNet,
} from './rtlSchematicPlacement';
import type { SynthesizedNetlist } from './types';

interface PinEndpoint {
  readonly col: number;
  readonly x: number;
  readonly y: number;
  readonly isDriver: boolean;
}

function mergeSegments(
  spans: Map<number, Array<[number, number]>>,
  isVertical: boolean,
  nextId: () => number,
): WireSegment[] {
  const out: WireSegment[] = [];
  for (const [coord, rawList] of spans.entries()) {
    const sorted = rawList
      .map(([a, b]): [number, number] => [Math.min(a, b), Math.max(a, b)])
      .filter(([a, b]) => b > a)
      .sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    if (sorted.length === 0) continue;
    const merged: Array<[number, number]> = [];
    for (const cur of sorted) {
      const last = merged[merged.length - 1];
      if (!last || cur[0] > last[1]) merged.push([cur[0], cur[1]]);
      else last[1] = Math.max(last[1], cur[1]);
    }
    for (const [a, b] of merged) {
      out.push(
        isVertical
          ? { id: `rw_${nextId()}`, x1: coord, y1: a, x2: coord, y2: b }
          : { id: `rw_${nextId()}`, x1: a, y1: coord, x2: b, y2: coord },
      );
    }
  }
  return out;
}

export function routeSynthesizedSchematic(
  netlist: SynthesizedNetlist,
  customSymbols: Readonly<Record<string, CustomSymbolDef>>,
): SchematicSheet {
  const plan = buildPlacementPlan(netlist);
  const instances: SchematicInstance[] = [];
  const labels: SchematicNetLabel[] = [];
  let seq = 0;
  const nextId = () => ++seq;

  const netPins = new Map<string, PinEndpoint[]>();
  const addPin = (rawNet: string, ep: PinEndpoint) => {
    const net = normalizeRtlNet(rawNet);
    if (!net) return;
    const list = netPins.get(net) ?? [];
    list.push(ep);
    netPins.set(net, list);
  };

  plan.inputs.forEach((p, idx) => {
    const x = plan.colX[0] ?? SCH_START_X;
    const y = SCH_START_Y + idx * SCH_ROW_PITCH;
    const inst: SchematicInstance = {
      id: `rtl_pi_${nextId()}`,
      refDes: `P_${p.name}`,
      kind: 'port',
      x,
      y,
      rotation: 0,
      mirrorX: false,
      properties: { name: p.name, direction: 'input' },
    };
    instances.push(inst);
    const pin = getInstanceWorldPins(inst, customSymbols)[0];
    if (pin) addPin(p.net, { col: 0, x: pin.x, y: pin.y, isDriver: true });
  });

  for (let c = 1; c <= plan.maxGateCol; c++) {
    const gx = plan.colX[c] ?? SCH_START_X + c * MIN_SCH_COL_PITCH;
    for (const meta of plan.gatesByCol.get(c) ?? []) {
      const inst: SchematicInstance = {
        id: `rtl_g_${nextId()}`,
        refDes: `U${meta.gateIdx + 1}`,
        kind: 'subckt',
        subcktName: meta.gate.type,
        x: gx,
        y: meta.y,
        rotation: 0,
        mirrorX: false,
        properties: { cell: meta.gate.type },
      };
      instances.push(inst);
      for (const pin of getInstanceWorldPins(inst, customSymbols)) {
        const net = meta.gate.pins[pin.name] ?? 'VSS';
        addPin(net, {
          col: meta.col,
          x: pin.x,
          y: pin.y,
          isDriver: SCH_OUTPUT_PINS.has(pin.name),
        });
      }
    }
  }

  const outX = plan.colX[plan.outCol] ?? SCH_START_X + plan.outCol * MIN_SCH_COL_PITCH;
  plan.sortedOutputs.forEach((p, idx) => {
    const y = SCH_START_Y + idx * SCH_ROW_PITCH;
    const inst: SchematicInstance = {
      id: `rtl_po_${nextId()}`,
      refDes: `P_${p.name}`,
      kind: 'port',
      x: outX,
      y,
      rotation: 180,
      mirrorX: false,
      properties: { name: p.name, direction: 'output' },
    };
    instances.push(inst);
    const pin = getInstanceWorldPins(inst, customSymbols)[0];
    if (pin) addPin(p.net, { col: plan.outCol, x: pin.x, y: pin.y, isDriver: false });
  });

  const bottomRailStart = SCH_START_Y + (plan.maxGridRows - 1) * SCH_ROW_PITCH + 80;
  let nextForwardLaneIdx = 0;
  let nextFeedbackLaneIdx = 0;
  const wires: WireSegment[] = [];

  const driverNetAtColY = new Map<string, string>();
  for (const [net, endpoints] of netPins.entries()) {
    if (isPowerRtlNet(net)) continue;
    for (const ep of endpoints) {
      if (ep.isDriver) driverNetAtColY.set(`${ep.col}:${ep.y}`, net);
    }
  }

  for (const [net, endpoints] of netPins.entries()) {
    if (isPowerRtlNet(net)) {
      for (const ep of endpoints) {
        const stubX = ep.isDriver ? ep.x + 20 : ep.x - 20;
        wires.push({ id: `rw_${nextId()}`, x1: ep.x, y1: ep.y, x2: stubX, y2: ep.y });
        labels.push({ id: `rl_${nextId()}`, x: stubX, y: ep.y, name: net });
      }
      continue;
    }

    if (endpoints.length < 2) continue;

    const driver = endpoints.find((e) => e.isDriver) ?? endpoints[0];
    if (!driver) continue;
    const loads = endpoints.filter((e) => e !== driver);

    const outTrackIdx = plan.netOutTrack.get(net) ?? 0;
    const txOut = (plan.channelStartX[driver.col] ?? driver.x + 40) + outTrackIdx * SCH_TRACK_PITCH;

    const vSpans = new Map<number, Array<[number, number]>>();
    const hSpans = new Map<number, Array<[number, number]>>();
    const addV = (x: number, y1: number, y2: number) => {
      if (y1 === y2) return;
      const list = vSpans.get(x) ?? [];
      list.push([y1, y2]);
      vSpans.set(x, list);
    };
    const addH = (y: number, x1: number, x2: number) => {
      if (x1 === x2) return;
      const list = hSpans.get(y) ?? [];
      list.push([x1, x2]);
      hSpans.set(y, list);
    };

    addH(driver.y, driver.x, txOut);

    const skipColLanes = new Map<number, number>();
    let netFeedbackLaneY: number | null = null;

    for (const load of loads) {
      const driverConflict = driverNetAtColY.get(`${driver.col}:${load.y}`);
      const canUseDirectChannel =
        load.col === driver.col + 1 && (!driverConflict || driverConflict === net);
      if (canUseDirectChannel) {
        addV(txOut, driver.y, load.y);
        addH(load.y, txOut, load.x);
      } else if (load.col >= driver.col + 1) {
        let laneY = skipColLanes.get(load.col);
        if (laneY === undefined) {
          laneY = 56 - nextForwardLaneIdx * SCH_RAIL_PITCH;
          nextForwardLaneIdx++;
          skipColLanes.set(load.col, laneY);
        }
        const entryCh = load.col - 1;
        const txIn =
          (plan.channelStartX[entryCh] ?? load.x - 40) +
          (plan.netInTrack.get(`${net}@${entryCh}`) ?? 0) * SCH_TRACK_PITCH;
        addV(txOut, driver.y, laneY);
        addH(laneY, txOut, txIn);
        addV(txIn, laneY, load.y);
        addH(load.y, txIn, load.x);
      } else {
        if (netFeedbackLaneY === null) {
          netFeedbackLaneY = bottomRailStart + nextFeedbackLaneIdx * SCH_RAIL_PITCH;
          nextFeedbackLaneIdx++;
        }
        const entryCh = Math.max(0, load.col - 1);
        const txIn =
          (plan.channelStartX[entryCh] ?? load.x - 40) +
          (plan.netInTrack.get(`${net}@${entryCh}`) ?? 0) * SCH_TRACK_PITCH;
        addV(txOut, driver.y, netFeedbackLaneY);
        addH(netFeedbackLaneY, txOut, txIn);
        addV(txIn, netFeedbackLaneY, load.y);
        addH(load.y, txIn, load.x);
      }
    }

    wires.push(...mergeSegments(hSpans, false, nextId), ...mergeSegments(vSpans, true, nextId));

    // One clean net label per net positioned just above its driver leader wire
    labels.push({
      id: `rl_${nextId()}`,
      x: Math.round((driver.x + Math.min(txOut, driver.x + 28)) / 2),
      y: driver.y,
      name: net,
    });
  }

  const powerRailY = bottomRailStart + Math.max(1, nextFeedbackLaneIdx) * SCH_RAIL_PITCH + 40;
  instances.push(
    {
      id: 'rtl_vdd',
      refDes: 'VDD',
      kind: 'vdd',
      x: SCH_START_X,
      y: powerRailY,
      rotation: 0,
      mirrorX: false,
      properties: {},
    },
    {
      id: 'rtl_gnd',
      refDes: 'GND',
      kind: 'gnd',
      x: SCH_START_X + 80,
      y: powerRailY,
      rotation: 0,
      mirrorX: false,
      properties: {},
    },
  );

  return {
    name: netlist.topModule,
    instances,
    wires,
    labels,
  };
}
