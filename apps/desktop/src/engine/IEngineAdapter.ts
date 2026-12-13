import type {
  EngineAnalysisRequest,
  EngineCompleteCallback,
  EngineStatusCallback,
  EngineUnsubscribe,
  EngineUpdateCallback,
} from './types';

export interface IEngineAdapter {
  init(): Promise<void>;
  analyze(request: EngineAnalysisRequest): void;
  stop(): void;
  dispose(): void;
  onUpdate(cb: EngineUpdateCallback): EngineUnsubscribe;
  onComplete(cb: EngineCompleteCallback): EngineUnsubscribe;
  onStatus(cb: EngineStatusCallback): EngineUnsubscribe;
}
