import { describe, expect, it } from 'vitest';
import {
  createTree,
  formatNag,
  INITIAL_FEN,
  nagToSymbol,
  parseCommentAnnotations,
  parseNagToken,
  serializeCommentAnnotations,
  symbolToNag,
} from '../src/index.js';

describe('Annotation helpers (NAGs, [%cal], [%csl], [%clk], extraTags)', () => {
  it('converts NAGs $1-$6 to symbols and back', () => {
    expect(nagToSymbol(1)).toBe('!');
    expect(nagToSymbol(2)).toBe('?');
    expect(nagToSymbol(3)).toBe('!!');
    expect(nagToSymbol(4)).toBe('??');
    expect(nagToSymbol(5)).toBe('!?');
    expect(nagToSymbol(6)).toBe('?!');
    expect(nagToSymbol(14)).toBeUndefined();

    expect(symbolToNag('?!')).toBe(6);
    expect(formatNag(3)).toBe('$3');
    expect(parseNagToken('$14')).toBe(14);
    expect(parseNagToken('!!')).toBe(3);
  });

  it('parses and serializes [%cal], [%csl], [%clk], prose comments, and unknown [%eval] tags', () => {
    const raw =
      'Strong center control [%cal Ge2e4,Rd7d5] [%csl Ye4,Bf7] [%clk 0:05:23] [%eval 0.25]';
    const parsed = parseCommentAnnotations(raw);
    expect(parsed).toEqual({
      comment: 'Strong center control',
      arrows: [
        { color: 'G', from: 'e2', to: 'e4' },
        { color: 'R', from: 'd7', to: 'd5' },
      ],
      highlights: [
        { color: 'Y', square: 'e4' },
        { color: 'B', square: 'f7' },
      ],
      clock: '0:05:23',
      extraTags: ['[%eval 0.25]'],
    });

    const serialized = serializeCommentAnnotations(parsed);
    expect(serialized).toBe(
      'Strong center control [%cal Ge2e4,Rd7d5] [%csl Ye4,Bf7] [%clk 0:05:23] [%eval 0.25]'
    );
  });

  it('normalizes uppercase squares and lowercase colors in [%cal] and [%csl] tags', () => {
    const parsed = parseCommentAnnotations('[%cal GE2E4,rd7D5] [%csl RD4,yE5]');
    expect(parsed).toEqual({
      arrows: [
        { color: 'G', from: 'e2', to: 'e4' },
        { color: 'R', from: 'd7', to: 'd5' },
      ],
      highlights: [
        { color: 'R', square: 'd4' },
        { color: 'Y', square: 'e5' },
      ],
    });
  });
});

