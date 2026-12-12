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
  const theory = guide ? (tr ? guide.theoryTr : guide.theoryEn) : '';
  const codeWalkthrough = guide ? (tr ? guide.codeWalkthroughTr : guide.codeWalkthroughEn) ?? [] : [];
  const experiments = guide ? (tr ? guide.experimentsTr : guide.experimentsEn) ?? [] : [];

  const classifyWireRole = (fromPin: string, toPin: string): { label: string; color: string } => {
    const both = `${fromPin} ${toPin}`.toUpperCase();
    if (/\b(GND|VSS|0V|B-|OUT-|IN-)\b/.test(both)) return { label: 'GND', color: '#94a3b8' };
    if (/\b(VCC|VDD|5V|3V3|VIN|VBUS|RAW|B\+|OUT\+|IN\+)\b/.test(both)) return { label: tr ? 'GÜÇ' : 'PWR', color: '#ef4444' };
    if (/\b(SDA|SCL)\b/.test(both)) return { label: 'I2C', color: '#38bdf8' };
    if (/\b(MOSI|MISO|SCK|SCLK|SS|CS|CSN)\b/.test(both)) return { label: 'SPI', color: '#a855f7' };
    if (/\b(TX|RX|TXD|RXD)\b/.test(both)) return { label: 'UART', color: '#22c55e' };
    if (/\b(CANH|CANL)\b/.test(both)) return { label: 'CAN', color: '#f59e0b' };
    if (/\b(A|B|DE|RE)\b/.test(both) && /\b(DE|RE|RO|DI)\b/.test(both)) return { label: 'RS485', color: '#f59e0b' };
    return { label: tr ? 'SİNYAL' : 'SIG', color: 'var(--accent-copper)' };
  };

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

      {/* Engineering & Circuit Theory */}
      {theory && (
        <section
          data-testid="guide-theory-section"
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
              fontSize: 11.5,
              color: 'var(--accent-cyan)',
              marginBottom: 4,
            }}
          >
            {tr ? 'Mühendislik & Devre Çalışma Mantığı' : 'Engineering & Circuit Theory'}
          </div>
          <p style={{ margin: 0, color: 'var(--ink-primary)', maxWidth: '72ch' }}>{theory}</p>
        </section>
      )}

      {/* How the Code Works */}
      {codeWalkthrough.length > 0 && (
        <section data-testid="guide-code-walkthrough">
          <div
            style={{
              fontWeight: 700,
              fontSize: 11.5,
              color: 'var(--accent-signal)',
              marginBottom: 4,
            }}
          >
            {tr ? 'Kod Nasıl Çalışır?' : 'How the Code Works'}
          </div>
          <ul
            style={{
              margin: 0,
              paddingLeft: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              color: 'var(--ink-primary)',
            }}
          >
            {codeWalkthrough.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </section>
      )}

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

      {/* Try Modifying / Student Lab Challenges */}
      {experiments.length > 0 && (
        <section
          data-testid="guide-experiments"
          style={{
            padding: '8px 10px',
            borderRadius: 'var(--radius-md)',
            border: '1px dashed var(--accent-copper)',
            background: 'var(--bg-surface)',
          }}
        >
          <div
            style={{
              fontWeight: 700,
              fontSize: 11.5,
              color: 'var(--accent-copper)',
              marginBottom: 4,
            }}
          >
            {tr ? 'Kendin Dene (Mühendislik Görevi)' : 'Try Modifying (Lab Challenge)'}
          </div>
          <ul
            style={{
              margin: 0,
              paddingLeft: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              color: 'var(--ink-primary)',
            }}
          >
            {experiments.map((exp, i) => (
              <li key={i}>{exp}</li>
            ))}
          </ul>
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
              gridTemplateColumns: 'auto 1fr auto 1fr',
              gap: '3px 8px',
              alignItems: 'center',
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
              const role = classifyWireRole(w.from.pinId, w.to.pinId);
              return (
                <React.Fragment key={w.id}>
                  <span
                    style={{
                      fontSize: 9.5,
                      fontWeight: 700,
                      color: role.color,
                      border: `1px solid ${role.color}`,
                      borderRadius: 3,
                      padding: '0 4px',
                      textAlign: 'center',
                    }}
                  >
                    {role.label}
                  </span>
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
