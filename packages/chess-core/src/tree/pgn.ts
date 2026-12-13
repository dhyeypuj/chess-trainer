import { INITIAL_FEN } from 'chessops/fen';
import { validateFen } from '../chess/rules.js';
import {
  formatNag,
  parseCommentAnnotations,
  parseNagToken,
  serializeCommentAnnotations,
  symbolToNag,
} from './annotations.js';
import type { PgnParseResult, VariationNode } from './types.js';
import { createTree, VariationTree } from './variationTree.js';

export class PgnParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PgnParseError';
  }
}

type Token =
  | { type: 'header'; key: string; value: string }
  | { type: 'comment'; text: string }
  | { type: 'nag'; nag: number }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'movenumber'; text: string }
  | { type: 'result'; result: string }
  | { type: 'san'; san: string; attachedNag?: number };

const RESULTS = new Set(['1-0', '0-1', '1/2-1/2', '*']);
const MOVE_NUMBER_RE = /^(?:\d+\.{1,3}|\.{3})$/;
const NUMERIC_NAG_RE = /^\$\d+$/;
const ATTACHED_NAG_RE = /^(.+?)(!!|\?\?|!\?|\?!|!|\?)$/;
const SEVEN_TAG_ROSTER = [
  'Event',
  'Site',
  'Date',
  'Round',
  'White',
  'Black',
  'Result',
] as const;

