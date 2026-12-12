import React, { useState } from 'react';
import type { Lang } from '../../i18n';

export interface UserGuideModalProps {
  open: boolean;
  lang: Lang;
  onClose: () => void;
  onOpenTemplates: () => void;
  onOpenAuth?: () => void;
}

type GuideTab = 'quickstart' | 'about' | 'mistakes';

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  open,
  lang,
  onClose,
  onOpenTemplates,
  onOpenAuth,
}) => {
  const [tab, setTab] = useState<GuideTab>('quickstart');
  if (!open) return null;
  const tr = lang === 'tr';

  const cardStyle: React.CSSProperties = {
    padding: '10px 12px',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border-hairline)',
    background: 'var(--bg-well)',
    display: 'flex',
    flexDirection: 'column',
    gap: 5,
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div
        className="wb-modal"
        data-testid="user-guide-modal"
        style={{ width: 'min(740px, 94vw)', maxHeight: '86vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="wb-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="mono" style={{ fontWeight: 700, color: 'var(--accent-copper)' }}>
              SILICORE LAB
            </span>
            <span style={{ fontWeight: 600 }}>
              {tr ? 'Kullanım Rehberi & Tanıtım' : 'User Guide & Platform Overview'}
            </span>
          </div>
          <button type="button" className="wb-mini-btn" onClick={onClose}>
            {tr ? 'Kapat' : 'Close'}
          </button>
        </div>

        {/* Sub-navigation tabs */}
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
            className={`wb-pill ${tab === 'quickstart' ? 'active' : ''}`}
            data-testid="guide-tab-quickstart"
            onClick={() => setTab('quickstart')}
          >
            {tr ? '1. Hızlı Başlangıç (4 Adım)' : '1. Quick Start (4 Steps)'}
          </button>
          <button
            type="button"
            className={`wb-pill ${tab === 'about' ? 'active' : ''}`}
            data-testid="guide-tab-about"
            onClick={() => setTab('about')}
          >
            {tr ? '2. Nedir & Neler Yapabilirsin?' : '2. What It Does'}
          </button>
          <button
            type="button"
            className={`wb-pill ${tab === 'mistakes' ? 'active' : ''}`}
            data-testid="guide-tab-mistakes"
            onClick={() => setTab('mistakes')}
          >
            {tr ? '3. Mühendislik İpuçları (ERC)' : '3. Engineering Tips (ERC)'}
          </button>
        </div>

        <div style={{ overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12, fontSize: 12.5, lineHeight: 1.55 }}>
          {tab === 'quickstart' && (
            <>
              <p style={{ margin: 0, color: 'var(--ink-secondary)' }}>
                {tr
                  ? 'SILICORE LAB, gerçek donanım almadan tarayıcında devre kurup kod yazabileceğin, elektrik fiziğini gerçek zamanlı ölçebileceğin bir gömülü sistem laboratuvarıdır.'
                  : 'SILICORE LAB is a browser-native embedded systems & nonlinear circuit physics lab where you wire real boards, write firmware, and inspect live signals without hardware.'}
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
                <div style={cardStyle}>
                  <strong style={{ color: 'var(--accent-copper)' }}>
                    {tr ? 'Adım 1 — Bileşen Ekle & Yerleştir' : 'Step 1 — Place & Arrange Parts'}
                  </strong>
                  <span style={{ color: 'var(--ink-primary)' }}>
                    {tr
                      ? 'Sol paletten istediğin kartı, sensörü veya pasif elemanı tıkla ya da tuvale sürükle. Parçayı seçip R ile 90° döndür, Del ile sil, boş tuvalde sürükleyerek toplu seçim yap.'
                      : 'Click or drag any MCU, sensor, or passive from the left palette onto the canvas. Press R to rotate 90°, Del to remove, or drag on empty canvas for multi-selection.'}
                  </span>
                </div>

                <div style={cardStyle}>
                  <strong style={{ color: 'var(--accent-cyan)' }}>
                    {tr ? 'Adım 2 — Kablo Çek & Voltaj Gör' : 'Step 2 — Wire & Inspect Voltages'}
                  </strong>
                  <span style={{ color: 'var(--ink-primary)' }}>
                    {tr
                      ? 'Bir pinin üzerine tıkla, ardından hedef pine tıkla. Kırmızı (+), Siyah (GND) gibi renkleri üst çubuktan seç. Tuvalde V tuşuna basarak her pindeki canlı gerilimi gör.'
                      : 'Click a source pin, then click a destination pin. Pick wire colors in the top bar. Press V on the canvas to overlay live solved node voltages on every pin.'}
                  </span>
                </div>

                <div style={cardStyle}>
                  <strong style={{ color: 'var(--accent-signal)' }}>
                    {tr ? 'Adım 3 — Kod Yaz, Derle & Çalıştır' : 'Step 3 — Code, Build & Run'}
                  </strong>
                  <span style={{ color: 'var(--ink-primary)' }}>
                    {tr
                      ? 'Sağdaki editörde Arduino C++, MicroPython veya AVR Assembly yaz. Ctrl+S ile derleyip çalıştır. Çoklu MCU projelerinde her kartın kendi güç (PWR) ve çalışma (RUN) kontrolü vardır.'
                      : 'Write Arduino C++, MicroPython, or AVR Assembly in the right editor. Press Ctrl+S to build and run. In multi-MCU rigs, each board has independent PWR and RUN switches.'}
                  </span>
                </div>

                <div style={cardStyle}>
                  <strong style={{ color: 'var(--accent-violet, #a855f7)' }}>
                    {tr ? 'Adım 4 — Gerçek Ölçüm Aletleriyle Doğrula' : 'Step 4 — Measure with Real Instruments'}
                  </strong>
                  <span style={{ color: 'var(--ink-primary)' }}>
                    {tr
                      ? 'Alt panelden Seri Monitör/Plotter, 4 kanallı Osiloskop (+FFT), 8 kanallı Lojik Analizör, I2C/SPI/UART/CAN Bus Sniffer ve Güç/ERC sekmesini izle. Bir pine sağ tıklayıp doğrudan proba bağla.'
                      : 'Use the bottom instruments: Serial Monitor/Plotter, 4-ch Oscilloscope (+FFT), 8-ch Logic Analyzer, Bus Sniffer, and Power/ERC. Right-click any pin to attach a probe.'}
                  </span>
                </div>
              </div>
            </>
          )}

          {tab === 'about' && (
            <>
              <div style={cardStyle}>
                <strong style={{ color: 'var(--accent-copper)' }}>
                  {tr ? 'Gerçekçi Mühendislik Motoru (Oyuncak Değil)' : 'Real Engineering Engine (Not a Toy)'}
                </strong>
                <p style={{ margin: 0, color: 'var(--ink-primary)' }}>
                  {tr
                    ? 'SILICORE LAB, basit animasyonlar yerine Newton-Raphson doğrusal olmayan düğüm analizi (MNA) çözer. Dirençsiz LED bağlarsan aşırı akımdan ısınır ve yanar; 3.3V pine 5V verirsen ERC003 gerilim hatası alırsın; ortak GND bağlamazsan iletişim ve sensör okuması başarısız olur.'
                    : 'Instead of fake animations, SILICORE LAB solves nonlinear Modified Nodal Analysis (MNA). An LED without a resistor overheats and burns open; applying 5V to a 3.3V pin triggers ERC003; missing common GND breaks circuits and buses.'}
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                <div style={cardStyle}>
                  <strong className="mono" style={{ color: 'var(--accent-cyan)' }}>16 MCU Kartı</strong>
                  <span style={{ color: 'var(--ink-secondary)' }}>
                    {tr
                      ? 'Arduino Uno/Nano/Mega/Leonardo/Pro Mini, ATtiny85, ESP32/S3/C3, ESP8266, Raspberry Pi Pico/W, STM32 Blue/Black Pill, Teensy 4.1, 8051.'
                      : 'Arduino Uno/Nano/Mega/Leonardo/Pro Mini, ATtiny85, ESP32/S3/C3, ESP8266, Raspberry Pi Pico/W, STM32 Blue/Black Pill, Teensy 4.1, 8051.'}
                  </span>
                </div>
                <div style={cardStyle}>
                  <strong className="mono" style={{ color: 'var(--accent-signal)' }}>134 Parça + Datasheet</strong>
                  <span style={{ color: 'var(--ink-secondary)' }}>
                    {tr
                      ? 'Sensörler, OLED/LCD ekranlar, motor/röle/servo sürücüler, 74HC lojik kapılar, 555 zamanlayıcı, pil/güneş paneli ve her parça için çevrimdışı datasheet.'
                      : 'Sensors, OLED/LCD displays, motor/relay/servo drivers, 74HC logic ICs, 555 timer, battery/solar electrochemistry, and offline datasheets for all 134 parts.'}
                  </span>
                </div>
                <div style={cardStyle}>
                  <strong className="mono" style={{ color: 'var(--accent-copper)' }}>Endüstriyel & Kablosuz</strong>
                  <span style={{ color: 'var(--ink-secondary)' }}>
                    {tr
                      ? 'I2C, SPI, UART, CAN-Bus, RS-485 Modbus RTU, LoRa SX1276, Wi-Fi/HTTP, MQTT, ESP-NOW, Bluetooth SPP/HC-05 ve BLE.'
                      : 'I2C, SPI, UART, CAN-Bus, RS-485 Modbus RTU, LoRa SX1276, Wi-Fi/HTTP, MQTT, ESP-NOW, Bluetooth SPP/HC-05, and BLE.'}
                  </span>
                </div>
              </div>

              <div style={cardStyle}>
                <strong style={{ color: 'var(--ink-primary)' }}>
                  {tr ? 'Misafir vs Ücretsiz Üyelik' : 'Guest vs Free Member'}
                </strong>
                <span style={{ color: 'var(--ink-secondary)' }}>
                  {tr
                    ? 'Misafir olarak tüm parçaları inceleyebilir, hazır şablonları çalıştırabilir ve 10 bileşene / 1 MCU’ya kadar kendi devreni kurabilirsin. Ücretsiz üye olduğunda sınırsız bileşen, çoklu MCU, SVG/JSON/CSV dışa aktarma ve proje kaydetme açılır.'
                    : 'As a guest, you can explore all 134 parts, run templates, and build up to 10 components / 1 MCU. Creating a free account unlocks unlimited parts, multi-MCU rigs, SVG/JSON/CSV export, and project saving.'}
                </span>
              </div>
            </>
          )}

          {tab === 'mistakes' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[
                {
                  code: 'ERC002',
                  titleTr: 'Dirençsiz LED Bağlamak (Akım Sınırlama)',
                  titleEn: 'Wiring an LED Without a Resistor',
                  bodyTr: 'Kırmızı LED yaklaşık 2.0V ileri gerilime (Vf) sahiptir. 5V pine doğrudan bağlanırsa akım 50 mA üstüne fırlar ve LED yanar. Formül: R = (Vcc − Vf) / If = (5 − 2) / 0.015 = 200 Ω → standart 220 Ω veya 330 Ω direnç kullan.',
                  bodyEn: 'A red LED drops ~2.0V (Vf). Wired directly to 5V, current spikes past 50 mA and destroys it. Formula: R = (Vcc − Vf) / If = (5 − 2) / 0.015 = 200 Ω → use a 220 Ω or 330 Ω series resistor.',
                },
                {
                  code: 'ERC005',
                  titleTr: 'Ortak Toprak (GND) Unutmak',
                  titleEn: 'Forgetting Common Ground (GND)',
                  bodyTr: 'Harici güç kaynağı, sensör veya ikinci bir MCU (UART/I2C/SPI ile bağlıysa) mutlaka aynı GND hattını paylaşmalıdır. Referans gerilimi ortak olmadan dijital 1/0 seviyeleri okunamaz.',
                  bodyEn: 'External supplies, sensors, and MCUs sharing single-ended signals (UART/I2C/SPI) must share a common GND reference so logic HIGH/LOW voltages are meaningful.',
                },
                {
                  code: 'ERC003',
                  titleTr: '3.3V ve 5V Gerilim Uyumsuzluğu',
                  titleEn: '3.3V vs 5V Logic Domain Mismatch',
                  bodyTr: 'ESP32, Raspberry Pi Pico ve Teensy 4.1 3.3V mantık seviyesi kullanır. 5V bir çıkışı doğrudan 3.3V GPIO pinine bağlamak pini bozar; araya Lojik Seviye Dönüştürücü (level-shifter-4ch) veya gerilim bölücü koy.',
                  bodyEn: 'ESP32, Raspberry Pi Pico, and Teensy 4.1 use 3.3V I/O. Driving 5V directly into a 3.3V pin causes overvoltage; use a 4-ch Level Shifter or resistor divider.',
                },
                {
                  code: 'ERC008 / ERC009',
                  titleTr: 'MCU Pininden Motor veya Röle Sürmek',
                  titleEn: 'Driving Motors or Heavy Loads Directly from GPIO',
                  bodyTr: 'Bir MCU pini en fazla ~20–40 mA verebilir. DC motor, yüksek akımlı şerit LED veya bobin sürmek için NPN/MOSFET transistör veya L298N gibi sürücü entegre + harici güç kaynağı kullan.',
                  bodyEn: 'An MCU pin safely sources only ~20–40 mA. Always drive motors, coils, or LED strips through a MOSFET/BJT or L298N driver powered by an external supply.',
                },
              ].map((item) => (
                <div key={item.code} style={cardStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="wb-pill mono" style={{ color: 'var(--accent-copper)', borderColor: 'var(--accent-copper)' }}>
                      {item.code}
                    </span>
                    <strong>{tr ? item.titleTr : item.titleEn}</strong>
                  </div>
                  <span style={{ color: 'var(--ink-secondary)' }}>
                    {tr ? item.bodyTr : item.bodyEn}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer CTAs */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            padding: '10px 14px',
            borderTop: '1px solid var(--border-hairline)',
            background: 'var(--bg-well)',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="wb-btn"
              onClick={() => {
                onClose();
                onOpenTemplates();
              }}
            >
              {tr ? '19 Hazır Devreyi İncele' : 'Browse 19 Ready Circuits'}
            </button>
            {onOpenAuth && (
              <button
                type="button"
                className="wb-btn"
                style={{ borderColor: 'var(--accent-copper)', color: 'var(--accent-copper)' }}
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
              >
                {tr ? 'Ücretsiz Üye Ol' : 'Create Free Account'}
              </button>
            )}
          </div>
          <button type="button" className="wb-btn wb-btn-run" onClick={onClose}>
            {tr ? 'Laboratuvara Geç' : 'Start Exploring'}
          </button>
        </div>
      </div>
    </div>
  );
};
