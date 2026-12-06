import React, { useRef } from 'react';
import type { Lang } from '../../i18n';

export type FloatingInstrumentKind =
  | 'serial'
  | 'plotter'
  | 'logic'
  | 'scope'
  | 'silicon'
  | 'bus'
  | 'power';

export interface FloatingWindowSpec {
  id: string;
  kind: FloatingInstrumentKind;
  title: string;
  initialMcuId?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  minimized: boolean;
}

export interface FloatingInstrumentWindowProps {
  win: FloatingWindowSpec;
  lang: Lang;
  onFocus: (id: string) => void;
  onUpdate: (id: string, patch: Partial<FloatingWindowSpec>) => void;
  onClose: (id: string) => void;
  children: React.ReactNode;
}

const MIN_W = 320;
const MIN_H = 210;

export const FloatingInstrumentWindow: React.FC<FloatingInstrumentWindowProps> = ({
  win,
  lang,
  onFocus,
  onUpdate,
  onClose,
  children,
}) => {
  const dragRef = useRef<{
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const resizeRef = useRef<{
    startClientX: number;
    startClientY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    onFocus(win.id);
    dragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: win.x,
      origY: win.y,
    };
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const maxX = Math.max(40, window.innerWidth - 140);
      const maxY = Math.max(48, window.innerHeight - 60);
      const nextX = Math.max(8, Math.min(maxX, d.origX + (ev.clientX - d.startClientX)));
      const nextY = Math.max(48, Math.min(maxY, d.origY + (ev.clientY - d.startClientY)));
      onUpdate(win.id, { x: Math.round(nextX), y: Math.round(nextY) });
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onFocus(win.id);
    resizeRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      origW: win.w,
      origH: win.h,
    };
    const onMove = (ev: PointerEvent) => {
      const r = resizeRef.current;
      if (!r) return;
      const maxW = Math.max(MIN_W, window.innerWidth - win.x - 12);
      const maxH = Math.max(MIN_H, window.innerHeight - win.y - 12);
      const nextW = Math.max(MIN_W, Math.min(maxW, r.origW + (ev.clientX - r.startClientX)));
      const nextH = Math.max(MIN_H, Math.min(maxH, r.origH + (ev.clientY - r.startClientY)));
      onUpdate(win.id, { w: Math.round(nextW), h: Math.round(nextH) });
    };
    const onUp = () => {
      resizeRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      data-testid={`floating-window-${win.id}`}
      data-window-kind={win.kind}
      onPointerDown={() => onFocus(win.id)}
      style={{
        position: 'fixed',
        left: win.x,
        top: win.y,
        width: win.w,
        height: win.minimized ? 'auto' : win.h,
        zIndex: win.zIndex,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-surface)',
        border: '1px solid var(--accent-copper)',
        borderRadius: 'var(--radius-md)',
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.55)',
        overflow: 'hidden',
      }}
    >
      {/* Draggable Title Bar */}
      <div
        onPointerDown={handleHeaderPointerDown}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '5px 8px',
          background: 'var(--bg-well)',
          borderBottom: win.minimized ? 'none' : '1px solid var(--border-hairline)',
          cursor: 'grab',
          userSelect: 'none',
          fontSize: 11,
          fontFamily: 'var(--font-mono)',
          color: 'var(--ink-primary)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: 'var(--accent-copper)',
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontWeight: 700,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {win.title}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          <button
            type="button"
            className="wb-mini-btn"
            data-testid={`btn-float-min-${win.id}`}
            title={
              win.minimized
                ? lang === 'tr'
                  ? 'Büyüt'
                  : 'Restore'
                : lang === 'tr'
                  ? 'Küçült'
                  : 'Minimize'
            }
            onClick={() => onUpdate(win.id, { minimized: !win.minimized })}
          >
            {win.minimized ? '▢' : '–'}
          </button>
          <button
            type="button"
            className="wb-mini-btn"
            data-testid={`btn-float-close-${win.id}`}
            title={lang === 'tr' ? 'Kapat' : 'Close'}
            style={{ color: 'var(--accent-danger)' }}
            onClick={() => onClose(win.id)}
          >
            ×
          </button>
        </div>
      </div>

      {/* Body */}
      {!win.minimized && (
        <div
          style={{
            flex: '1 1 0',
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          {children}
          {/* Bottom-right resize grip */}
          <div
            onPointerDown={handleResizePointerDown}
            title={lang === 'tr' ? 'Boyutlandır' : 'Resize'}
            style={{
              position: 'absolute',
              right: 0,
              bottom: 0,
              width: 14,
              height: 14,
              cursor: 'nwse-resize',
              background:
                'linear-gradient(135deg, transparent 50%, var(--accent-copper) 50%, var(--accent-copper) 65%, transparent 65%, transparent 80%, var(--accent-copper) 80%)',
              opacity: 0.7,
            }}
          />
        </div>
      )}
    </div>
  );
};
