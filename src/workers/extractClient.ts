import * as Comlink from 'comlink';
import type { Library, TechFile } from '../core';
import { extractCellNetlist } from '../extract/extractor';
import type { ExtractedNetlist } from '../extract/types';
import type { ExtractWorkerApi } from './extractWorker';

let workerProxy: Comlink.Remote<ExtractWorkerApi> | null = null;

function getExtractWorker(): Comlink.Remote<ExtractWorkerApi> | null {
  if (typeof Worker === 'undefined') return null;
  if (!workerProxy) {
    const worker = new Worker(new URL('./extractWorker.ts', import.meta.url), { type: 'module' });
    workerProxy = Comlink.wrap<ExtractWorkerApi>(worker);
  }
  return workerProxy;
}

export async function extractCellNetlistAsync(
  library: Library,
  cellName: string,
  tech: TechFile,
  includeParasitics: boolean,
): Promise<ExtractedNetlist> {
  const remote = getExtractWorker();
  if (!remote) {
    return extractCellNetlist(library, cellName, tech, includeParasitics);
  }
  return remote.extract(library, cellName, tech, includeParasitics);
}
