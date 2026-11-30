import { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { StreamLanguage } from '@codemirror/language';
import { oneDark } from '@codemirror/theme-one-dark';
import { useDesignStore } from '../store/designStore';

const spiceLanguage = StreamLanguage.define({
  token(stream) {
    if (stream.sol()) {
      if (stream.match(/^\*.*$/)) return 'comment';
      if (stream.match(/^\.[a-zA-Z]+/)) return 'keyword';
      if (stream.match(/^[RCLVIDMEGXrclvidmegx][^\s]*/)) return 'variableName';
    }
    if (stream.match(/\s+/)) return null;
    if (stream.match(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?(?:meg|[fpnumkgt])?\b/i)) {
      return 'number';
    }
    if (
      stream.match(
        /^(DC|AC|PULSE|SIN|PWL|TRAN|OP|NOISE|DEC|LIN|OCT|TRIG|TARG|MIN|MAX|AVG|PP|VAL)\b/i,
      )
    ) {
      return 'atom';
    }
    stream.next();
    return null;
  },
});

interface SpiceEditorProps {
  readonly value: string;
  readonly onChange: (next: string) => void;
}

export function SpiceEditor({ value, onChange }: SpiceEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const theme = useDesignStore((s) => s.theme);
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
        spiceLanguage,
        ...(theme === 'dark' ? [oneDark] : []),
        EditorView.lineWrapping,
        EditorView.updateListener.of((upd) => {
          if (upd.docChanged) {
            onChangeRef.current(upd.state.doc.toString());
          }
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
    // Recreate when theme changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  return (
    <div
      ref={hostRef}
      className="h-full min-h-[260px] w-full overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700"
    />
  );
}
