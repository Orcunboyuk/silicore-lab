import type { ComponentCategory, ComponentDefinition } from '../types/catalog';
import { MCUS } from './mcus';
import { SENSORS } from './sensors';
import { DISPLAYS_AND_ACTUATORS } from './displaysAndActuators';

export const COMPONENT_CATALOG: ComponentDefinition[] = [
  ...MCUS,
  ...SENSORS,
  ...DISPLAYS_AND_ACTUATORS,
];

export const CATALOG_MAP: Record<string, ComponentDefinition> = Object.fromEntries(
  COMPONENT_CATALOG.map((c) => [c.type, c])
);

export const CATALOG_BY_TYPE: Map<string, ComponentDefinition> = new Map(
  COMPONENT_CATALOG.map((c) => [c.type, c])
);

export interface CategoryMeta {
  id: ComponentCategory;
  labelTr: string;
  labelEn: string;
}

export const CATEGORIES_META: CategoryMeta[] = [
  { id: 'mcu', labelTr: 'Mikrodenetleyici', labelEn: 'MCU' },
  { id: 'sensor', labelTr: 'Sensör', labelEn: 'Sensor' },
  { id: 'display', labelTr: 'Ekran / LED', labelEn: 'Display / LED' },
  { id: 'actuator', labelTr: 'Aktüatör', labelEn: 'Actuator' },
  { id: 'input', labelTr: 'Giriş', labelEn: 'Input' },
  { id: 'comm', labelTr: 'Haberleşme', labelEn: 'Communication' },
  { id: 'passive', labelTr: 'Pasif', labelEn: 'Passive' },
  { id: 'power', labelTr: 'Güç', labelEn: 'Power' },
  { id: 'logic', labelTr: 'Lojik', labelEn: 'Logic' },
];

export function searchCatalog(query: string, category?: ComponentCategory): ComponentDefinition[] {
  const q = query.trim().toLowerCase();
  return COMPONENT_CATALOG.filter((c) => {
    if (category && c.category !== category) return false;
    if (!q) return true;
    return (
      c.type.toLowerCase().includes(q) ||
      c.name.toLowerCase().includes(q) ||
      c.shortName.toLowerCase().includes(q) ||
      c.tags.some((t) => t.toLowerCase().includes(q)) ||
      c.descriptionEn.toLowerCase().includes(q) ||
      c.descriptionTr.toLowerCase().includes(q)
    );
  });
}

export * from './mcus';
export * from './sensors';
export * from './displaysAndActuators';
export * from './pinAlias';
