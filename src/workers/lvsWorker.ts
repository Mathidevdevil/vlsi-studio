import * as Comlink from 'comlink';
import type { ExtractedNetlist } from '../extract/types';
import { runLvsComparison, type LvsOptions } from '../lvs/lvsEngine';
import type { LvsReport } from '../lvs/types';

export interface LvsWorkerApi {
  compare(layout: ExtractedNetlist, schematic: ExtractedNetlist, options?: LvsOptions): LvsReport;
}

const api: LvsWorkerApi = {
  compare(layout, schematic, options) {
    return runLvsComparison(layout, schematic, options);
  },
};

Comlink.expose(api);
