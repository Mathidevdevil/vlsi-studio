import * as Comlink from 'comlink';
import type { SynthesizedNetlist } from '../rtl2gds/types';
import type { YosysWorkerApi } from './yosysWorker';

/**
 * Runs @yowasp/yosys inside a dedicated, ephemeral Web Worker so the 68 MB Wasm binary
 * is never imported on the main UI thread or retained in tab memory.
 */
export async function runYosysWorker(
  verilogCode: string,
  topModule?: string,
  timeoutMs = 25_000,
): Promise<SynthesizedNetlist> {
  if (typeof Worker === 'undefined') {
    const { synthesizeVerilogWithYosys } = await import('../rtl2gds/synth');
    return synthesizeVerilogWithYosys(verilogCode, topModule);
  }
  const worker = new Worker(new URL('./yosysWorker.ts', import.meta.url), { type: 'module' });
  const remote = Comlink.wrap<YosysWorkerApi>(worker);
  let timer = 0;
  try {
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = self.setTimeout(() => {
        reject(new Error('Yosys WASM synthesis timed out (25s). Try simplifying your RTL module.'));
      }, timeoutMs);
    });
    return await Promise.race([remote.synthesize(verilogCode, topModule), timeoutPromise]);
  } finally {
    if (timer) self.clearTimeout(timer);
    worker.terminate();
  }
}
