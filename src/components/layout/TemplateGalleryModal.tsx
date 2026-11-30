import React from 'react';
import { UI_TEXT, type Lang } from '../../i18n';
import { PROJECT_TEMPLATES } from '../../templates/projects';
import type { ProjectTemplate } from '../../types/diagram';

export interface TemplateGalleryModalProps {
  open: boolean;
  lang: Lang;
  activeTemplateId: string;
  onSelectTemplate: (tpl: ProjectTemplate) => void;
  onClose: () => void;
}

export const TemplateGalleryModal: React.FC<TemplateGalleryModalProps> = ({
  open,
  lang,
  activeTemplateId,
  onSelectTemplate,
  onClose,
}) => {
  const t = UI_TEXT[lang];
  if (!open) return null;

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div
        className="wb-modal"
        data-testid="template-gallery-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="wb-modal-head">
          <span className="mono" style={{ fontWeight: 700 }}>
            {t.templates} ({PROJECT_TEMPLATES.length})
          </span>
          <button type="button" className="wb-mini-btn" onClick={onClose}>
            {t.close}
          </button>
        </div>

        <div className="wb-modal-grid">
          {PROJECT_TEMPLATES.map((tpl) => {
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
                  <span className="wb-pill">{tpl.difficulty}</span>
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
                  {t.loadTemplate} ({tpl.parts.length} parts)
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
