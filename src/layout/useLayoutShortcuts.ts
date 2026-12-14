import { useEffect } from 'react';
import {
  copySelection,
  cutSelection,
  deleteSelection,
  duplicateSelection,
  mergeSelectedSameLayer,
  pasteClipboard,
} from './actions';
import { useDesignStore } from '../store/designStore';
import { getPdkById } from '../data/pdks';
import { useLayoutStore } from './layoutStore';

interface UseLayoutShortcutsOptions {
  readonly onFitView: () => void;
  readonly onSpaceChange: (down: boolean) => void;
  readonly onCancelDraw: () => void;
}

export function useLayoutShortcuts({
  onFitView,
  onSpaceChange,
  onCancelDraw,
}: UseLayoutShortcutsOptions): void {
  const setTool = useLayoutStore((s) => s.setTool);
  const setShowShortcutsModal = useLayoutStore((s) => s.setShowShortcutsModal);
  const setPlacingCellName = useLayoutStore((s) => s.setPlacingCellName);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.code === 'Space') {
        onSpaceChange(true);
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'c') {
        e.preventDefault();
        copySelection();
      } else if (mod && k === 'x') {
        e.preventDefault();
        cutSelection();
      } else if (mod && k === 'v') {
        e.preventDefault();
        pasteClipboard();
      } else if (mod && k === 'd') {
        e.preventDefault();
        duplicateSelection();
      } else if (!mod) {
        if (k === 's' || k === 'v') setTool('select');
        else if (k === 'd') setTool('rect');
        else if (k === 'w') setTool('path');
        else if (k === 'o') setTool('via');
        else if (k === 'e') setTool('erase');
        else if (k === 'c') setTool('cut');
        else if (k === 'l' || k === 't') setTool('label');
        else if (k === 'p') setTool('probe');
        else if (k === 'r' || k === 'k') setTool('ruler');
        else if (k === 'm') mergeSelectedSameLayer();
        else if (k === 'f') onFitView();
        else if (k === 'z') useDesignStore.getState().toggleZenMode();
        else if (e.key === '?') setShowShortcutsModal(true);
        else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelection();
        else if (e.key === 'Escape') {
          onCancelDraw();
          setPlacingCellName(null);
          if (useDesignStore.getState().zenMode) {
            useDesignStore.getState().setZenMode(false);
          }
        } else {
          const pdk = getPdkById(useDesignStore.getState().pdkId);
          const match = pdk.layers.find((lay) => lay.hotkey.toLowerCase() === k);
          if (match) {
            useLayoutStore.getState().setActiveLayer(match.id);
          }
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') onSpaceChange(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onCancelDraw, onFitView, onSpaceChange, setPlacingCellName, setShowShortcutsModal, setTool]);
}
