import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import type { ModerateRequest, ErrorResponse } from '../../shared/api';
import { summarizePost, summarizeComment } from '../core/summarize';
import {
  approveContent,
  removeContent,
  getContentAuthor,
} from '../core/moderate';
import { createWarningMessage, sendWarningToUser } from '../core/warnings';
import { storeContext, getContext, clearContext } from '../core/context';
import { analyticsService } from '../core/analytics';
import { cacheService } from '../core/cache';
import { batchModerationService } from '../core/batchModerate';

export const api = new Hono();

const REDDIT_ID_PATTERN = /^[a-z0-9]+$/i;
const REDDIT_FULLNAME_PATTERN = /^(t1|t3)_([a-z0-9]+)$/i;

function getSessionId(c: any): string {
  const querySessionId = c.req.query('sessionId');
  if (querySessionId) {
    return querySessionId;
  }
  const headerSessionId = c.req.header('x-session-id');
  if (headerSessionId) {
    return headerSessionId;
  }
  return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

const normalizeThingId = (
  value: string | undefined,
  expectedPrefix: 't1' | 't3'
) => {
  if (!value) {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  const fullnameMatch = trimmed.match(REDDIT_FULLNAME_PATTERN);
  if (fullnameMatch) {
    const prefix = fullnameMatch[1]?.toLowerCase();
    const bareId = fullnameMatch[2]?.toLowerCase();

    if (!bareId || prefix !== expectedPrefix) {
      return undefined;
    }

    return bareId;
  }

  if (!REDDIT_ID_PATTERN.test(trimmed)) {
    return undefined;
  }

  return trimmed.toLowerCase();
};

const toThingFullname = (bareId: string, prefix: 't1' | 't3') =>
  `${prefix}_${bareId}` as `t1_${string}` | `t3_${string}`;

api.get('/summary', async (c) => {
  const sourceParam = c.req.query('source') as string | undefined;
  const postIdQuery = c.req.query('postId') as string | undefined;
  const commentIdQuery = c.req.query('commentId') as string | undefined;
  const sessionId = getSessionId(c);

  const requestedSource =
    sourceParam === 'comment' || sourceParam === 'post' ? sourceParam : undefined;

  const source =
    requestedSource ??
    (commentIdQuery || (context.commentId && !postIdQuery) ? 'comment' : 'post');

  const normalizedPostId = normalizeThingId(postIdQuery ?? context.postId, 't3');
  const normalizedCommentId = normalizeThingId(
    commentIdQuery ?? context.commentId,
    't1'
  );

  const postId = normalizedPostId
    ? (toThingFullname(normalizedPostId, 't3') as `t3_${string}`)
    : undefined;
  const commentId = normalizedCommentId
    ? (toThingFullname(normalizedCommentId, 't1') as `t1_${string}`)
    : undefined;

  try {
    if (source === 'post') {
      if (!postId) {
        return c.json<ErrorResponse>(
          {
            status: 'error',
            message: 'A valid postId is required for post summary.',
          },
          400
        );
      }

      storeContext(sessionId, {
        postId,
        commentId: undefined,
        source: 'post',
        subredditName: context.subredditName,
      });

      const data = await summarizePost(
        postId,
        (c.req.query('language') as string) ?? 'English',
        context.subredditName
      );

      analyticsService.trackSummary({
        source: 'post',
        hostilityScore: data.hostilityScore,
        slangScore: data.slangScore,
        usedAI: !data.summary.includes('…'),
        fromCache: false,
        slangs: data.slangs,
      });

      // Return sessionId and context info in response
      return c.json(
        {
          ...data,
          sessionId,
          postId,
          commentId: undefined,
          source: 'post',
        },
        200
      );
    }

    if (source === 'comment') {
      if (!commentId) {
        return c.json<ErrorResponse>(
          {
            status: 'error',
            message: 'A valid commentId is required for comment summary.',
          },
          400
        );
      }

      storeContext(sessionId, {
        postId,
        commentId,
        source: 'comment',
        subredditName: context.subredditName,
      });

      const data = await summarizeComment(
        commentId,
        (c.req.query('language') as string) ?? 'English',
        context.subredditName
      );

      analyticsService.trackSummary({
        source: 'comment',
        hostilityScore: data.hostilityScore,
        slangScore: data.slangScore,
        usedAI: !data.summary.includes('…'),
        fromCache: false,
        slangs: data.slangs,
      });

      // Return sessionId and context info in response
      return c.json(
        {
          ...data,
          sessionId,
          postId,
          commentId,
          source: 'comment',
        },
        200
      );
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
  try {
    const body = (await c.req.json()) as ModerateRequest & {
      sessionId?: string;
      postId?: string;
      commentId?: string;
      source?: 'post' | 'comment';
    };

    const sessionId = body.sessionId || getSessionId(c);

    // Try to get context from memory first
    let modContext = getContext(sessionId);

    // If not found in memory, build from request body
    if (!modContext && (body.postId || body.commentId)) {
      modContext = {
        postId: body.postId,
        commentId: body.commentId,
        source: body.source || 'post',
        subredditName: context.subredditName,
      };
      console.log('Built moderation context from request body');
    }

    if (!modContext) {
      console.error(
        'No moderation context found. Session:',
        sessionId,
        'Body:',
        body
      );
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: 'No moderation context found. Please reload the summary.',
        },
        400
      );
    }

    console.log('Moderation request:', {
      sessionId,
      action: body.action,
      context: modContext,
    });

    switch (body.action) {
      case 'approve': {
        const result = await approveContent(modContext);
        if (result.status === 'ok') {
          analyticsService.trackModeration('approve');
        }
        clearContext(sessionId);
        return c.json(result, result.status === 'ok' ? 200 : 400);
      }

      case 'remove_warn': {
        const removeResult = await removeContent(modContext);

        if (removeResult.status === 'error') {
          return c.json(removeResult, 400);
        }

        analyticsService.trackModeration('remove_warn');

        const authorName = await getContentAuthor(modContext);

        if (authorName && body.message) {
          const sent = await sendWarningToUser(
            authorName,
            body.message,
            modContext.subredditName || 'this subreddit'
          );

          clearContext(sessionId);
          return c.json(
            {
              status: 'ok',
              message: sent
                ? `${modContext.source === 'post' ? 'Post' : 'Comment'} removed and warning sent to u/${authorName}`
                : `${modContext.source === 'post' ? 'Post' : 'Comment'} removed. Warning logged (messaging coming soon).`,
            },
            200
          );
        }

        clearContext(sessionId);
        return c.json(
          {
            status: 'ok',
            message: `${modContext.source === 'post' ? 'Post' : 'Comment'} removed successfully.`,
          },
          200
        );
      }

      case 'remove_silent': {
        const result = await removeContent(modContext);
        if (result.status === 'ok') {
          analyticsService.trackModeration('remove_silent');
        }
        clearContext(sessionId);
        return c.json(result, result.status === 'ok' ? 200 : 400);
      }

      default:
        return c.json<ErrorResponse>(
          {
            status: 'error',
            message: `Unknown action: ${(body as any).action}`,
          },
          400
        );
    }
  } catch (_error) {
    console.error('Moderation API error:', _error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to perform moderation action' },
      500
    );
  }
});

// Endpoint for AI-generated warnings
api.post('/generate-warning', async (c) => {
  try {
    const body = (await c.req.json()) as {
      sessionId?: string;
      postId?: string;
      commentId?: string;
      source?: 'post' | 'comment';
    };

    const sessionId = body.sessionId || getSessionId(c);
    let modContext = getContext(sessionId);

    // If not found in memory, build from request body
    if (!modContext && (body.postId || body.commentId)) {
      modContext = {
        postId: body.postId,
        commentId: body.commentId,
        source: body.source || 'post',
        subredditName: context.subredditName,
      };
    }

    if (!modContext) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'No moderation context found' },
        400
      );
    }

    const authorName = await getContentAuthor(modContext);
    if (!authorName) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Could not determine content author' },
        400
      );
    }

    const warningMessage = await createWarningMessage(
      authorName,
      modContext.source,
      'Community guidelines violation'
    );

    return c.json({ status: 'ok', message: warningMessage }, 200);
  } catch (_error) {
    console.error('Failed to generate warning:', _error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to generate warning message' },
      500
    );
  }
});

