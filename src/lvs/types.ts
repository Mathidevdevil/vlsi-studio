/**
 * Layout-versus-Schematic (LVS) comparison types.
 * Zero DOM or React dependencies.
 */

import type { Rect } from '../core';

export interface LvsMismatchItem {
  readonly id: string;
  readonly kind:
    | 'device_count'
    | 'net_count'
    | 'port_mismatch'
    | 'unmatched_layout_device'
    | 'unmatched_schematic_device'
    | 'unmatched_layout_net'
    | 'unmatched_schematic_net'
    | 'sizing_mismatch'
    | 'short_suspect'
    | 'open_suspect';
  readonly message: string;
  readonly layoutDeviceId?: string;
  readonly schematicDeviceId?: string;
  readonly layoutNetName?: string;
  readonly schematicNetName?: string;
  readonly layoutBBox?: Rect;
}

export interface LvsMatchedPair {
  readonly layoutDeviceId: string;
  readonly schematicDeviceId: string;
  readonly type: 'nmos' | 'pmos';
  readonly wLayoutNm: number;
  readonly wSchematicNm: number;
  readonly lLayoutNm: number;
  readonly lSchematicNm: number;
  readonly layoutBBox: Rect;
}

export interface LvsReport {
  readonly status: 'MATCH' | 'MISMATCH';
  readonly layoutCounts: {
    readonly devices: number;
    readonly nets: number;
    readonly ports: number;
  };
  readonly schematicCounts: {
    readonly devices: number;
    readonly nets: number;
    readonly ports: number;
  };
  readonly matchedDevices: readonly LvsMatchedPair[];
  readonly mismatches: readonly LvsMismatchItem[];
  readonly elapsedMs: number;
}