function tokenizePgn(input: string): Token[] {
  const text = input.replace(/^\uFEFF/, '');
  const tokens: Token[] = [];
  let i = 0;
  let inMovetext = false;

  while (i < text.length) {
    const ch = text[i];

    // Whitespace
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // % escape comment at start of line
    if (ch === '%' && (i === 0 || text[i - 1] === '\n' || text[i - 1] === '\r')) {
      while (i < text.length && text[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    // ; end-of-line comment
    if (ch === ';') {
      while (i < text.length && text[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    // Header tag [Key "Value"]
    if (ch === '[' && !inMovetext) {
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j])) {
        j += 1;
      }
      const keyStart = j;
      while (j < text.length && /[A-Za-z0-9_]/.test(text[j])) {
        j += 1;
      }
      const key = text.slice(keyStart, j);
      if (!key) {
        throw new PgnParseError(`Invalid header tag near index ${i}`);
      }
      while (j < text.length && /\s/.test(text[j])) {
        j += 1;
      }
      if (text[j] !== '"') {
        throw new PgnParseError(`Expected '"' in header [${key}]`);
      }
      j += 1;
      let value = '';
      let closedString = false;
      while (j < text.length) {
        const c = text[j];
        if (c === '\\' && j + 1 < text.length) {
          value += text[j + 1];
          j += 2;
          continue;
        }
        if (c === '"') {
          closedString = true;
          j += 1;
          break;
        }
        if (c === '\n' || c === '\r') {
          throw new PgnParseError(`Unterminated string in header [${key}]`);
        }
        value += c;
        j += 1;
      }
      if (!closedString) {
        throw new PgnParseError(`Unterminated string in header [${key}]`);
      }
      while (j < text.length && /\s/.test(text[j])) {
        j += 1;
      }
      if (text[j] !== ']') {
        throw new PgnParseError(`Expected ']' closing header [${key}]`);
      }
      tokens.push({ type: 'header', key, value });
      i = j + 1;
      continue;
    }

    if (ch === '[' && inMovetext) {
      throw new PgnParseError(`Unexpected '[' inside movetext at index ${i}`);
    }

    inMovetext = true;

    // { ... } comment
    if (ch === '{') {
      let j = i + 1;
      while (j < text.length && text[j] !== '}') {
        j += 1;
      }
      if (j >= text.length) {
        throw new PgnParseError(`Unclosed comment '{' starting at index ${i}`);
      }
      tokens.push({ type: 'comment', text: text.slice(i + 1, j) });
      i = j + 1;
      continue;
    }

    if (ch === '}') {
      throw new PgnParseError(`Unexpected '}' at index ${i}`);
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }

    // Word token (stopped by whitespace or structural delimiters)
    let j = i;
    while (j < text.length && !/[\s{}()[\];]/.test(text[j])) {
      j += 1;
    }
    const word = text.slice(i, j);
    i = j;

    if (RESULTS.has(word)) {
      tokens.push({ type: 'result', result: word });
      continue;
    }

    if (MOVE_NUMBER_RE.test(word)) {
      tokens.push({ type: 'movenumber', text: word });
      continue;
    }

    if (NUMERIC_NAG_RE.test(word)) {
      const nag = parseNagToken(word);
      if (nag === undefined) {
        throw new PgnParseError(`Invalid NAG token "${word}"`);
      }
      tokens.push({ type: 'nag', nag });
      continue;
    }

    const standaloneNag = symbolToNag(word);
    if (standaloneNag !== undefined) {
      tokens.push({ type: 'nag', nag: standaloneNag });
      continue;
    }

    // Handle attached move number like "1.e4", "1...e5", or "...e5"
    let sanCandidate = word;
    const inlineMoveNum = /^(\d+\.{1,3}|\.{3})(.+)$/.exec(sanCandidate);
    if (inlineMoveNum) {
      tokens.push({ type: 'movenumber', text: inlineMoveNum[1] });
      sanCandidate = inlineMoveNum[2];
    }

    if (RESULTS.has(sanCandidate)) {
      tokens.push({ type: 'result', result: sanCandidate });
      continue;
    }

    let attachedNag: number | undefined;
    const nagSuffix = ATTACHED_NAG_RE.exec(sanCandidate);
    if (nagSuffix) {
      const parsedNag = symbolToNag(nagSuffix[2]);
      if (parsedNag !== undefined) {
        sanCandidate = nagSuffix[1];
        attachedNag = parsedNag;
      }
    }

    // Normalize 0-0 / 0-0-0 castling notation if encountered
    if (sanCandidate === '0-0' || sanCandidate === '0-0+' || sanCandidate === '0-0#') {
      sanCandidate = `O-O${sanCandidate.slice(3)}`;
    } else if (
      sanCandidate === '0-0-0' ||
      sanCandidate === '0-0-0+' ||
      sanCandidate === '0-0-0#'
    ) {
      sanCandidate = `O-O-O${sanCandidate.slice(5)}`;
    }

    tokens.push({
      type: 'san',
      san: sanCandidate,
      ...(attachedNag !== undefined ? { attachedNag } : {}),
    });
  }

  return tokens;
}

function mergeAnnotationsIntoNode(
  tree: VariationTree,
  node: VariationNode,
  rawComment: string
): void {
  const parsed = parseCommentAnnotations(rawComment);
  const nextComment =
    parsed.comment !== undefined
      ? node.comment
        ? `${node.comment} ${parsed.comment}`
        : parsed.comment
      : node.comment;
  const nextArrows =
    parsed.arrows && parsed.arrows.length > 0
      ? [...node.arrows, ...parsed.arrows]
      : node.arrows;
  const nextHighlights =
    parsed.highlights && parsed.highlights.length > 0
      ? [...node.highlights, ...parsed.highlights]
      : node.highlights;
  const nextClock = parsed.clock ?? node.clock;
  const nextExtraTags =
    parsed.extraTags && parsed.extraTags.length > 0
      ? [...(node.extraTags ?? []), ...parsed.extraTags]
      : node.extraTags;

  tree.setNodeAnnotations(node.id, {
    ...(nextComment !== undefined ? { comment: nextComment } : {}),
    arrows: nextArrows,
    highlights: nextHighlights,
    ...(nextClock !== undefined ? { clock: nextClock } : {}),
    ...(nextExtraTags !== undefined ? { extraTags: nextExtraTags } : {}),
  });
}

interface ParseFrame {
  lastNodeId: string | null;
  lastNodeParentId: string | null;
  hasMoves: boolean;
  pendingPreComments: string[];
}

export function parsePgn(pgnText: string): PgnParseResult {
  if (typeof pgnText !== 'string' || !pgnText.trim()) {
    throw new PgnParseError('PGN input cannot be empty');
  }

  const tokens = tokenizePgn(pgnText);
  if (tokens.length === 0) {
    throw new PgnParseError('PGN contains no headers or movetext');
  }

  const headers: Record<string, string> = {};
  let idx = 0;

  while (idx < tokens.length && tokens[idx].type === 'header') {
    const tok = tokens[idx] as Extract<Token, { type: 'header' }>;
    headers[tok.key] = tok.value;
    idx += 1;
  }

  const variant = headers.Variant;
  if (variant && variant.trim().toLowerCase() !== 'standard') {
    throw new PgnParseError(`Unsupported chess variant: "${variant}"`);
  }

  if (headers.SetUp === '1' && !headers.FEN) {
    throw new PgnParseError('Header [SetUp "1"] requires a [FEN "..."] header');
  }

  const startFen = headers.FEN ? headers.FEN.trim() : INITIAL_FEN;
  const fenCheck = validateFen(startFen);
  if (!fenCheck.valid) {
    throw new PgnParseError(`Invalid [FEN] header: ${fenCheck.error}`);
  }

  const tree = createTree(startFen);
  const frames: ParseFrame[] = [
    {
      lastNodeId: null,
      lastNodeParentId: null,
      hasMoves: false,
      pendingPreComments: [],
    },
  ];

  let explicitResult: string | undefined;

  for (; idx < tokens.length; idx += 1) {
    const tok = tokens[idx];
    const frame = frames[frames.length - 1];

    if (tok.type === 'result') {
      if (frames.length !== 1) {
        throw new PgnParseError(
          `Result token "${tok.result}" encountered inside unclosed variation`
        );
      }
      explicitResult = tok.result;
      break;
    }

    if (tok.type === 'movenumber') {
      continue;
    }

    if (tok.type === 'comment') {
      if (frames.length > 1 && !frame.hasMoves) {
        frame.pendingPreComments.push(tok.text);
      } else if (frame.lastNodeId === null) {
        const parsed = parseCommentAnnotations(tok.text);
        if (parsed.comment) {
          tree.rootComment = tree.rootComment
            ? `${tree.rootComment} ${parsed.comment}`
            : parsed.comment;
        }
        if (parsed.arrows && parsed.arrows.length > 0) {
          tree.rootArrows = [...tree.rootArrows, ...parsed.arrows];
        }
        if (parsed.highlights && parsed.highlights.length > 0) {
          tree.rootHighlights = [...tree.rootHighlights, ...parsed.highlights];
        }
        if (parsed.clock !== undefined) {
          tree.rootClock = parsed.clock;
        }
        if (parsed.extraTags && parsed.extraTags.length > 0) {
          tree.rootExtraTags = [
            ...(tree.rootExtraTags ?? []),
            ...parsed.extraTags,
          ];
        }
      } else {
        const target = tree.getNode(frame.lastNodeId);
        if (target) {
          mergeAnnotationsIntoNode(tree, target, tok.text);
        }
      }
      continue;
    }

    if (tok.type === 'nag') {
      if (!frame.hasMoves || frame.lastNodeId === null) {
        throw new PgnParseError(`NAG "$${tok.nag}" has no preceding move`);
      }
      const target = tree.getNode(frame.lastNodeId);
      if (target) {
        tree.setNodeAnnotations(target.id, {
          nags: [...target.nags, tok.nag],
        });
      }
      continue;
    }

    if (tok.type === 'lparen') {
      if (!frame.hasMoves || frame.lastNodeId === null) {
        throw new PgnParseError(
          "Variation '(' has no preceding move to branch from"
        );
      }
      frames.push({
        lastNodeId: frame.lastNodeParentId,
        lastNodeParentId: frame.lastNodeParentId,
        hasMoves: false,
        pendingPreComments: [],
      });
      continue;
    }

    if (tok.type === 'rparen') {
      if (frames.length <= 1) {
        throw new PgnParseError("Unexpected ')' without matching '('");
      }
      const closed = frames.pop()!;
      if (!closed.hasMoves) {
        throw new PgnParseError('Empty variation "()" is not allowed');
      }
      continue;
    }

    if (tok.type === 'san') {
      const parentId = frame.lastNodeId;
      let added: VariationNode;
      try {
        added = tree.addMove(parentId, tok.san);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new PgnParseError(`Failed to parse move "${tok.san}": ${msg}`);
      }
      if (frame.pendingPreComments.length > 0) {
        const preText = frame.pendingPreComments
          .map((c) => c.replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .join(' ');
        if (preText) {
          tree.setNodeAnnotations(added.id, { preComment: preText });
        }
        frame.pendingPreComments = [];
      }
      if (tok.attachedNag !== undefined) {
        tree.setNodeAnnotations(added.id, {
          nags: [...added.nags, tok.attachedNag],
        });
      }
      frame.lastNodeParentId = parentId;
      frame.lastNodeId = added.id;
      frame.hasMoves = true;
    }
  }

  if (frames.length !== 1) {
    throw new PgnParseError("Unclosed variation '(' in PGN");
  }

  for (let rest = idx + 1; rest < tokens.length; rest += 1) {
    if (tokens[rest].type !== 'comment') {
      throw new PgnParseError('Unexpected tokens after PGN result');
    }
  }

  if (
    Object.keys(headers).length === 0 &&
    tree.children.length === 0 &&
    explicitResult === undefined
  ) {
    throw new PgnParseError('PGN contains no valid headers, moves, or result');
  }

  tree.goToStart();

  const resolvedResult = explicitResult ?? headers.Result ?? '*';
  return {
    headers,
    tree,
    result: resolvedResult,
  };
}

function escapeHeaderValue(value: string): string {
  return value
    .replace(/[\r\n]+/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
}

function serializeBranch(
  nodes: readonly VariationNode[],
  needNumber: boolean,
  out: string[]
): void {
  if (nodes.length === 0) {
    return;
  }

  const main = nodes[0];
  if (main.preComment) {
    const cleanPre = main.preComment
      .replace(/\}/g, ')')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanPre) {
      out.push(`{${cleanPre}}`);
    }
  }

  const isWhiteMove = main.ply % 2 === 1;
  if (isWhiteMove) {
    out.push(`${main.moveNumber}.`, main.san);
  } else if (needNumber) {
    out.push(`${main.moveNumber}...`, main.san);
  } else {
    out.push(main.san);
  }

  for (const nag of main.nags) {
    out.push(formatNag(nag));
  }

  const serializedComment = serializeCommentAnnotations({
    comment: main.comment,
    arrows: main.arrows,
    highlights: main.highlights,
    clock: main.clock,
    extraTags: main.extraTags,
  });
  if (serializedComment) {
    out.push(`{${serializedComment}}`);
  }

  for (let i = 1; i < nodes.length; i += 1) {
    const varTokens: string[] = [];
    serializeBranch([nodes[i]], true, varTokens);
    if (varTokens.length > 0) {
      varTokens[0] = `(${varTokens[0]}`;
      varTokens[varTokens.length - 1] = `${varTokens[varTokens.length - 1]})`;
      out.push(...varTokens);
    }
  }

  if (main.children.length > 0) {
    const nextNeedNumber = Boolean(serializedComment) || nodes.length > 1;
    serializeBranch(main.children, nextNeedNumber, out);
  }
}

export function serializePgn(
  tree: VariationTree,
  headers?: Record<string, string>,
  result?: string
): string {
  const mergedHeaders: Record<string, string> = {
    Event: '?',
    Site: '?',
    Date: '????.??.??',
    Round: '?',
    White: '?',
    Black: '?',
    ...(headers ?? {}),
  };

  const resolvedResult = result ?? headers?.Result ?? '*';
  mergedHeaders.Result = resolvedResult;

  if (tree.initialFen !== INITIAL_FEN) {
    mergedHeaders.SetUp = '1';
    mergedHeaders.FEN = tree.initialFen;
  } else {
    delete mergedHeaders.SetUp;
    delete mergedHeaders.FEN;
  }

  const headerLines: string[] = [];
  const emittedKeys = new Set<string>();

  for (const key of SEVEN_TAG_ROSTER) {
    const val = mergedHeaders[key];
    if (val !== undefined) {
      headerLines.push(`[${key} "${escapeHeaderValue(val)}"]`);
      emittedKeys.add(key);
    }
  }

  for (const [key, val] of Object.entries(mergedHeaders)) {
    if (!emittedKeys.has(key) && val !== undefined) {
      headerLines.push(`[${key} "${escapeHeaderValue(val)}"]`);
    }
  }

  const movetextTokens: string[] = [];
  const rootComment = serializeCommentAnnotations({
    comment: tree.rootComment,
    arrows: tree.rootArrows,
    highlights: tree.rootHighlights,
    clock: tree.rootClock,
    extraTags: tree.rootExtraTags,
  });
  if (rootComment) {
    movetextTokens.push(`{${rootComment}}`);
  }

  if (tree.children.length > 0) {
    serializeBranch(tree.children, true, movetextTokens);
  }

  movetextTokens.push(resolvedResult);

  return `${headerLines.join('\n')}\n\n${movetextTokens.join(' ')}\n`;
}
