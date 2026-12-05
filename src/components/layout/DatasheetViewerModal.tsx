import React, { useEffect, useMemo, useState } from 'react';
import {
  CATEGORIES_META,
  CATALOG_BY_TYPE,
  COMPONENT_CATALOG,
} from '../../catalog';
import {
  buildDatasheetHtml,
  getComponentDatasheet,
} from '../../catalog/datasheets';
import type { Lang } from '../../i18n';
import type { ComponentCategory } from '../../types/catalog';

export interface DatasheetViewerModalProps {
  open: boolean;
  initialPartType: string | null;
  lang: Lang;
  onClose: () => void;
}

export const DatasheetViewerModal: React.FC<DatasheetViewerModalProps> = ({
  open,
  initialPartType,
  lang,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ComponentCategory | 'all'>('all');
  const [selectedType, setSelectedType] = useState<string>(initialPartType || 'arduino-uno');
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (open && initialPartType && CATALOG_BY_TYPE.has(initialPartType)) {
      setSelectedType(initialPartType);
      setQuery('');
      setCategory('all');
    }
  }, [open, initialPartType]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return COMPONENT_CATALOG.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (!q) return true;
      return (
        c.type.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.shortName.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [query, category]);

  if (!open) return null;

  const activeDef = CATALOG_BY_TYPE.get(selectedType) ?? filtered[0] ?? COMPONENT_CATALOG[0];
  const ds = activeDef ? getComponentDatasheet(activeDef.type) : null;

  const handleExportHtml = () => {
    if (!ds || !activeDef) return;
    const html = buildDatasheetHtml(ds, activeDef, lang);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `silicore-datasheet-${activeDef.type}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyCode = () => {
    if (!ds?.exampleCode) return;
    try {
      void navigator.clipboard?.writeText(ds.exampleCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose} data-testid="datasheet-modal-backdrop">
      <div
        className="wb-modal"
        data-testid="datasheet-modal"
        style={{ width: 'min(980px, 95vw)', height: 'min(760px, 90vh)', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="wb-modal-head">
          <span className="mono" style={{ fontWeight: 700 }}>
            {lang === 'tr'
              ? `Bileşen Datasheet Kütüphanesi (${COMPONENT_CATALOG.length} Parça · Çevrimdışı)`
              : `Component Datasheet Library (${COMPONENT_CATALOG.length} Parts · Offline)`}
          </span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {ds && (
              <button
                type="button"
                className="wb-mini-btn"
                data-testid="btn-datasheet-export-html"
                style={{ color: 'var(--accent-copper)', borderColor: 'var(--accent-copper)' }}
                onClick={handleExportHtml}
              >
                {lang === 'tr' ? 'HTML İndir / Yazdır' : 'Export HTML'}
              </button>
            )}
            <button
              type="button"
              className="wb-mini-btn"
              data-testid="btn-close-datasheet"
              onClick={onClose}
            >
              ×
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flex: 1,
            minHeight: 0,
            flexWrap: 'wrap',
            overflow: 'hidden',
          }}
        >
          {/* Left catalog picker */}
          <div
            style={{
              width: 260,
              flex: '0 0 260px',
              borderRight: '1px solid var(--border-hairline)',
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              maxHeight: '100%',
            }}
          >
            <div style={{ padding: 8, borderBottom: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <input
                type="text"
                className="wb-input"
                data-testid="datasheet-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={lang === 'tr' ? 'Sensör, IC veya MCU ara...' : 'Search sensor, IC, MCU...'}
              />
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`wb-mini-btn ${category === 'all' ? 'wb-btn-active' : ''}`}
                  onClick={() => setCategory('all')}
                >
                  {lang === 'tr' ? 'Tümü' : 'All'}
                </button>
                {CATEGORIES_META.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`wb-mini-btn ${category === cat.id ? 'wb-btn-active' : ''}`}
                    onClick={() => setCategory(cat.id)}
                  >
                    {lang === 'tr' ? cat.labelTr : cat.labelEn}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
              {filtered.map((item) => {
                const active = item.type === activeDef?.type;
                return (
                  <button
                    key={item.type}
                    type="button"
                    data-testid={`ds-item-${item.type}`}
                    onClick={() => setSelectedType(item.type)}
                    style={{
                      textAlign: 'left',
                      padding: '6px 8px',
                      borderRadius: 'var(--radius-sm)',
                      border: `1px solid ${active ? 'var(--accent-copper)' : 'transparent'}`,
                      background: active ? 'var(--bg-elevated)' : 'transparent',
                      color: 'var(--ink-primary)',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 11.5,
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.name}
                    </span>
                    <span className="mono" style={{ fontSize: 9.5, color: 'var(--ink-secondary)', flexShrink: 0 }}>
                      {item.category}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right datasheet body */}
          {ds && activeDef && (
            <div
              data-testid="datasheet-content"
              style={{
                flex: 1,
                minWidth: 280,
                overflowY: 'auto',
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div style={{ borderBottom: '1px solid var(--border-hairline)', paddingBottom: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: 17, color: 'var(--ink-primary)' }}>
                    {ds.partNumber} · {activeDef.name}
                  </h2>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--accent-cyan)' }}>
                    {ds.manufacturer}
                  </span>
                </div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--ink-secondary)', marginTop: 4 }}>
                  {ds.packageType} · {ds.interfaceType} · {ds.operatingTemp}
                </div>
                <p style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--ink-primary)', lineHeight: 1.5 }}>
                  {lang === 'tr' ? ds.summaryTr : ds.summaryEn}
                </p>
              </div>

              {/* Electrical Characteristics */}
              <div>
                <div className="mono" style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-copper)', marginBottom: 6 }}>
                  {lang === 'tr' ? 'ELEKTRİKSEL KARAKTERİSTİKLER & SINIRLAR' : 'ELECTRICAL CHARACTERISTICS & RATINGS'}
                </div>
                <table className="wb-table">
                  <tbody>
                    <tr>
                      <td style={{ width: '34%', color: 'var(--ink-secondary)' }}>{lang === 'tr' ? 'Besleme Gerilimi' : 'Supply Voltage'}</td>
                      <td className="mono">{ds.supplyVoltage}</td>
                    </tr>
                    <tr>
                      <td style={{ color: 'var(--ink-secondary)' }}>{lang === 'tr' ? 'Akım Tüketimi' : 'Current Draw'}</td>
                      <td className="mono">{ds.currentDraw}</td>
                    </tr>
                    <tr>
                      <td style={{ color: 'var(--ink-secondary)' }}>{lang === 'tr' ? 'Arayüz / Protokol' : 'Interface / Protocol'}</td>
                      <td className="mono">{ds.interfaceType}</td>
                    </tr>
                    {ds.keySpecs.map((sp) => (
                      <tr key={sp.labelEn}>
                        <td style={{ color: 'var(--ink-secondary)' }}>{lang === 'tr' ? sp.labelTr : sp.labelEn}</td>
                        <td className="mono">{sp.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Transfer Equations */}
              {ds.formulas && ds.formulas.length > 0 && (
                <div>
                  <div className="mono" style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-copper)', marginBottom: 6 }}>
                    {lang === 'tr' ? 'FİZİKSEL & MATEMATİKSEL TRANSFER DENKLEMLERİ' : 'PHYSICAL TRANSFER EQUATIONS'}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {ds.formulas.map((f) => (
                      <div
                        key={f.name}
                        style={{
                          border: '1px solid var(--border-hairline)',
                          borderRadius: 'var(--radius-sm)',
                          padding: 8,
                          background: 'var(--bg-well)',
                        }}
                      >
                        <div style={{ fontSize: 11.5, fontWeight: 600 }}>{f.name}</div>
                        <pre className="mono" style={{ margin: '4px 0', fontSize: 11.5, color: 'var(--accent-signal)', whiteSpace: 'pre-wrap' }}>
                          {f.equation}
                        </pre>
                        <div style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
                          {lang === 'tr' ? f.noteTr : f.noteEn}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Register Map */}
              {ds.registers && ds.registers.length > 0 && (
                <div>
                  <div className="mono" style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-copper)', marginBottom: 6 }}>
                    {lang === 'tr' ? 'REGISTER HARİTASI (I2C / SPI)' : 'REGISTER MAP (I2C / SPI)'}
                  </div>
                  <table className="wb-table">
                    <thead>
                      <tr>
                        <th>Addr</th>
                        <th>Register</th>
                        <th>R/W</th>
                        <th>{lang === 'tr' ? 'İşlev' : 'Function'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ds.registers.map((r) => (
                        <tr key={`${r.addr}-${r.name}`}>
                          <td className="mono">{r.addr}</td>
                          <td className="mono">{r.name}</td>
                          <td className="mono">{r.access}</td>
                          <td>{lang === 'tr' ? r.descTr : r.descEn}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Pinout Table */}
              {activeDef.pins.length > 0 && (
                <div>
                  <div className="mono" style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-copper)', marginBottom: 6 }}>
                    {lang === 'tr'
                      ? `PİN DİZİLİMİ (${activeDef.pins.length} Pin)`
                      : `PINOUT TABLE (${activeDef.pins.length} Pins)`}
                  </div>
                  <table className="wb-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>ID</th>
                        <th>Name</th>
                        <th>Type</th>
                        <th>Max V</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeDef.pins.slice(0, 64).map((p, idx) => (
                        <tr key={`${p.id}-${idx}`}>
                          <td className="mono">{idx + 1}</td>
                          <td className="mono">{p.id}</td>
                          <td>{p.name}</td>
                          <td className="mono">{p.type}</td>
                          <td className="mono">{p.maxVoltage ? `${p.maxVoltage} V` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Wiring Tips */}
              <div>
                <div className="mono" style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-copper)', marginBottom: 6 }}>
                  {lang === 'tr' ? 'BAĞLANTI & GÜVENLİK NOTLARI' : 'WIRING & APPLICATION NOTES'}
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: 'var(--ink-primary)', lineHeight: 1.5 }}>
                  {(lang === 'tr' ? ds.wiringTipsTr : ds.wiringTipsEn).map((tip, i) => (
                    <li key={i}>{tip}</li>
                  ))}
                </ul>
              </div>

              {/* Example Code */}
              {ds.exampleCode && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span className="mono" style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-copper)' }}>
                      {lang === 'tr' ? 'ÖRNEK KOD' : 'EXAMPLE CODE'}
                    </span>
                    <button type="button" className="wb-mini-btn" onClick={handleCopyCode}>
                      {copiedCode ? (lang === 'tr' ? 'Kopyalandı' : 'Copied') : (lang === 'tr' ? 'Kopyala' : 'Copy')}
                    </button>
                  </div>
                  <pre
                    className="mono"
                    style={{
                      margin: 0,
                      padding: 10,
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-well)',
                      border: '1px solid var(--border-hairline)',
                      fontSize: 11.5,
                      overflowX: 'auto',
                    }}
                  >
                    {ds.exampleCode}
                  </pre>
                </div>
              )}

              {ds.officialRefUrl && (
                <div style={{ fontSize: 11, color: 'var(--ink-secondary)', borderTop: '1px solid var(--border-hairline)', paddingTop: 8 }}>
                  {lang === 'tr' ? 'Resmi üretici PDF referansı: ' : 'Official manufacturer PDF reference: '}
                  <a
                    href={ds.officialRefUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: 'var(--accent-cyan)', wordBreak: 'break-all' }}
                  >
                    {ds.officialRefUrl}
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
