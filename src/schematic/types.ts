/**
 * Schematic composer data model (symbols, wires, labels, sheets, ERC issues).
 * Zero DOM or React dependencies.
 */

export type SymbolKind =
  | 'nmos'
  | 'pmos'
  | 'res'
  | 'cap'
  | 'ind'
  | 'diode'
  | 'vsrc'
  | 'isrc'
  | 'gnd'
  | 'vdd'
  | 'port'
  | 'subckt';

export interface SymbolPinDef {
  readonly name: string;
  readonly dx: number;
  readonly dy: number;
}

export interface SchematicInstance {
  readonly id: string;
  readonly refDes: string;
  readonly kind: SymbolKind;
  readonly x: number;
  readonly y: number;
  readonly rotation: 0 | 90 | 180 | 270;
  readonly mirrorX: boolean;
  readonly properties: Readonly<Record<string, string>>;
  readonly subcktName?: string;
}

export interface WireSegment {
  readonly id: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface SchematicNetLabel {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly name: string;
}

export interface CustomSymbolDef {
  readonly name: string;
  readonly pins: readonly SymbolPinDef[];
  readonly sheetName: string;
}

export interface SchematicSheet {
  readonly name: string;
  readonly instances: readonly SchematicInstance[];
  readonly wires: readonly WireSegment[];
  readonly labels: readonly SchematicNetLabel[];
}

export interface SchematicProject {
  readonly activeSheetName: string;
  readonly sheets: Readonly<Record<string, SchematicSheet>>;
  readonly customSymbols: Readonly<Record<string, CustomSymbolDef>>;
}

export interface ErcIssue {
  readonly id: string;
  readonly severity: 'error' | 'warning';
  readonly kind: 'floating_net' | 'unconnected_pin' | 'no_ground' | 'duplicate_name';
  readonly message: string;
  readonly x?: number;
  readonly y?: number;
}