// Analytics dashboard endpoint
api.get('/analytics', async (c) => {
  try {
    const stats = analyticsService.getStats();
    const cacheStats = cacheService.getStats();
    const recentEvents = analyticsService.getRecentEvents(10);

    return c.json(
      {
        status: 'ok',
        data: {
          usage: stats,
          cache: cacheStats,
          recentEvents,
        },
      },
      200
    );
  } catch (_error) {
    console.error('Failed to get analytics:', _error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to retrieve analytics' },
      500
    );
  }
});

// Cache management endpoints
api.post('/cache/clear', async (c) => {
  try {
    cacheService.clear();
    return c.json({ status: 'ok', message: 'Cache cleared successfully' }, 200);
  } catch (_error) {
    console.error('Failed to clear cache:', _error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to clear cache' },
      500
    );
  }
});

api.get('/cache/stats', async (c) => {
  try {
    const stats = cacheService.getStats();
    return c.json({ status: 'ok', data: stats }, 200);
  } catch (_error) {
    console.error('Failed to get cache stats:', _error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to get cache statistics' },
      500
    );
  }
});

// Batch moderation endpoints
api.post('/batch/add', async (c) => {
  try {
    const body = (await c.req.json()) as {
      id: string;
      type: 'post' | 'comment';
      summary: any;
    };

    batchModerationService.addItem({
      id: body.id,
      type: body.type,
      summary: body.summary,
      selected: true,
    });

    return c.json(
      {
        status: 'ok',
        message: 'Item added to batch',
        batchSize: batchModerationService.getBatch().length,
      },
      200
    );
  } catch (_error) {
    console.error('Failed to add item to batch:', _error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to add item to batch' },
      400
    );
  }
});

