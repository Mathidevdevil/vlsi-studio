import { useLayoutStore } from './layoutStore';

export function InputDebugOverlay() {
  const showInputDebug = useLayoutStore((s) => s.showInputDebug);
  const inputDebugInfo = useLayoutStore((s) => s.inputDebugInfo);
  if (!showInputDebug || !inputDebugInfo) return null;

  return (
    <div
      data-testid="input-debug-overlay"
      className="eda-panel pointer-events-none absolute bottom-2 left-10 rounded-[2px] border px-2 py-1 font-mono text-[10px] leading-tight"
    >
      <div>
        raw client: ({inputDebugInfo.rawClientX}, {inputDebugInfo.rawClientY}) | canvas: (
        {inputDebugInfo.canvasX}, {inputDebugInfo.canvasY})
      </div>
      <div>
        world dbu: ({inputDebugInfo.worldX}, {inputDebugInfo.worldY}) | snapped: (
        {inputDebugInfo.snappedX}, {inputDebugInfo.snappedY}) [{inputDebugInfo.snapKind}]
      </div>
      <div>
        zoom: {inputDebugInfo.zoomScale.toFixed(4)} px/nm | dpr: {inputDebugInfo.dpr}
      </div>
    </div>
  );
}
