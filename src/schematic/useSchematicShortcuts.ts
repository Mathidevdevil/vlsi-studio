import { useEffect } from 'react';
import { DeleteSchItemsCmd, UpdateSchInstanceCmd, type SchematicCommand } from './commands';
import type { SchematicTool } from './schematicStore';
import type { SchematicSheet } from './types';

interface UseSchematicShortcutsOpts {
  readonly sheet: SchematicSheet | undefined;
  readonly selectedIds: readonly string[];
  readonly onSpaceChange: (down: boolean) => void;
  readonly onEscape: () => void;
  readonly onFitView: () => void;
  readonly setTool: (tool: SchematicTool) => void;
  readonly setSelectedIds: (ids: readonly string[]) => void;
  readonly executeCommand: (cmd: SchematicCommand) => void;
}

export function useSchematicShortcuts({
  sheet,
  selectedIds,
  onSpaceChange,
  onEscape,
  onFitView,
  setTool,
  setSelectedIds,
  executeCommand,
}: UseSchematicShortcutsOpts): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        onSpaceChange(true);
      } else if (e.key === 'Escape') {
        onEscape();
        setTool('select');
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        onFitView();
      } else if (e.key.toLowerCase() === 'r' && sheet && selectedIds.length > 0) {
        e.preventDefault();
        for (const id of selectedIds) {
          const inst = sheet.instances.find((i) => i.id === id);
          if (inst) {
            executeCommand(
              new UpdateSchInstanceCmd(sheet.name, {
                ...inst,
                rotation: ((inst.rotation + 90) % 360) as 0 | 90 | 180 | 270,
              }),
            );
          }
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sheet && selectedIds.length > 0) {
        e.preventDefault();
        executeCommand(new DeleteSchItemsCmd(sheet.name, new Set(selectedIds)));
        setSelectedIds([]);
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
  }, [
    executeCommand,
    onEscape,
    onFitView,
    onSpaceChange,
    selectedIds,
    setSelectedIds,
    setTool,
    sheet,
  ]);
}
