import React, { useState } from 'react';
import type { Lang } from '../../i18n';
import type { AutoGraderResult, AutoGraderScenario } from '../../types/simulator';

export interface ClassroomGraderModalProps {
  open: boolean;
  lang: Lang;
  onRunScenario: (scenario: AutoGraderScenario) => Promise<AutoGraderResult>;
  onClose: () => void;
}

const BUILTIN_SCENARIOS: AutoGraderScenario[] = [
  {
    id: 'lab-01-blink-serial',
    titleTr: 'Deney 1: GPIO Çıkış & Seri Haberleşme Doğrulaması',
    titleEn: 'Lab 1: GPIO Output & Serial Telemetry Verification',
    durationMs: 250,
    assertions: [
      {
        id: 'erc-clean',
        kind: 'no_erc_errors',
        descriptionTr: 'Devrede kritik ERC kısa devre veya ters kutup hatası olmamalı',
        descriptionEn: 'Circuit must have zero critical ERC errors',
      },
      {
        id: 'pin-check',
        kind: 'pin_voltage_min',
        partId: 'uno1',
        pinId: '13',
        expectedNumber: 3.0,
        descriptionTr: 'Arduino D13 (veya ana çıkış pini) aktif gerilim üretmeli',
        descriptionEn: 'Primary LED output pin drives HIGH voltage',
      },
    ],
  },
  {
    id: 'lab-02-i2c-scan',
    titleTr: 'Deney 2: I2C Sensör / Ekran Veri Yolu Tarama Kontrolü',
    titleEn: 'Lab 2: I2C Bus Discovery Check',
    durationMs: 300,
    assertions: [
      {
        id: 'erc-clean',
        kind: 'no_erc_errors',
        descriptionTr: 'ERC elektrik kuralları temiz geçmeli',
        descriptionEn: 'ERC electrical check passes',
      },
      {
        id: 'i2c-oled',
        kind: 'i2c_addr_seen',
        partId: 'uno1',
        expectedNumber: 0x3c,
        descriptionTr: '0x3C I2C adresi aktif taranmalı',
        descriptionEn: 'I2C device 0x3C discovered on bus',
      },
    ],
  },
];

export const ClassroomGraderModal: React.FC<ClassroomGraderModalProps> = ({
  open,
  lang,
  onRunScenario,
  onClose,
}) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AutoGraderResult | null>(null);
  const [apiUrl, setApiUrl] = useState('/backend/api');
  const [joinCode, setJoinCode] = useState('');
  const [apiStatus, setApiStatus] = useState<string | null>(null);

  if (!open) return null;

  const scenario = BUILTIN_SCENARIOS[selectedIdx] ?? BUILTIN_SCENARIOS[0];

  const handleRun = async () => {
    setRunning(true);
    try {
      const res = await onRunScenario(scenario);
      setResult(res);
    } finally {
      setRunning(false);
    }
  };

  const handlePingClass = async () => {
    try {
      const resp = await fetch(`${apiUrl}/sponsors.php`);
      if (resp.ok) {
        setApiStatus(lang === 'tr' ? 'PHP/MySQL API bağlantısı doğrulandı.' : 'PHP/MySQL API connected.');
      } else {
        setApiStatus(`HTTP ${resp.status} — ${lang === 'tr' ? 'yerel çevrimdışı mod aktif.' : 'local offline mode active.'}`);
      }
    } catch {
      setApiStatus(
        lang === 'tr'
          ? 'Statik tarayıcı modu: AutoGrader sonuçları yerel tarayıcıda çalıştırıldı.'
          : 'Static browser mode: AutoGrader runs 100% locally in Web Worker.',
      );
    }
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div
        className="wb-modal"
        style={{ width: 'min(760px, 94vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="wb-modal-head">
          <span className="mono" style={{ fontWeight: 700 }}>
            {lang === 'tr'
              ? 'Otomatik Ödev Değerlendirme (Web Worker AutoGrader)'
              : 'Headless AutoGrader & Classroom Runner'}
          </span>
          <button
            type="button"
            className="wb-mini-btn"
            data-testid="btn-close-grader"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="wb-select"
              style={{ flex: 1, minWidth: 220 }}
              value={selectedIdx}
              onChange={(e) => {
                setSelectedIdx(Number(e.target.value));
                setResult(null);
              }}
            >
              {BUILTIN_SCENARIOS.map((s, idx) => (
                <option key={s.id} value={idx}>
                  {lang === 'tr' ? s.titleTr : s.titleEn}
                </option>
              ))}
            </select>
            <button type="button" className="wb-btn wb-btn-run" disabled={running} onClick={handleRun}>
              {running
                ? lang === 'tr'
                  ? 'Test Koşuluyor...'
                  : 'Running...'
                : lang === 'tr'
                  ? 'Testi Çalıştır'
                  : 'Run Grader'}
            </button>
          </div>

          {result && (
            <div
              style={{
                border: '1px solid var(--border-hairline)',
                borderRadius: 'var(--radius-md)',
                padding: 10,
                background: 'var(--bg-well)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginBottom: 8,
                  fontFamily: 'var(--font-mono)',
                }}
              >
                <strong
                  style={{
                    color: result.passed ? 'var(--accent-signal)' : 'var(--accent-danger)',
                  }}
                >
                  {result.passed ? 'PASS' : 'FAIL'} · {result.score}/{result.maxScore}
                </strong>
                <span style={{ color: 'var(--ink-secondary)' }}>{result.durationMs} ms sim</span>
              </div>
              <table className="wb-table">
                <thead>
                  <tr>
                    <th>Check</th>
                    <th>Status</th>
                    <th>Actual</th>
                    <th>Expected</th>
                  </tr>
                </thead>
                <tbody>
                  {result.checks.map((c) => (
                    <tr key={c.assertionId}>
                      <td>{lang === 'tr' ? c.messageTr : c.messageEn}</td>
                      <td
                        style={{
                          color: c.passed ? 'var(--accent-signal)' : 'var(--accent-danger)',
                          fontWeight: 700,
                        }}
                      >
                        {c.passed ? 'PASS' : 'FAIL'}
                      </td>
                      <td>{c.actual}</td>
                      <td>{c.expected}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* PHP 8 / MySQL Classroom Sync Section */}
          <div
            style={{
              borderTop: '1px solid var(--border-hairline)',
              paddingTop: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <span style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
              {lang === 'tr'
                ? 'Kurumsal PHP 8 / MySQL Sınıf API Bağlantısı (opsiyonel canlı sunucu)'
                : 'Institutional PHP 8 / MySQL Classroom API Endpoint'}
            </span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input
                type="text"
                className="wb-input"
                style={{ flex: 1, minWidth: 160 }}
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="/backend/api"
              />
              <input
                type="text"
                className="wb-input"
                style={{ width: 130 }}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder={lang === 'tr' ? 'Sınıf Kodu' : 'Class Code'}
              />
              <button type="button" className="wb-btn" onClick={handlePingClass}>
                {lang === 'tr' ? 'API Kontrol' : 'Check API'}
              </button>
            </div>
            {apiStatus && (
              <div className="mono" style={{ fontSize: 11, color: 'var(--accent-cyan)' }}>
                {apiStatus}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
