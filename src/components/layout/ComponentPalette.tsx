import React, { useMemo, useState } from 'react';
import { CATEGORIES_META, searchCatalog } from '../../catalog';
import { UI_TEXT, type Lang } from '../../i18n';
import type { ComponentCategory, ComponentDefinition } from '../../types/catalog';

export interface ComponentPaletteProps {
  lang: Lang;
  onAddComponent: (def: ComponentDefinition) => void;
}

export const ComponentPalette: React.FC<ComponentPaletteProps> = React.memo(({ lang, onAddComponent }) => {
  const t = UI_TEXT[lang];
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | ComponentCategory>('all');

  const items = useMemo(
    () => searchCatalog(query, category === 'all' ? undefined : category),
    [query, category],
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: '1 1 0', minHeight: 0 }}>
      <div className="wb-section-head">
        <span>{t.catalog}</span>
        <span className="mono">{items.length}</span>
      </div>

      <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--border-hairline)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <input
            type="search"
            data-testid="catalog-search"
            className="wb-input"
            style={{ width: '100%' }}
            placeholder={t.searchParts}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query.trim().length > 0 && (
            <button
              type="button"
              className="wb-mini-btn"
              onClick={() => setQuery('')}
              title={lang === 'tr' ? 'Aramayı temizle' : 'Clear search'}
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div className="wb-cat-pills">
        <button
          type="button"
          className={`wb-pill ${category === 'all' ? 'active' : ''}`}
          onClick={() => setCategory('all')}
        >
          {t.allCategories}
        </button>
        {CATEGORIES_META.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`wb-pill ${category === cat.id ? 'active' : ''}`}
            onClick={() => setCategory(cat.id)}
          >
            {lang === 'tr' ? cat.labelTr : cat.labelEn}
          </button>
        ))}
      </div>

      <div className="wb-catalog-list" data-testid="catalog-list">
        {items.length === 0 ? (
          <div style={{ padding: 14, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', color: 'var(--ink-muted)', fontSize: 11.5 }}>
            <span>{lang === 'tr' ? 'Eşleşen bileşen bulunamadı.' : 'No matching components found.'}</span>
            <button
              type="button"
              className="wb-mini-btn"
              data-testid="btn-catalog-clear"
              onClick={() => {
                setQuery('');
                setCategory('all');
              }}
            >
              {lang === 'tr' ? 'Filtreyi Temizle' : 'Reset Filters'}
            </button>
          </div>
        ) : (
          items.map((def) => (
            <button
              key={def.type}
              type="button"
              className="wb-catalog-item"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-silicore-part', def.type);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              data-part-type={def.type}
              onClick={() => onAddComponent(def)}
              title={lang === 'tr' ? def.descriptionTr : def.descriptionEn}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                <strong style={{ fontSize: 12, color: 'var(--ink-primary)' }}>{def.shortName}</strong>
                <span className="mono" style={{ fontSize: 10, color: 'var(--ink-muted)' }}>
                  {def.pins.length}p
                  {def.electrical?.i2cDefaultAddr !== undefined
                    ? ` · 0x${def.electrical.i2cDefaultAddr.toString(16).toUpperCase()}`
                    : ''}
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--ink-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {def.name}
              </div>
              {def.sponsor && (
                <div className="mono" style={{ fontSize: 9.5, color: 'var(--accent-cyan)' }}>
                  {def.sponsor.vendor} · {def.sponsor.partNumber}
                </div>
              )}
            </button>
          ))
        )}
      </div>
    </div>
  );
});
