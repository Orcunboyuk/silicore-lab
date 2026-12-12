import React, { useEffect, useRef, useState } from 'react';
import { UI_TEXT, type Lang } from '../../i18n';

export interface TopBarProps {
  lang: Lang;
  theme: 'dark' | 'light';
  running: boolean;
  paused: boolean;
  speedMultiplier: number;
  strictPhysics: boolean;
  ambientTempC: number;
  muted: boolean;
  toolMode: 'select' | 'dmm';
  wireColor: string;
  activeTemplateTitle: string;
  canRotateOrDelete: boolean;
  leftPanelOpen?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  onToggleLeftPanel?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onResetTemplate?: () => void;
  onStartOrResume: () => void;
  onPause: () => void;
  onStop: () => void;
  onStep: () => void;
  onReset: () => void;
  onSpeedChange: (speed: number) => void;
  onToggleStrictPhysics: () => void;
  onAmbientTempChange: (tempC: number) => void;
  onToggleMute: () => void;
  onToggleTheme: () => void;
  onToggleLang: () => void;
  onSetToolMode: (mode: 'select' | 'dmm') => void;
  onSetWireColor: (color: string) => void;
  onRotateSelected: () => void;
  onDeleteSelected: () => void;
  onOpenTemplates: () => void;
  onNewEmptyWorkbench?: () => void;
  onOpenGrader: () => void;
  onOpenDatasheets?: () => void;
  onOpenUserGuide?: () => void;
  onOpenKvkk?: () => void;
  onOpenAuth?: () => void;
  authUser?: { full_name: string; email: string; role: string } | null;
  onExportJson: () => void;
  onExportSvg: () => void;
  onImportJsonClick: () => void;
}

const WIRE_COLORS = [
  { hex: '#ef4444', name: 'Red (VCC)' },
  { hex: '#1e293b', name: 'Black (GND)' },
  { hex: '#22c55e', name: 'Green' },
  { hex: '#38bdf8', name: 'Blue (I2C)' },
  { hex: '#eab308', name: 'Yellow' },
  { hex: '#a855f7', name: 'Purple (SPI)' },
  { hex: '#f8fafc', name: 'White' },
];

type PopoverKey = 'file' | 'color' | 'prefs' | null;

