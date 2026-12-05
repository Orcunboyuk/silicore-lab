import React, { useEffect, useRef, useState } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { json } from '@codemirror/lang-json';
import { oneDark } from '@codemirror/theme-one-dark';
import type { Lang } from '../../i18n';
import type { PlacedComponent, WireConnection } from '../../types/simulator';
import { fromWokwiDiagramJson, toWokwiDiagramJson } from '../../utils/diagramConverter';

export interface DiagramJsonPanelProps {
  parts: PlacedComponent[];
  wires: WireConnection[];
  theme: 'dark' | 'light';
  lang: Lang;
  onApplyDiagram: (parts: PlacedComponent[], wires: WireConnection[]) => void;
  resetKey?: string | number;
}

export const DiagramJsonPanel: React.FC<DiagramJsonPanelProps> = ({
  parts,
  wires,
  theme,
  lang,
  onApplyDiagram,
  resetKey,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onApplyRef = useRef<() => void>(() => {});
  const suppressDirtyRef = useRef(false);

  const generated = JSON.stringify(toWokwiDiagramJson(parts, wires), null, 2);
  const lastGeneratedRef = useRef(generated);
  const [draft, setDraft] = useState(generated);
  const [dirty, setDirty] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (generated !== lastGeneratedRef.current) {
      lastGeneratedRef.current = generated;
      setDirty(false);
      setDraft(generated);
      setErrorMsg(null);
      const view = viewRef.current;
      if (view && view.state.doc.toString() !== generated) {
        suppressDirtyRef.current = true;
        try {
          view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: generated } });
        } finally {
          suppressDirtyRef.current = false;
        }
      }
    }
  }, [generated, resetKey]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const view = new EditorView({
      state: EditorState.create({
        doc: draft,
        extensions: [
          lineNumbers(),
          history(),
          json(),
          EditorView.theme({
            '&': { height: '100%', fontSize: '12px', fontFamily: 'var(--font-mono)' },
            '.cm-scroller': { overflow: 'auto', fontFamily: 'var(--font-mono)' },
          }),
          ...(theme === 'dark' ? [oneDark] : []),
          keymap.of([
            ...defaultKeymap,
            ...historyKeymap,
            {
              key: 'Mod-s',
              run: () => {
                onApplyRef.current();
                return true;
              },
            },
          ]),
          EditorView.updateListener.of((upd) => {
            if (upd.docChanged) {
              const nextDoc = upd.state.doc.toString();
              setDraft(nextDoc);
              if (!suppressDirtyRef.current) {
                setDirty(true);
              }
            }
          }),
        ],
      }),
      parent: host,
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || dirty) return;
    const cur = view.state.doc.toString();
    if (cur !== generated) {
      suppressDirtyRef.current = true;
      try {
        view.dispatch({ changes: { from: 0, to: cur.length, insert: generated } });
      } finally {
        suppressDirtyRef.current = false;
      }
    }
  }, [generated, dirty]);

  const handleApply = () => {
    const res = fromWokwiDiagramJson(draft);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    setErrorMsg(null);
    setDirty(false);
    onApplyDiagram(res.parts, res.wires);
  };
  onApplyRef.current = handleApply;

  const handleReset = () => {
    setDirty(false);
    setErrorMsg(null);
    setDraft(generated);
    const view = viewRef.current;
    if (view) {
      const cur = view.state.doc.toString();
      suppressDirtyRef.current = true;
      try {
        view.dispatch({ changes: { from: 0, to: cur.length, insert: generated } });
      } finally {
        suppressDirtyRef.current = false;
      }
    }
  };

  const handleDownload = () => {
    const blob = new Blob([draft], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'diagram.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFormat = () => {
    try {
      const parsed = JSON.parse(draft);
      const formatted = JSON.stringify(parsed, null, 2);
      setDraft(formatted);
      setErrorMsg(null);
      setDirty(formatted !== generated);
      const view = viewRef.current;
      if (view) {
        suppressDirtyRef.current = true;
        try {
          view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: formatted } });
        } finally {
          suppressDirtyRef.current = false;
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message ?? 'Invalid JSON');
    }
  };

  const handleCopy = () => {
    try {
      void navigator.clipboard?.writeText(draft);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="wb-inst-toolbar" style={{ justifyContent: 'space-between' }}>
        <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--ink-secondary)' }}>
          Wokwi diagram.json {dirty ? (lang === 'tr' ? '(Düzenlendi)' : '(Modified)') : ''}
        </span>
        <div style={{ display: 'flex', gap: 4 }}>
          {dirty && (
            <button type="button" className="wb-mini-btn" onClick={handleReset}>
              {lang === 'tr' ? 'Geri Al' : 'Revert'}
            </button>
          )}
          <button
            type="button"
            className="wb-mini-btn"
            style={{ borderColor: 'var(--accent-copper)', color: 'var(--accent-copper)' }}
            onClick={handleApply}
          >
            {lang === 'tr' ? 'Sahneye Uygula' : 'Apply to Canvas'}
          </button>
          <button type="button" className="wb-mini-btn" data-testid="btn-diagram-format" onClick={handleFormat}>
            {lang === 'tr' ? 'Biçimle' : 'Format'}
          </button>
          <button type="button" className="wb-mini-btn" data-testid="btn-diagram-copy" onClick={handleCopy}>
            {copied ? (lang === 'tr' ? 'Kopyalandı' : 'Copied') : (lang === 'tr' ? 'Kopyala' : 'Copy')}
          </button>
          <button type="button" className="wb-mini-btn" onClick={handleDownload}>
            .json
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          style={{
            padding: '4px 8px',
            background: 'var(--accent-danger-dim)',
            color: 'var(--accent-danger)',
            fontFamily: 'var(--font-mono)',
            fontSize: 11,
          }}
        >
          {errorMsg}
        </div>
      )}

      <div ref={hostRef} style={{ flex: '1 1 0', minHeight: 0, overflow: 'hidden' }} />
    </div>
  );
};
