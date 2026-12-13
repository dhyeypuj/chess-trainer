import type {
  UciInfoMessage,
  UciParsedMessage,
  UciScore,
  UciScoreBound,
  UciWdl,
} from './types.js';

const STRICT_INT_RE = /^[+-]?\d+$/;
const ID_LINE_RE = /^id\s+(name|author)\s+(.+)$/;
const OPTION_LINE_RE =
  /^option\s+name\s+(.+?)(?:\s+type\s+(\S+)(?:\s+.*)?)?$/;

function parseStrictInt(token: string | undefined): number | undefined {
  if (!token || !STRICT_INT_RE.test(token)) {
    return undefined;
  }
  const value = Number(token);
  return Number.isSafeInteger(value) ? value : undefined;
}

function parseNonNegativeInt(token: string | undefined): number | undefined {
  const value = parseStrictInt(token);
  return value !== undefined && value >= 0 ? value : undefined;
}

function parseInfoLine(raw: string): UciInfoMessage | null {
  const tokens = raw.split(/\s+/);
  if (tokens.length < 2 || tokens[1] === 'string') {
    return null;
  }

  let depth: number | undefined;
  let seldepth: number | undefined;
  let multipv = 1;
  let score: UciScore | undefined;
  let wdl: UciWdl | undefined;
  let nodes: number | undefined;
  let nps: number | undefined;
  let time: number | undefined;
  let hashfull: number | undefined;
  let tbhits: number | undefined;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i];
    switch (token) {
      case 'depth': {
        const val = parseNonNegativeInt(tokens[i + 1]);
        if (val !== undefined) {
          depth = val;
          i += 1;
        }
        break;
      }
      case 'seldepth': {
        const val = parseNonNegativeInt(tokens[i + 1]);
        if (val !== undefined) {
          seldepth = val;
          i += 1;
        }
        break;
      }
      case 'multipv': {
        const val = parseStrictInt(tokens[i + 1]);
        if (val !== undefined && val >= 1) {
          multipv = val;
          i += 1;
        }
        break;
      }
      case 'nodes': {
        const val = parseNonNegativeInt(tokens[i + 1]);
        if (val !== undefined) {
          nodes = val;
          i += 1;
        }
        break;
      }
      case 'nps': {
        const val = parseNonNegativeInt(tokens[i + 1]);
        if (val !== undefined) {
          nps = val;
          i += 1;
        }
        break;
      }
      case 'time': {
        const val = parseNonNegativeInt(tokens[i + 1]);
        if (val !== undefined) {
          time = val;
          i += 1;
        }
        break;
      }
      case 'hashfull': {
        const val = parseNonNegativeInt(tokens[i + 1]);
        if (val !== undefined) {
          hashfull = val;
          i += 1;
        }
        break;
      }
      case 'tbhits': {
        const val = parseNonNegativeInt(tokens[i + 1]);
        if (val !== undefined) {
          tbhits = val;
          i += 1;
        }
        break;
      }
      case 'score': {
        const kind = tokens[i + 1];
        const val = parseStrictInt(tokens[i + 2]);
        if ((kind === 'cp' || kind === 'mate') && val !== undefined) {
          const maybeBound = tokens[i + 3];
          let bound: UciScoreBound | undefined;
          if (maybeBound === 'lowerbound' || maybeBound === 'upperbound') {
            bound = maybeBound;
            i += 3;
          } else {
            i += 2;
          }
          score = {
            type: kind,
            value: val === 0 ? 0 : val,
            ...(bound ? { bound } : {}),
          };
        }
        break;
      }
      case 'wdl': {
        const win = parseNonNegativeInt(tokens[i + 1]);
        const draw = parseNonNegativeInt(tokens[i + 2]);
        const loss = parseNonNegativeInt(tokens[i + 3]);
        if (win !== undefined && draw !== undefined && loss !== undefined) {
          wdl = { win, draw, loss };
          i += 3;
        }
        break;
      }
      case 'currmove':
      case 'currmovenumber':
      case 'cpuload':
      case 'sbhits': {
        if (i + 1 < tokens.length) {
          i += 1;
        }
        break;
      }
      case 'string': {
        i = tokens.length;
        break;
      }
      case 'pv': {
        pv = tokens.slice(i + 1);
        i = tokens.length;
        break;
      }
      default:
        break;
    }
  }

  if (score === undefined && pv.length === 0) {
    return null;
  }

  return {
    type: 'info',
    ...(depth !== undefined ? { depth } : {}),
    ...(seldepth !== undefined ? { seldepth } : {}),
    multipv,
    ...(score !== undefined ? { score } : {}),
    ...(wdl !== undefined ? { wdl } : {}),
    ...(nodes !== undefined ? { nodes } : {}),
    ...(nps !== undefined ? { nps } : {}),
    ...(time !== undefined ? { time } : {}),
    ...(hashfull !== undefined ? { hashfull } : {}),
    ...(tbhits !== undefined ? { tbhits } : {}),
    pv,
    raw,
  };
}

export function parseUciLine(line: string): UciParsedMessage | null {
  if (typeof line !== 'string') {
    return null;
  }
  const raw = line.trim();
  if (!raw) {
    return null;
  }

  if (raw === 'uciok') {
    return { type: 'uciok' };
  }
  if (raw === 'readyok') {
    return { type: 'readyok' };
  }

  const idMatch = ID_LINE_RE.exec(raw);
  if (idMatch) {
    const key = idMatch[1] as 'name' | 'author';
    const value = idMatch[2].trim();
    return { type: 'id', key, value };
  }

  const optionMatch = OPTION_LINE_RE.exec(raw);
  if (optionMatch) {
    const name = optionMatch[1].trim();
    const optionType = optionMatch[2]?.trim();
    return {
      type: 'option',
      name,
      ...(optionType ? { optionType } : {}),
      raw,
    };
  }

  if (raw.startsWith('bestmove')) {
    const tokens = raw.split(/\s+/);
    if (tokens[0] === 'bestmove' && tokens[1]) {
      const move =
        tokens[1] === '(none)' || tokens[1] === '0000' ? null : tokens[1];
      const ponderToken =
        tokens[2] === 'ponder' && tokens[3] ? tokens[3] : undefined;
      const ponder =
        ponderToken && ponderToken !== '(none)' && ponderToken !== '0000'
          ? ponderToken
          : undefined;
      return {
        type: 'bestmove',
        move,
        ...(ponder ? { ponder } : {}),
      };
    }
    return null;
  }

  if (raw === 'info' || raw.startsWith('info ') || raw.startsWith('info\t')) {
    return parseInfoLine(raw);
  }

  return null;
}
