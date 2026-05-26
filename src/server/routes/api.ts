import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import type {
  SummaryResponse,
  ModerateRequest,
  ErrorResponse,
} from '../../shared/api';

export const api = new Hono();

api.get('/summary', async (c) => {
  const sourceParam = c.req.query('source') as string | undefined;
  const source =
    sourceParam === 'comment' || context.commentId ? 'comment' : 'post';

  if (source === 'post' && !context.postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required for post summary',
      },
      400
    );
  }

  if (source === 'comment' && !context.commentId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'commentId is required for comment summary',
      },
      400
    );
  }

  const summary: SummaryResponse = {
    type: 'summary',
    source,
    summary:
      source === 'post'
        ? 'This is a placeholder summary for a post. It will be replaced with AI-generated analysis once the summary engine is implemented.'
        : 'This is a placeholder summary for a comment and its replies. It will be replaced with AI-generated analysis once the summary engine is implemented.',
    language: 'English',
    hostilityScore: source === 'post' ? 34 : 18,
    slangScore: source === 'post' ? 18 : 10,
    slangs: [
      {
        term: 'troll',
        context: 'Used in a comment to describe someone who provokes others.',
        definition:
          'A user who posts inflammatory or off-topic messages to provoke responses.',
      },
    ],
    aggressiveComments:
      source === 'post'
        ? [
            {
              author: 'user123',
              text: 'This comment is an example of aggressive language directed at another user.',
              brief: 'Aggressive tone and insult toward the poster.',
            },
          ]
        : [],
    repliesSummary:
      source === 'comment'
        ? 'Replies contain defensive language and one reply that appears aggressive or off-topic.'
        : undefined,
    replyCount: source === 'comment' ? 3 : undefined,
  };

  return c.json<SummaryResponse>(summary, 200);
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
