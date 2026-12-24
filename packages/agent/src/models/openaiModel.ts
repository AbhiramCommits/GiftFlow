import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import { ChatOpenAI } from '@langchain/openai';
import type { ModelBackend } from '../types';
import type { ModelInvokeOptions, TriageChatModel } from './chatModel';

/**
 * Real LLM backend for OpenAI or any server with the same API (vLLM, Ollama):
 * set OPENAI_BASE_URL and OPENAI_MODEL. Retries live in `withRetry`, so the
 * client's own retries are off.
 */
export class OpenAIChatModel implements TriageChatModel {
  readonly backend: ModelBackend = 'openai';
  private readonly model: ChatOpenAI;

  constructor(modelName: string = process.env.OPENAI_MODEL ?? 'gpt-4o-mini') {
    this.model = new ChatOpenAI({
      model: modelName,
      temperature: 0,
      maxRetries: 0,
      configuration: { baseURL: process.env.OPENAI_BASE_URL || undefined },
    });
  }

  async invoke(messages: BaseMessage[], options?: ModelInvokeOptions): Promise<BaseMessage> {
    const response = await this.model.invoke(messages, { signal: options?.signal });
    const content =
      typeof response.content === 'string' ? response.content : JSON.stringify(response.content);
    return new AIMessage(content);
  }
}
