import * as Comlink from 'comlink';
import { defaultSpiceEngine } from '../spice/engine';
import type { SimulationOptions, SimulationResult, SpiceProgressCallback } from '../spice/types';

export interface SpiceWorkerApi {
  simulate(
    netlistText: string,
    options?: SimulationOptions,
    onProgress?: SpiceProgressCallback,
  ): Promise<SimulationResult> | SimulationResult;
}

const api: SpiceWorkerApi = {
  simulate(netlistText, options, onProgress) {
    return defaultSpiceEngine.simulate(netlistText, options, onProgress);
  },
};

Comlink.expose(api);
