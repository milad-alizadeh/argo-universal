import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { fn, type userEvent, type within } from 'storybook/test';
import type { ConversationDetailViewActions } from './conversation-detail-view-props';

type Canvas = ReturnType<typeof within>;

export async function openModalVoicePicker(
  page: Canvas,
  pointer: Pick<typeof userEvent, 'click'>,
): Promise<HTMLElement> {
  const trigger = await page.findByRole('link', { name: /^Voice/ });
  await settleOverlays(trigger);
  await pointer.click(trigger);

  return page.findByRole('dialog', { name: 'Voice' });
}

const follows = (
  earlier: HTMLElement | undefined,
  later: HTMLElement,
): boolean =>
  earlier !== undefined &&
  Boolean(
    earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING,
  );

// Whether each text is drawn once and after the one before it, so rows read in their groups' order.
export function inReadingOrder(canvas: Canvas, texts: string[]): boolean {
  const drawn = texts.map((text) => canvas.getByText(text));

  return drawn.slice(1).every((row, at) => follows(drawn[at], row));
}

// A spy for every action the Conversation page takes, for its test stories.
export const conversationDetailSpies = (): ConversationDetailViewActions => ({
  onEnabledChange: fn(),
  onProviderChange: fn(),
  onVoiceChange: fn(),
  onLanguageChange: fn(),
  onPreviewVoice: fn(),
  onInstructionsChange: fn(),
  onConversationOptionsChange: fn(),
  onDevicesChange: fn(),
  onRetry: fn(),
});
