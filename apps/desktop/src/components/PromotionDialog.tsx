import { useEffect } from 'react';
import type { Color, PromotionPiece } from '@chess-trainer/chess-core';
import { X } from 'lucide-react';

interface PromotionDialogProps {
  color: Color;
  onSelect: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

const PROMOTION_OPTIONS: ReadonlyArray<{
  piece: PromotionPiece;
  label: string;
  whiteGlyph: string;
  blackGlyph: string;
}> = [
  { piece: 'q', label: 'Queen', whiteGlyph: '♕', blackGlyph: '♛' },
  { piece: 'r', label: 'Rook', whiteGlyph: '♖', blackGlyph: '♜' },
  { piece: 'b', label: 'Bishop', whiteGlyph: '♗', blackGlyph: '♝' },
  { piece: 'n', label: 'Knight', whiteGlyph: '♘', blackGlyph: '♞' },
];

export function PromotionDialog({
  color,
  onSelect,
  onCancel,
}: PromotionDialogProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onCancel]);

  return (
    <div
      data-testid="promotion-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Choose promotion piece"
      className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs"
    >
      <div className="w-72 rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">
            Promote Pawn ({color === 'w' ? 'White' : 'Black'})
          </h2>
          <button
            type="button"
            data-testid="promotion-cancel"
            onClick={onCancel}
            aria-label="Cancel promotion"
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-700 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {PROMOTION_OPTIONS.map((option) => (
            <button
              key={option.piece}
              type="button"
              data-testid={`promotion-piece-${option.piece}`}
              onClick={() => onSelect(option.piece)}
              aria-label={`Promote to ${option.label}`}
              className="flex flex-col items-center justify-center rounded-lg border border-slate-700 bg-slate-800/90 py-2.5 text-slate-100 transition hover:border-amber-400 hover:bg-slate-700"
            >
              <span className="text-3xl leading-none">
                {color === 'w' ? option.whiteGlyph : option.blackGlyph}
              </span>
              <span className="mt-1 text-[11px] font-medium text-slate-300">
                {option.label}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
