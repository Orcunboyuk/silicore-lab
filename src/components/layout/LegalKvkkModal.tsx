import React, { useEffect, useState } from 'react';
import type { Lang } from '../../i18n';

export interface LegalKvkkModalProps {
  open: boolean;
  lang: Lang;
  initialTab?: 'kvkk' | 'cookies' | 'terms';
  onClose: () => void;
  onAcceptAll?: () => void;
}

export const LegalKvkkModal: React.FC<LegalKvkkModalProps> = ({
  open,
  lang,
  initialTab = 'kvkk',
  onClose,
  onAcceptAll,
}) => {
  const [tab, setTab] = useState<'kvkk' | 'cookies' | 'terms'>(initialTab);
  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);
  if (!open) return null;
  const tr = lang === 'tr';

  const boxStyle: React.CSSProperties = {
    padding: '10px 12px',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border-hairline)',
    background: 'var(--bg-well)',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div
        className="wb-modal"
        data-testid="legal-kvkk-modal"
        style={{ width: 'min(680px, 94vw)', maxHeight: '85vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="wb-modal-head">
          <span style={{ fontWeight: 700 }}>
            {tr ? 'KVKK Aydınlatma, Çerezler ve Kullanım Koşulları' : 'Privacy (KVKK), Cookies & Terms'}
          </span>
          <button type="button" className="wb-mini-btn" onClick={onClose}>
            {tr ? 'Kapat' : 'Close'}
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 6,
            padding: '8px 12px',
            borderBottom: '1px solid var(--border-hairline)',
            background: 'var(--bg-well)',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            className={`wb-pill ${tab === 'kvkk' ? 'active' : ''}`}
            onClick={() => setTab('kvkk')}
          >
            {tr ? 'KVKK Aydınlatma (6698)' : 'KVKK / GDPR Notice'}
          </button>
          <button
            type="button"
            className={`wb-pill ${tab === 'cookies' ? 'active' : ''}`}
            onClick={() => setTab('cookies')}
          >
            {tr ? 'Çerez & Depolama' : 'Cookies & Storage'}
          </button>
          <button
            type="button"
            className={`wb-pill ${tab === 'terms' ? 'active' : ''}`}
            onClick={() => setTab('terms')}
          >
            {tr ? 'Kullanım Koşulları' : 'Terms of Use'}
          </button>
        </div>

        <div style={{ overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5, lineHeight: 1.55 }}>
          {tab === 'kvkk' && (
            <>
              <div style={boxStyle}>
                <strong>{tr ? 'Veri Sorumlusu ve Kapsam' : 'Data Controller & Scope'}</strong>
                <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                  {tr
                    ? 'SILICORE LAB (lab.kizagan.tr), 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) uyarınca gizliliğinize önem verir. Devre simülasyon motoru tamamen tarayıcınız içinde çalışır; misafir kullanımda hiçbir kişisel veriniz sunucuya iletilmez.'
                    : 'SILICORE LAB (lab.kizagan.tr) processes all circuit simulation locally in your browser. As a guest, no personal data is transmitted to any external server.'}
                </p>
              </div>
              <div style={boxStyle}>
                <strong>{tr ? 'Üyelikte İşlenen Veriler ve Amaç' : 'Account Data & Purpose'}</strong>
                <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                  {tr
                    ? 'Ücretsiz üye olmanız halinde yalnızca ad-soyad, e-posta adresi, isteğe bağlı okul/kurum bilgisi, güvenli özetlenmiş (Argon2id / SHA-256) parola ve kaydettiğiniz devre dosyaları; hesap doğrulama, proje saklama ve sınıf ödev değerlendirmesi amacıyla işlenir. Üçüncü taraflarla reklam veya pazarlama amacıyla paylaşılmaz.'
                    : 'When creating a free account, only your name, email, optional institution, hashed password (Argon2id/SHA-256), and saved circuits are stored to provide authentication, project persistence, and classroom grading. Data is never sold or shared with advertisers.'}
                </p>
              </div>
              <div style={boxStyle}>
                <strong>{tr ? 'KVKK Madde 11 Haklarınız' : 'Your Rights (KVKK Art. 11 / GDPR)'}</strong>
                <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                  {tr
                    ? 'Kişisel verilerinizin işlenip işlenmediğini öğrenme, düzeltilmesini veya tamamen silinmesini talep etme hakkına sahipsiniz. Yerel tarayıcı verilerinizi istediğiniz an çıkış yaparak veya tarayıcı site verilerini temizleyerek silebilirsiniz.'
                    : 'You may request access, correction, or complete deletion of your account data at any time. Local browser storage can be cleared instantly from your browser settings.'}
                </p>
              </div>
            </>
          )}

          {tab === 'cookies' && (
            <>
              <div style={boxStyle}>
                <strong>{tr ? 'Üçüncü Taraf İzleyici Yok (Sıfır Reklam Çerezi)' : 'Zero Third-Party Trackers'}</strong>
                <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                  {tr
                    ? 'SILICORE LAB hiçbir dış CDN, Google Analytics, reklam piksel veya üçüncü taraf izleme çerezi yüklemez. Okul ve MEB/FATİH ağlarında tamamen izole çalışır.'
                    : 'SILICORE LAB loads zero external CDNs, analytics scripts, ad pixels, or third-party tracking cookies.'}
                </p>
              </div>
              <div style={boxStyle}>
                <strong>{tr ? 'Zorunlu Teknik Yerel Depolama (localStorage)' : 'Strictly Necessary Local Storage'}</strong>
                <table className="wb-table" style={{ fontSize: 11.5 }}>
                  <thead>
                    <tr>
                      <th>{tr ? 'Anahtar' : 'Key'}</th>
                      <th>{tr ? 'Amaç' : 'Purpose'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="mono">silicore_lab_project_v1</td>
                      <td>{tr ? 'Aktif devrenizin sayfa yenilenince kaybolmaması' : 'Preserves active circuit across page reloads'}</td>
                    </tr>
                    <tr>
                      <td className="mono">silicore_lab_layout_v1</td>
                      <td>{tr ? 'Panel genişlikleri, tema ve dil tercihi' : 'Panel sizes, theme, and language preference'}</td>
                    </tr>
                    <tr>
                      <td className="mono">silicore_lab_auth_v1</td>
                      <td>{tr ? 'Oturum anahtarı (yalnızca giriş yapıldığında)' : 'Session token (only when signed in)'}</td>
                    </tr>
                    <tr>
                      <td className="mono">silicore_lab_consent_v1</td>
                      <td>{tr ? 'KVKK & bilgilendirme onayı tercihiniz' : 'Stores your privacy notice acknowledgment'}</td>
                    </tr>
                    <tr>
                      <td className="mono">silicore_lab_local_users_v1</td>
                      <td>{tr ? 'Yerel hesap modu kullanıldığında özetlenmiş (SHA-256) hesap bilgisi' : 'Hashed (SHA-256) account record when using local browser mode'}</td>
                    </tr>
                    <tr>
                      <td className="mono">silicore_lab_local_projects_v1</td>
                      <td>{tr ? 'Yerel hesap modunda kaydettiğiniz projeleriniz' : 'Saved projects stored locally in your browser'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === 'terms' && (
            <div style={boxStyle}>
              <strong>{tr ? 'Eğitim & Mühendislik Simülasyonu Koşulları' : 'Educational & Engineering Simulation Terms'}</strong>
              <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                {tr
                  ? 'SILICORE LAB, elektronik devre ve gömülü sistem prototipleme/eğitim amacıyla geliştirilmiştir. Gerçek fiziksel donanım kurulumundan önce üretici datasheet sınırlarını (gerilim, akım, termal güç, şebeke izolasyonu) ayrıca doğrulamanız gerekir. Misafir kullanıcılar 10 bileşen ve 1 MCU ile deneme yapabilir; ücretsiz üyeler tüm dışa aktarma, çoklu MCU ve proje kayıt özelliklerinden yararlanır.'
                  : 'SILICORE LAB is built for engineering education and rapid prototyping. Always verify real hardware ratings and safety isolation against manufacturer datasheets before energizing physical circuits.'}
              </p>
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 8,
            padding: '10px 14px',
            borderTop: '1px solid var(--border-hairline)',
            background: 'var(--bg-well)',
          }}
        >
          <button
            type="button"
            className="wb-btn wb-btn-run"
            data-testid="btn-kvkk-accept-modal"
            onClick={() => {
              onAcceptAll?.();
              onClose();
            }}
          >
            {tr ? 'Okudum, Onaylıyorum' : 'Accept & Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
