import * as Comlink from 'comlink';
import type { Library, TechFile } from '../core';
import { extractCellNetlist } from '../extract/extractor';
import type { ExtractedNetlist } from '../extract/types';

export interface ExtractWorkerApi {
  extract(
    library: Library,
    cellName: string,
    tech: TechFile,
    includeParasitics: boolean,
  ): ExtractedNetlist;
}

const api: ExtractWorkerApi = {
  extract(library, cellName, tech, includeParasitics) {
    return extractCellNetlist(library, cellName, tech, includeParasitics);
  },
};

Comlink.expose(api);
