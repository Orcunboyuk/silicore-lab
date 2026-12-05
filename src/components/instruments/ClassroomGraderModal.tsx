import React, { useState } from 'react';
import type { Lang } from '../../i18n';
import type {
  AutoGraderResult,
  AutoGraderScenario,
  PlacedComponent,
  ProjectFile,
  WireConnection,
} from '../../types/simulator';
import {
  joinClassroom,
  listAssignments,
  listClassrooms,
  loadStoredAuth,
  loginAccount,
  pingBackendApi,
  registerAccount,
  saveCloudProject,
  saveStoredAuth,
  submitAssignmentResult,
  type BackendAssignment,
  type BackendClassroom,
  type StoredAuthSession,
} from '../../utils/backendApi';

export interface ClassroomGraderModalProps {
  open: boolean;
  lang: Lang;
  parts?: PlacedComponent[];
  wires?: WireConnection[];
  files?: ProjectFile[];
  activeTemplateId?: string;
  onRunScenario: (scenario: AutoGraderScenario) => Promise<AutoGraderResult>;
  onClose: () => void;
}

const BUILTIN_SCENARIOS: AutoGraderScenario[] = [
  {
    id: 'sonar-oled-i2c',
    titleTr: 'Deney 1: Sonar + OLED I2C (0x3C) & ERC',
    titleEn: 'Lab 1: Sonar + OLED I2C (0x3C) & ERC',
    durationMs: 300,
    assertions: [
      {
        id: 'erc-clean',
        kind: 'no_erc_errors',
        descriptionTr: 'Devrede kritik ERC kısa devre veya ters kutup hatası olmamalı',
        descriptionEn: 'Circuit must have zero critical ERC errors',
      },
      {
        id: 'i2c-oled-0x3c',
        kind: 'i2c_addr_seen',
        partId: 'uno',
        expectedNumber: 0x3c,
        descriptionTr: '0x3C I2C adresi (SSD1306 OLED) aktif taranmalı',
        descriptionEn: 'I2C device 0x3C discovered on bus',
      },
    ],
  },
  {
    id: 'esp32-weather-serial',
    titleTr: 'Deney 2: ESP32 Hava İstasyonu (Seri + ERC)',
    titleEn: 'Lab 2: ESP32 Weather Station (Serial + ERC)',
    durationMs: 250,
    assertions: [
      {
        id: 'erc-clean',
        kind: 'no_erc_errors',
        descriptionTr: 'Devrede kritik ERC kısa devre veya ters kutup hatası olmamalı',
        descriptionEn: 'Circuit must have zero critical ERC errors',
      },
      {
        id: 'serial-temp',
        kind: 'serial_contains',
        partId: 'esp',
        expectedText: 'temp=',
        descriptionTr: 'ESP32 seri çıktısı "temp=" ile başlamalı',
        descriptionEn: 'ESP32 serial output must start with "temp="',
      },
    ],
  },
  {
    id: 'pico-micropython-i2c',
    titleTr: 'Deney 3: Pico MicroPython I2C OLED (0x3C) & ERC',
    titleEn: 'Lab 3: Pico MicroPython I2C OLED (0x3C) & ERC',
    durationMs: 250,
    assertions: [
      {
        id: 'erc-clean',
        kind: 'no_erc_errors',
        descriptionTr: 'Devrede kritik ERC kısa devre veya ters kutup hatası olmamalı',
        descriptionEn: 'Circuit must have zero critical ERC errors',
      },
      {
        id: 'i2c-oled-0x3c',
        kind: 'i2c_addr_seen',
        partId: 'pico',
        expectedNumber: 0x3c,
        descriptionTr: '0x3C I2C adresi (SSD1306 OLED) aktif taranmalı',
        descriptionEn: 'I2C device 0x3C discovered on bus',
      },
    ],
  },
  {
    id: 'uno-traffic-gpio',
    titleTr: 'Deney 4: Uno Trafik Işığı Dijital Çıkış & ERC',
    titleEn: 'Lab 4: Uno Traffic Light Digital Output & ERC',
    durationMs: 200,
    assertions: [
      {
        id: 'erc-clean',
        kind: 'no_erc_errors',
        descriptionTr: 'Devrede kritik ERC kısa devre veya ters kutup hatası olmamalı',
        descriptionEn: 'Circuit must have zero critical ERC errors',
      },
      {
        id: 'pin-led',
        kind: 'pin_voltage_min',
        partId: 'uno',
        pinId: '13',
        expectedNumber: 3.0,
        descriptionTr: 'Arduino D13 dijital çıkışı HIGH (3.0V) seviyesi üretmeli',
        descriptionEn: 'Arduino D13 digital output must drive HIGH level (3.0V)',
      },
    ],
  },
  {
    id: 'generic-erc-safety',
    titleTr: 'Deney 5: Genel Devre Elektrik Kuralı (ERC)',
    titleEn: 'Lab 5: Circuit ERC Electrical Safety Check',
    durationMs: 120,
    assertions: [
      {
        id: 'erc-clean',
        kind: 'no_erc_errors',
        descriptionTr: 'Devrede kritik ERC kısa devre veya ters kutup hatası olmamalı',
        descriptionEn: 'Circuit must have zero critical ERC errors',
      },
    ],
  },
];

