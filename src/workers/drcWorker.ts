import * as Comlink from 'comlink';
import type { Library, TechFile } from '../core';
import { runDrc } from '../drc/engine';
import type { DrcProgressCallback, DrcResult } from '../drc/types';

export interface DrcWorkerApi {
  runDrc(
    library: Library,
    cellName: string,
    tech: TechFile,
    onProgress?: DrcProgressCallback,
  ): DrcResult;
}

const api: DrcWorkerApi = {
  runDrc(library, cellName, tech, onProgress) {
    return runDrc(library, cellName, tech, onProgress);
  },
};

Comlink.expose(api);
