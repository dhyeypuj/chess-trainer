import { validateFen } from '../chess/rules.js';
import type { GoOptions } from './types.js';

const CONTROL_CHAR_RE = /[\r\n\0]/;
const UCI_MOVE_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

function assertNoControlChars(value: string, label: string): void {
  if (CONTROL_CHAR_RE.test(value)) {
    throw new Error(`${label} contains forbidden control characters`);
  }
}

function assertPositiveInt(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new RangeError(`${label} must be a positive integer (received ${value})`);
  }
  return value;
}

function validateUciMoves(
  moves: readonly string[] | undefined,
  label: string
): string[] {
  if (!moves || moves.length === 0) {
    return [];
  }
  const validated: string[] = [];
  for (const move of moves) {
    if (typeof move !== 'string') {
      throw new Error(`${label} must contain string UCI moves`);
    }
    assertNoControlChars(move, label);
    const trimmed = move.trim();
    if (!UCI_MOVE_RE.test(trimmed)) {
      throw new Error(`Invalid UCI move in ${label}: "${move}"`);
    }
    validated.push(trimmed);
  }
  return validated;
}

function validateFenForUci(fen: string): string {
  if (typeof fen !== 'string') {
    throw new Error('FEN must be a string');
  }
  assertNoControlChars(fen, 'FEN');
  const trimmed = fen.trim();
  if (!trimmed) {
    throw new Error('FEN cannot be empty');
  }
  const check = validateFen(trimmed);
  if (!check.valid) {
    throw new Error(`Invalid FEN: ${check.error}`);
  }
  return trimmed.replace(/\s+/g, ' ');
}

export function uci(): 'uci' {
  return 'uci';
}

export function isready(): 'isready' {
  return 'isready';
}

export function ucinewgame(): 'ucinewgame' {
  return 'ucinewgame';
}

export function stop(): 'stop' {
  return 'stop';
}

export function setoption(
  name: string,
  value?: string | number | boolean
): string {
  if (typeof name !== 'string') {
    throw new Error('UCI option name must be a string');
  }
  assertNoControlChars(name, 'UCI option name');
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('UCI option name cannot be empty');
  }

  if (value === undefined) {
    return `setoption name ${trimmedName}`;
  }

  const lowerName = trimmedName.toLowerCase();
  if (
    lowerName === 'multipv' ||
    lowerName === 'threads' ||
    lowerName === 'hash'
  ) {
    if (typeof value === 'boolean') {
      throw new RangeError(`UCI option "${trimmedName}" requires a positive integer`);
    }
    const num =
      typeof value === 'number'
        ? value
        : /^\s*[+-]?\d+\s*$/.test(value)
          ? Number(value.trim())
          : Number.NaN;
    assertPositiveInt(num, `UCI option ${trimmedName}`);
    return `setoption name ${trimmedName} value ${num}`;
  }

  if (typeof value === 'boolean') {
    return `setoption name ${trimmedName} value ${value ? 'true' : 'false'}`;
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new RangeError(
        `UCI option "${trimmedName}" numeric value must be finite`
      );
    }
    return `setoption name ${trimmedName} value ${value}`;
  }

  assertNoControlChars(value, `UCI option "${trimmedName}" value`);
  const trimmedValue = value.trim();
  if (!trimmedValue) {
    throw new Error(`UCI option "${trimmedName}" value cannot be empty`);
  }
  return `setoption name ${trimmedName} value ${trimmedValue}`;
}

export function positionFen(fen: string, moves?: readonly string[]): string {
  const normalizedFen = validateFenForUci(fen);
  const validatedMoves = validateUciMoves(moves, 'moves');
  if (validatedMoves.length === 0) {
    return `position fen ${normalizedFen}`;
  }
  return `position fen ${normalizedFen} moves ${validatedMoves.join(' ')}`;
}

export function positionStartpos(moves?: readonly string[]): string {
  const validatedMoves = validateUciMoves(moves, 'moves');
  if (validatedMoves.length === 0) {
    return 'position startpos';
  }
  return `position startpos moves ${validatedMoves.join(' ')}`;
}

export function go(options?: GoOptions): string {
  if (!options) {
    throw new Error('go() requires at least one search limit or infinite: true');
  }

  const hasFiniteLimit =
    options.depth !== undefined ||
    options.movetime !== undefined ||
    options.nodes !== undefined;

  if (options.infinite && hasFiniteLimit) {
    throw new Error('go() cannot combine infinite: true with depth/movetime/nodes');
  }

  if (!options.infinite && !hasFiniteLimit) {
    throw new Error('go() requires depth, movetime, nodes, or infinite: true');
  }

  const parts: string[] = ['go'];

  if (options.depth !== undefined) {
    parts.push('depth', String(assertPositiveInt(options.depth, 'depth')));
  }
  if (options.movetime !== undefined) {
    parts.push('movetime', String(assertPositiveInt(options.movetime, 'movetime')));
  }
  if (options.nodes !== undefined) {
    parts.push('nodes', String(assertPositiveInt(options.nodes, 'nodes')));
  }
  if (options.infinite) {
    parts.push('infinite');
  }
  if (options.searchmoves !== undefined) {
    const validatedSearchMoves = validateUciMoves(
      options.searchmoves,
      'searchmoves'
    );
    if (validatedSearchMoves.length > 0) {
      parts.push('searchmoves', ...validatedSearchMoves);
    }
  }

  return parts.join(' ');
}

export const buildUciCommand = {
  uci,
  isready,
  ucinewgame,
  stop,
  setoption,
  positionFen,
  positionStartpos,
  go,
} as const;