export const TopBar: React.FC<TopBarProps> = (props) => {
  const {
    lang,
    theme,
    running,
    paused,
    speedMultiplier,
    strictPhysics,
    ambientTempC,
    muted,
    toolMode,
    wireColor,
    activeTemplateTitle,
    canRotateOrDelete,
    leftPanelOpen = true,
    canUndo = false,
    canRedo = false,
  } = props;
  const t = UI_TEXT[lang];
  const [openMenu, setOpenMenu] = useState<PopoverKey>(null);
  const barRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onDocDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  return (
    <header ref={barRef} className="wb-topbar" data-testid="topbar">
      {/* Left Cluster: Panel Toggle, Brand, Project Picker, Grader & File */}
      <div className="wb-topbar-group">
        {props.onToggleLeftPanel && (
          <button
            type="button"
            className={`wb-btn wb-hide-sm ${leftPanelOpen ? 'wb-btn-active' : ''}`}
            data-testid="btn-toggle-palette"
            title={lang === 'tr' ? 'Bileşen Panelini Aç/Kapat' : 'Toggle Component Palette'}
            onClick={props.onToggleLeftPanel}
            style={{ padding: '0 6px' }}
          >
            <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true">
              <rect x="1" y="2" width="12" height="10" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
              <line x1="5" y1="2" x2="5" y2="12" stroke="currentColor" strokeWidth="1.3" />
            </svg>
          </button>
        )}

        <div className="wb-brand">
          <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
            <rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="var(--accent-copper)" strokeWidth="1.5" />
            <rect x="5" y="5" width="6" height="6" fill="var(--accent-copper)" />
            <path d="M5,0 V2 M11,0 V2 M5,14 V16 M11,14 V16 M0,5 H2 M0,11 H2 M14,5 H16 M14,11 H16" stroke="var(--ink-secondary)" strokeWidth="1.3" />
          </svg>
          <span className="wb-brand-text">SILICORE</span>
        </div>

        <button
          type="button"
          className="wb-btn wb-tpl-picker-btn"
          data-testid="btn-templates"
          onClick={props.onOpenTemplates}
          title={activeTemplateTitle}
        >
          <span className="wb-tpl-title">
            {activeTemplateTitle}
          </span>
          <span style={{ opacity: 0.65, fontSize: 10 }}>▾</span>
        </button>

        <button
          type="button"
          className="wb-btn wb-hide-sm"
          data-testid="btn-autograder"
          onClick={props.onOpenGrader}
        >
          {lang === 'tr' ? 'Ödev' : 'Grader'}
        </button>

        <div className="wb-popover-wrap wb-hide-sm">
          <button
            type="button"
            className={`wb-btn ${openMenu === 'file' ? 'wb-btn-active' : ''}`}
            data-testid="btn-file-menu"
            onClick={() => setOpenMenu((m) => (m === 'file' ? null : 'file'))}
          >
            {lang === 'tr' ? 'Dosya' : 'File'} ▾
          </button>
          {openMenu === 'file' && (
            <div className="wb-popover-menu" style={{ left: 0, right: 'auto' }}>
              {props.onNewEmptyWorkbench && (
                <button
                  type="button"
                  className="wb-popover-item"
                  data-testid="btn-new-empty-workbench"
                  onClick={() => {
                    setOpenMenu(null);
                    props.onNewEmptyWorkbench?.();
                  }}
                >
                  <span style={{ color: 'var(--accent-copper)', fontWeight: 600 }}>
                    {lang === 'tr' ? '+ Yeni Boş Tezgah' : '+ New Empty Workbench'}
                  </span>
                  <span className="mono" style={{ opacity: 0.65 }}>0p</span>
                </button>
              )}
              <button
                type="button"
                className="wb-popover-item"
                onClick={() => {
                  setOpenMenu(null);
                  props.onImportJsonClick();
                }}
              >
                <span>{t.importDiagram}</span>
                <span className="mono" style={{ opacity: 0.6 }}>.json</span>
              </button>
              <button
                type="button"
                className="wb-popover-item"
                onClick={() => {
                  setOpenMenu(null);
                  props.onExportJson();
                }}
              >
                <span>{t.exportDiagram}</span>
                <span className="mono" style={{ opacity: 0.6 }}>.json</span>
              </button>
              <button
                type="button"
                className="wb-popover-item"
                data-testid="btn-export-svg"
                onClick={() => {
                  setOpenMenu(null);
                  props.onExportSvg();
                }}
              >
                <span>{lang === 'tr' ? 'Şema Dışa Aktar' : 'Export Schematic'}</span>
                <span className="mono" style={{ opacity: 0.6 }}>.svg</span>
              </button>
              {props.onOpenDatasheets && (
                <button
                  type="button"
                  className="wb-popover-item"
                  data-testid="btn-open-datasheets-menu"
                  onClick={() => {
                    setOpenMenu(null);
                    props.onOpenDatasheets?.();
                  }}
                >
                  <span>{lang === 'tr' ? 'Datasheet Kütüphanesi' : 'Datasheet Library'}</span>
                  <span className="mono" style={{ opacity: 0.6 }}>134</span>
                </button>
              )}
              {props.onResetTemplate && (
                <button
                  type="button"
                  className="wb-popover-item"
                  style={{ color: 'var(--accent-copper)' }}
                  onClick={() => {
                    setOpenMenu(null);
                    props.onResetTemplate?.();
                  }}
                >
                  <span>{lang === 'tr' ? 'Şablonu Sıfırla' : 'Reset Template'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Center Cluster: Simulation Transport + Undo/Redo */}
      <div className="wb-topbar-group">
        {!running || paused ? (
          <button
            type="button"
            className="wb-btn wb-btn-run"
            data-testid="btn-sim-run"
            onClick={props.onStartOrResume}
          >
            {paused ? t.resume : t.run}
          </button>
        ) : (
          <button
            type="button"
            className="wb-btn wb-btn-pause"
            data-testid="btn-sim-pause"
            onClick={props.onPause}
          >
            {t.pause}
          </button>
        )}
        <button
          type="button"
          className="wb-btn"
          data-testid="btn-sim-stop"
          disabled={!running && !paused}
          onClick={props.onStop}
        >
          {t.stop}
        </button>
        <button type="button" className="wb-btn wb-hide-md" data-testid="btn-sim-step" onClick={props.onStep}>
          {t.step}
        </button>
        <button type="button" className="wb-btn wb-hide-sm" data-testid="btn-sim-reset" onClick={props.onReset}>
          {t.reset}
        </button>

        <select
          aria-label={t.speed}
          className="wb-select wb-hide-md"
          style={{ height: 27, padding: '0 4px', fontSize: 11.5 }}
          value={speedMultiplier}
          onChange={(e) => props.onSpeedChange(Number(e.target.value))}
        >
          <option value={0.25}>0.25x</option>
          <option value={0.5}>0.5x</option>
          <option value={1}>1x</option>
          <option value={2}>2x</option>
          <option value={5}>5x</option>
        </select>

        {props.onUndo && (
          <button
            type="button"
            className="wb-btn wb-hide-md"
            data-testid="btn-undo"
            disabled={!canUndo}
            onClick={props.onUndo}
            title="Undo (Ctrl+Z)"
            style={{ padding: '0 6px' }}
          >
            <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4,6 L1,3 L1,8 H6 L4,6 C6,4 10,4 12,6 C14,8 14,11 11,13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        {props.onRedo && (
          <button
            type="button"
            className="wb-btn wb-hide-md"
            data-testid="btn-redo"
            disabled={!canRedo}
            onClick={props.onRedo}
            title="Redo (Ctrl+Y)"
            style={{ padding: '0 6px' }}
          >
            <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M12,6 L15,3 L15,8 H10 L12,6 C10,4 6,4 4,6 C2,8 2,11 5,13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>

      {/* Right Cluster: Select/DMM, Wire Color Popover, Rotate/Del, Prefs Popover, Lang */}
      <div className="wb-topbar-group">
        <button
          type="button"
          className={`wb-btn wb-hide-md ${toolMode === 'select' ? 'wb-btn-active' : ''}`}
          title={t.selectTool}
          onClick={() => props.onSetToolMode('select')}
        >
          {lang === 'tr' ? 'Seç' : 'Select'}
        </button>
        <button
          type="button"
          className={`wb-btn wb-hide-sm ${toolMode === 'dmm' ? 'wb-btn-active' : ''}`}
          data-testid="btn-dmm-tool"
          title={t.dmmTool}
          onClick={() => props.onSetToolMode(toolMode === 'dmm' ? 'select' : 'dmm')}
        >
          DMM
        </button>

        <div className="wb-popover-wrap wb-hide-sm">
          <button
            type="button"
            className="wb-btn"
            title={lang === 'tr' ? 'Kablo Rengi' : 'Wire Color'}
            onClick={() => setOpenMenu((m) => (m === 'color' ? null : 'color'))}
            style={{ padding: '0 6px' }}
          >
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 2,
                backgroundColor: wireColor,
                border: '1px solid var(--border-strong)',
              }}
            />
            <span style={{ opacity: 0.65, fontSize: 10 }}>▾</span>
          </button>
          {openMenu === 'color' && (
            <div className="wb-popover-menu" style={{ minWidth: 164 }}>
              <div style={{ display: 'flex', gap: 5, padding: '2px 4px', justifyContent: 'space-between' }}>
                {WIRE_COLORS.map((wc) => (
                  <button
                    key={wc.hex}
                    type="button"
                    title={wc.name}
                    className={`wb-wire-swatch ${wireColor === wc.hex ? 'active' : ''}`}
                    style={{ backgroundColor: wc.hex, width: 16, height: 16 }}
                    onClick={() => {
                      props.onSetWireColor(wc.hex);
                      setOpenMenu(null);
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          className="wb-btn wb-hide-md"
          disabled={!canRotateOrDelete}
          onClick={props.onRotateSelected}
          title={t.rotate}
        >
          R
        </button>
        <button
          type="button"
          className="wb-btn wb-hide-md"
          disabled={!canRotateOrDelete}
          onClick={props.onDeleteSelected}
          title={t.delete}
        >
          Del
        </button>

        <button
          type="button"
          className={`wb-btn wb-hide-md ${!muted ? 'wb-btn-active' : ''}`}
          data-testid="btn-audio-toggle"
          title={muted ? (lang === 'tr' ? 'Sesi Aç (Piezo/Hoparlör)' : 'Unmute Audio') : (lang === 'tr' ? 'Sesi Kapat' : 'Mute Audio')}
          onClick={props.onToggleMute}
          style={{ padding: '0 6px' }}
        >
          <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2,6 H5 L9,2.5 V13.5 L5,10 H2 Z" fill="currentColor" />
            {muted ? (
              <path d="M11.5,5.5 L15,10.5 M15,5.5 L11.5,10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            ) : (
              <path d="M11.5,5.2 C12.8,6.5 12.8,9.5 11.5,10.8 M13.4,3.5 C15.4,5.8 15.4,10.2 13.4,12.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            )}
          </svg>
        </button>

        {props.onOpenUserGuide && (
          <button
            type="button"
            className="wb-btn wb-hide-md"
            data-testid="btn-user-guide"
            title={lang === 'tr' ? 'Kullanım Rehberi ve Tanıtım' : 'User Guide & Walkthrough'}
            onClick={props.onOpenUserGuide}
            style={{ padding: '0 7px' }}
          >
            {lang === 'tr' ? '? Rehber' : '? Guide'}
          </button>
        )}

        <div className="wb-popover-wrap">
          <button
            type="button"
            className={`wb-btn ${openMenu === 'prefs' ? 'wb-btn-active' : ''}`}
            data-testid="btn-prefs-menu"
            onClick={() => setOpenMenu((m) => (m === 'prefs' ? null : 'prefs'))}
          >
            {lang === 'tr' ? 'Ayarlar' : 'Lab'} ▾
          </button>
          {openMenu === 'prefs' && (
            <div className="wb-popover-menu" style={{ minWidth: 215 }}>
              <button
                type="button"
                className="wb-popover-item wb-show-sm"
                onClick={() => {
                  setOpenMenu(null);
                  props.onReset();
                }}
              >
                <span>{t.reset}</span>
              </button>
              <button
                type="button"
                className="wb-popover-item wb-show-sm"
                onClick={() => {
                  setOpenMenu(null);
                  props.onSetToolMode(toolMode === 'dmm' ? 'select' : 'dmm');
                }}
              >
                <span>{t.dmmTool}</span>
                <strong className="mono">{toolMode === 'dmm' ? 'ON' : 'OFF'}</strong>
              </button>
              <button
                type="button"
                className="wb-popover-item wb-show-sm"
                onClick={() => {
                  setOpenMenu(null);
                  props.onOpenGrader();
                }}
              >
                <span>{lang === 'tr' ? 'Ödev / Grader' : 'Grader'}</span>
              </button>
              {props.onOpenAuth && (
                <button
                  type="button"
                  className="wb-popover-item wb-show-sm"
                  onClick={() => {
                    setOpenMenu(null);
                    props.onOpenAuth?.();
                  }}
                >
                  <span>
                    {props.authUser
                      ? props.authUser.full_name
                      : lang === 'tr'
                        ? 'Giriş Yap / Ücretsiz Üye Ol'
                        : 'Sign In / Free Account'}
                  </span>
                </button>
              )}
              {props.onOpenUserGuide && (
                <button
                  type="button"
                  className="wb-popover-item wb-show-md"
                  onClick={() => {
                    setOpenMenu(null);
                    props.onOpenUserGuide?.();
                  }}
                >
                  <span>{lang === 'tr' ? 'Kullanım Rehberi' : 'User Guide'}</span>
                </button>
              )}
              {props.onOpenKvkk && (
                <button
                  type="button"
                  className="wb-popover-item wb-show-sm"
                  onClick={() => {
                    setOpenMenu(null);
                    props.onOpenKvkk?.();
                  }}
                >
                  <span>{lang === 'tr' ? 'KVKK & Çerezler' : 'Privacy & Cookies'}</span>
                </button>
              )}
              <button
                type="button"
                className="wb-popover-item wb-show-sm"
                onClick={() => {
                  setOpenMenu(null);
                  props.onExportJson();
                }}
              >
                <span>{t.exportDiagram}</span>
                <span className="mono" style={{ opacity: 0.6 }}>.json</span>
              </button>
              <button
                type="button"
                className="wb-popover-item wb-show-sm"
                onClick={() => {
                  setOpenMenu(null);
                  props.onExportSvg();
                }}
              >
                <span>{lang === 'tr' ? 'Şema Dışa Aktar' : 'Export Schematic'}</span>
                <span className="mono" style={{ opacity: 0.6 }}>.svg</span>
              </button>
              <button
                type="button"
                className="wb-popover-item"
                onClick={props.onToggleStrictPhysics}
              >
                <span>{t.strictPhysics}</span>
                <strong className="mono" style={{ color: strictPhysics ? 'var(--accent-copper)' : 'var(--ink-secondary)' }}>
                  {strictPhysics ? 'Strict' : 'Safe'}
                </strong>
              </button>
              <div className="wb-popover-item" style={{ cursor: 'default' }}>
                <span>{t.ambientTemp}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <input
                    type="range"
                    min={-10}
                    max={85}
                    step={5}
                    value={ambientTempC}
                    style={{ width: 64 }}
                    onChange={(e) => props.onAmbientTempChange(Number(e.target.value))}
                  />
                  <span className="mono">{ambientTempC}°C</span>
                </div>
              </div>
              <button
                type="button"
                className="wb-popover-item"
                onClick={props.onToggleMute}
              >
                <span>Audio (Piezo)</span>
                <strong className="mono">{muted ? 'Off' : 'On'}</strong>
              </button>
              <button
                type="button"
                className="wb-popover-item"
                onClick={props.onToggleTheme}
              >
                <span>{lang === 'tr' ? 'Tema' : 'Theme'}</span>
                <strong className="mono">{theme === 'dark' ? 'Dark' : 'Light'}</strong>
              </button>
            </div>
          )}
        </div>

        {props.onOpenAuth && (
          <button
            type="button"
            className={`wb-btn wb-hide-sm ${props.authUser ? 'wb-btn-active' : ''}`}
            data-testid="btn-auth-account"
            title={props.authUser ? `${props.authUser.full_name} (${props.authUser.email})` : (lang === 'tr' ? 'Ücretsiz Üye Ol / Giriş Yap' : 'Sign Up / Log In')}
            onClick={props.onOpenAuth}
            style={{
              maxWidth: 112,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              borderColor: props.authUser ? 'var(--accent-signal)' : 'var(--accent-copper)',
              color: props.authUser ? 'var(--accent-signal)' : 'var(--accent-copper)',
            }}
          >
            {props.authUser
              ? props.authUser.full_name.split(' ')[0]
              : lang === 'tr'
                ? 'Giriş / Üye'
                : 'Sign In'}
          </button>
        )}

        <button
          type="button"
          className="wb-btn"
          data-testid="btn-lang-toggle"
          onClick={props.onToggleLang}
        >
          {t.langToggle}
        </button>
      </div>
    </header>
  );
};
