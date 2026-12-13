import type { Square } from '../chess/types.js';
import type {
  AnnotationColor,
  CalArrow,
  CslHighlight,
  NodeAnnotations,
} from './types.js';

export const NAG_SYMBOLS: Readonly<Record<number, string>> = {
  1: '!',
  2: '?',
  3: '!!',
  4: '??',
  5: '!?',
  6: '?!',
};

const SYMBOL_TO_NAG: Readonly<Record<string, number>> = {
  '!': 1,
  '?': 2,
  '!!': 3,
  '??': 4,
  '!?': 5,
  '?!': 6,
};

const COMMENT_TAG_RE = /\[%([A-Za-z0-9_]+)(?:\s+([^\]]*))?\]/g;
const CAL_ENTRY_RE = /^([GRYB])([a-h][1-8])([a-h][1-8])$/i;
const CSL_ENTRY_RE = /^([GRYB])([a-h][1-8])$/i;
const NUMERIC_NAG_RE = /^\$(\d+)$/;

export function nagToSymbol(nag: number): string | undefined {
  return NAG_SYMBOLS[nag];
}

export function symbolToNag(symbol: string): number | undefined {
  return SYMBOL_TO_NAG[symbol];
}

export function formatNag(nag: number): string {
  return `$${nag}`;
}

export function parseNagToken(token: string): number | undefined {
  const trimmed = token.trim();
  if (!trimmed) {
    return undefined;
  }
  const numMatch = NUMERIC_NAG_RE.exec(trimmed);
  if (numMatch) {
    const val = Number(numMatch[1]);
    return Number.isSafeInteger(val) && val >= 0 ? val : undefined;
  }
  return SYMBOL_TO_NAG[trimmed];
}

export function parseCommentAnnotations(rawComment: string): NodeAnnotations {
  const arrows: CalArrow[] = [];
  const highlights: CslHighlight[] = [];
  const extraTags: string[] = [];
  let clock: string | undefined;

  COMMENT_TAG_RE.lastIndex = 0;
  const prose = rawComment
    .replace(COMMENT_TAG_RE, (fullMatch, rawName: string, rawBody?: string) => {
      const tagName = rawName.toLowerCase();
      const body = (rawBody ?? '').trim();

      if (tagName === 'cal') {
        if (!body) {
          return ' ';
        }
        const entries = body
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
        let allValid = entries.length > 0;
        const parsedArrows: CalArrow[] = [];
        for (const entry of entries) {
          const m = CAL_ENTRY_RE.exec(entry);
          if (!m) {
            allValid = false;
            break;
          }
          parsedArrows.push({
            color: m[1].toUpperCase() as AnnotationColor,
            from: m[2].toLowerCase() as Square,
            to: m[3].toLowerCase() as Square,
          });
        }
        if (allValid) {
          arrows.push(...parsedArrows);
        } else {
          extraTags.push(fullMatch);
        }
        return ' ';
      }

      if (tagName === 'csl') {
        if (!body) {
          return ' ';
        }
        const entries = body
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
        let allValid = entries.length > 0;
        const parsedHighlights: CslHighlight[] = [];
        for (const entry of entries) {
          const m = CSL_ENTRY_RE.exec(entry);
          if (!m) {
            allValid = false;
            break;
          }
          parsedHighlights.push({
            color: m[1].toUpperCase() as AnnotationColor,
            square: m[2].toLowerCase() as Square,
          });
        }
        if (allValid) {
          highlights.push(...parsedHighlights);
        } else {
          extraTags.push(fullMatch);
        }
        return ' ';
      }

      if (tagName === 'clk') {
        if (body) {
          clock = body;
        }
        return ' ';
      }

      extraTags.push(fullMatch);
      return ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();

  return {
    ...(prose ? { comment: prose } : {}),
    ...(arrows.length > 0 ? { arrows } : {}),
    ...(highlights.length > 0 ? { highlights } : {}),
    ...(clock !== undefined ? { clock } : {}),
    ...(extraTags.length > 0 ? { extraTags } : {}),
  };
}

export function serializeCommentAnnotations(
  annotations: NodeAnnotations
): string | undefined {
  const parts: string[] = [];

  if (annotations.comment) {
    const cleanProse = annotations.comment
      .replace(/\}/g, ')')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanProse) {
      parts.push(cleanProse);
    }
  }

  if (annotations.arrows && annotations.arrows.length > 0) {
    const encoded = annotations.arrows
      .map((a) => `${a.color}${a.from}${a.to}`)
      .join(',');
    parts.push(`[%cal ${encoded}]`);
  }

  if (annotations.highlights && annotations.highlights.length > 0) {
    const encoded = annotations.highlights
      .map((h) => `${h.color}${h.square}`)
      .join(',');
    parts.push(`[%csl ${encoded}]`);
  }

  if (annotations.clock) {
    const cleanClock = annotations.clock.replace(/\}/g, ')').trim();
    if (cleanClock) {
      parts.push(`[%clk ${cleanClock}]`);
    }
  }

  if (annotations.extraTags && annotations.extraTags.length > 0) {
    for (const tag of annotations.extraTags) {
      const cleanTag = tag.replace(/\}/g, ')').trim();
      if (cleanTag) {
        parts.push(cleanTag);
      }
    }
  }

  return parts.length > 0 ? parts.join(' ') : undefined;
}
