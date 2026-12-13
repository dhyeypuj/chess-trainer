import { describe, expect, it } from 'vitest';
import {
  createTree,
  INITIAL_FEN,
  parsePgn,
  PgnParseError,
  serializePgn,
} from '../src/index.js';

describe('PGN parser & serializer', () => {
  it('round-trips headers, nested sidelines, comments, NAGs, [%cal]/[%csl]/[%clk], and unknown [%eval]', () => {
    const pgn = [
      '[Event "World Championship"]',
      '[Site "Reykjavik"]',
      '[Date "1972.07.11"]',
      '[Round "1"]',
      '[White "Spassky"]',
      '[Black "Fischer"]',
      '[Result "1-0"]',
      '',
      '1. e4 $1 {Best by test [%cal Ge2e4,Rd2d4] [%csl Ye4] [%clk 2:30:00] [%eval 0.25]} e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6) 2. Nf3 Nc6 1-0',
    ].join('\n');

    const parsed = parsePgn(pgn);
    expect(parsed.headers.White).toBe('Spassky');
    expect(parsed.headers.Black).toBe('Fischer');
    expect(parsed.result).toBe('1-0');

    const mainline = parsed.tree.getMainline();
    expect(mainline.map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);

    const e4 = mainline[0];
    expect(e4.nags).toEqual([1]);
    expect(e4.comment).toBe('Best by test');
    expect(e4.arrows).toEqual([
      { color: 'G', from: 'e2', to: 'e4' },
      { color: 'R', from: 'd2', to: 'd4' },
    ]);
    expect(e4.highlights).toEqual([{ color: 'Y', square: 'e4' }]);
    expect(e4.clock).toBe('2:30:00');
    expect(e4.extraTags).toEqual(['[%eval 0.25]']);

    expect(e4.children.map((n) => n.san)).toEqual(['e5', 'c5']);
    const c5 = e4.children[1];
    expect(c5.children.map((n) => n.san)).toEqual(['Nf3', 'c3']);
    expect(c5.children[1].children.map((n) => n.san)).toEqual(['d5']);
    expect(c5.children[0].children.map((n) => n.san)).toEqual(['d6']);

    const reserialized = serializePgn(parsed.tree, parsed.headers, parsed.result);
    expect(reserialized).not.toContain('[SetUp');
    expect(reserialized).not.toContain('[FEN');

    const reparsed = parsePgn(reserialized);
    expect(reparsed.tree.getMainline().map((n) => n.san)).toEqual([
      'e4',
      'e5',
      'Nf3',
      'Nc6',
    ]);
    expect(reparsed.tree.getMainline()[0].extraTags).toEqual(['[%eval 0.25]']);
    expect(
      reparsed.tree.getMainline()[0].children[1].children.map((n) => n.san)
    ).toEqual(['Nf3', 'c3']);
  });

  it('handles custom [SetUp "1"] + [FEN "..."] with Black 1... numbering, promotions, underpromotions, and disambiguation', () => {
    const customFen = '1r2k3/P7/8/n7/8/8/8/4K2R b K - 0 1';
    const pgn = [
      '[Event "Custom Setup"]',
      '[SetUp "1"]',
      `[FEN "${customFen}"]`,
      '[Result "1/2-1/2"]',
      '',
      '1... Nc6 2. axb8=N! Nxb8 3. O-O *',
    ].join('\n');

    const parsed = parsePgn(pgn);
    expect(parsed.tree.initialFen).toBe(customFen);
    expect(parsed.result).toBe('*');

    const mainline = parsed.tree.getMainline();
    expect(mainline.map((n) => n.san)).toEqual([
      'Nc6',
      'axb8=N',
      'Nxb8',
      'O-O',
    ]);
    expect(mainline[0].ply).toBe(2);
    expect(mainline[0].moveNumber).toBe(1);
    expect(mainline[1].promotion).toBe('n');
    expect(mainline[1].nags).toEqual([1]);

    const serialized = serializePgn(parsed.tree, parsed.headers, parsed.result);
    expect(serialized).toContain('[SetUp "1"]');
    expect(serialized).toContain(`[FEN "${customFen}"]`);
    expect(serialized).toContain('1... Nc6 2. axb8=N $1 Nxb8 3. O-O *');
  });

  it('parses disambiguated SAN, checkmate (#), stalemate, and sibling variations', () => {
    const disambigFen = '4k3/4pppp/8/8/8/8/4K3/R6R w - - 0 1';
    const pgn = [
      `[FEN "${disambigFen}"]`,
      '1. Rad1 (1. Rhd1) 1... Kf8 2. Rd8# 1-0',
    ].join('\n');

    const parsed = parsePgn(pgn);
    expect(parsed.tree.children.map((n) => n.san)).toEqual(['Rad1', 'Rhd1']);
    const main = parsed.tree.getMainline();
    expect(main.map((n) => n.san)).toEqual(['Rad1', 'Kf8', 'Rd8#']);
    expect(parsed.result).toBe('1-0');

    const stalematePgn = [
      '[FEN "7k/5K2/8/8/8/8/8/6Q1 w - - 0 1"]',
      '1. Qg6 1/2-1/2',
    ].join('\n');
    const stalemateParsed = parsePgn(stalematePgn);
    expect(stalemateParsed.result).toBe('1/2-1/2');
    expect(stalemateParsed.tree.getMainline()[0].san).toBe('Qg6');

    const castleSiblings = parsePgn(
      '[FEN "4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1"]\n1. Rd1 (1. O-O) (1. O-O-O) 1... Kf8 *'
    );
    expect(castleSiblings.tree.children.map((n) => n.san)).toEqual([
      'Rd1',
      'O-O',
      'O-O-O',
    ]);

    // Standard initial position serialization omits [FEN]
    const std = parsePgn('1. f3 e5 2. g4 Qh4# 0-1');
    expect(std.tree.initialFen).toBe(INITIAL_FEN);
    expect(std.result).toBe('0-1');
    expect(serializePgn(std.tree, std.headers, std.result)).toContain('Qh4# 0-1');
  });

  it('throws PgnParseError on malformed PGNs, illegal moves, unclosed delimiters, and invalid FENs', () => {
    expect(() => parsePgn('')).toThrow(PgnParseError);
    expect(() => parsePgn('   ')).toThrow(PgnParseError);
    expect(() => parsePgn('not a pgn at all')).toThrow(PgnParseError);
    expect(() => parsePgn('1. e4 {unclosed comment')).toThrow(PgnParseError);
    expect(() => parsePgn('1. e4 (1... c5')).toThrow(PgnParseError);
    expect(() => parsePgn('1. e4 )')).toThrow(PgnParseError);
    expect(() => parsePgn('1. e4 ()')).toThrow(PgnParseError);
    expect(() => parsePgn('(1. d4) 1. e4')).toThrow(PgnParseError);
    expect(() => parsePgn('1. e5')).toThrow(PgnParseError);
    expect(() =>
      parsePgn('[SetUp "1"]\n[FEN "invalid-fen"]\n\n1. e4 *')
    ).toThrow(PgnParseError);
    expect(() =>
      parsePgn('[Variant "Crazyhouse"]\n\n1. e4 *')
    ).toThrow(PgnParseError);
    expect(() => parsePgn('1. e4 e5 ( $1 1... c5 ) *')).toThrow(PgnParseError);
    expect(() => parsePgn('1. e4 e5 ( ! 1... c5 ) *')).toThrow(PgnParseError);
    expect(() => parsePgn('1. e4 ( $1 1. d4 ) *')).toThrow(PgnParseError);
    expect(() => parsePgn('1. e4 e5 ( {Var only} ) *')).toThrow(PgnParseError);
  });

  it('preserves variation-start pre-comments without corrupting parent moves and round-trips cleanly', () => {
    const parsed = parsePgn(
      '1. e4 {Main} e5 ( {Var} 1... c5 {Sicilian} ) ( {French} 1... e6 ) *'
    );
    const mainline = parsed.tree.getMainline();
    expect(mainline[0].comment).toBe('Main');
    expect(mainline[0].nags).toEqual([]);

    const c5 = mainline[0].children[1];
    expect(c5.san).toBe('c5');
    expect(c5.preComment).toBe('Var');
    expect(c5.comment).toBe('Sicilian');

    const e6 = mainline[0].children[2];
    expect(e6.san).toBe('e6');
    expect(e6.preComment).toBe('French');

    const reserialized = serializePgn(parsed.tree, parsed.headers, parsed.result);
    expect(reserialized).toContain('({Var} 1... c5 {Sicilian})');
    expect(reserialized).toContain('({French} 1... e6)');

    const reparsed = parsePgn(reserialized);
    expect(reparsed.tree.getMainline()[0].comment).toBe('Main');
    expect(reparsed.tree.getMainline()[0].children[1].preComment).toBe('Var');
    expect(reparsed.tree.getMainline()[0].children[2].preComment).toBe(
      'French'
    );

    // Root-level variation pre-comment does not leak into rootComment
    const rootVar = parsePgn('1. e4 ( {Queen pawn} 1. d4 ) *');
    expect(rootVar.tree.rootComment).toBeUndefined();
    expect(rootVar.tree.children[1].preComment).toBe('Queen pawn');
  });

  it('preserves root/pre-move [%cal], [%csl], [%clk], and [%eval] annotations across PGN round-trip', () => {
    const pgn =
      '{Opening note [%cal Ge2e4] [%csl Yd4] [%clk 0:05:00] [%eval 0.15]} 1. e4 e5 *';
    const parsed = parsePgn(pgn);
    expect(parsed.tree.rootComment).toBe('Opening note');
    expect(parsed.tree.rootArrows).toEqual([
      { color: 'G', from: 'e2', to: 'e4' },
    ]);
    expect(parsed.tree.rootHighlights).toEqual([{ color: 'Y', square: 'd4' }]);
    expect(parsed.tree.rootClock).toBe('0:05:00');
    expect(parsed.tree.rootExtraTags).toEqual(['[%eval 0.15]']);

    const serialized = serializePgn(parsed.tree, parsed.headers, parsed.result);
    expect(serialized).toContain(
      '{Opening note [%cal Ge2e4] [%csl Yd4] [%clk 0:05:00] [%eval 0.15]}'
    );

    const reparsed = parsePgn(serialized);
    expect(reparsed.tree.getRootAnnotations()).toEqual(
      parsed.tree.getRootAnnotations()
    );
  });

  it('normalizes header newlines on serialization and parses standalone ... ellipsis tokens', () => {
    const serialized = serializePgn(
      createTree(),
      { Event: 'Line1\nLine2\r\nLine3' },
      '*'
    );
    const reparsedHeaders = parsePgn(serialized);
    expect(reparsedHeaders.headers.Event).toBe('Line1 Line2 Line3');

    const ellipsisParsed = parsePgn('1. e4 {good} 1. ... e5 2. Nf3 ...Nc6 *');
    expect(ellipsisParsed.tree.getMainline().map((n) => n.san)).toEqual([
      'e4',
      'e5',
      'Nf3',
      'Nc6',
    ]);
    expect(ellipsisParsed.tree.getMainline()[0].comment).toBe('good');
  });
});