api.get('/batch/items', async (c) => {
  try {
    const items = batchModerationService.getBatch();
    const highRisk = batchModerationService.getHighRiskItems();
    const withSlang = batchModerationService.getItemsWithSlang();

    return c.json(
      {
        status: 'ok',
        data: {
          items,
          stats: {
            total: items.length,
            selected: items.filter((i) => i.selected).length,
            highRisk: highRisk.length,
            withSlang: withSlang.length,
            averageHostility:
              items.length > 0
                ? items.reduce((sum, i) => sum + i.summary.hostilityScore, 0) /
                  items.length
                : 0,
          },
        },
      },
      200
    );
  } catch (_error) {
    console.error('Failed to get batch items:', _error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to get batch items' },
      400
    );
  }
});

api.post('/batch/execute', async (c) => {
  try {
    const body = (await c.req.json()) as {
      action: 'approve_all' | 'remove_all' | 'remove_warn_all';
      message?: string;
    };

    const result = await batchModerationService.executeAction(body.action);

    return c.json(
      {
        status: 'ok',
        data: result,
      },
      200
    );
  } catch (_error) {
    console.error('Failed to execute batch action:', _error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to execute batch action' },
      400
    );
  }
});

api.post('/batch/toggle/:id', async (c) => {
  try {
    const id = c.req.param('id');
    batchModerationService.toggleItem(id);

    return c.json(
      {
        status: 'ok',
        message: 'Item toggled',
      },
      200
    );
  } catch (_error) {
    console.error('Failed to toggle item:', _error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to toggle item' },
      400
    );
  }
});

api.post('/batch/clear', async (c) => {
  try {
    batchModerationService.clearBatch();

    return c.json(
      {
        status: 'ok',
        message: 'Batch cleared',
      },
      200
    );
  } catch (_error) {
    console.error('Failed to clear batch:', _error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to clear batch' },
      400
    );
  }
});
