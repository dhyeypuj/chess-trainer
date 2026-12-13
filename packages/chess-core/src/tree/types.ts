import type { Color, PromotionPiece, Square } from '../chess/types.js';
import type { VariationTree } from './variationTree.js';

export type AnnotationColor = 'G' | 'R' | 'Y' | 'B';

export interface CalArrow {
  color: AnnotationColor;
  from: Square;
  to: Square;
}

export interface CslHighlight {
  color: AnnotationColor;
  square: Square;
}

export interface NodeAnnotations {
  preComment?: string;
  comment?: string;
  nags?: number[];
  arrows?: CalArrow[];
  highlights?: CslHighlight[];
  clock?: string;
  extraTags?: string[];
}

export interface VariationNode {
  id: string;
  parentId: string | null;
  ply: number;
  moveNumber: number;
  turnAfter: Color;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
  fen: string;
  preComment?: string;
  comment?: string;
  nags: number[];
  arrows: CalArrow[];
  highlights: CslHighlight[];
  clock?: string;
  extraTags?: string[];
  children: VariationNode[];
}

export interface PgnParseResult {
  headers: Record<string, string>;
  tree: VariationTree;
  result: string;
}
