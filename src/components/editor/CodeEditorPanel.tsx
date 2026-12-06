import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Compartment, EditorState } from '@codemirror/state';
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { cpp } from '@codemirror/lang-cpp';
import { python } from '@codemirror/lang-python';
import { json } from '@codemirror/lang-json';
import { oneDark } from '@codemirror/theme-one-dark';
import type { Lang } from '../../i18n';
import type { CompileDiagnostic, ProjectFile } from '../../types/simulator';

export interface CodeEditorPanelProps {
  files: ProjectFile[];
  activeFileName: string;
  diagnostics: CompileDiagnostic[];
  theme: 'dark' | 'light';
  lang: Lang;
  codeDirty?: boolean;
  buildStatus?: 'idle' | 'ok' | 'error';
  onSelectFile: (name: string) => void;
  onChangeFileContent: (name: string, content: string) => void;
  onAddFile: (file: ProjectFile) => void;
  onDeleteFile?: (name: string) => void;
  onCompileAndLoad: () => void;
}

function getLangExtension(file: ProjectFile) {
  if (file.language === 'micropython' || file.name.endsWith('.py')) {
    return python();
  }
  if (file.language === 'json' || file.name.endsWith('.json')) {
    return json();
  }
  return cpp();
}

export const CodeEditorPanel: React.FC<CodeEditorPanelProps> = React.memo(({
  files,
  activeFileName,
  diagnostics,
  theme,
  lang,
  codeDirty = false,
  buildStatus = 'idle',
  onSelectFile,
  onChangeFileContent,
  onAddFile,
  onDeleteFile,
  onCompileAndLoad,
}) => {
  const FONT_STORAGE_KEY = 'silicore.editorFontSize';
  const editorHostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const fontCompRef = useRef(new Compartment());
  const [newFileName, setNewFileName] = useState('');
  const [addingFile, setAddingFile] = useState(false);
  const [fontSize, setFontSize] = useState<number>(() => {
    try {
      const stored = localStorage.getItem(FONT_STORAGE_KEY);
      const parsed = stored ? parseFloat(stored) : NaN;
      if (Number.isFinite(parsed)) return Math.min(18, Math.max(10, parsed));
    } catch {}
    return 12.5;
  });

  useEffect(() => {
    try {
      localStorage.setItem(FONT_STORAGE_KEY, String(fontSize));
    } catch {}
  }, [fontSize]);

  const buildFontTheme = (px: number) =>
    EditorView.theme({ '&': { fontSize: `${px}px` } });

  const activeFile = useMemo(
    () => files.find((f) => f.name === activeFileName) ?? files[0],
    [files, activeFileName],
  );

  const onChangeRef = useRef(onChangeFileContent);
  onChangeRef.current = onChangeFileContent;
  const onCompileRef = useRef(onCompileAndLoad);
  onCompileRef.current = onCompileAndLoad;
  const suppressDirtyRef = useRef(false);

  useEffect(() => {
    const host = editorHostRef.current;
    if (!host || !activeFile) return;

    const customTheme = EditorView.theme({
      '&': {
        height: '100%',
        fontFamily: 'var(--font-mono)',
        backgroundColor: theme === 'dark' ? '#0b0f14' : '#ffffff',
      },
      '.cm-scroller': {
        overflow: 'auto',
        fontFamily: 'var(--font-mono)',
      },
      '.cm-gutters': {
        backgroundColor: theme === 'dark' ? '#080b0f' : '#f1f5f9',
        borderRight: '1px solid var(--border-hairline)',
      },
    });

    const extensions = [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      history(),
      bracketMatching(),
      syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
      getLangExtension(activeFile),
      customTheme,
      fontCompRef.current.of(buildFontTheme(fontSize)),
      ...(theme === 'dark' ? [oneDark] : []),
      keymap.of([
        indentWithTab,
        ...defaultKeymap,
        ...historyKeymap,
        {
          key: 'Mod-s',
          run: () => {
            onCompileRef.current();
            return true;
          },
        },
        {
          key: 'Mod-Enter',
          run: () => {
            onCompileRef.current();
            return true;
          },
        },
      ]),
      EditorView.updateListener.of((upd) => {
        if (upd.docChanged && !suppressDirtyRef.current) {
          onChangeRef.current(activeFile.name, upd.state.doc.toString());
        }
      }),
    ];

    const state = EditorState.create({
      doc: activeFile.content,
      extensions,
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Rebuild editor cleanly on file tab switch or theme switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFile?.name, theme]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: fontCompRef.current.reconfigure(buildFontTheme(fontSize)),
    });
  }, [fontSize]);

  // Keep doc synchronized when switching templates without changing filename
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activeFile) return;
    const cur = view.state.doc.toString();
    if (cur !== activeFile.content) {
      suppressDirtyRef.current = true;
      try {
        view.dispatch({
          changes: { from: 0, to: cur.length, insert: activeFile.content },
        });
      } finally {
        suppressDirtyRef.current = false;
      }
    }
  }, [activeFile?.content, activeFile?.name]);

  const jumpToDiagnostic = (d: CompileDiagnostic) => {
    if (d.file && d.file !== activeFile?.name) {
      const match = files.find((f) => f.name === d.file);
      if (match) onSelectFile(match.name);
    }
    requestAnimationFrame(() => {
      const view = viewRef.current;
      if (!view) return;
      const lineNum = Math.max(1, Math.min(view.state.doc.lines, d.line || 1));
      const lineObj = view.state.doc.line(lineNum);
      const pos = Math.min(lineObj.to, lineObj.from + Math.max(0, (d.column || 1) - 1));
      view.dispatch({
        selection: { anchor: pos },
        scrollIntoView: true,
      });
      view.focus();
    });
  };

  const handleCreateFile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFileName.trim();
    if (!cleaned || files.some((f) => f.name === cleaned)) return;
    const extLang = cleaned.endsWith('.py')
      ? 'micropython'
      : cleaned.endsWith('.S') || cleaned.endsWith('.asm')
        ? 'avr-asm'
        : 'cpp';
    onAddFile({
      name: cleaned,
      language: extLang,
      content:
        extLang === 'micropython'
          ? 'from machine import Pin\nimport time\n\nled = Pin(25, Pin.OUT)\n'
          : extLang === 'avr-asm'
            ? '; AVR Assembly\nmain:\n  rjmp main\n'
            : '// ' + cleaned + '\nvoid setup() {\n}\nvoid loop() {\n}\n',
    });
    onSelectFile(cleaned);
    setNewFileName('');
    setAddingFile(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* File Tabs Bar */}
      <div
        className="wb-inst-toolbar"
        style={{ justifyContent: 'space-between', padding: '4px 6px' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, overflowX: 'auto' }}>
          {files.map((f) => {
            const fileErrs = diagnostics.filter(
              (d) => d.severity === 'error' && d.file === f.name,
            ).length;
            const isActive = activeFile?.name === f.name;
            return (
              <div
                key={f.name}
                className={`wb-pill ${isActive ? 'active' : ''}`}
                style={{
                  fontFamily: 'var(--font-mono)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  paddingRight: onDeleteFile ? 4 : undefined,
                  cursor: 'pointer',
                }}
                onClick={() => onSelectFile(f.name)}
              >
                <span>{f.name}</span>
                {fileErrs > 0 && (
                  <span style={{ color: 'var(--accent-danger)', fontWeight: 700 }}>
                    ({fileErrs})
                  </span>
                )}
                {onDeleteFile && (
                  <button
                    type="button"
                    data-testid={`btn-close-file-${f.name}`}
                    title={lang === 'tr' ? 'Dosyayı kapat / sil' : 'Close / delete file'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteFile(f.name);
                    }}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--ink-muted)',
                      cursor: 'pointer',
                      padding: '0 2px',
                      lineHeight: 1,
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
          {!addingFile ? (
            <button
              type="button"
              className="wb-mini-btn"
              title={lang === 'tr' ? 'Yeni dosya ekle' : 'Add file'}
              onClick={() => setAddingFile(true)}
            >
              +
            </button>
          ) : (
            <form onSubmit={handleCreateFile} style={{ display: 'inline-flex', gap: 3 }}>
              <input
                type="text"
                className="wb-input"
                style={{ height: 22, width: 130, fontSize: 11 }}
                placeholder="mcu2/sketch.ino"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                autoFocus
              />
              <button type="submit" className="wb-mini-btn">
                OK
              </button>
              <button
                type="button"
                className="wb-mini-btn"
                onClick={() => setAddingFile(false)}
              >
                ×
              </button>
            </form>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {codeDirty ? (
            <span
              data-testid="code-dirty-badge"
              className="mono"
              style={{ fontSize: 10, color: 'var(--accent-copper)', padding: '0 4px' }}
            >
              {lang === 'tr' ? 'Değiştirildi' : 'Modified'}
            </span>
          ) : buildStatus === 'ok' ? (
            <span
              data-testid="code-build-ok"
              className="mono"
              style={{ fontSize: 10, color: 'var(--accent-signal)', padding: '0 4px' }}
            >
              {lang === 'tr' ? 'Yüklendi' : 'Flashed'}
            </span>
          ) : buildStatus === 'error' ? (
            <span
              data-testid="code-build-err"
              className="mono"
              style={{ fontSize: 10, color: 'var(--accent-danger)', fontWeight: 700, padding: '0 4px' }}
            >
              {lang === 'tr' ? 'Derleme Hatası' : 'Build Failed'}
            </span>
          ) : null}
          <button
            type="button"
            className="wb-mini-btn"
            data-testid="btn-code-font-down"
            onClick={() => setFontSize((s) => Math.max(10, Number((s - 1).toFixed(1))))}
          >
            A-
          </button>
          <button
            type="button"
            className="wb-mini-btn"
            data-testid="btn-code-font-up"
            onClick={() => setFontSize((s) => Math.min(18, Number((s + 1).toFixed(1))))}
          >
            A+
          </button>
          <button
            type="button"
            className="wb-mini-btn"
            data-testid="btn-compile-load"
            style={{
              borderColor: 'var(--accent-copper)',
              color: 'var(--accent-copper)',
              fontWeight: 600,
            }}
            onClick={onCompileAndLoad}
          >
            {lang === 'tr' ? 'Derle & Çalıştır (Ctrl+S)' : 'Build & Run (Ctrl+S)'}
          </button>
        </div>
      </div>

      {/* CodeMirror Surface (or clean empty state when no MCU / files exist) */}
      <div style={{ flex: '1 1 0', minHeight: 0, position: 'relative', overflow: 'hidden' }}>
        <div
          ref={editorHostRef}
          data-testid="code-editor-host"
          style={{
            width: '100%',
            height: '100%',
            display: activeFile ? 'block' : 'none',
          }}
        />
        {!activeFile && (
          <div
            data-testid="code-editor-empty"
            style={{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: 18,
              textAlign: 'center',
              color: 'var(--ink-muted)',
              fontFamily: 'var(--font-mono)',
              fontSize: 11.5,
            }}
          >
            <div>
              {lang === 'tr'
                ? 'Açık sketch / kod dosyası yok.'
                : 'No open sketch / code files.'}
            </div>
            <div style={{ fontSize: 10.5, opacity: 0.8 }}>
              {lang === 'tr'
                ? 'Tezgaha bir MCU ekleyin veya üstteki "+" ile yeni dosya oluşturun.'
                : 'Add an MCU to the workbench or click "+" above to create a file.'}
            </div>
          </div>
        )}
      </div>

      {/* Compile Diagnostics Strip */}
      {diagnostics.length > 0 && (
        <div
          style={{
            maxHeight: 84,
            overflowY: 'auto',
            borderTop: '1px solid var(--border-hairline)',
            background: 'var(--bg-well)',
            fontFamily: 'var(--font-mono)',
            fontSize: 11,
          }}
        >
          {diagnostics.map((d, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => jumpToDiagnostic(d)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                width: '100%',
                textAlign: 'left',
                padding: '3px 8px',
                border: 'none',
                borderBottom: '1px solid var(--border-hairline)',
                background: 'transparent',
                color:
                  d.severity === 'error'
                    ? 'var(--accent-danger)'
                    : d.severity === 'warning'
                      ? 'var(--accent-warn)'
                      : 'var(--ink-secondary)',
                cursor: 'pointer',
              }}
            >
              <span style={{ fontWeight: 700, textTransform: 'uppercase' }}>{d.severity}</span>
              <span>
                {d.file}:{d.line}:{d.column}
              </span>
              <span style={{ color: 'var(--ink-primary)' }}>{d.message}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
