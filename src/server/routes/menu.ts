import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';

export const menu = new Hono();

menu.post('/post-summary', async (c) => {
  try {
    const postId = context.postId;

    return c.json<UiResponse>(
      {
        showApp: true,
        appName: 'default',
      },
      200
    );
  } catch (error) {
    console.error(`Error in post-summary handler: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to open ModLens-AI. Please try again.',
      },
      400
    );
  }
});

menu.post('/comment-summary', async (c) => {
  try {
    const commentId = context.commentId;
    
    return c.json<UiResponse>(
      {
        showApp: true,
        appName: 'default',
      },
      200
    );
  } catch (error) {
    console.error(`Error in comment-summary handler: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to open ModLens-AI. Please try again.',
      },
      400
    );
  }
});
