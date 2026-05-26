import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import type { ModerateRequest, ErrorResponse } from '../../shared/api';

export const api = new Hono();

import { summarizePost, summarizeComment } from '../core/summarize';

api.get('/summary', async (c) => {
  const sourceParam = c.req.query('source') as string | undefined;
  const postIdQuery = c.req.query('postId') as string | undefined;
  const commentIdQuery = c.req.query('commentId') as string | undefined;
  const source =
    sourceParam === 'comment' ||
    Boolean(commentIdQuery) ||
    Boolean(context.commentId)
      ? 'comment'
      : 'post';
  const postId = postIdQuery ?? context.postId;
  const commentId = commentIdQuery ?? context.commentId;

  try {
    if (source === 'post') {
      if (!postId) {
        return c.json<ErrorResponse>(
          { status: 'error', message: 'postId is required for post summary' },
          400
        );
      }
      const data = await summarizePost(
        postId,
        (c.req.query('language') as string) ?? 'English'
      );
      return c.json(data, 200);
    }

    if (source === 'comment') {
      if (!commentId) {
        return c.json<ErrorResponse>(
          {
            status: 'error',
            message: 'commentId is required for comment summary',
          },
          400
        );
      }
      const data = await summarizeComment(
        commentId,
        (c.req.query('language') as string) ?? 'English'
      );
      return c.json(data, 200);
    }

    return c.json<ErrorResponse>(
      { status: 'error', message: 'Unknown source' },
      400
    );
  } catch (err) {
    console.error('Error generating summary', err);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to generate summary' },
      500
    );
  }
});

api.post('/moderate', async (c) => {
  const { postId, commentId } = context;
  try {
    const body = (await c.req.json()) as ModerateRequest;

    console.log('Moderation request', { postId, commentId, ...body });

    return c.json({ status: 'ok', message: `Requested ${body.action}` }, 200);
  } catch (error) {
    console.error('Moderation API error', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Invalid request' },
      400
    );
  }
});