describe('VariationTree', () => {
  it('builds branching sidelines, deduplicates identical child moves, and tracks per-node FENs', () => {
    const tree = createTree();
    expect(tree.initialFen).toBe(INITIAL_FEN);
    expect(tree.getCurrentFen()).toBe(INITIAL_FEN);

    const e4 = tree.addMove(null, { from: 'e2', to: 'e4' });
    const e5 = tree.addMove(e4.id, 'e7e5');
    const nf3 = tree.addMove(e5.id, 'Nf3');

    // Adding the same move e4 at root returns existing node without duplicating
    const e4Again = tree.addMove(null, 'e4');
    expect(e4Again.id).toBe(e4.id);
    expect(tree.children).toHaveLength(1);

    // 3-level nested sidelines
    const c5 = tree.addMove(e4.id, 'c5');
    const nf3Sicilian = tree.addMove(c5.id, 'Nf3');
    const c3Alt = tree.addMove(c5.id, 'c3');
    const d5 = tree.addMove(c3Alt.id, 'd5');
    const d6Nested = tree.addMove(c3Alt.id, 'd6');

    expect(e4.children.map((c) => c.san)).toEqual(['e5', 'c5']);
    expect(c5.children.map((c) => c.san)).toEqual(['Nf3', 'c3']);
    expect(c3Alt.children.map((c) => c.san)).toEqual(['d5', 'd6']);
    expect(d6Nested.ply).toBe(4);
    expect(d6Nested.moveNumber).toBe(2);
    expect(d6Nested.turnAfter).toBe('w');
    expect(d5.fen).not.toBe(d6Nested.fen);

    expect(tree.getMainline().map((n) => n.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(tree.getMainlineToNode(nf3Sicilian.id).map((n) => n.san)).toEqual([
      'e4',
      'c5',
      'Nf3',
    ]);

    // Navigation helpers
    expect(tree.goToStart()).toBeNull();
    expect(tree.stepForward()?.id).toBe(e4.id);
    expect(tree.stepForward(1)?.id).toBe(c5.id);
    expect(tree.stepBackward()?.id).toBe(e4.id);
    expect(tree.goToEnd()?.id).toBe(nf3.id);
  });

  it('promotes nested sidelines and safely deletes variations with cursor reset', () => {
    const tree = createTree();
    const e4 = tree.addMove(null, 'e4');
    const e5 = tree.addMove(e4.id, 'e5');
    const c5 = tree.addMove(e4.id, 'c5');
    const nf3Alt = tree.addMove(c5.id, 'Nf3');

    // Promote from leaf nf3Alt -> promotes c5 ahead of e5
    expect(tree.promoteVariation(nf3Alt.id)).toBe(true);
    expect(tree.getMainline().map((n) => n.san)).toEqual(['e4', 'c5', 'Nf3']);
    // Already mainline -> returns false
    expect(tree.promoteVariation(nf3Alt.id)).toBe(false);

    // Cursor is inside e5 subtree; deleting e5 moves cursor safely to parent e4
    tree.goToNode(e5.id);
    expect(tree.deleteVariation(e5.id)).toBe(true);
    expect(tree.getNode(e5.id)).toBeUndefined();
    expect(tree.currentNodeId).toBe(e4.id);

    // Deleting non-existent node returns false
    expect(tree.deleteVariation('missing')).toBe(false);
  });

  it('updates node annotations and deep-clones without aliasing', () => {
    const tree = createTree();
    const e4 = tree.addMove(null, 'e4');
    tree.setNodeAnnotations(e4.id, {
      comment: 'King pawn',
      nags: [1, 1, 5],
      arrows: [{ color: 'G', from: 'e2', to: 'e4' }],
      highlights: [{ color: 'R', square: 'd5' }],
      clock: '0:09:59',
      extraTags: ['[%eval 0.30]'],
    });

    const cloned = tree.clone();
    cloned.setNodeAnnotations(e4.id, { comment: 'Modified', nags: [2] });
    expect(tree.getNode(e4.id)?.comment).toBe('King pawn');
    expect(tree.getNode(e4.id)?.nags).toEqual([1, 5]);
    expect(cloned.getNode(e4.id)?.comment).toBe('Modified');
  });

  it('stores, updates, and deep-clones root annotations and node preComment', () => {
    const tree = createTree();
    tree.setRootAnnotations({
      comment: 'Opening note',
      arrows: [{ color: 'G', from: 'e2', to: 'e4' }],
      highlights: [{ color: 'Y', square: 'd4' }],
      clock: '0:05:00',
      extraTags: ['[%eval 0.15]'],
    });
    const e4 = tree.addMove(null, 'e4');
    tree.setNodeAnnotations(e4.id, { preComment: 'Intro before e4' });

    expect(tree.getRootAnnotations()).toEqual({
      comment: 'Opening note',
      arrows: [{ color: 'G', from: 'e2', to: 'e4' }],
      highlights: [{ color: 'Y', square: 'd4' }],
      clock: '0:05:00',
      extraTags: ['[%eval 0.15]'],
    });

    const cloned = tree.clone();
    cloned.setRootAnnotations({
      comment: 'Changed',
      arrows: [],
      highlights: [],
      clock: '',
      extraTags: [],
    });
    cloned.setNodeAnnotations(e4.id, { preComment: '' });

    expect(tree.rootComment).toBe('Opening note');
    expect(tree.rootArrows).toEqual([{ color: 'G', from: 'e2', to: 'e4' }]);
    expect(tree.rootHighlights).toEqual([{ color: 'Y', square: 'd4' }]);
    expect(tree.rootClock).toBe('0:05:00');
    expect(tree.rootExtraTags).toEqual(['[%eval 0.15]']);
    expect(tree.getNode(e4.id)?.preComment).toBe('Intro before e4');

    expect(cloned.rootComment).toBe('Changed');
    expect(cloned.rootArrows).toEqual([]);
    expect(cloned.rootHighlights).toEqual([]);
    expect(cloned.rootClock).toBeUndefined();
    expect(cloned.rootExtraTags).toBeUndefined();
    expect(cloned.getNode(e4.id)?.preComment).toBeUndefined();
  });
});
