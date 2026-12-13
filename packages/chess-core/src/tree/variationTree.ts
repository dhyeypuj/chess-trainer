import { Chess } from 'chessops/chess';
import { INITIAL_FEN, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { isDrop } from 'chessops/types';
import { makeSquare, roleToChar } from 'chessops/util';
import { applyMove, validateFen } from '../chess/rules.js';
import type { MoveInput, PromotionPiece, Square } from '../chess/types.js';
import type {
  CalArrow,
  CslHighlight,
  NodeAnnotations,
  VariationNode,
} from './types.js';

const UCI_MOVE_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

function computeInitialPly(fen: string): number {
  const parts = fen.trim().split(/\s+/);
  const turn = parts[1];
  const fullmove = Number(parts[5] ?? '1');
  return (fullmove - 1) * 2 + (turn === 'b' ? 1 : 0);
}

function normalizeNags(nags: readonly number[]): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const nag of nags) {
    if (Number.isSafeInteger(nag) && nag >= 0 && !seen.has(nag)) {
      seen.add(nag);
      out.push(nag);
    }
  }
  return out;
}

function resolveMoveInput(fen: string, moveInput: MoveInput | string): MoveInput {
  if (typeof moveInput !== 'string') {
    return moveInput;
  }
  const trimmed = moveInput.trim();
  const uciMatch = UCI_MOVE_RE.exec(trimmed);
  if (uciMatch) {
    return {
      from: uciMatch[1] as Square,
      to: uciMatch[2] as Square,
      ...(uciMatch[3] ? { promotion: uciMatch[3] as PromotionPiece } : {}),
    };
  }
  const setup = parseFen(fen);
  if (setup.isErr) {
    throw new Error(`Invalid position FEN: ${setup.error.message}`);
  }
  const posResult = Chess.fromSetup(setup.value);
  if (posResult.isErr) {
    throw new Error(`Illegal position FEN: ${posResult.error.message}`);
  }
  const parsed = parseSan(posResult.value, trimmed);
  if (!parsed || isDrop(parsed)) {
    throw new Error(`Illegal SAN move "${moveInput}" for position "${fen}"`);
  }
  const promotion = parsed.promotion
    ? (roleToChar(parsed.promotion) as PromotionPiece)
    : undefined;
  return {
    from: makeSquare(parsed.from) as Square,
    to: makeSquare(parsed.to) as Square,
    ...(promotion ? { promotion } : {}),
  };
}

function cloneNodeTree(
  node: VariationNode,
  nodeMap: Map<string, VariationNode>
): VariationNode {
  const cloned: VariationNode = {
    id: node.id,
    parentId: node.parentId,
    ply: node.ply,
    moveNumber: node.moveNumber,
    turnAfter: node.turnAfter,
    san: node.san,
    uci: node.uci,
    from: node.from,
    to: node.to,
    ...(node.promotion ? { promotion: node.promotion } : {}),
    fen: node.fen,
    ...(node.preComment !== undefined ? { preComment: node.preComment } : {}),
    ...(node.comment !== undefined ? { comment: node.comment } : {}),
    nags: [...node.nags],
    arrows: node.arrows.map((a) => ({ ...a })),
    highlights: node.highlights.map((h) => ({ ...h })),
    ...(node.clock !== undefined ? { clock: node.clock } : {}),
    ...(node.extraTags ? { extraTags: [...node.extraTags] } : {}),
    children: [],
  };
  nodeMap.set(cloned.id, cloned);
  cloned.children = node.children.map((child) => cloneNodeTree(child, nodeMap));
  return cloned;
}

export class VariationTree {
  readonly initialFen: string;
  children: VariationNode[] = [];
  currentNodeId: string | null = null;
  rootComment?: string;
  rootArrows: CalArrow[] = [];
  rootHighlights: CslHighlight[] = [];
  rootClock?: string;
  rootExtraTags?: string[];

  private readonly initialPly: number;
  private nodeMap = new Map<string, VariationNode>();
  private nextId = 1;

  constructor(initialFen: string = INITIAL_FEN) {
    const check = validateFen(initialFen);
    if (!check.valid) {
      throw new Error(`Invalid initial FEN: ${check.error}`);
    }
    this.initialFen = initialFen.trim().replace(/\s+/g, ' ');
    this.initialPly = computeInitialPly(this.initialFen);
  }

