import React from 'react';
import type { Lang } from '../../i18n';

export interface KeyboardShortcutsModalProps {
  open: boolean;
  lang: Lang;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({ open, lang, onClose }) => {
  if (!open) return null;

  const kbdStyle: React.CSSProperties = {
    padding: '2px 6px',
    borderRadius: 3,
    background: 'var(--bg-well)',
    border: '1px solid var(--border-strong)',
    fontFamily: 'var(--font-mono)',
    fontSize: 11,
    color: 'var(--accent-copper)',
  };

  const rows: Array<{ keys: React.ReactNode; actionTr: string; actionEn: string }> = [
    {
      keys: (
        <>
          <kbd style={kbdStyle}>Ctrl+K</kbd> / <kbd style={kbdStyle}>Cmd+K</kbd>
        </>
      ),
      actionTr: 'Komut paletini aç (şablon, bileşen, komut)',
      actionEn: 'Open Command Palette (templates, parts, commands)',
    },
    {
      keys: (
        <>
          <kbd style={kbdStyle}>Ctrl+S</kbd> / <kbd style={kbdStyle}>Ctrl+Enter</kbd>
        </>
      ),
      actionTr: "Kodu derle ve seçili MCU'ya yükle",
      actionEn: 'Compile and load firmware to MCU',
    },
    {
      keys: (
        <>
          <kbd style={kbdStyle}>Ctrl+Z</kbd> / <kbd style={kbdStyle}>Ctrl+Y</kbd>
        </>
      ),
      actionTr: 'Devre düzenlemesini geri al / yinele',
      actionEn: 'Undo / Redo circuit edit',
    },
    {
      keys: <kbd style={kbdStyle}>Ctrl+D</kbd>,
      actionTr: 'Seçili bileşeni kopyala',
      actionEn: 'Duplicate selected component',
    },
    {
      keys: <kbd style={kbdStyle}>R</kbd>,
      actionTr: 'Seçili bileşeni 90° döndür',
      actionEn: 'Rotate selected component 90°',
    },
    {
      keys: (
        <>
          <kbd style={kbdStyle}>Del</kbd> / <kbd style={kbdStyle}>Backspace</kbd>
        </>
      ),
      actionTr: 'Seçili bileşeni veya kabloyu sil',
      actionEn: 'Delete selected component or wire',
    },
    {
      keys: <kbd style={kbdStyle}>V</kbd>,
      actionTr: 'Canlı pin voltaj etiketlerini aç/kapat',
      actionEn: 'Toggle live pin voltage badges',
    },
    {
      keys: <kbd style={kbdStyle}>Space + Drag</kbd>,
      actionTr: 'Çalışma tuvalini kaydır (Pan)',
      actionEn: 'Pan schematic canvas',
    },
    {
      keys: <kbd style={kbdStyle}>Shift + Click (Logic)</kbd>,
      actionTr: 'Lojik analizörde B imlecini (Δt) yerleştir',
      actionEn: 'Place Cursor B (Δt) in Logic Analyzer',
    },
    {
      keys: <kbd style={kbdStyle}>Right-Click Pin</kbd>,
      actionTr: 'Pini hızlıca Osiloskop veya Lojik kanalına bağla',
      actionEn: 'Quick-probe pin to Scope or Logic Analyzer',
    },
    {
      keys: <kbd style={kbdStyle}>Esc</kbd>,
      actionTr: 'Kablolamayı veya açık pencereyi kapat',
      actionEn: 'Cancel wiring or close active modal',
    },
    {
      keys: <kbd style={kbdStyle}>?</kbd>,
      actionTr: 'Bu kısayol rehberini aç',
      actionEn: 'Open this keyboard shortcuts guide',
    },
  ];

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div
        className="wb-modal"
        data-testid="shortcuts-modal"
        style={{ width: 'min(540px, 92vw)', maxHeight: '78vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="wb-modal-head">
          <span>{lang === 'tr' ? 'Klavye Kısayolları' : 'Keyboard Shortcuts'}</span>
          <button type="button" className="wb-mini-btn" onClick={onClose}>
            {lang === 'tr' ? 'Kapat' : 'Close'}
          </button>
        </div>
        <div style={{ overflowY: 'auto', padding: '6px 10px' }}>
          <table className="wb-table">
            <thead>
              <tr>
                <th>{lang === 'tr' ? 'Kısayol / Key' : 'Key / Shortcut'}</th>
                <th>{lang === 'tr' ? 'İşlev / Action' : 'Action / Function'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={idx}>
                  <td style={{ whiteSpace: 'nowrap' }}>{row.keys}</td>
                  <td>{lang === 'tr' ? row.actionTr : row.actionEn}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
