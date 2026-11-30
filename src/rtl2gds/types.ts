/**
 * Pure RTL-to-GDS pipeline types. Zero DOM or React dependencies.
 */

import type { Cell, Rect } from '../core';
import type { DrcResult } from '../drc/types';

export type StdCellType = 'INV' | 'NAND2' | 'NOR2' | 'DFF';

export interface GateInstance {
  readonly id: string;
  readonly type: StdCellType;
  /** Pin name -> net name (e.g. { A: 'n1', Y: 'out' }). */
  readonly pins: Readonly<Record<string, string>>;
}

export interface SynthPort {
  readonly name: string;
  readonly direction: 'input' | 'output';
  readonly net: string;
}

export interface SynthesizedNetlist {
  readonly topModule: string;
  readonly ports: readonly SynthPort[];
  readonly gates: readonly GateInstance[];
  readonly cellCounts: Readonly<Record<StdCellType, number>>;
  readonly netCount: number;
  readonly engineUsed: 'yowasp-yosys' | 'fallback';
  readonly log: string;
}

export interface PlacedGate {
  readonly id: string;
  readonly type: StdCellType;
  readonly row: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly bbox: Rect;
  readonly pins: Readonly<Record<string, string>>;
}

export interface RoutedNetResult {
  readonly netName: string;
  readonly connected: boolean;
  readonly segments: number;
  readonly vias: number;
}

export interface PnrResult {
  readonly cell: Cell;
  readonly dffCell: Cell;
  readonly placedGates: readonly PlacedGate[];
  readonly routedNets: readonly RoutedNetResult[];
  readonly totalHpwlDbu: number;
  readonly drc: DrcResult;
  readonly log: readonly string[];
}
