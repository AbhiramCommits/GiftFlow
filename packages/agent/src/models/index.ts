import type { ModelBackend } from '../types';
import type { TriageChatModel } from './chatModel';
import { StubChatModel } from './stubModel';

export type { ModelInvokeOptions, TriageChatModel } from './chatModel';
export { StubChatModel } from './stubModel';
export { classifyIssueText, type StubClassification } from './stubClassifier';

/**
 * Selects the model backend from the environment. Defaults to the deterministic
 * stub. Asking for openai without a key is an error: falling back to the stub
 * would hide that no real model ran. The OpenAI module is required lazily so
 * the dependency is never loaded in offline tests or CI.
 */
export function createModelFromEnv(env: NodeJS.ProcessEnv = process.env): TriageChatModel {
  const backend: ModelBackend = env.GIFTFLOW_MODEL === 'openai' ? 'openai' : 'stub';
  if (backend === 'openai') {
    if (!env.OPENAI_API_KEY) throw new Error('GIFTFLOW_MODEL=openai needs OPENAI_API_KEY');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { OpenAIChatModel } = require('./openaiModel') as typeof import('./openaiModel');
    return new OpenAIChatModel();
  }
  return new StubChatModel();
}
