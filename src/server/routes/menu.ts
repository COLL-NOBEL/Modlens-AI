import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';

export const menu = new Hono();

menu.post('/post-summary', async (c) => {
  try {
    const subredditName = context.subredditName;

    return c.json<UiResponse>(
      {
        navigateTo: `https://www.reddit.com/r/${subredditName}/app/modlens-ai?source=post`,
        showToast: `ModLensAI: Analyzing post...`,
      },
      200
    );
  } catch (error) {
    console.error(`Error in post-summary handler: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to open ModLensAI. Please try again.',
      },
      400
    );
  }
});

menu.post('/comment-summary', async (c) => {
  try {
    const subredditName = context.subredditName;

    return c.json<UiResponse>(
      {
        navigateTo: `https://www.reddit.com/r/${subredditName}/app/modlens-ai?source=comment`,
        showToast: `ModLensAI: Analyzing comment thread...`,
      },
      200
    );
  } catch (error) {
    console.error(`Error in comment-summary handler: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to open ModLensAI. Please try again.',
      },
      400
    );
  }
});
