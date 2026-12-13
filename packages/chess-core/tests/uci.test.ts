import { describe, expect, it } from 'vitest';
import {
  buildUciCommand,
  go,
  INITIAL_FEN,
  isready,
  parseUciLine,
  positionFen,
  positionStartpos,
  setoption,
  stop,
  uci,
  ucinewgame,
} from '../src/index.js';

describe('UCI command builders', () => {
  it('builds basic handshake and control commands', () => {
    expect(uci()).toBe('uci');
    expect(isready()).toBe('isready');
    expect(ucinewgame()).toBe('ucinewgame');
    expect(stop()).toBe('stop');
    expect(buildUciCommand.uci()).toBe('uci');
    expect(buildUciCommand.isready()).toBe('isready');
    expect(buildUciCommand.ucinewgame()).toBe('ucinewgame');
    expect(buildUciCommand.stop()).toBe('stop');
  });

  it('builds setoption commands for boolean, numeric, string, and button options', () => {
    expect(setoption('UCI_ShowWDL', true)).toBe(
      'setoption name UCI_ShowWDL value true'
    );
    expect(setoption('UCI_ShowWDL', false)).toBe(
      'setoption name UCI_ShowWDL value false'
    );
    expect(setoption('MultiPV', 3)).toBe('setoption name MultiPV value 3');
    expect(setoption('MultiPV', '2')).toBe('setoption name MultiPV value 2');
    expect(setoption('Clear Hash')).toBe('setoption name Clear Hash');
    expect(setoption('EvalFile', 'nn-61e7af4bb97d.nnue')).toBe(
      'setoption name EvalFile value nn-61e7af4bb97d.nnue'
    );
  });

  it('rejects invalid option names, MultiPV < 1, and control-char injections', () => {
    expect(() => setoption('')).toThrow();
    expect(() => setoption('   ')).toThrow();
    expect(() => setoption('MultiPV', 0)).toThrow();
    expect(() => setoption('MultiPV', -1)).toThrow();
    expect(() => setoption('MultiPV', 1.5)).toThrow();
    expect(() => setoption('MultiPV', Number.NaN)).toThrow();
    expect(() => setoption('MultiPV', '0')).toThrow();
    expect(() => setoption('MultiPV', true)).toThrow();
    expect(() => setoption('Threads', 0)).toThrow();
    expect(() => setoption('Hash', -4)).toThrow();
    expect(() => setoption('MultiPV\nstop', 1)).toThrow();
    expect(() => setoption('EvalFile', 'foo\r\nquit')).toThrow();
    expect(() => setoption('EvalFile', 'foo\0bar')).toThrow();
    expect(() => setoption('EvalFile', '   ')).toThrow();
  });

  it('builds position startpos and position fen commands with optional moves', () => {
    expect(positionStartpos()).toBe('position startpos');
    expect(positionStartpos(['e2e4', 'e7e5', 'e7e8q'])).toBe(
      'position startpos moves e2e4 e7e5 e7e8q'
    );
    expect(positionFen(INITIAL_FEN)).toBe(`position fen ${INITIAL_FEN}`);
    expect(positionFen(INITIAL_FEN, ['d2d4', 'd7d5'])).toBe(
      `position fen ${INITIAL_FEN} moves d2d4 d7d5`
    );
  });

  it('validates FENs, UCI moves, and control characters in position commands', () => {
    expect(() => positionFen('')).toThrow();
    expect(() => positionFen('   ')).toThrow();
    expect(() => positionFen('not a fen')).toThrow();
    expect(() =>
      positionFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0')
    ).toThrow();
    expect(() => positionFen('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow();
    expect(() => positionFen(`${INITIAL_FEN}\ngo infinite`)).toThrow();
    expect(() => positionFen(`${INITIAL_FEN}\0`)).toThrow();
    expect(() => positionStartpos(['e2e9'])).toThrow();
    expect(() => positionStartpos(['e4'])).toThrow();
    expect(() => positionStartpos(['e2e4\nstop'])).toThrow();
    expect(() => positionFen(INITIAL_FEN, ['a7a8k'])).toThrow();
  });

  it('builds and validates go commands', () => {
    expect(go({ depth: 18 })).toBe('go depth 18');
    expect(go({ movetime: 250 })).toBe('go movetime 250');
    expect(go({ nodes: 50000 })).toBe('go nodes 50000');
    expect(go({ infinite: true })).toBe('go infinite');
    expect(go({ depth: 12, searchmoves: ['e2e4', 'd2d4'] })).toBe(
      'go depth 12 searchmoves e2e4 d2d4'
    );

    expect(() => go()).toThrow();
    expect(() => go({})).toThrow();
    expect(() => go({ depth: 0 })).toThrow();
    expect(() => go({ depth: -5 })).toThrow();
    expect(() => go({ depth: 1.5 })).toThrow();
    expect(() => go({ movetime: 0 })).toThrow();
    expect(() => go({ nodes: Number.POSITIVE_INFINITY })).toThrow();
    expect(() => go({ infinite: true, depth: 10 })).toThrow();
    expect(() => go({ infinite: true, movetime: 100 })).toThrow();
    expect(() => go({ infinite: true, nodes: 1000 })).toThrow();
    expect(() => go({ depth: 10, searchmoves: ['badmove'] })).toThrow();
  });
});

describe('UCI line parser', () => {
  it('parses full real Stockfish 19 Lite WASM handshake lines', () => {
    expect(
      parseUciLine(
        'Stockfish 19 Lite WASM by the Stockfish developers (see AUTHORS file)'
      )
    ).toBeNull();
    expect(parseUciLine('')).toBeNull();
    expect(parseUciLine('   \t  ')).toBeNull();

    expect(parseUciLine('id name Stockfish 19 Lite WASM')).toEqual({
      type: 'id',
      key: 'name',
      value: 'Stockfish 19 Lite WASM',
    });
    expect(
      parseUciLine('id author the Stockfish developers (see AUTHORS file)')
    ).toEqual({
      type: 'id',
      key: 'author',
      value: 'the Stockfish developers (see AUTHORS file)',
    });

    expect(parseUciLine('option name Clear Hash type button')).toEqual({
      type: 'option',
      name: 'Clear Hash',
      optionType: 'button',
      raw: 'option name Clear Hash type button',
    });
    expect(
      parseUciLine('option name Skill Level type spin default 20 min 0 max 20')
    ).toEqual({
      type: 'option',
      name: 'Skill Level',
      optionType: 'spin',
      raw: 'option name Skill Level type spin default 20 min 0 max 20',
    });
    expect(
      parseUciLine('option name UCI_ShowWDL type check default false')
    ).toEqual({
      type: 'option',
      name: 'UCI_ShowWDL',
      optionType: 'check',
      raw: 'option name UCI_ShowWDL type check default false',
    });

    expect(parseUciLine('uciok')).toEqual({ type: 'uciok' });
    expect(parseUciLine('readyok')).toEqual({ type: 'readyok' });
  });

  it('parses MultiPV, cp/mate/bounds, WDL, hashfull, and pv info lines', () => {
    const line1 =
      'info depth 6 seldepth 10 multipv 1 score cp -26 wdl 7 943 50 nodes 5393 nps 154085 hashfull 0 time 35 pv e7e6 b1c3 d7d5';
    expect(parseUciLine(line1)).toEqual({
      type: 'info',
      depth: 6,
      seldepth: 10,
      multipv: 1,
      score: { type: 'cp', value: -26 },
      wdl: { win: 7, draw: 943, loss: 50 },
      nodes: 5393,
      nps: 154085,
      hashfull: 0,
      time: 35,
      pv: ['e7e6', 'b1c3', 'd7d5'],
      raw: line1,
    });

    const line2 =
      'info depth 14 seldepth 20 multipv 2 score cp 125 lowerbound nodes 120000 nps 800000 time 150 tbhits 4 pv e2e4 c7c5';
    expect(parseUciLine(line2)).toEqual({
      type: 'info',
      depth: 14,
      seldepth: 20,
      multipv: 2,
      score: { type: 'cp', value: 125, bound: 'lowerbound' },
      nodes: 120000,
      nps: 800000,
      time: 150,
      tbhits: 4,
      pv: ['e2e4', 'c7c5'],
      raw: line2,
    });

    const mateLine =
      'info depth 5 seldepth 2 score mate -3 upperbound wdl 0 0 1000 pv e1e8';
    expect(parseUciLine(mateLine)).toEqual({
      type: 'info',
      depth: 5,
      seldepth: 2,
      multipv: 1,
      score: { type: 'mate', value: -3, bound: 'upperbound' },
      wdl: { win: 0, draw: 0, loss: 1000 },
      pv: ['e1e8'],
      raw: mateLine,
    });
  });

  it('handles terminal depth 0 mate/cp lines and ignores non-eval info lines safely', () => {
    expect(parseUciLine('info depth 0 score mate 0')).toEqual({
      type: 'info',
      depth: 0,
      multipv: 1,
      score: { type: 'mate', value: 0 },
      pv: [],
      raw: 'info depth 0 score mate 0',
    });

    expect(parseUciLine('info depth 0 score cp 0')).toEqual({
      type: 'info',
      depth: 0,
      multipv: 1,
      score: { type: 'cp', value: 0 },
      pv: [],
      raw: 'info depth 0 score cp 0',
    });

    expect(
      parseUciLine(
        'info string Network replica 1: Local memory. time 999 nodes 1'
      )
    ).toBeNull();
    expect(
      parseUciLine('info depth 12 currmove e2e4 currmovenumber 1')
    ).toBeNull();
    expect(parseUciLine('info currmove g1f3 currmovenumber 2')).toBeNull();
    expect(parseUciLine('info hashfull 412 nps 120000')).toBeNull();
    expect(parseUciLine('info depth abc score cp xyz')).toBeNull();
  });

  it('parses bestmove lines including ponder, (none), and 0000', () => {
    expect(parseUciLine('bestmove e7e6 ponder b1c3')).toEqual({
      type: 'bestmove',
      move: 'e7e6',
      ponder: 'b1c3',
    });
    expect(parseUciLine('bestmove e1e8')).toEqual({
      type: 'bestmove',
      move: 'e1e8',
    });
    expect(parseUciLine('bestmove (none)')).toEqual({
      type: 'bestmove',
      move: null,
    });
    expect(parseUciLine('bestmove 0000')).toEqual({
      type: 'bestmove',
      move: null,
    });
    expect(parseUciLine('bestmove e2e4 ponder (none)')).toEqual({
      type: 'bestmove',
      move: 'e2e4',
    });
  });
});
