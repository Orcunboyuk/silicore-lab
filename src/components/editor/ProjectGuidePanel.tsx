import React from 'react';
import { CATALOG_MAP } from '../../catalog';
import type { Lang } from '../../i18n';
import type { ProjectTemplate } from '../../types/diagram';
import type { PlacedComponent, WireConnection } from '../../types/simulator';

export interface ProjectGuidePanelProps {
  template: ProjectTemplate | null;
  parts: PlacedComponent[];
  wires: WireConnection[];
  lang: Lang;
  running: boolean;
  onStartSim: () => void;
  onSendSerialCommand: (cmd: string) => void;
}

export const ProjectGuidePanel: React.FC<ProjectGuidePanelProps> = ({
  template,
  parts,
  wires,
  lang,
  running,
  onStartSim,
  onSendSerialCommand,
}) => {
  const tr = lang === 'tr';
  const guide = template?.guide;
  const title = template ? (tr ? template.titleTr : template.titleEn) : tr ? 'Özel Proje' : 'Custom Project';
  const summary = guide
    ? tr
      ? guide.summaryTr
      : guide.summaryEn
    : template
      ? tr
        ? template.descriptionTr
        : template.descriptionEn
      : tr
        ? 'Devre bileşenlerini sol paletten ekleyip pinleri tıklayarak bağlayın, ardından Derle & Çalıştır ile simülasyonu başlatın.'
        : 'Add components from the left palette, click pins to wire them, then press Build & Run to start simulation.';
  const steps = guide ? (tr ? guide.howToTestTr : guide.howToTestEn) : [];
  const expected = guide ? (tr ? guide.expectedTr : guide.expectedEn) : '';

  return (
    <div
      data-testid="project-guide-panel"
      style={{
        height: '100%',
        overflowY: 'auto',
        padding: '10px 12px',
        background: 'var(--bg-well)',
        color: 'var(--ink-primary)',
        fontSize: 12,
        lineHeight: 1.5,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      {/* Header & Quick Run Action */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingBottom: 8,
          borderBottom: '1px solid var(--border-hairline)',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--ink-primary)' }}>{title}</div>
          <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
            {parts.length} {tr ? 'bileşen' : 'parts'} · {wires.length} {tr ? 'kablo' : 'wires'}
            {template ? ` · ${template.language.toUpperCase()}` : ''}
          </div>
        </div>
        {!running && (
          <button
            type="button"
            className="wb-btn wb-btn-run"
            data-testid="btn-guide-run"
            style={{ flex: '0 0 auto' }}
            onClick={onStartSim}
          >
            {tr ? 'Başlat' : 'Run'}
          </button>
        )}
      </div>

      {/* What It Does */}
      <section>
        <div
          style={{
            fontWeight: 700,
            fontSize: 11.5,
            color: 'var(--accent-copper)',
            marginBottom: 4,
          }}
        >
          {tr ? 'Bu Devre Ne Yapar?' : 'What This Circuit Does'}
        </div>
        <p style={{ margin: 0, color: 'var(--ink-primary)', maxWidth: '72ch' }}>{summary}</p>
      </section>

      {/* Step-by-Step Test Instructions */}
      {steps.length > 0 && (
        <section>
          <div
            style={{
              fontWeight: 700,
              fontSize: 11.5,
              color: 'var(--accent-cyan)',
              marginBottom: 4,
            }}
          >
            {tr ? 'Nasıl Test Edilir?' : 'How to Test'}
          </div>
          <ol
            style={{
              margin: 0,
              paddingLeft: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              color: 'var(--ink-primary)',
            }}
          >
            {steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </section>
      )}

      {/* Expected Output */}
      {expected && (
        <section
          style={{
            padding: '8px 10px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-hairline)',
            background: 'var(--bg-surface)',
          }}
        >
          <div
            style={{
              fontWeight: 700,
              fontSize: 11,
              color: 'var(--accent-signal)',
              marginBottom: 3,
            }}
          >
            {tr ? 'Beklenen Seri Monitör & Donanım Çıktısı' : 'Expected Serial & Hardware Output'}
          </div>
          <div className="mono" style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
            {expected}
          </div>
        </section>
      )}

      {/* Quick Interactive Serial Commands */}
      {guide?.serialCommands && guide.serialCommands.length > 0 && (
        <section>
          <div
            style={{
              fontWeight: 700,
              fontSize: 11.5,
              color: 'var(--ink-secondary)',
              marginBottom: 6,
            }}
          >
            {tr ? 'Hızlı Seri Komutlar (UART TX)' : 'Quick Serial Commands (UART TX)'}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {guide.serialCommands.map((item) => (
              <button
                key={item.cmd}
                type="button"
                className="wb-mini-btn mono"
                data-testid={`btn-guide-cmd-${item.cmd}`}
                style={{
                  padding: '3px 8px',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--ink-primary)',
                }}
                title={tr ? item.labelTr : item.labelEn}
                onClick={() => onSendSerialCommand(item.cmd)}
              >
                {item.cmd} — {tr ? item.labelTr : item.labelEn}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Live Pin-to-Pin Wiring Table */}
      <section>
        <div
          style={{
            fontWeight: 700,
            fontSize: 11.5,
            color: 'var(--ink-secondary)',
            marginBottom: 4,
          }}
        >
          {tr ? 'Pin Bağlantı Şeması' : 'Pin Wiring Table'}
        </div>
        {wires.length === 0 ? (
          <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
            {tr ? 'Henüz kablo bağlantısı yok.' : 'No wire connections yet.'}
          </div>
        ) : (
          <div
            className="mono"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr',
              gap: '3px 8px',
              fontSize: 10.5,
              padding: '6px 8px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-hairline)',
              borderRadius: 'var(--radius-md)',
            }}
          >
            {wires.map((w) => {
              const fromPart = parts.find((p) => p.id === w.from.partId);
              const toPart = parts.find((p) => p.id === w.to.partId);
              const fromName = fromPart?.label || CATALOG_MAP[fromPart?.type ?? '']?.shortName || w.from.partId;
              const toName = toPart?.label || CATALOG_MAP[toPart?.type ?? '']?.shortName || w.to.partId;
              return (
                <React.Fragment key={w.id}>
                  <span style={{ color: 'var(--ink-primary)' }}>
                    {fromName}:{w.from.pinId}
                  </span>
                  <span style={{ color: 'var(--ink-muted)' }}>→</span>
                  <span style={{ color: 'var(--accent-cyan)' }}>
                    {toName}:{w.to.pinId}
                  </span>
                </React.Fragment>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
