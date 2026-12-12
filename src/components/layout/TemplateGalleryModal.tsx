import React, { useEffect, useMemo, useState } from 'react';
import { UI_TEXT, type Lang } from '../../i18n';
import { PROJECT_TEMPLATES } from '../../templates/projects';
import type { ProjectTemplate } from '../../types/diagram';

export interface TemplateGalleryModalProps {
  open: boolean;
  lang: Lang;
  activeTemplateId: string;
  onSelectTemplate: (tpl: ProjectTemplate) => void;
  onNewEmptyWorkbench?: () => void;
  onClose: () => void;
}

export const TemplateGalleryModal: React.FC<TemplateGalleryModalProps> = ({
  open,
  lang,
  activeTemplateId,
  onSelectTemplate,
  onNewEmptyWorkbench,
  onClose,
}) => {
  const t = UI_TEXT[lang];
  const [query, setQuery] = useState('');
  const [diffFilter, setDiffFilter] = useState<'all' | 'beginner' | 'intermediate' | 'advanced' | 'bare-metal'>('all');

  useEffect(() => {
    if (!open) {
      setQuery('');
      setDiffFilter('all');
    }
  }, [open]);

  const filteredTemplates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PROJECT_TEMPLATES.filter((tpl) => {
      const matchesDiff = diffFilter === 'all' || tpl.difficulty === diffFilter;
      if (!matchesDiff) return false;
      if (!q) return true;
      const haystack = [
        tpl.titleTr,
        tpl.titleEn,
        tpl.descriptionTr,
        tpl.descriptionEn,
        tpl.mcuType,
        tpl.language,
        tpl.highlights.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [query, diffFilter]);

  if (!open) return null;

  const diffPills: { value: 'all' | 'beginner' | 'intermediate' | 'advanced' | 'bare-metal'; label: string }[] = [
    { value: 'all', label: lang === 'tr' ? 'Tümü' : 'All' },
    { value: 'beginner', label: lang === 'tr' ? 'Başlangıç' : 'Beginner' },
    { value: 'intermediate', label: lang === 'tr' ? 'Orta' : 'Intermediate' },
    { value: 'advanced', label: lang === 'tr' ? 'İleri' : 'Advanced' },
    { value: 'bare-metal', label: 'Bare-Metal' },
  ];

  const diffLabel = (d: ProjectTemplate['difficulty']): string => {
    if (lang !== 'tr') return d === 'bare-metal' ? 'Bare-Metal' : d.charAt(0).toUpperCase() + d.slice(1);
    if (d === 'beginner') return 'Başlangıç';
    if (d === 'intermediate') return 'Orta';
    if (d === 'advanced') return 'İleri';
    return 'Bare-Metal';
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div
        className="wb-modal"
        data-testid="template-gallery-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="wb-modal-head">
          <span className="mono" style={{ fontWeight: 700 }}>
            {t.templates} ({filteredTemplates.length}/{PROJECT_TEMPLATES.length})
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {onNewEmptyWorkbench && (
              <button
                type="button"
                className="wb-mini-btn"
                data-testid="btn-modal-empty-workbench"
                style={{
                  borderColor: 'var(--accent-copper)',
                  color: 'var(--accent-copper)',
                  fontWeight: 700,
                }}
                onClick={() => {
                  onNewEmptyWorkbench();
                  onClose();
                }}
              >
                {lang === 'tr' ? '+ Boş Tezgah (0 Parça)' : '+ Empty Workbench (0 Parts)'}
              </button>
            )}
            <button type="button" className="wb-mini-btn" onClick={onClose}>
              {t.close}
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
            padding: '6px 12px',
            borderBottom: '1px solid var(--border-hairline)',
            background: 'var(--bg-well)',
          }}
        >
          <input
            type="text"
            className="wb-input"
            data-testid="tpl-search"
            style={{ flex: '1 1 200px', height: 26, fontSize: 12 }}
            placeholder={lang === 'tr' ? 'Şablon, MCU veya protokol ara...' : 'Search template, MCU, protocol...'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {diffPills.map((d) => (
            <button
              key={d.value}
              type="button"
              className={`wb-pill ${diffFilter === d.value ? 'active' : ''}`}
              onClick={() => setDiffFilter(d.value)}
            >
              {d.label}
            </button>
          ))}
        </div>

        <div className="wb-modal-grid">
          {filteredTemplates.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-secondary)', fontSize: 12 }}>
              {lang === 'tr' ? 'Eşleşen şablon bulunamadı.' : 'No matching templates found.'}
            </div>
          ) : (
            filteredTemplates.map((tpl) => {
              const active = tpl.id === activeTemplateId;
              return (
                <div
                  key={tpl.id}
                  className="wb-tpl-card"
                  style={{
                    borderColor: active ? 'var(--accent-copper)' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="mono" style={{ fontSize: 10.5, color: 'var(--accent-cyan)' }}>
                      {lang === 'tr' ? tpl.categoryTr : tpl.categoryEn} · {tpl.language.toUpperCase()}
                    </span>
                    <span className="wb-pill">{diffLabel(tpl.difficulty)}</span>
                  </div>
                  <strong style={{ fontSize: 13 }}>
                    {lang === 'tr' ? tpl.titleTr : tpl.titleEn}
                  </strong>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', flex: 1 }}>
                    {lang === 'tr' ? tpl.descriptionTr : tpl.descriptionEn}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {tpl.highlights.slice(0, 4).map((h, i) => (
                      <span key={i} className="wb-pill">
                        {h}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={`wb-btn ${active ? 'wb-btn-active' : 'wb-btn-run'}`}
                    data-testid={`tpl-load-${tpl.id}`}
                    onClick={() => {
                      onSelectTemplate(tpl);
                      onClose();
                    }}
                  >
                    {t.loadTemplate} ({tpl.parts.length} {lang === 'tr' ? 'parça' : 'parts'})
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
