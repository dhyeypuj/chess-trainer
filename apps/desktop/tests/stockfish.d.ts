declare module 'stockfish' {
  export interface StockfishEngineInstance {
    listener?: (line: string) => void;
    processCommand(command: string): void;
    terminate?: () => void;
  }

  export default function initStockfish(
    engineType?: string,
    onMessage?: (line: string) => void
  ): StockfishEngineInstance;
}
