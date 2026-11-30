import { create } from 'zustand';
import { VERILOG_EXAMPLES } from './examples';
import type { PnrResult, SynthesizedNetlist } from './types';

export type StageStatus = 'idle' | 'running' | 'done' | 'error';

export interface SyncSummary {
  readonly cellName: string;
  readonly layoutShapes: number;
  readonly schGates: number;
  readonly schDevices: number;
}

interface Rtl2GdsStore {
  exampleId: string;
  verilog: string;
  topModule: string;
  backendUrl: string;
  autoSyncViews: boolean;
  liveAutoRun: boolean;
  stages: Record<'synth' | 'pnr' | 'drc', StageStatus>;
  synthRes: SynthesizedNetlist | null;
  pnrRes: PnrResult | null;
  syncSummary: SyncSummary | null;
  lastRunVerilog: string | null;
  logs: string[];
  errorMsg: string | null;
  setExampleId: (id: string) => void;
  setVerilog: (code: string) => void;
  setTopModule: (mod: string) => void;
  setBackendUrl: (url: string) => void;
  setAutoSyncViews: (val: boolean) => void;
  setLiveAutoRun: (val: boolean) => void;
  setStages: (stages: Record<'synth' | 'pnr' | 'drc', StageStatus>) => void;
  setSynthRes: (res: SynthesizedNetlist | null) => void;
  setPnrRes: (res: PnrResult | null) => void;
  setSyncSummary: (summary: SyncSummary | null) => void;
  setLastRunVerilog: (code: string | null) => void;
  setLogs: (logs: string[]) => void;
  appendLogs: (lines: readonly string[]) => void;
  setErrorMsg: (msg: string | null) => void;
}

const defaultEx = VERILOG_EXAMPLES[1] ?? VERILOG_EXAMPLES[0];

export const useRtl2GdsStore = create<Rtl2GdsStore>((set) => ({
  exampleId: defaultEx?.id ?? 'alu',
  verilog: defaultEx?.code ?? '',
  topModule: defaultEx?.topModule ?? 'alu2',
  backendUrl: '',
  autoSyncViews: true,
  liveAutoRun: true,
  stages: { synth: 'idle', pnr: 'idle', drc: 'idle' },
  synthRes: null,
  pnrRes: null,
  syncSummary: null,
  lastRunVerilog: null,
  logs: [],
  errorMsg: null,

  setExampleId: (exampleId) => {
    set({ exampleId });
  },
  setVerilog: (verilog) => {
    set({ verilog });
  },
  setTopModule: (topModule) => {
    set({ topModule });
  },
  setBackendUrl: (backendUrl) => {
    set({ backendUrl });
  },
  setAutoSyncViews: (autoSyncViews) => {
    set({ autoSyncViews });
  },
  setLiveAutoRun: (liveAutoRun) => {
    set({ liveAutoRun });
  },
  setStages: (stages) => {
    set({ stages });
  },
  setSynthRes: (synthRes) => {
    set({ synthRes });
  },
  setPnrRes: (pnrRes) => {
    set({ pnrRes });
  },
  setSyncSummary: (syncSummary) => {
    set({ syncSummary });
  },
  setLastRunVerilog: (lastRunVerilog) => {
    set({ lastRunVerilog });
  },
  setLogs: (logs) => {
    set({ logs });
  },
  appendLogs: (lines) => {
    set((s) => ({ logs: [...s.logs, ...lines] }));
  },
  setErrorMsg: (errorMsg) => {
    set({ errorMsg });
  },
}));
