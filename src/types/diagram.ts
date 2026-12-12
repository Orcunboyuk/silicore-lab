import type { CodeLanguage } from './catalog';
import type { PlacedComponent, WireConnection, ProjectFile } from './simulator';

export interface WokwiDiagramPart {
  type: string;
  id: string;
  top: number;
  left: number;
  rotate?: number;
  scale?: number;
  label?: string;
  attrs?: Record<string, string | number | boolean>;
}

export type WokwiDiagramConnection = [
  string,
  string,
  string,
  string[]?
];

export interface WokwiDiagramJson {
  version: number;
  author: string;
  editor: string;
  parts: WokwiDiagramPart[];
  connections: WokwiDiagramConnection[];
  dependencies?: Record<string, string>;
}

export interface ProjectGuide {
  summaryTr: string;
  summaryEn: string;
  theoryTr?: string;
  theoryEn?: string;
  codeWalkthroughTr?: string[];
  codeWalkthroughEn?: string[];
  howToTestTr: string[];
  howToTestEn: string[];
  expectedTr: string;
  expectedEn: string;
  experimentsTr?: string[];
  experimentsEn?: string[];
  serialCommands?: { cmd: string; labelTr: string; labelEn: string }[];
}

export interface ProjectTemplate {
  id: string;
  titleTr: string;
  titleEn: string;
  categoryTr: string;
  categoryEn: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced' | 'bare-metal';
  descriptionTr: string;
  descriptionEn: string;
  mcuType: string;
  language: CodeLanguage;
  parts: PlacedComponent[];
  wires: WireConnection[];
  files: ProjectFile[];
  highlights: string[];
  guide?: ProjectGuide;
}
