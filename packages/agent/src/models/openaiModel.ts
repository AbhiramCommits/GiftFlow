import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import { ChatOpenAI } from '@langchain/openai';
import type { ModelBackend } from '../types';
import type { ModelInvokeOptions, TriageChatModel } from './chatModel';

/** Real LLM backend. Only constructed when GIFTFLOW_MODEL=openai and a key exists. */
export class OpenAIChatModel implements TriageChatModel {
  readonly backend: ModelBackend = 'openai';
  private readonly model: ChatOpenAI;

  constructor(modelName: string = process.env.OPENAI_MODEL ?? 'gpt-4o-mini') {
    this.model = new ChatOpenAI({ model: modelName, temperature: 0 });
  }

  async invoke(messages: BaseMessage[], options?: ModelInvokeOptions): Promise<BaseMessage> {
    const response = await this.model.invoke(messages, { signal: options?.signal });
    const content =
      typeof response.content === 'string' ? response.content : JSON.stringify(response.content);
    return new AIMessage(content);
  }
}
