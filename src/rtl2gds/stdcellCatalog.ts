/**
 * Standard cell catalog & layout geometry constants for Tier 1 RTL-to-GDS.
 * Zero DOM or React dependencies.
 */

import {
  buildInvCell,
  buildNand2Cell,
  buildNor2Cell,
  makeRect,
  type Cell,
  type Port,
  type Shape,
} from '../core';
import type { StdCellType } from './types';

export const CELL_HEIGHT = 4600;
export const CHANNEL_HEIGHT = 6000;
export const ROW_PITCH = CELL_HEIGHT + CHANNEL_HEIGHT;
export const CELL_GAP = 1000;
export const TRACK_PITCH = 800;

export function buildDffCell(): Cell {
  const width = 3600;
  const shapes: Shape[] = [
    { id: 'dff_pw', kind: 'rect', layer: 'pwell', rect: makeRect(0, 0, width, 2300) },
    { id: 'dff_nw', kind: 'rect', layer: 'nwell', rect: makeRect(0, 2300, width, CELL_HEIGHT) },
    {
      id: 'dff_vss',
      kind: 'rect',
      layer: 'metal1',
      rect: makeRect(0, 0, width, 400),
      netName: 'VSS',
    },
    {
      id: 'dff_vdd',
      kind: 'rect',
      layer: 'metal1',
      rect: makeRect(0, 4200, width, CELL_HEIGHT),
      netName: 'VDD',
    },
    {
      id: 'dff_co_vss',
      kind: 'rect',
      layer: 'contact',
      rect: makeRect(500, 90, 720, 310),
      netName: 'VSS',
    },
    {
      id: 'dff_co_vdd',
      kind: 'rect',
      layer: 'contact',
      rect: makeRect(500, 4290, 720, 4510),
      netName: 'VDD',
    },
    {
      id: 'dff_m_d',
      kind: 'rect',
      layer: 'metal1',
      rect: makeRect(660, 1980, 1100, 2420),
      netName: 'D',
    },
    {
      id: 'dff_m_clk',
      kind: 'rect',
      layer: 'metal1',
      rect: makeRect(1560, 1980, 2000, 2420),
      netName: 'CLK',
    },
    {
      id: 'dff_m_q',
      kind: 'rect',
      layer: 'metal1',
      rect: makeRect(2460, 1980, 2900, 2420),
      netName: 'Q',
    },
  ];
  const ports: Port[] = [
    {
      id: 'dff_p_vss',
      name: 'VSS',
      layer: 'metal1',
      rect: makeRect(0, 0, width, 400),
      direction: 'power',
    },
    {
      id: 'dff_p_vdd',
      name: 'VDD',
      layer: 'metal1',
      rect: makeRect(0, 4200, width, CELL_HEIGHT),
      direction: 'power',
    },
    {
      id: 'dff_p_d',
      name: 'D',
      layer: 'metal1',
      rect: makeRect(660, 1980, 1100, 2420),
      direction: 'input',
    },
    {
      id: 'dff_p_clk',
      name: 'CLK',
      layer: 'metal1',
      rect: makeRect(1560, 1980, 2000, 2420),
      direction: 'input',
    },
    {
      id: 'dff_p_q',
      name: 'Q',
      layer: 'metal1',
      rect: makeRect(2460, 1980, 2900, 2420),
      direction: 'output',
    },
  ];
  return { name: 'DFF', shapes, instances: [], labels: [], ports, revision: 0 };
}

export function getStdCellCatalog(): Record<StdCellType, { cell: Cell; width: number }> {
  return {
    INV: { cell: buildInvCell(), width: 2150 },
    NAND2: { cell: buildNand2Cell(), width: 3000 },
    NOR2: { cell: buildNor2Cell(), width: 3000 },
    DFF: { cell: buildDffCell(), width: 3600 },
  };
}
