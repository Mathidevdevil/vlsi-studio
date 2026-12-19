import {
  Activity,
  ArrowDownToLine,
  BatteryCharging,
  Box,
  CircleDot,
  Cpu,
  Disc,
  Gauge,
  Radio,
  Zap,
} from 'lucide-react';
import type { CustomSymbolDef, SymbolKind } from './types';

const PALETTE: ReadonlyArray<{
  kind: SymbolKind;
  label: string;
  tag: string;
  icon: typeof Cpu;
}> = [
  { kind: 'nmos', label: 'NMOS', tag: 'M', icon: Cpu },
  { kind: 'pmos', label: 'PMOS', tag: 'M', icon: Cpu },
  { kind: 'res', label: 'Resistor', tag: 'R', icon: Activity },
  { kind: 'cap', label: 'Capacitor', tag: 'C', icon: Disc },
  { kind: 'ind', label: 'Inductor', tag: 'L', icon: Radio },
  { kind: 'diode', label: 'Diode', tag: 'D', icon: Zap },
  { kind: 'vsrc', label: 'V Source', tag: 'V', icon: BatteryCharging },
  { kind: 'isrc', label: 'I Source', tag: 'I', icon: Gauge },
  { kind: 'gnd', label: 'GND', tag: '0', icon: ArrowDownToLine },
  { kind: 'vdd', label: 'VDD', tag: '+', icon: Zap },
  { kind: 'port', label: 'Port', tag: 'P', icon: CircleDot },
];

interface SchematicPaletteProps {
  readonly placingKind: SymbolKind | null;
  readonly customSymbols: Readonly<Record<string, CustomSymbolDef>>;
  readonly onPlace: (kind: SymbolKind, subcktName?: string) => void;
}

export function SchematicPalette({ placingKind, customSymbols, onPlace }: SchematicPaletteProps) {
  return (
    <aside className="eda-panel hidden space-y-1.5 overflow-y-auto border-r p-2.5 text-xs select-none md:col-span-2 md:block">
      <div className="eda-muted px-1 text-[10px] font-semibold uppercase tracking-wider">
        Components
      </div>
      <div className="space-y-0.5">
        {PALETTE.map((item) => {
          const Icon = item.icon;
          const active = placingKind === item.kind;
          return (
            <button
              key={item.kind}
              type="button"
              onClick={() => {
                onPlace(item.kind);
              }}
              className={`flex w-full items-center justify-between rounded-[2px] border px-2 py-1 text-left ${
                active ? 'eda-active-chip font-semibold' : 'eda-hover border-transparent'
              }`}
            >
              <span className="flex items-center gap-2 truncate text-[11.5px]">
                <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
                <span className="truncate">{item.label}</span>
              </span>
              <span className="eda-kbd shrink-0">{item.tag}</span>
            </button>
          );
        })}
      </div>

      {Object.values(customSymbols).length > 0 && (
        <div className="border-t border-[var(--vlsi-border)] pt-2.5">
          <div className="eda-muted mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider">
            Subcircuits
          </div>
          <div className="space-y-0.5">
            {Object.values(customSymbols).map((sym) => (
              <button
                key={sym.name}
                type="button"
                onClick={() => {
                  onPlace('subckt', sym.name);
                }}
                className="eda-hover flex w-full items-center gap-2 rounded-[2px] px-2 py-1 text-left font-mono text-[11px]"
              >
                <Box className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                <span className="truncate">{sym.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
