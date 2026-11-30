import * as Comlink from 'comlink';
import { defaultSpiceEngine } from '../spice/engine';
import type { SimulationOptions, SimulationResult, SpiceProgressCallback } from '../spice/types';
import type { SpiceWorkerApi } from './spiceWorker';

let workerProxy: Comlink.Remote<SpiceWorkerApi> | null = null;

function getSpiceWorker(): Comlink.Remote<SpiceWorkerApi> | null {
  if (typeof Worker === 'undefined') return null;
  if (!workerProxy) {
    const worker = new Worker(new URL('./spiceWorker.ts', import.meta.url), { type: 'module' });
    workerProxy = Comlink.wrap<SpiceWorkerApi>(worker);
  }
  return workerProxy;
}

export async function runSpiceAsync(
  netlistText: string,
  options?: SimulationOptions,
  onProgress?: SpiceProgressCallback,
): Promise<SimulationResult> {
  const remote = getSpiceWorker();
  if (!remote) {
    return defaultSpiceEngine.simulate(netlistText, options, onProgress);
  }
  const proxiedCb = onProgress ? Comlink.proxy(onProgress) : undefined;
  return remote.simulate(netlistText, options, proxiedCb);
}
