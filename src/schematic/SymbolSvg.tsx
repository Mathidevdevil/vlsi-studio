import { getInstanceWorldPins } from './symbols';
import type { CustomSymbolDef, SchematicInstance } from './types';

interface SymbolSvgProps {
  readonly inst: SchematicInstance;
  readonly selected: boolean;
  readonly hovered?: boolean;
  readonly showDetail?: boolean;
  readonly customSymbols: Readonly<Record<string, CustomSymbolDef>>;
}

export function SymbolSvg({
  inst,
  selected,
  hovered = false,
  showDetail = true,
  customSymbols,
}: SymbolSvgProps) {
  const stroke = selected ? '#38bdf8' : hovered ? '#7dd3fc' : '#e2e8f0';
  const pins = getInstanceWorldPins(
    { ...inst, x: 0, y: 0, rotation: 0, mirrorX: false },
    customSymbols,
  );
  const transform = `translate(${inst.x}, ${inst.y}) rotate(${inst.rotation}) scale(1, ${inst.mirrorX ? -1 : 1})`;

  return (
    <g transform={transform} className="cursor-pointer select-none">
      <rect x={-38} y={-38} width={76} height={76} fill="transparent" />

      {(inst.kind === 'nmos' || inst.kind === 'pmos') && (
        <g stroke={stroke} strokeWidth={2} fill="none">
          <line x1={-40} y1={0} x2={-14} y2={0} />
          <line x1={-14} y1={-18} x2={-14} y2={18} />
          <line x1={-6} y1={-22} x2={-6} y2={22} />
          <line x1={-6} y1={-16} x2={20} y2={-16} />
          <line x1={20} y1={-16} x2={20} y2={-40} />
          <line x1={-6} y1={16} x2={20} y2={16} />
          <line x1={20} y1={16} x2={20} y2={40} />
          <line x1={-6} y1={0} x2={40} y2={0} />
          {inst.kind === 'pmos' && <circle cx={-19} cy={0} r={4} fill="#0f172a" />}
        </g>
      )}

      {inst.kind === 'res' && (
        <polyline
          points="0,-40 0,-22 -10,-16 10,-6 -10,4 10,14 -10,22 0,26 0,40"
          fill="none"
          stroke={stroke}
          strokeWidth={2}
        />
      )}

      {inst.kind === 'cap' && (
        <g stroke={stroke} strokeWidth={2} fill="none">
          <line x1={0} y1={-40} x2={0} y2={-6} />
          <line x1={-16} y1={-6} x2={16} y2={-6} />
          <line x1={-16} y1={6} x2={16} y2={6} />
          <line x1={0} y1={6} x2={0} y2={40} />
        </g>
      )}

      {inst.kind === 'ind' && (
        <path
          d="M0,-40 L0,-24 A8,8 0 0,1 0,-8 A8,8 0 0,1 0,8 A8,8 0 0,1 0,24 L0,40"
          fill="none"
          stroke={stroke}
          strokeWidth={2}
        />
      )}

      {inst.kind === 'diode' && (
        <g stroke={stroke} strokeWidth={2} fill="none">
          <line x1={0} y1={-40} x2={0} y2={40} />
          <polygon points="-14,-12 14,-12 0,12" fill="#0f172a" />
          <line x1={-14} y1={12} x2={14} y2={12} />
        </g>
      )}

      {(inst.kind === 'vsrc' || inst.kind === 'isrc') && (
        <g stroke={stroke} strokeWidth={2} fill="none">
          <line x1={0} y1={-40} x2={0} y2={-18} />
          <circle cx={0} cy={0} r={18} fill="#0f172a" />
          <line x1={0} y1={18} x2={0} y2={40} />
          <text x={0} y={4} textAnchor="middle" fill={stroke} stroke="none" fontSize={12}>
            {inst.kind === 'vsrc' ? 'V' : 'I'}
          </text>
        </g>
      )}

      {inst.kind === 'gnd' && (
        <g stroke={stroke} strokeWidth={2} fill="none">
          <line x1={0} y1={-20} x2={0} y2={0} />
          <line x1={-16} y1={0} x2={16} y2={0} />
          <line x1={-10} y1={7} x2={10} y2={7} />
          <line x1={-4} y1={14} x2={4} y2={14} />
        </g>
      )}

      {inst.kind === 'vdd' && (
        <g stroke="#f59e0b" strokeWidth={2} fill="none">
          <line x1={0} y1={20} x2={0} y2={-4} />
          <line x1={-14} y1={-4} x2={14} y2={-4} />
          <text x={0} y={-10} textAnchor="middle" fill="#fbbf24" stroke="none" fontSize={10}>
            VDD
          </text>
        </g>
      )}

      {inst.kind === 'port' && (
        <g stroke="#34d399" strokeWidth={2} fill="none">
          <polygon points="-32,-12 14,-12 28,0 14,12 -32,12" fill="#064e3b" />
          <line x1={28} y1={0} x2={40} y2={0} />
          <text x={-6} y={4} textAnchor="middle" fill="#6ee7b7" stroke="none" fontSize={11}>
            {inst.properties.name ?? inst.refDes}
          </text>
        </g>
      )}

      {inst.kind === 'subckt' && (
        <g stroke={stroke} strokeWidth={2} fill="#1e293b">
          <rect x={-30} y={-30} width={60} height={60} rx={4} />
          <text x={0} y={4} textAnchor="middle" fill={stroke} stroke="none" fontSize={10}>
            {inst.subcktName ?? inst.refDes}
          </text>
        </g>
      )}

      {showDetail &&
        pins.map((p) => <circle key={p.name} cx={p.x} cy={p.y} r={3} fill="#fbbf24" />)}

      {showDetail && inst.kind !== 'gnd' && inst.kind !== 'vdd' && inst.kind !== 'port' && (
        <text x={-34} y={-26} fill="#94a3b8" fontSize={10} className="font-mono">
          {inst.refDes}
        </text>
      )}
    </g>
  );
}
