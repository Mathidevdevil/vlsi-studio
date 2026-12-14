import * as Comlink from 'comlink';
import { synthesizeVerilogWithYosys } from '../rtl2gds/synth';
import type { SynthesizedNetlist } from '../rtl2gds/types';

export interface YosysWorkerApi {
  synthesize(verilogCode: string, topModule?: string): Promise<SynthesizedNetlist>;
}

const api: YosysWorkerApi = {
  synthesize(verilogCode, topModule) {
    return synthesizeVerilogWithYosys(verilogCode, topModule);
  },
};

Comlink.expose(api);
