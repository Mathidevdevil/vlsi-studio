import * as Comlink from 'comlink';
import type { Library, TechFile } from '../core';
import { runDrc } from '../drc/engine';
import type { DrcProgressCallback, DrcResult } from '../drc/types';
import type { DrcWorkerApi } from './drcWorker';

let workerProxy: Comlink.Remote<DrcWorkerApi> | null = null;

function getDrcWorker(): Comlink.Remote<DrcWorkerApi> | null {
  if (typeof Worker === 'undefined') return null;
  if (!workerProxy) {
    const worker = new Worker(new URL('./drcWorker.ts', import.meta.url), { type: 'module' });
    workerProxy = Comlink.wrap<DrcWorkerApi>(worker);
  }
  return workerProxy;
}

export async function runDrcAsync(
  library: Library,
  cellName: string,
  tech: TechFile,
  onProgress?: DrcProgressCallback,
): Promise<DrcResult> {
  const remote = getDrcWorker();
  if (!remote) {
    return runDrc(library, cellName, tech, onProgress);
  }
  const proxiedCb = onProgress ? Comlink.proxy(onProgress) : undefined;
  return remote.runDrc(library, cellName, tech, proxiedCb);
}
