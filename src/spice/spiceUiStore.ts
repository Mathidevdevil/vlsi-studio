import { create } from 'zustand';
import type { SimulationResult } from './types';

interface SpiceUiStore {
  lastResult: SimulationResult | null;
  shortChannel: boolean;
  setLastResult: (res: SimulationResult | null) => void;
  setShortChannel: (val: boolean) => void;
}

export const useSpiceUiStore = create<SpiceUiStore>((set) => ({
  lastResult: null,
  shortChannel: false,
  setLastResult: (lastResult) => {
    set({ lastResult });
  },
  setShortChannel: (shortChannel) => {
    set({ shortChannel });
  },
}));
