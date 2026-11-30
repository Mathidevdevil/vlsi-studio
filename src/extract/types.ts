/**
 * Shared structured netlist types used by Layout Extraction (Phase 4) and Schematic/LVS (Phase 6).
 * Zero DOM or React dependencies.
 */

import type { LayerId, Rect } from '../core';

export interface MosfetDevice {
  readonly id: string;
  readonly type: 'nmos' | 'pmos';
  readonly wNm: number;
  readonly lNm: number;
  readonly gateNet: string;
  readonly sourceNet: string;
  readonly drainNet: string;
  readonly bodyNet: string;
  readonly asUm2: number;
  readonly adUm2: number;
  readonly psUm: number;
  readonly pdUm: number;
  readonly gateBBox: Rect;
}

export interface NetShapeRef {
  readonly layer: LayerId;
  readonly rect: Rect;
}

export interface ExtractedNet {
  readonly name: string;
  readonly isPower: boolean;
  readonly isPort: boolean;
  readonly shapes: readonly NetShapeRef[];
  readonly totalCapFf: number;
  readonly totalResOhm: number;
}

export interface ExtractedNetlist {
  readonly cellName: string;
  readonly ports: readonly string[];
  readonly devices: readonly MosfetDevice[];
  readonly nets: readonly ExtractedNet[];
  readonly parasiticsEnabled: boolean;
  readonly spiceText: string;
  readonly elapsedMs: number;
}
