import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import type { ModelBackend } from '../types';
import type { ModelInvokeOptions, TriageChatModel } from './chatModel';
import { classifyIssueText } from './stubClassifier';

function firstHumanText(messages: BaseMessage[]): string {
  for (const message of messages) {
    if (message._getType() === 'human') {
      return typeof message.content === 'string'
        ? message.content
        : JSON.stringify(message.content);
    }
  }
  return messages
    .map((message) => (typeof message.content === 'string' ? message.content : ''))
    .join('\n');
}

/** Deterministic offline chat model. Uses real text features, never labels. */
export class StubChatModel implements TriageChatModel {
  readonly backend: ModelBackend = 'stub';

  async invoke(messages: BaseMessage[], _options?: ModelInvokeOptions): Promise<BaseMessage> {
    const text = firstHumanText(messages);
    const result = classifyIssueText(text);
    return new AIMessage(
      JSON.stringify({
        label: result.label,
        confidence: result.confidence,
        rationale: result.rationale,
      }),
    );
  }
}
