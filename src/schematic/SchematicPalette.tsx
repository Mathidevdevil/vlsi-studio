import type { CustomSymbolDef, SymbolKind } from './types';

const PALETTE: ReadonlyArray<{ kind: SymbolKind; label: string }> = [
  { kind: 'nmos', label: 'NMOS' },
  { kind: 'pmos', label: 'PMOS' },
  { kind: 'res', label: 'Resistor' },
  { kind: 'cap', label: 'Capacitor' },
  { kind: 'ind', label: 'Inductor' },
  { kind: 'diode', label: 'Diode' },
  { kind: 'vsrc', label: 'V Source' },
  { kind: 'isrc', label: 'I Source' },
  { kind: 'gnd', label: 'GND' },
  { kind: 'vdd', label: 'VDD' },
  { kind: 'port', label: 'Port' },
];

interface SchematicPaletteProps {
  readonly placingKind: SymbolKind | null;
  readonly customSymbols: Readonly<Record<string, CustomSymbolDef>>;
  readonly onPlace: (kind: SymbolKind, subcktName?: string) => void;
}

export function SchematicPalette({ placingKind, customSymbols, onPlace }: SchematicPaletteProps) {
  return (
    <aside className="hidden space-y-1 overflow-y-auto border-r border-slate-800 bg-slate-900 p-2 text-xs md:col-span-2 md:block">
      <div className="mb-1 text-[10px] font-semibold uppercase text-slate-400">Symbols</div>
      {PALETTE.map((item) => (
        <button
          key={item.kind}
          type="button"
          onClick={() => {
            onPlace(item.kind);
          }}
          className={`w-full rounded px-2 py-1.5 text-left ${
            placingKind === item.kind ? 'bg-blue-600 text-white' : 'hover:bg-slate-800'
          }`}
        >
          {item.label}
        </button>
      ))}
      {Object.values(customSymbols).length > 0 && (
        <>
          <div className="mt-2 text-[10px] font-semibold uppercase text-slate-400">Subcircuits</div>
          {Object.values(customSymbols).map((sym) => (
            <button
              key={sym.name}
              type="button"
              onClick={() => {
                onPlace('subckt', sym.name);
              }}
              className="w-full rounded px-2 py-1.5 text-left font-mono hover:bg-slate-800"
            >
              {sym.name}
            </button>
          ))}
        </>
      )}
    </aside>
  );
}
