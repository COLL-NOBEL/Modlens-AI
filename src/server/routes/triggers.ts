import { Hono } from 'hono';
import type { OnAppInstallRequest, TriggerResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    await c.req.json<OnAppInstallRequest>();

    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `ModLensAI installed successfully in r/${context.subredditName}. Moderators can now use it from the "..." menu on posts and comments.`,
      },
      200
    );
  } catch (error) {
    console.error(`Error during app install: ${error}`);
    return c.json<TriggerResponse>(
      {
        status: 'error',
        message: 'Failed to install ModLensAI',
      },
      400
    );
  }
});
