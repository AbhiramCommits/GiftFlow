import type { BaseMessage } from '@langchain/core/messages';
import type { ModelBackend } from '../types';

export interface ModelInvokeOptions {
  signal?: AbortSignal;
}

/**
 * Narrow chat-model contract the triage graph depends on. Implemented by the
 * deterministic offline stub and by the real OpenAI-backed model, so the graph
 * is identical regardless of backend.
 */
export interface TriageChatModel {
  readonly backend: ModelBackend;
  invoke(messages: BaseMessage[], options?: ModelInvokeOptions): Promise<BaseMessage>;
}