  addMove(
    parentId: string | null,
    moveInput: MoveInput | string
  ): VariationNode {
    let parentFen: string;
    let parentPly: number;
    let parentChildren: VariationNode[];

    if (parentId === null) {
      parentFen = this.initialFen;
      parentPly = this.initialPly;
      parentChildren = this.children;
    } else {
      const parentNode = this.nodeMap.get(parentId);
      if (!parentNode) {
        throw new Error(`Parent node "${parentId}" does not exist`);
      }
      parentFen = parentNode.fen;
      parentPly = parentNode.ply;
      parentChildren = parentNode.children;
    }

    const resolvedInput = resolveMoveInput(parentFen, moveInput);
    const applied = applyMove(parentFen, resolvedInput);
    if (!applied) {
      throw new Error(
        `Illegal move ${JSON.stringify(moveInput)} from FEN "${parentFen}"`
      );
    }

    const existing = parentChildren.find((child) => child.uci === applied.uci);
    if (existing) {
      this.currentNodeId = existing.id;
      return existing;
    }

    const ply = parentPly + 1;
    const node: VariationNode = {
      id: `n${this.nextId++}`,
      parentId,
      ply,
      moveNumber: Math.ceil(ply / 2),
      turnAfter: applied.turn,
      san: applied.san,
      uci: applied.uci,
      from: applied.from,
      to: applied.to,
      ...(applied.promotion ? { promotion: applied.promotion } : {}),
      fen: applied.fen,
      nags: [],
      arrows: [],
      highlights: [],
      children: [],
    };

    parentChildren.push(node);
    this.nodeMap.set(node.id, node);
    this.currentNodeId = node.id;
    return node;
  }

  getNode(nodeId: string): VariationNode | undefined {
    return this.nodeMap.get(nodeId);
  }

  getCurrentNode(): VariationNode | null {
    if (this.currentNodeId === null) {
      return null;
    }
    return this.nodeMap.get(this.currentNodeId) ?? null;
  }

  getCurrentFen(): string {
    return this.getCurrentNode()?.fen ?? this.initialFen;
  }

  getMainline(): VariationNode[] {
    const line: VariationNode[] = [];
    let currentList = this.children;
    while (currentList.length > 0) {
      const next = currentList[0];
      line.push(next);
      currentList = next.children;
    }
    return line;
  }

  getMainlineToNode(nodeId: string): VariationNode[] {
    const path: VariationNode[] = [];
    let current = this.nodeMap.get(nodeId);
    while (current) {
      path.push(current);
      current =
        current.parentId !== null
          ? this.nodeMap.get(current.parentId)
          : undefined;
    }
    path.reverse();
    return path;
  }

  goToNode(nodeId: string | null): VariationNode | null {
    if (nodeId === null) {
      this.currentNodeId = null;
      return null;
    }
    const node = this.nodeMap.get(nodeId);
    if (!node) {
      throw new Error(`Node "${nodeId}" does not exist`);
    }
    this.currentNodeId = node.id;
    return node;
  }

  stepForward(variationIndex = 0): VariationNode | null {
    const children =
      this.currentNodeId === null
        ? this.children
        : (this.nodeMap.get(this.currentNodeId)?.children ?? []);
    const next = children[variationIndex];
    if (!next) {
      return null;
    }
    this.currentNodeId = next.id;
    return next;
  }

  stepBackward(): VariationNode | null {
    const current = this.getCurrentNode();
    if (!current) {
      return null;
    }
    this.currentNodeId = current.parentId;
    return this.getCurrentNode();
  }

  goToStart(): null {
    this.currentNodeId = null;
    return null;
  }

  goToEnd(): VariationNode | null {
    let current = this.getCurrentNode();
    let children = current ? current.children : this.children;
    while (children.length > 0) {
      current = children[0];
      children = current.children;
    }
    this.currentNodeId = current ? current.id : null;
    return current;
  }

  promoteVariation(nodeId: string): boolean {
    let current = this.nodeMap.get(nodeId);
    if (!current) {
      return false;
    }

    while (current) {
      const parentChildren =
        current.parentId === null
          ? this.children
          : this.nodeMap.get(current.parentId)?.children;
      if (!parentChildren) {
        return false;
      }
      const index = parentChildren.indexOf(current);
      if (index > 0) {
        parentChildren.splice(index, 1);
        parentChildren.unshift(current);
        return true;
      }
      if (current.parentId === null) {
        return false;
      }
      current = this.nodeMap.get(current.parentId);
    }

    return false;
  }

