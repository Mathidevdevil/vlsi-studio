import * as Comlink from 'comlink';
import type { ExtractedNetlist } from '../extract/types';
import { runLvsComparison, type LvsOptions } from '../lvs/lvsEngine';
import type { LvsReport } from '../lvs/types';
import type { LvsWorkerApi } from './lvsWorker';

let workerProxy: Comlink.Remote<LvsWorkerApi> | null = null;

function getLvsWorker(): Comlink.Remote<LvsWorkerApi> | null {
  if (typeof Worker === 'undefined') return null;
  if (!workerProxy) {
    const worker = new Worker(new URL('./lvsWorker.ts', import.meta.url), { type: 'module' });
    workerProxy = Comlink.wrap<LvsWorkerApi>(worker);
  }
  return workerProxy;
}

export async function runLvsAsync(
  layout: ExtractedNetlist,
  schematic: ExtractedNetlist,
  options?: LvsOptions,
): Promise<LvsReport> {
  const remote = getLvsWorker();
  if (!remote) return runLvsComparison(layout, schematic, options);
  return remote.compare(layout, schematic, options);
}
