import React, { useEffect, useMemo, useRef, useState } from 'react';
import { COMPONENT_CATALOG } from '../../catalog';
import type { Lang } from '../../i18n';
import { PROJECT_TEMPLATES } from '../../templates/projects';
import type { ComponentDefinition } from '../../types/catalog';
import type { ProjectTemplate } from '../../types/diagram';

export interface CommandPaletteAction {
  id: string;
  kind: 'template' | 'part' | 'command';
  title: string;
  subtitle: string;
  badge: string;
  run: () => void;
}

export interface CommandPaletteModalProps {
  open: boolean;
  lang: Lang;
  onClose: () => void;
  onSelectTemplate: (tpl: ProjectTemplate) => void;
  onAddComponent: (def: ComponentDefinition) => void;
  onRunOrPause: () => void;
  onResetSim: () => void;
  onOpenGrader: () => void;
  onToggleTheme: () => void;
  onToggleLang: () => void;
  onExportJson: () => void;
  onResetTemplate: () => void;
  onOpenShortcuts?: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  lang,
  onClose,
  onSelectTemplate,
  onAddComponent,
  onRunOrPause,
  onResetSim,
  onOpenGrader,
  onToggleTheme,
  onToggleLang,
  onExportJson,
  onResetTemplate,
  onOpenShortcuts,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => window.clearTimeout(id);
  }, [open]);

  const allItems = useMemo<CommandPaletteAction[]>(() => {
    const cmds: CommandPaletteAction[] = [
      {
        id: 'cmd:run',
        kind: 'command',
        title: lang === 'tr' ? 'Simülasyonu Başlat / Duraklat' : 'Start / Pause Simulation',
        subtitle: lang === 'tr' ? 'Web Worker simülasyon yürütmesini değiştir' : 'Toggle Web Worker execution',
        badge: 'CMD',
        run: onRunOrPause,
      },
      {
        id: 'cmd:reset',
        kind: 'command',
        title: lang === 'tr' ? 'Simülasyonu Sıfırla' : 'Reset Simulation',
        subtitle: lang === 'tr' ? 'MCU ve zamanı başa sar' : 'Rewind simulation clock and MCU',
        badge: 'CMD',
        run: onResetSim,
      },
      {
        id: 'cmd:grader',
        kind: 'command',
        title: 'AutoGrader',
        subtitle: lang === 'tr' ? 'Ödev doğrulama penceresini aç' : 'Open automated grading modal',
        badge: 'CMD',
        run: onOpenGrader,
      },
      {
        id: 'cmd:theme',
        kind: 'command',
        title: lang === 'tr' ? 'Koyu / Açık Tema Değiştir' : 'Toggle Dark / Light Theme',
        subtitle: 'Workbench theme',
        badge: 'CMD',
        run: onToggleTheme,
      },
      {
        id: 'cmd:lang',
        kind: 'command',
        title: lang === 'tr' ? 'Dil Değiştir (TR / EN)' : 'Switch Language (TR / EN)',
        subtitle: 'Interface locale',
        badge: 'CMD',
        run: onToggleLang,
      },
      {
        id: 'cmd:export',
        kind: 'command',
        title: lang === 'tr' ? 'diagram.json Dışa Aktar' : 'Export diagram.json',
        subtitle: lang === 'tr' ? 'Wokwi uyumlu JSON indir' : 'Download Wokwi diagram.json',
        badge: 'CMD',
        run: onExportJson,
      },
      {
        id: 'cmd:tpl-reset',
        kind: 'command',
        title: lang === 'tr' ? 'Şablonu Varsayılana Sıfırla' : 'Reset Active Template',
        subtitle: lang === 'tr' ? 'Yerel değişiklikleri temizle' : 'Discard local changes',
        badge: 'CMD',
        run: onResetTemplate,
      },
      ...(onOpenShortcuts
        ? [
            {
              id: 'cmd:shortcuts',
              kind: 'command' as const,
              title: lang === 'tr' ? 'Klavye Kısayolları (?)' : 'Keyboard Shortcuts (?)',
              subtitle: lang === 'tr' ? 'Tüm kısayol tuşlarını göster' : 'Show all keyboard shortcuts',
              badge: 'CMD',
              run: onOpenShortcuts,
            },
          ]
        : []),
    ];

    const tpls: CommandPaletteAction[] = PROJECT_TEMPLATES.map((tpl) => ({
      id: `tpl:${tpl.id}`,
      kind: 'template',
      title: lang === 'tr' ? tpl.titleTr : tpl.titleEn,
      subtitle: `${tpl.mcuType} · ${tpl.language.toUpperCase()}`,
      badge: lang === 'tr' ? 'ŞABLON' : 'TPL',
      run: () => onSelectTemplate(tpl),
    }));

    const parts: CommandPaletteAction[] = COMPONENT_CATALOG.map((def) => ({
      id: `part:${def.type}`,
      kind: 'part',
      title: `${def.shortName} — ${def.name}`,
      subtitle: `${def.category.toUpperCase()} · ${def.pins.length} pins`,
      badge: lang === 'tr' ? 'EKLE' : 'ADD',
      run: () => onAddComponent(def),
    }));

    return [...cmds, ...tpls, ...parts];
  }, [
    lang,
    onSelectTemplate,
    onAddComponent,
    onRunOrPause,
    onResetSim,
    onOpenGrader,
    onToggleTheme,
    onToggleLang,
    onExportJson,
    onResetTemplate,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 24);
    return allItems
      .filter(
        (it) =>
          it.title.toLowerCase().includes(q) ||
          it.subtitle.toLowerCase().includes(q) ||
          it.id.toLowerCase().includes(q),
      )
      .slice(0, 30);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIdx((i) => Math.max(0, Math.min(filtered.length - 1, i)));
  }, [filtered.length]);

  if (!open) return null;

  const executeItem = (item: CommandPaletteAction | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose} data-testid="command-palette-modal">
      <div
        className="wb-modal"
        style={{ width: 'min(580px, 92vw)', maxHeight: '72vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 12px',
            borderBottom: '1px solid var(--border-hairline)',
            background: 'var(--bg-elevated)',
          }}
        >
          <span className="mono" style={{ fontSize: 11, color: 'var(--accent-copper)', fontWeight: 700 }}>
            &gt;_
          </span>
          <input
            ref={inputRef}
            data-testid="command-palette-input"
            type="text"
            className="wb-input"
            style={{ flex: 1, fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
            placeholder={
              lang === 'tr'
                ? 'Şablon aç, bileşen ekle veya komut çalıştır (Ctrl+K)...'
                : 'Open template, add part, or run command (Ctrl+K)...'
            }
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                executeItem(filtered[activeIdx]);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
          />
          <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
            ESC
          </span>
        </div>

        <div style={{ overflowY: 'auto', padding: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 14, textAlign: 'center', color: 'var(--ink-muted)', fontSize: 12 }}>
              {lang === 'tr' ? 'Eşleşen sonuç yok.' : 'No matching items.'}
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className="wb-popover-item"
                style={{
                  background: idx === activeIdx ? 'var(--bg-hover)' : 'transparent',
                  borderColor: idx === activeIdx ? 'var(--accent-copper)' : 'transparent',
                  padding: '6px 9px',
                }}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => executeItem(item)}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                  <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--ink-primary)' }}>
                    {item.title}
                  </span>
                  <span className="mono" style={{ fontSize: 10.5, color: 'var(--ink-secondary)' }}>
                    {item.subtitle}
                  </span>
                </div>
                <span
                  className="mono"
                  style={{
                    fontSize: 10,
                    padding: '1px 5px',
                    borderRadius: 3,
                    background: 'var(--bg-well)',
                    border: '1px solid var(--border-hairline)',
                    color: item.kind === 'command' ? 'var(--accent-copper)' : item.kind === 'template' ? 'var(--accent-cyan)' : 'var(--accent-signal)',
                  }}
                >
                  {item.badge}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
