/**
 * SPICE AST, simulation results, and pluggable SpiceEngineAdapter interface.
 * Zero DOM or React dependencies.
 */

export type WaveformSpec =
  | { readonly kind: 'dc'; readonly value: number }
  | {
      readonly kind: 'pulse';
      readonly v1: number;
      readonly v2: number;
      readonly td: number;
      readonly tr: number;
      readonly tf: number;
      readonly pw: number;
      readonly per: number;
    }
  | {
      readonly kind: 'sin';
      readonly vo: number;
      readonly va: number;
      readonly freq: number;
      readonly td: number;
      readonly theta: number;
    }
  | {
      readonly kind: 'pwl';
      readonly points: ReadonlyArray<{ readonly t: number; readonly v: number }>;
    };

export interface SourceSpec {
  readonly dc: number;
  readonly acMag: number;
  readonly acPhaseDeg: number;
  readonly waveform: WaveformSpec;
}

export type SpiceElement =
  | {
      readonly kind: 'R';
      readonly name: string;
      readonly n1: string;
      readonly n2: string;
      readonly value: number;
    }
  | {
      readonly kind: 'C';
      readonly name: string;
      readonly n1: string;
      readonly n2: string;
      readonly value: number;
      readonly ic?: number;
    }
  | {
      readonly kind: 'L';
      readonly name: string;
      readonly n1: string;
      readonly n2: string;
      readonly value: number;
      readonly ic?: number;
    }
  | {
      readonly kind: 'V';
      readonly name: string;
      readonly nPlus: string;
      readonly nMinus: string;
      readonly spec: SourceSpec;
    }
  | {
      readonly kind: 'I';
      readonly name: string;
      readonly nPlus: string;
      readonly nMinus: string;
      readonly spec: SourceSpec;
    }
  | {
      readonly kind: 'D';
      readonly name: string;
      readonly anode: string;
      readonly cathode: string;
      readonly model: string;
    }
  | {
      readonly kind: 'M';
      readonly name: string;
      readonly drain: string;
      readonly gate: string;
      readonly source: string;
      readonly body: string;
      readonly model: string;
      readonly w: number;
      readonly l: number;
      readonly as: number;
      readonly ad: number;
      readonly ps: number;
      readonly pd: number;
    }
  | {
      readonly kind: 'E';
      readonly name: string;
      readonly nOutPlus: string;
      readonly nOutMinus: string;
      readonly nInPlus: string;
      readonly nInMinus: string;
      readonly gain: number;
    }
  | {
      readonly kind: 'G';
      readonly name: string;
      readonly nOutPlus: string;
      readonly nOutMinus: string;
      readonly nInPlus: string;
      readonly nInMinus: string;
      readonly gm: number;
    };

export interface SubcktCall {
  readonly name: string;
  readonly nodes: readonly string[];
  readonly subcktName: string;
}

export interface SubcktDef {
  readonly name: string;
  readonly ports: readonly string[];
  readonly elements: readonly SpiceElement[];
  readonly calls: readonly SubcktCall[];
}

export interface SpiceModelDef {
  readonly name: string;
  readonly type: 'nmos' | 'pmos' | 'd';
  readonly params: Readonly<Record<string, number>>;
}

export type AnalysisCmd =
  | { readonly kind: 'op' }
  | {
      readonly kind: 'dc';
      readonly source: string;
      readonly start: number;
      readonly stop: number;
      readonly step: number;
    }
  | {
      readonly kind: 'tran';
      readonly tStep: number;
      readonly tStop: number;
      readonly tStart: number;
      readonly uic: boolean;
    }
  | {
      readonly kind: 'ac';
      readonly sweepType: 'dec' | 'lin' | 'oct';
      readonly points: number;
      readonly fStart: number;
      readonly fStop: number;
    }
  | {
      readonly kind: 'noise';
      readonly outNode: string;
      readonly refNode: string;
      readonly srcName: string;
      readonly sweepType: 'dec' | 'lin' | 'oct';
      readonly points: number;
      readonly fStart: number;
      readonly fStop: number;
    };

export interface MeasCmd {
  readonly analysis: 'tran' | 'dc' | 'ac';
  readonly name: string;
  readonly expression: string;
}

export interface ParsedCircuit {
  readonly title: string;
  readonly params: Readonly<Record<string, number>>;
  readonly models: Readonly<Record<string, SpiceModelDef>>;
  readonly elements: readonly SpiceElement[];
  readonly analyses: readonly AnalysisCmd[];
  readonly printVars: readonly string[];
  readonly measCmds: readonly MeasCmd[];
  readonly options: { readonly shortChannel?: boolean; readonly tempC?: number };
}

export interface TraceSeries {
  readonly name: string;
  readonly unit: string;
  readonly values: readonly number[];
  readonly phaseDeg?: readonly number[];
}

export interface MeasResult {
  readonly name: string;
  readonly value: number | null;
  readonly detail: string;
}

export interface SimulationProgress {
  readonly stage: string;
  readonly fraction: number;
}

export type SpiceProgressCallback = (progress: SimulationProgress) => void;

export interface SimulationOptions {
  readonly shortChannel?: boolean;
  readonly tempC?: number;
}

export interface SimulationResult {
  readonly title: string;
  readonly analysisKind: 'op' | 'dc' | 'tran' | 'ac' | 'noise';
  readonly xLabel: string;
  readonly xUnit: string;
  readonly xValues: readonly number[];
  readonly traces: readonly TraceSeries[];
  readonly opVoltages: Readonly<Record<string, number>>;
  readonly opBranchCurrents: Readonly<Record<string, number>>;
  readonly integratedNoiseVrms?: number;
  readonly measurements: readonly MeasResult[];
  readonly warnings: readonly string[];
  readonly elapsedMs: number;
}

export interface SpiceEngineAdapter {
  readonly name: string;
  simulate(
    netlistText: string,
    options?: SimulationOptions,
    onProgress?: SpiceProgressCallback,
  ): Promise<SimulationResult> | SimulationResult;
}
