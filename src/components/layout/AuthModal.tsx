import React, { useEffect, useState } from 'react';
import { COMPONENT_CATALOG } from '../../catalog';
import type { Lang } from '../../i18n';
import type { PlacedComponent, ProjectFile, WireConnection } from '../../types/simulator';
import type { StoredAuthSession } from '../../utils/backendApi';
import {
  GUEST_MAX_MCUS,
  GUEST_MAX_PARTS,
  deleteUserProject,
  hybridLogin,
  hybridRegister,
  isLocalSession,
  listUserProjects,
  loadUserProjectPayload,
  saveUserProject,
  type AccessGateReason,
  type SavedUserProject,
} from '../../utils/authPolicy';

export interface AuthModalProps {
  open: boolean;
  lang: Lang;
  session: StoredAuthSession | null;
  gateReason?: AccessGateReason | null;
  currentParts: PlacedComponent[];
  currentWires: WireConnection[];
  currentFiles: ProjectFile[];
  currentMcuType: string;
  defaultProjectTitle: string;
  onAuthSuccess: (session: StoredAuthSession) => void;
  onLogout: () => void;
  onLoadProject: (title: string, parts: PlacedComponent[], wires: WireConnection[], files: ProjectFile[]) => void;
  onOpenKvkk?: () => void;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  lang,
  session,
  gateReason,
  currentParts,
  currentWires,
  currentFiles,
  currentMcuType,
  defaultProjectTitle,
  onAuthSuccess,
  onLogout,
  onLoadProject,
  onOpenKvkk,
  onClose,
}) => {
  const tr = lang === 'tr';
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [institution, setInstitution] = useState('');
  const [kvkkAccepted, setKvkkAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [projects, setProjects] = useState<SavedUserProject[]>([]);
  const [saveTitle, setSaveTitle] = useState(defaultProjectTitle);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaveFeedback(null);
    setSaveTitle(defaultProjectTitle);
    if (session) {
      void listUserProjects(session).then(setProjects);
    }
  }, [open, session, defaultProjectTitle]);

  if (!open) return null;

  const gateBannerText = (): string | null => {
    if (!gateReason) return null;
    if (gateReason === 'part_limit') {
      return tr
        ? `Misafir kullanıcılar en fazla ${GUEST_MAX_PARTS} bileşen ekleyebilir. Ücretsiz üye olarak sınırsız devre kurun!`
        : `Guests can place up to ${GUEST_MAX_PARTS} parts. Create a free account for unlimited circuits!`;
    }
    if (gateReason === 'mcu_limit') {
      return tr
        ? `Misafir kullanıcılar en fazla ${GUEST_MAX_MCUS} MCU kartı ekleyebilir. Çoklu MCU projeleri için ücretsiz üye olun!`
        : `Guests are limited to ${GUEST_MAX_MCUS} MCU board. Sign up free to build multi-MCU systems!`;
    }
    if (gateReason === 'export_locked') {
      return tr
        ? 'Şema (.svg) ve devre (.json) dışa aktarma sadece üyelere açıktır. Ücretsiz üye olun!'
        : 'Schematic (.svg) and diagram (.json) export is available to free members. Sign up now!';
    }
    return tr
      ? 'Projelerinizi kaydetmek için ücretsiz üye olun veya giriş yapın.'
      : 'Sign up free or log in to save and reload your projects.';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'register' && !kvkkAccepted) {
      setError(
        tr
          ? 'Kayıt olmak için KVKK Aydınlatma Metni ve Çerez Politikasını onaylamanız gerekir.'
          : 'Please accept the Privacy (KVKK) and Cookie Notice to register.',
      );
      return;
    }
    setBusy(true);
    try {
      const res =
        mode === 'register'
          ? await hybridRegister({
              email,
              password,
              full_name: fullName,
              institution_name: institution,
            })
          : await hybridLogin(email, password);
      if (!res.ok || !res.session) {
        setError(res.error || (tr ? 'İşlem başarısız.' : 'Authentication failed.'));
        return;
      }
      onAuthSuccess(res.session);
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCurrent = async () => {
    if (!session) return;
    setSaveFeedback(null);
    const res = await saveUserProject(session, {
      title: saveTitle,
      mcuType: currentMcuType,
      parts: currentParts,
      wires: currentWires,
      files: currentFiles,
    });
    if (res.ok) {
      setSaveFeedback(tr ? 'Proje kaydedildi.' : 'Project saved.');
      const updated = await listUserProjects(session);
      setProjects(updated);
    } else {
      setSaveFeedback(res.error || (tr ? 'Kayıt hatası.' : 'Save failed.'));
    }
  };

  const handleOpenSaved = async (proj: SavedUserProject) => {
    if (!session) return;
    const payload = await loadUserProjectPayload(session, proj);
    if (!payload) return;
    onLoadProject(proj.title, payload.parts, payload.wires, payload.files);
    onClose();
  };

  const handleDeleteSaved = async (slug: string) => {
    if (!session) return;
    await deleteUserProject(session, slug);
    setProjects(await listUserProjects(session));
  };

  const banner = gateBannerText();

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div
        className="wb-modal"
        data-testid="auth-modal"
        style={{ width: 'min(560px, 94vw)', maxHeight: '86vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="wb-modal-head">
          <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-copper)' }}>
            {session
              ? tr
                ? 'Üye Hesabı & Kayıtlı Projeler'
                : 'Member Account & Saved Projects'
              : tr
                ? 'SILICORE LAB Üyelik (Ücretsiz)'
                : 'SILICORE LAB Free Account'}
          </span>
          <button type="button" className="wb-mini-btn" onClick={onClose}>
            {tr ? 'Kapat' : 'Close'}
          </button>
        </div>

        <div style={{ overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12, fontSize: 12.5 }}>
          {!session ? (
            <>
              {banner && (
                <div
                  data-testid="auth-gate-banner"
                  style={{
                    padding: '9px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--accent-copper)',
                    background: 'rgba(217, 119, 6, 0.12)',
                    color: 'var(--ink-primary)',
                    fontWeight: 600,
                  }}
                >
                  {banner}
                </div>
              )}

              {/* Tier comparison */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-hairline)',
                    background: 'var(--bg-well)',
                  }}
                >
                  <div style={{ fontWeight: 700, color: 'var(--ink-secondary)', marginBottom: 4 }}>
                    {tr ? 'Misafir (Sınırlı)' : 'Guest (Limited)'}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                    • {tr ? `${COMPONENT_CATALOG.length} parça kataloğunu incele` : `Browse all ${COMPONENT_CATALOG.length} parts`}
                    <br />• {tr ? `Maks. ${GUEST_MAX_PARTS} bileşen & ${GUEST_MAX_MCUS} MCU` : `Max ${GUEST_MAX_PARTS} parts & ${GUEST_MAX_MCUS} MCU`}
                    <br />• {tr ? 'Dışa aktarma & kayıt kapalı' : 'Export & save locked'}
                  </div>
                </div>
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--accent-signal)',
                    background: 'var(--bg-well)',
                  }}
                >
                  <div style={{ fontWeight: 700, color: 'var(--accent-signal)', marginBottom: 4 }}>
                    {tr ? 'Ücretsiz Üye (Tam Erişim)' : 'Free Member (Full Access)'}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-primary)' }}>
                    • {tr ? 'Sınırsız bileşen & çoklu MCU' : 'Unlimited parts & multi-MCU'}
                    <br />• {tr ? 'SVG / JSON / CSV dışa aktarma' : 'SVG / JSON / CSV export'}
                    <br />• {tr ? 'Proje kaydetme & bulut hazır' : 'Save projects & cloud-ready'}
                  </div>
                </div>
              </div>

              {/* Tabs */}
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={`wb-pill ${mode === 'register' ? 'active' : ''}`}
                  data-testid="auth-tab-register"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                >
                  {tr ? 'Ücretsiz Kayıt Ol' : 'Sign Up Free'}
                </button>
                <button
                  type="button"
                  className={`wb-pill ${mode === 'login' ? 'active' : ''}`}
                  data-testid="auth-tab-login"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                >
                  {tr ? 'Giriş Yap' : 'Log In'}
                </button>
              </div>

              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {mode === 'register' && (
                  <input
                    type="text"
                    className="wb-input"
                    data-testid="auth-fullname"
                    placeholder={tr ? 'Ad Soyad' : 'Full Name'}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                )}
                <input
                  type="email"
                  className="wb-input"
                  data-testid="auth-email"
                  placeholder={tr ? 'E-posta (ör. ad@uni.edu.tr)' : 'Email address'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <input
                  type="password"
                  className="wb-input"
                  data-testid="auth-password"
                  placeholder={tr ? 'Şifre (en az 8 karakter)' : 'Password (min 8 chars)'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                />
                {mode === 'register' && (
                  <>
                    <input
                      type="text"
                      className="wb-input"
                      data-testid="auth-institution"
                      placeholder={tr ? 'Üniversite / Okul (opsiyonel)' : 'University / School (optional)'}
                      value={institution}
                      onChange={(e) => setInstitution(e.target.value)}
                    />
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                        fontSize: 11.5,
                        color: 'var(--ink-secondary)',
                        cursor: 'pointer',
                        lineHeight: 1.4,
                      }}
                    >
                      <input
                        type="checkbox"
                        data-testid="auth-kvkk-checkbox"
                        checked={kvkkAccepted}
                        onChange={(e) => setKvkkAccepted(e.target.checked)}
                        style={{ marginTop: 2 }}
                      />
                      <span>
                        {tr ? '6698 sayılı ' : 'I accept the '}
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.preventDefault();
                            onOpenKvkk?.();
                          }}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            color: 'var(--accent-cyan)',
                            textDecoration: 'underline',
                            cursor: 'pointer',
                            fontSize: 'inherit',
                          }}
                        >
                          {tr ? 'KVKK Aydınlatma Metni ve Çerez Politikası' : 'KVKK Privacy & Cookie Notice'}
                        </button>
                        {tr ? '’nı okudum, onaylıyorum.' : '.'}
                      </span>
                    </label>
                  </>
                )}
                {error && (
                  <div style={{ color: '#ef4444', fontSize: 12, fontWeight: 600 }} data-testid="auth-error">
                    {error}
                  </div>
                )}
                <button
                  type="submit"
                  className="wb-btn wb-btn-run"
                  data-testid="auth-submit"
                  disabled={busy}
                  style={{ height: 34, justifyContent: 'center', fontWeight: 700 }}
                >
                  {busy
                    ? tr
                      ? 'İşleniyor...'
                      : 'Please wait...'
                    : mode === 'register'
                      ? tr
                        ? 'Ücretsiz Hesap Oluştur & Tam Erişimi Aç'
                        : 'Create Free Account & Unlock Full Access'
                      : tr
                        ? 'Giriş Yap'
                        : 'Log In'}
                </button>
              </form>
            </>
          ) : (
            <>
              {/* Logged-in Profile */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--accent-signal)',
                  background: 'var(--bg-well)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }} data-testid="auth-profile-name">
                    {session.user.full_name}
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
                    {session.user.email} ·{' '}
                    <span style={{ color: 'var(--accent-signal)' }}>
                      {tr ? 'Tam Erişim Aktif' : 'Full Access Active'}
                    </span>
                  </div>
                  <div className="mono" style={{ fontSize: 10, color: 'var(--ink-muted)', marginTop: 2 }}>
                    {isLocalSession(session)
                      ? tr
                        ? 'Depolama: Yerel Tarayıcı (PHP/MySQL sunucu bağlandığında bulut hesapları aktif olur)'
                        : 'Storage: Local Browser (Cloud accounts activate when PHP/MySQL API is connected)'
                      : tr
                        ? 'Depolama: Bulut Sunucu (PHP/MySQL)'
                        : 'Storage: Cloud Server (PHP/MySQL)'}
                  </div>
                </div>
                <button
                  type="button"
                  className="wb-mini-btn"
                  data-testid="btn-auth-logout"
                  onClick={onLogout}
                >
                  {tr ? 'Çıkış Yap' : 'Log Out'}
                </button>
              </div>

              {/* Save current project */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontWeight: 700, fontSize: 12 }}>
                  {tr ? 'Mevcut Projeyi Kaydet' : 'Save Current Project'}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="text"
                    className="wb-input"
                    data-testid="input-save-project-title"
                    style={{ flex: 1 }}
                    value={saveTitle}
                    onChange={(e) => setSaveTitle(e.target.value)}
                    placeholder={tr ? 'Proje adı...' : 'Project title...'}
                  />
                  <button
                    type="button"
                    className="wb-btn wb-btn-run"
                    data-testid="btn-save-user-project"
                    onClick={handleSaveCurrent}
                  >
                    {tr ? 'Kaydet' : 'Save'}
                  </button>
                </div>
                {saveFeedback && (
                  <div className="mono" style={{ fontSize: 11, color: 'var(--accent-signal)' }}>
                    {saveFeedback}
                  </div>
                )}
              </div>

              {/* Saved projects list */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontWeight: 700, fontSize: 12 }}>
                  {tr ? `Kayıtlı Projelerim (${projects.length})` : `My Saved Projects (${projects.length})`}
                </div>
                {projects.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    {tr ? 'Henüz kayıtlı projeniz yok.' : 'No saved projects yet.'}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {projects.map((p) => (
                      <div
                        key={p.slug}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                          padding: '7px 10px',
                          borderRadius: 'var(--radius-md)',
                          border: '1px solid var(--border-hairline)',
                          background: 'var(--bg-well)',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 12 }}>{p.title}</div>
                          <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                            {p.mcuType} · {new Date(p.updatedAt).toLocaleString()}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="wb-mini-btn"
                            onClick={() => void handleOpenSaved(p)}
                          >
                            {tr ? 'Aç' : 'Open'}
                          </button>
                          <button
                            type="button"
                            className="wb-mini-btn"
                            style={{ color: '#ef4444' }}
                            onClick={() => void handleDeleteSaved(p.slug)}
                          >
                            {tr ? 'Sil' : 'Del'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
