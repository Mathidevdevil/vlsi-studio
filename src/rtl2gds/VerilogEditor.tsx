import { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { oneDark } from '@codemirror/theme-one-dark';
import { useDesignStore } from '../store/designStore';

interface VerilogEditorProps {
  readonly value: string;
  readonly onChange: (next: string) => void;
}

export function VerilogEditor({ value, onChange }: VerilogEditorProps) {
  const theme = useDesignStore((s) => s.theme);
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const state = EditorState.create({
      doc: value,
      extensions: [
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        ...(theme === 'dark' ? [oneDark] : []),
        placeholder(
          '// Enter Verilog RTL code here, e.g.\nmodule my_inv(input a, output y);\n  assign y = ~a;\nendmodule',
        ),
        EditorView.lineWrapping,
        EditorView.updateListener.of((upd) => {
          if (upd.docChanged) onChangeRef.current(upd.state.doc.toString());
        }),
        EditorView.theme({
          '&': { height: '100%', fontSize: '12px' },
          '.cm-scroller': { fontFamily: 'ui-monospace, monospace' },
        }),
      ],
    });
    const view = new EditorView({ state, parent: el });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const cur = view.state.doc.toString();
    if (cur !== value) {
      view.dispatch({ changes: { from: 0, to: cur.length, insert: value } });
    }
  }, [value]);

  return (
    <div
      ref={hostRef}
      className="min-h-[240px] flex-1 overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700"
    />
  );
}