export function buildGraderReportJson(
  result: AutoGraderResult,
  rubricId: string,
  rubricTitle: string,
): string {
  return JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      rubricId,
      rubricTitle,
      passed: result.passed,
      score: result.score,
      maxScore: result.maxScore,
      durationMs: result.durationMs,
      checks: result.checks,
    },
    null,
    2,
  );
}

export const ClassroomGraderModal: React.FC<ClassroomGraderModalProps> = ({
  open,
  lang,
  parts = [],
  wires = [],
  files = [],
  activeTemplateId = 'custom',
  onRunScenario,
  onClose,
}) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AutoGraderResult | null>(null);
  const [apiUrl, setApiUrl] = useState('/backend/api');
  const [joinCode, setJoinCode] = useState('');
  const [apiStatus, setApiStatus] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<StoredAuthSession | null>(() => loadStoredAuth());
  const [authEmail, setAuthEmail] = useState('');
  const [authPass, setAuthPass] = useState('');
  const [authName, setAuthName] = useState('');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [classrooms, setClassrooms] = useState<BackendClassroom[]>([]);
  const [assignments, setAssignments] = useState<BackendAssignment[]>([]);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<number>(0);
  const [apiBusy, setApiBusy] = useState(false);
  const [useCustomJson, setUseCustomJson] = useState(false);
  const [customJsonText, setCustomJsonText] = useState('');
  const [customJsonError, setCustomJsonError] = useState<string | null>(null);
  const [customScenario, setCustomScenario] = useState<AutoGraderScenario | null>(null);

  if (!open) return null;

  const scenario = useCustomJson && customScenario ? customScenario : BUILTIN_SCENARIOS[selectedIdx] ?? BUILTIN_SCENARIOS[0];

  const handleRun = async () => {
    let scenarioToRun: AutoGraderScenario = BUILTIN_SCENARIOS[selectedIdx] ?? BUILTIN_SCENARIOS[0];
    if (useCustomJson) {
      try {
        const parsed = JSON.parse(customJsonText) as AutoGraderScenario;
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.assertions)) {
          setCustomJsonError(
            lang === 'tr' ? 'Geçersiz AutoGraderScenario: "assertions" dizisi zorunludur.' : 'Invalid AutoGraderScenario: an "assertions" array is required.',
          );
          return;
        }
        setCustomJsonError(null);
        setCustomScenario(parsed);
        scenarioToRun = parsed;
      } catch (err) {
        setCustomJsonError(err instanceof Error ? err.message : 'Invalid JSON syntax.');
        return;
      }
    }
    setRunning(true);
    try {
      const res = await onRunScenario(scenarioToRun);
      setResult(res);
    } finally {
      setRunning(false);
    }
  };

  const handleToggleCustomJson = () => {
    const nextOpen = !useCustomJson;
    setUseCustomJson(nextOpen);
    if (nextOpen) {
      setCustomJsonText(JSON.stringify(scenario, null, 2));
      setCustomJsonError(null);
      setCustomScenario(null);
    }
  };

  const handlePingClass = async () => {
    setApiBusy(true);
    try {
      const resp = await pingBackendApi(apiUrl);
      if (resp.ok) {
        setApiStatus(lang === 'tr' ? 'PHP/MySQL API bağlantısı doğrulandı.' : 'PHP/MySQL API connected.');
        if (authSession) {
          const roomsRes = await listClassrooms(apiUrl, authSession.token);
          if (roomsRes.ok && roomsRes.data) {
            setClassrooms(roomsRes.data.classrooms);
          }
        }
      } else if (resp.status > 0) {
        setApiStatus(`HTTP ${resp.status} — ${lang === 'tr' ? 'yerel çevrimdışı mod aktif.' : 'local offline mode active.'}`);
      } else {
        setApiStatus(
          lang === 'tr'
            ? 'Statik tarayıcı modu: AutoGrader sonuçları yerel tarayıcıda çalıştırıldı.'
            : 'Static browser mode: AutoGrader runs 100% locally in Web Worker.',
        );
      }
    } finally {
      setApiBusy(false);
    }
  };

  const handleAuthSubmit = async () => {
    if (!authEmail.trim() || !authPass) {
      setApiStatus(lang === 'tr' ? 'E-posta ve şifre gerekli.' : 'Email and password required.');
      return;
    }
    setApiBusy(true);
    try {
      const res =
        authMode === 'login'
          ? await loginAccount(apiUrl, authEmail.trim(), authPass)
          : await registerAccount(apiUrl, {
              email: authEmail.trim(),
              password: authPass,
              full_name: authName.trim() || authEmail.split('@')[0],
            });
      if (!res.ok || !res.data) {
        setApiStatus(res.error || (lang === 'tr' ? 'Oturum açılamadı.' : 'Authentication failed.'));
        return;
      }
      const nextSession: StoredAuthSession = { token: res.data.token, user: res.data.user };
      saveStoredAuth(nextSession);
      setAuthSession(nextSession);
      setAuthPass('');
      setApiStatus(
        lang === 'tr'
          ? `Giriş yapıldı: ${res.data.user.full_name} (${res.data.user.role})`
          : `Signed in as ${res.data.user.full_name} (${res.data.user.role})`,
      );
      const roomsRes = await listClassrooms(apiUrl, nextSession.token);
      if (roomsRes.ok && roomsRes.data) {
        setClassrooms(roomsRes.data.classrooms);
      }
    } finally {
      setApiBusy(false);
    }
  };

  const handleJoinClass = async () => {
    if (!authSession) {
      setApiStatus(lang === 'tr' ? 'Sınıfa katılmak için önce oturum açın.' : 'Sign in first to join a classroom.');
      return;
    }
    if (!joinCode.trim()) {
      setApiStatus(lang === 'tr' ? 'Sınıf kodu girin.' : 'Enter a classroom join code.');
      return;
    }
    setApiBusy(true);
    try {
      const res = await joinClassroom(apiUrl, authSession.token, joinCode.trim());
      if (!res.ok || !res.data) {
        setApiStatus(res.error || (lang === 'tr' ? 'Sınıfa katılınamadı.' : 'Failed to join classroom.'));
        return;
      }
      setApiStatus(
        lang === 'tr'
          ? `Sınıfa katılındı (#${res.data.classroom_id}${res.data.title ? ` · ${res.data.title}` : ''}).`
          : `Joined classroom (#${res.data.classroom_id}${res.data.title ? ` · ${res.data.title}` : ''}).`,
      );
      const [roomsRes, assignRes] = await Promise.all([
        listClassrooms(apiUrl, authSession.token),
        listAssignments(apiUrl, authSession.token, res.data.classroom_id),
      ]);
      if (roomsRes.ok && roomsRes.data) setClassrooms(roomsRes.data.classrooms);
      if (assignRes.ok && assignRes.data) {
        setAssignments(assignRes.data.assignments);
        if (assignRes.data.assignments[0]) {
          setSelectedAssignmentId(assignRes.data.assignments[0].id);
        }
      }
    } finally {
      setApiBusy(false);
    }
  };

  const handleSubmitGrade = async () => {
    if (!authSession || !result || selectedAssignmentId <= 0) {
      setApiStatus(
        lang === 'tr'
          ? 'Ödev göndermek için oturum açın, ödev seçin ve testi çalıştırın.'
          : 'Sign in, select an assignment, and run the grader before submitting.',
      );
      return;
    }
    setApiBusy(true);
    try {
      const res = await submitAssignmentResult(apiUrl, authSession.token, {
        assignmentId: selectedAssignmentId,
        parts,
        wires,
        files,
        result,
      });
      if (!res.ok || !res.data) {
        setApiStatus(res.error || (lang === 'tr' ? 'Gönderim başarısız.' : 'Submission failed.'));
        return;
      }
      setApiStatus(
        lang === 'tr'
          ? `Ödev kaydedildi: ${res.data.score}/${res.data.max_score} (${res.data.passed ? 'GEÇTİ' : 'KALDI'})`
          : `Submission saved: ${res.data.score}/${res.data.max_score} (${res.data.passed ? 'PASS' : 'FAIL'})`,
      );
    } finally {
      setApiBusy(false);
    }
  };

  const handleSaveCloud = async () => {
    if (!authSession) {
      setApiStatus(lang === 'tr' ? 'Buluta kaydetmek için oturum açın.' : 'Sign in to save to cloud.');
      return;
    }
    setApiBusy(true);
    try {
      const mcu = parts.find((p) => p.type.includes('arduino') || p.type.includes('esp32') || p.type.includes('pico') || p.type.includes('stm32'));
      const res = await saveCloudProject(apiUrl, authSession.token, {
        title: activeTemplateId || 'SILICORE Circuit',
        mcuType: mcu?.type ?? 'arduino-uno',
        parts,
        wires,
        files,
      });
      if (!res.ok || !res.data) {
        setApiStatus(res.error || (lang === 'tr' ? 'Proje kaydedilemedi.' : 'Failed to save project.'));
        return;
      }
      setApiStatus(
        lang === 'tr'
          ? `Buluta kaydedildi (slug: ${res.data.slug}).`
          : `Saved to cloud (slug: ${res.data.slug}).`,
      );
    } finally {
      setApiBusy(false);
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
            <button type="button" className="wb-btn" onClick={handleToggleCustomJson} data-testid="btn-toggle-custom-json">
              {useCustomJson
                ? lang === 'tr'
                  ? 'Özel JSON Kapat'
                  : 'Close Custom JSON'
                : lang === 'tr'
                  ? 'Özel JSON Aç'
                  : 'Custom JSON'}
            </button>
          </div>

          {useCustomJson && (
            <div
              data-testid="custom-json-panel"
              style={{
                border: '1px solid var(--border-hairline)',
                borderRadius: 'var(--radius-md)',
                padding: 10,
                background: 'var(--bg-well)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                {lang === 'tr'
                  ? 'Öğretmenler kendi AutoGraderScenario JSON senaryosunu buraya yapıştırıp çalıştırabilir.'
                  : 'Instructors can paste and run a custom AutoGraderScenario JSON here.'}
              </span>
              <textarea
                data-testid="custom-json-textarea"
                value={customJsonText}
                onChange={(e) => {
                  setCustomJsonText(e.target.value);
                  if (customJsonError) setCustomJsonError(null);
                }}
                rows={10}
                spellCheck={false}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  padding: 6,
                  border: '1px solid var(--border-hairline)',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-base, #0d1117)',
                  color: 'var(--ink-primary)',
                  resize: 'vertical',
                }}
              />
              {customJsonError && (
                <div
                  data-testid="custom-json-error"
                  style={{ fontSize: 11.5, color: 'var(--accent-danger)' }}
                >
                  {lang === 'tr' ? 'JSON ayrıştırma hatası:' : 'JSON parse error:'} {customJsonError}
                </div>
              )}
            </div>
          )}

          {result && (
            <div
              data-testid="grader-result-banner"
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ color: 'var(--ink-secondary)' }}>{result.durationMs} ms sim</span>
                  <button
                    type="button"
                    className="wb-btn"
                    data-testid="btn-grader-export-json"
                    style={{ height: 22, padding: '0 8px', fontSize: 11 }}
                    onClick={() => {
                      const json = buildGraderReportJson(
                        result,
                        scenario.id,
                        lang === 'tr' ? scenario.titleTr : scenario.titleEn,
                      );
                      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `silicore-grade-${scenario.id}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                  >
                    JSON
                  </button>
                </div>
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
              <button type="button" className="wb-btn" disabled={apiBusy} onClick={handlePingClass}>
                {lang === 'tr' ? 'API Kontrol' : 'Check API'}
              </button>
              <button type="button" className="wb-btn" disabled={apiBusy || !joinCode.trim()} onClick={handleJoinClass}>
                {lang === 'tr' ? 'Sınıfa Katıl' : 'Join Class'}
              </button>
            </div>
            {!authSession ? (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="email"
                  className="wb-input"
                  style={{ flex: 1, minWidth: 140 }}
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="email@okul.edu.tr"
                />
                {authMode === 'register' && (
                  <input
                    type="text"
                    className="wb-input"
                    style={{ width: 120 }}
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder={lang === 'tr' ? 'Ad Soyad' : 'Full Name'}
                  />
                )}
                <input
                  type="password"
                  className="wb-input"
                  style={{ width: 120 }}
                  value={authPass}
                  onChange={(e) => setAuthPass(e.target.value)}
                  placeholder={lang === 'tr' ? 'Şifre (8+)' : 'Password (8+)'}
                />
                <button type="button" className="wb-btn" disabled={apiBusy} onClick={handleAuthSubmit}>
                  {authMode === 'login'
                    ? (lang === 'tr' ? 'Giriş' : 'Sign In')
                    : (lang === 'tr' ? 'Kayıt Ol' : 'Register')}
                </button>
                <button
                  type="button"
                  className="wb-mini-btn"
                  onClick={() => setAuthMode((m) => (m === 'login' ? 'register' : 'login'))}
                >
                  {authMode === 'login'
                    ? (lang === 'tr' ? 'Yeni Hesap' : 'New Account')
                    : (lang === 'tr' ? 'Girişe Dön' : 'Back to Login')}
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="mono" style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
                  {authSession.user.full_name} ({authSession.user.role})
                </span>
                {classrooms.length > 0 && (
                  <select
                    className="wb-select"
                    style={{ maxWidth: 170 }}
                    onChange={async (e) => {
                      const cid = Number(e.target.value);
                      if (cid > 0) {
                        const res = await listAssignments(apiUrl, authSession.token, cid);
                        if (res.ok && res.data) {
                          setAssignments(res.data.assignments);
                          setSelectedAssignmentId(res.data.assignments[0]?.id ?? 0);
                        }
                      }
                    }}
                  >
                    <option value={0}>{lang === 'tr' ? 'Sınıf Seç' : 'Select Class'}</option>
                    {classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.join_code})
                      </option>
                    ))}
                  </select>
                )}
                {assignments.length > 0 && (
                  <select
                    className="wb-select"
                    style={{ maxWidth: 170 }}
                    value={selectedAssignmentId}
                    onChange={(e) => setSelectedAssignmentId(Number(e.target.value))}
                  >
                    {assignments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  className="wb-btn"
                  disabled={apiBusy || !result || selectedAssignmentId <= 0}
                  onClick={handleSubmitGrade}
                >
                  {lang === 'tr' ? 'Ödevi Gönder' : 'Submit Grade'}
                </button>
                <button type="button" className="wb-btn" disabled={apiBusy} onClick={handleSaveCloud}>
                  {lang === 'tr' ? 'Buluta Kaydet' : 'Save Cloud'}
                </button>
                <button
                  type="button"
                  className="wb-mini-btn"
                  onClick={() => {
                    saveStoredAuth(null);
                    setAuthSession(null);
                    setClassrooms([]);
                    setAssignments([]);
                    setSelectedAssignmentId(0);
                  }}
                >
                  {lang === 'tr' ? 'Çıkış' : 'Sign Out'}
                </button>
              </div>
            )}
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
