import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  Copy,
  FlipHorizontal,
  FlipVertical,
  Grid2x2,
  Merge,
  Move,
  RotateCw,
  Scissors,
} from 'lucide-react';
import {
  alignSelection,
  distributeSelection,
  duplicateSelection,
  flipSelection,
  mergeSelectedSameLayer,
  rotateSelection90,
  splitSelectedPolygons,
} from './actions';
import { useLayoutStore } from './layoutStore';

export function EditToolbarGrid() {
  const setShowArrayModal = useLayoutStore((s) => s.setShowArrayModal);
  const setShowNumericMoveModal = useLayoutStore((s) => s.setShowNumericMoveModal);
  const btnCls =
    'flex items-center justify-center rounded border border-slate-300 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800';

  return (
    <div>
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        Edit Operations
      </h3>
      <div className="mt-2 grid grid-cols-4 gap-1">
        <button
          type="button"
          onClick={duplicateSelection}
          title="Duplicate (Ctrl+D)"
          className={btnCls}
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={rotateSelection90} title="Rotate 90°" className={btnCls}>
          <RotateCw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            flipSelection('x');
          }}
          title="Flip Vertical (X-axis)"
          className={btnCls}
        >
          <FlipVertical className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            flipSelection('y');
          }}
          title="Flip Horizontal (Y-axis)"
          className={btnCls}
        >
          <FlipHorizontal className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={mergeSelectedSameLayer}
          title="Merge Same-Layer Shapes"
          className={btnCls}
        >
          <Merge className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={splitSelectedPolygons}
          title="Split Polygon into Rects"
          className={btnCls}
        >
          <Scissors className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setShowNumericMoveModal(true);
          }}
          title="Numeric Move"
          className={btnCls}
        >
          <Move className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setShowArrayModal(true);
          }}
          title="Array Duplicate"
          className={btnCls}
        >
          <Grid2x2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-1.5 grid grid-cols-4 gap-1">
        <button
          type="button"
          onClick={() => {
            alignSelection('left');
          }}
          title="Align Left"
          className={btnCls}
        >
          <AlignStartHorizontal className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            alignSelection('centerX');
          }}
          title="Align Center X"
          className={btnCls}
        >
          <AlignCenterHorizontal className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            alignSelection('right');
          }}
          title="Align Right"
          className={btnCls}
        >
          <AlignEndHorizontal className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            distributeSelection('horizontal');
          }}
          title="Distribute Horizontally"
          className={btnCls}
        >
          <AlignHorizontalDistributeCenter className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            alignSelection('top');
          }}
          title="Align Top"
          className={btnCls}
        >
          <AlignStartVertical className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            alignSelection('centerY');
          }}
          title="Align Center Y"
          className={btnCls}
        >
          <AlignCenterVertical className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            alignSelection('bottom');
          }}
          title="Align Bottom"
          className={btnCls}
        >
          <AlignEndVertical className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            distributeSelection('vertical');
          }}
          title="Distribute Vertically"
          className={btnCls}
        >
          <AlignVerticalDistributeCenter className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
