import {
  getPositionStatus,
  type AnnotationColor,
  type CalArrow,
  type CslHighlight,
  type PositionStatus,
  type VariationNode,
  type VariationTree,
} from '@chess-trainer/chess-core';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import type { EngineEvalEvent } from '../engine';

export type GameStatusLabel =
  | 'Playing'
  | 'Check'
  | 'Checkmate'
  | 'Stalemate'
  | 'Draw';

export interface EffectivePositionStatus extends PositionStatus {
  isThreefoldRepetition: boolean;
  label: GameStatusLabel;
}

export interface EvalDisplayState {
  whitePct: number;
  scoreText: string;
  wdlText: string;
}

const COMMENT_TAG_RE = /\[%([A-Za-z0-9_]+)(?:\s+([^\]]*))?\]/g;
const CAL_ENTRY_RE = /^([GRYB])([a-h][1-8])([a-h][1-8])$/i;
const CSL_ENTRY_RE = /^([GRYB])([a-h][1-8])$/i;

const ANNOTATION_BRUSH_MAP: Readonly<Record<AnnotationColor, string>> = {
  G: 'green',
  R: 'red',
  Y: 'yellow',
  B: 'blue',
};

export function normalizeRepetitionKey(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

export function computeEffectiveStatus(
  tree: VariationTree,
  currentNodeId: string | null,
  fen: string
): EffectivePositionStatus {
  const base: PositionStatus = getPositionStatus(fen) ?? {
    inCheck: false,
    isCheckmate: false,
    isStalemate: false,
    isInsufficientMaterial: false,
    isFiftyMoveDraw: false,
    isDraw: false,
    isGameOver: false,
    turn: 'w',
  };

  const targetKey = normalizeRepetitionKey(fen);
  const pathFens = [
    tree.initialFen,
    ...(currentNodeId
      ? tree.getMainlineToNode(currentNodeId).map((node) => node.fen)
      : []),
  ];

  let occurrences = 0;
  for (const pathFen of pathFens) {
    if (normalizeRepetitionKey(pathFen) === targetKey) {
      occurrences += 1;
    }
  }

  const isThreefoldRepetition = occurrences >= 3;
  const isDraw = base.isDraw || isThreefoldRepetition;
  const isGameOver = base.isCheckmate || isDraw;

  let label: GameStatusLabel;
  if (base.isCheckmate) {
    label = 'Checkmate';
  } else if (base.isStalemate) {
    label = 'Stalemate';
  } else if (isDraw) {
    label = 'Draw';
  } else if (base.inCheck) {
    label = 'Check';
  } else {
    label = 'Playing';
  }

  return {
    ...base,
    isDraw,
    isGameOver,
    isThreefoldRepetition,
    label,
  };
}

export function parseSalvagedAnnotations(
  extraTags: readonly string[] | undefined
): { arrows: CalArrow[]; highlights: CslHighlight[] } {
  const arrows: CalArrow[] = [];
  const highlights: CslHighlight[] = [];

  if (!extraTags || extraTags.length === 0) {
    return { arrows, highlights };
  }

  for (const tag of extraTags) {
    COMMENT_TAG_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = COMMENT_TAG_RE.exec(tag)) !== null) {
      const tagName = match[1].toLowerCase();
      const body = (match[2] ?? '').trim();
      if (!body) {
        continue;
      }

      const entries = body
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

      if (tagName === 'cal') {
        for (const entry of entries) {
          const parsed = CAL_ENTRY_RE.exec(entry);
          if (parsed) {
            arrows.push({
              color: parsed[1].toUpperCase() as AnnotationColor,
              from: parsed[2].toLowerCase() as CalArrow['from'],
              to: parsed[3].toLowerCase() as CalArrow['to'],
            });
          }
        }
      } else if (tagName === 'csl') {
        for (const entry of entries) {
          const parsed = CSL_ENTRY_RE.exec(entry);
          if (parsed) {
            highlights.push({
              color: parsed[1].toUpperCase() as AnnotationColor,
              square: parsed[2].toLowerCase() as CslHighlight['square'],
            });
          }
        }
      }
    }
  }

  return { arrows, highlights };
}

export function buildAutoShapes(params: {
  tree: VariationTree;
  currentNode: VariationNode | null;
  engineEval: EngineEvalEvent | null;
  analysisEnabled: boolean;
  isGameOver: boolean;
  currentFen: string;
}): DrawShape[] {
  const {
    tree,
    currentNode,
    engineEval,
    analysisEnabled,
    isGameOver,
    currentFen,
  } = params;

  const rootAnn = currentNode ? null : tree.getRootAnnotations();
  const baseArrows = currentNode ? currentNode.arrows : (rootAnn?.arrows ?? []);
  const baseHighlights = currentNode
    ? currentNode.highlights
    : (rootAnn?.highlights ?? []);
  const extraTags = currentNode ? currentNode.extraTags : rootAnn?.extraTags;

  const salvaged = parseSalvagedAnnotations(extraTags);
  const shapes: DrawShape[] = [];

  for (const arrow of [...baseArrows, ...salvaged.arrows]) {
    shapes.push({
      orig: arrow.from as Key,
      dest: arrow.to as Key,
      brush: ANNOTATION_BRUSH_MAP[arrow.color],
    });
  }

  for (const highlight of [...baseHighlights, ...salvaged.highlights]) {
    shapes.push({
      orig: highlight.square as Key,
      brush: ANNOTATION_BRUSH_MAP[highlight.color],
    });
  }

  if (
    analysisEnabled &&
    !isGameOver &&
    engineEval &&
    engineEval.fen === currentFen &&
    engineEval.lines[0]?.bestArrow
  ) {
    const { orig, dest } = engineEval.lines[0].bestArrow;
    shapes.push({
      orig: orig as Key,
      dest: dest as Key,
      brush: 'paleBlue',
    });
  }

  return shapes;
}

export function computeEvalDisplay(
  status: EffectivePositionStatus,
  engineEval: EngineEvalEvent | null
): EvalDisplayState {
  if (status.isCheckmate) {
    const whiteWon = status.turn === 'b';
    return {
      whitePct: whiteWon ? 100 : 0,
      scoreText: whiteWon ? 'M0' : '-M0',
      wdlText: whiteWon
        ? 'W 100% · D 0% · L 0%'
        : 'W 0% · D 0% · L 100%',
    };
  }

  if (status.isDraw) {
    return {
      whitePct: 50,
      scoreText: '0.00',
      wdlText: 'W 0% · D 100% · L 0%',
    };
  }

  const topLine = engineEval?.lines[0];
  if (!topLine) {
    return {
      whitePct: 50,
      scoreText: '—',
      wdlText: 'W — · D — · L —',
    };
  }

  const clampedPct = Math.max(0, Math.min(100, Number(topLine.whiteWinPct.toFixed(1))));
  let wdlText = 'W — · D — · L —';
  if (topLine.wdl) {
    const win = Math.round(topLine.wdl.win / 10);
    const draw = Math.round(topLine.wdl.draw / 10);
    const loss = Math.round(topLine.wdl.loss / 10);
    wdlText = `W ${win}% · D ${draw}% · L ${loss}%`;
  }

  return {
    whitePct: clampedPct,
    scoreText: topLine.displayScore,
    wdlText,
  };
}
