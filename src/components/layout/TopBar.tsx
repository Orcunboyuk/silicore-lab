import React from 'react';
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
  onOpenGrader: () => void;
  onExportJson: () => void;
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
  } = props;
  const t = UI_TEXT[lang];

  return (
    <header className="wb-topbar" data-testid="topbar">
      {/* Brand + Project/Tools */}
      <div className="wb-topbar-group">
        <div className="wb-brand">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="var(--accent-copper)" strokeWidth="1.5" />
            <rect x="5" y="5" width="6" height="6" fill="var(--accent-copper)" />
            <path d="M5,0 V2 M11,0 V2 M5,14 V16 M11,14 V16 M0,5 H2 M0,11 H2 M14,5 H16 M14,11 H16" stroke="var(--ink-secondary)" strokeWidth="1.3" />
          </svg>
          <span>{t.appName}</span>
        </div>

        <button
          type="button"
          className="wb-btn"
          data-testid="btn-templates"
          onClick={props.onOpenTemplates}
          title={activeTemplateTitle}
        >
          <span>{t.templates}:</span>
          <strong style={{ maxWidth: 145, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {activeTemplateTitle}
          </strong>
        </button>

        <button
          type="button"
          className="wb-btn"
          data-testid="btn-autograder"
          onClick={props.onOpenGrader}
        >
          AutoGrader
        </button>

        <button type="button" className="wb-btn" onClick={props.onImportJsonClick} title={t.importDiagram}>
          Import
        </button>
        <button type="button" className="wb-btn" onClick={props.onExportJson} title={t.exportDiagram}>
          Export
        </button>
      </div>

      {/* Simulation Transport Controls */}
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
        <button type="button" className="wb-btn" data-testid="btn-sim-step" onClick={props.onStep}>
          {t.step}
        </button>
        <button type="button" className="wb-btn" data-testid="btn-sim-reset" onClick={props.onReset}>
          {t.reset}
        </button>

        <select
          aria-label={t.speed}
          className="wb-select"
          value={speedMultiplier}
          onChange={(e) => props.onSpeedChange(Number(e.target.value))}
        >
          <option value={0.25}>0.25x</option>
          <option value={0.5}>0.5x</option>
          <option value={1}>1x</option>
          <option value={2}>2x</option>
          <option value={5}>5x</option>
        </select>

        <button
          type="button"
          className={`wb-btn ${strictPhysics ? 'wb-btn-active' : ''}`}
          title={t.strictPhysics}
          onClick={props.onToggleStrictPhysics}
        >
          {strictPhysics ? 'Physics: Strict' : 'Physics: Safe'}
        </button>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
          <span>{ambientTempC}°C</span>
          <input
            type="range"
            min={-10}
            max={85}
            step={5}
            value={ambientTempC}
            style={{ width: 48 }}
            onChange={(e) => props.onAmbientTempChange(Number(e.target.value))}
          />
        </label>
      </div>

      {/* Canvas Tools, Wire Swatches, Audio, Theme, Language */}
      <div className="wb-topbar-group">
        <button
          type="button"
          className={`wb-btn ${toolMode === 'select' ? 'wb-btn-active' : ''}`}
          onClick={() => props.onSetToolMode('select')}
        >
          {t.selectTool}
        </button>
        <button
          type="button"
          className={`wb-btn ${toolMode === 'dmm' ? 'wb-btn-active' : ''}`}
          data-testid="btn-dmm-tool"
          onClick={() => props.onSetToolMode(toolMode === 'dmm' ? 'select' : 'dmm')}
        >
          {t.dmmTool}
        </button>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3, padding: '0 4px' }}>
          {WIRE_COLORS.map((wc) => (
            <button
              key={wc.hex}
              type="button"
              title={wc.name}
              className={`wb-wire-swatch ${wireColor === wc.hex ? 'active' : ''}`}
              style={{ backgroundColor: wc.hex }}
              onClick={() => props.onSetWireColor(wc.hex)}
            />
          ))}
        </div>

        <button
          type="button"
          className="wb-btn"
          disabled={!canRotateOrDelete}
          onClick={props.onRotateSelected}
          title={t.rotate}
        >
          R
        </button>
        <button
          type="button"
          className="wb-btn"
          disabled={!canRotateOrDelete}
          onClick={props.onDeleteSelected}
          title={t.delete}
        >
          Del
        </button>

        <button
          type="button"
          className="wb-btn"
          onClick={props.onToggleMute}
          title={muted ? t.soundOff : t.soundOn}
        >
          {muted ? 'Audio: Off' : 'Audio: On'}
        </button>
        <button type="button" className="wb-btn" onClick={props.onToggleTheme}>
          {theme === 'dark' ? 'Light' : 'Dark'}
        </button>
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