  deleteVariation(nodeId: string): boolean {
    const target = this.nodeMap.get(nodeId);
    if (!target) {
      return false;
    }

    const parentChildren =
      target.parentId === null
        ? this.children
        : this.nodeMap.get(target.parentId)?.children;
    if (!parentChildren) {
      return false;
    }

    const index = parentChildren.indexOf(target);
    if (index === -1) {
      return false;
    }
    parentChildren.splice(index, 1);

    const deletedIds = new Set<string>();
    const stack: VariationNode[] = [target];
    while (stack.length > 0) {
      const node = stack.pop()!;
      deletedIds.add(node.id);
      this.nodeMap.delete(node.id);
      for (const child of node.children) {
        stack.push(child);
      }
    }

    if (this.currentNodeId !== null && deletedIds.has(this.currentNodeId)) {
      this.currentNodeId = target.parentId;
    }

    return true;
  }

  setNodeAnnotations(
    nodeId: string,
    partial: NodeAnnotations
  ): VariationNode {
    const node = this.nodeMap.get(nodeId);
    if (!node) {
      throw new Error(`Node "${nodeId}" does not exist`);
    }

    if ('preComment' in partial) {
      const trimmedPre = partial.preComment?.replace(/\s+/g, ' ').trim();
      if (trimmedPre) {
        node.preComment = trimmedPre;
      } else {
        delete node.preComment;
      }
    }

    if ('comment' in partial) {
      const trimmed = partial.comment?.trim();
      if (trimmed) {
        node.comment = trimmed;
      } else {
        delete node.comment;
      }
    }

    if ('nags' in partial) {
      node.nags = partial.nags ? normalizeNags(partial.nags) : [];
    }

    if ('arrows' in partial) {
      node.arrows = partial.arrows
        ? partial.arrows.map((arrow) => ({ ...arrow }))
        : [];
    }

    if ('highlights' in partial) {
      node.highlights = partial.highlights
        ? partial.highlights.map((highlight) => ({ ...highlight }))
        : [];
    }

    if ('clock' in partial) {
      const trimmedClock = partial.clock?.trim();
      if (trimmedClock) {
        node.clock = trimmedClock;
      } else {
        delete node.clock;
      }
    }

    if ('extraTags' in partial) {
      if (partial.extraTags && partial.extraTags.length > 0) {
        node.extraTags = [...partial.extraTags];
      } else {
        delete node.extraTags;
      }
    }

    return node;
  }

  getRootAnnotations(): NodeAnnotations {
    return {
      ...(this.rootComment !== undefined ? { comment: this.rootComment } : {}),
      ...(this.rootArrows.length > 0
        ? { arrows: this.rootArrows.map((a) => ({ ...a })) }
        : {}),
      ...(this.rootHighlights.length > 0
        ? { highlights: this.rootHighlights.map((h) => ({ ...h })) }
        : {}),
      ...(this.rootClock !== undefined ? { clock: this.rootClock } : {}),
      ...(this.rootExtraTags !== undefined
        ? { extraTags: [...this.rootExtraTags] }
        : {}),
    };
  }

  setRootAnnotations(partial: NodeAnnotations): void {
    if ('comment' in partial) {
      const trimmed = partial.comment?.trim();
      if (trimmed) {
        this.rootComment = trimmed;
      } else {
        delete this.rootComment;
      }
    }

    if ('arrows' in partial) {
      this.rootArrows = partial.arrows
        ? partial.arrows.map((arrow) => ({ ...arrow }))
        : [];
    }

    if ('highlights' in partial) {
      this.rootHighlights = partial.highlights
        ? partial.highlights.map((highlight) => ({ ...highlight }))
        : [];
    }

    if ('clock' in partial) {
      const trimmedClock = partial.clock?.trim();
      if (trimmedClock) {
        this.rootClock = trimmedClock;
      } else {
        delete this.rootClock;
      }
    }

    if ('extraTags' in partial) {
      if (partial.extraTags && partial.extraTags.length > 0) {
        this.rootExtraTags = [...partial.extraTags];
      } else {
        delete this.rootExtraTags;
      }
    }
  }

  clone(): VariationTree {
    const copy = new VariationTree(this.initialFen);
    copy.nextId = this.nextId;
    copy.currentNodeId = this.currentNodeId;
    if (this.rootComment !== undefined) {
      copy.rootComment = this.rootComment;
    }
    copy.rootArrows = this.rootArrows.map((a) => ({ ...a }));
    copy.rootHighlights = this.rootHighlights.map((h) => ({ ...h }));
    if (this.rootClock !== undefined) {
      copy.rootClock = this.rootClock;
    }
    if (this.rootExtraTags !== undefined) {
      copy.rootExtraTags = [...this.rootExtraTags];
    }
    copy.children = this.children.map((child) =>
      cloneNodeTree(child, copy.nodeMap)
    );
    return copy;
  }
}

export function createTree(initialFen: string = INITIAL_FEN): VariationTree {
  return new VariationTree(initialFen);
}
