import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import type {
  ModerateRequest,
  ErrorResponse,
  ModerationContext,
} from '../../shared/api';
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

type ModerateRequestBody = ModerateRequest & {
  sessionId?: string;
  postId?: string;
  commentId?: string;
  source?: 'post' | 'comment';
};

function normalizeThingId(id?: string | null): string | undefined {
  if (!id) {
    return undefined;
  }
  const normalized = id.trim();
  if (!normalized) {
    return undefined;
  }
  if (normalized.startsWith('t3_') || normalized.startsWith('t1_')) {
    return normalized.slice(3);
  }
  return normalized;
}

function ensurePostId(id: string): `t3_${string}` {
  return (id.startsWith('t3_') ? id : `t3_${id}`) as `t3_${string}`;
}

function ensureCommentId(id: string): `t1_${string}` {
  return (id.startsWith('t1_') ? id : `t1_${id}`) as `t1_${string}`;
}

function resolveSource(
  source: string | undefined,
  commentId: string | undefined
): 'post' | 'comment' {
  if (source === 'comment' || source === 'post') {
    return source;
  }
  return commentId ? 'comment' : 'post';
}

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const maybeError = error as {
    status?: number;
    statusCode?: number;
    code?: string;
    message?: string;
  };

  if (maybeError.status === 404 || maybeError.statusCode === 404) {
    return true;
  }

  if (maybeError.code === 'NOT_FOUND') {
    return true;
  }

  return /\b404\b|not found|does not exist/i.test(maybeError.message ?? '');
}

function buildContextFromRequest(
  body: Partial<ModerateRequestBody>
): { context?: ModerationContext; error?: string } {
  const normalizedPostId = normalizeThingId(body.postId);
  const normalizedCommentId = normalizeThingId(body.commentId);
  const source = resolveSource(body.source, normalizedCommentId);

  if (!normalizedPostId && !normalizedCommentId) {
    return {
      error:
        'No postId or commentId provided in request fallback context payload',
    };
  }

  if (source === 'post' && !normalizedPostId) {
    return {
      error: 'postId is required for post moderation actions',
    };
  }

  if (source === 'comment' && !normalizedCommentId) {
    return {
      error: 'commentId is required for comment moderation actions',
    };
  }

  return {
    context: {
      postId: normalizedPostId ? ensurePostId(normalizedPostId) : undefined,
      commentId: normalizedCommentId
        ? ensureCommentId(normalizedCommentId)
        : undefined,
      source,
      subredditName: context.subredditName,
    },
  };
}

api.get('/summary', async (c) => {
  const sourceParam = c.req.query('source') as string | undefined;
  const postIdQuery = normalizeThingId(c.req.query('postId') as string | undefined);
  const commentIdQuery = normalizeThingId(
    c.req.query('commentId') as string | undefined
  );
  const sessionId = getSessionId(c);
  const postId = postIdQuery ?? normalizeThingId(context.postId);
  const commentId = commentIdQuery ?? normalizeThingId(context.commentId);
  const source = resolveSource(sourceParam, commentId);

  if (source === 'post' && !postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required for post summary' },
      400
    );
  }

  if (source === 'comment' && !commentId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'commentId is required for comment summary',
      },
      400
    );
  }

  if (sessionId) {
    storeContext(sessionId, {
      postId: postId ? ensurePostId(postId) : undefined,
      commentId: commentId ? ensureCommentId(commentId) : undefined,
      source,
      subredditName: context.subredditName,
    });
  }

  try {
    const language = (c.req.query('language') as string) ?? 'English';

    if (source === 'post') {
      const data = await summarizePost(
        postId!,
        language,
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
          postId: postId,
          source: 'post',
        },
        200
      );
    }

    if (source === 'comment') {
      const data = await summarizeComment(
        commentId!,
        language,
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
          postId: postId,
          commentId: commentId,
          source: 'comment',
        },
        200
      );
    }

  } catch (err) {
    console.error('Error generating summary', err);
    if (isNotFoundError(err)) {
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: source === 'comment' ? 'Comment not found' : 'Post not found',
        },
        404
      );
    }
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to generate summary' },
      500
    );
  }
});

api.post('/moderate', async (c) => {
  try {
    const body = (await c.req.json()) as ModerateRequestBody;

    const sessionId = body.sessionId || getSessionId(c);

    // Try to get context from memory first
    let modContext = getContext(sessionId);
    const requestContextFallback = buildContextFromRequest(body);

    // If not found in memory, build from request body fallback
    if (!modContext && requestContextFallback.context) {
      modContext = requestContextFallback.context;
      storeContext(sessionId, modContext);
      console.log('Built moderation context from request body fallback');
    }

    // Merge missing fields from request fallback when available
    if (modContext && requestContextFallback.context) {
      modContext = {
        ...modContext,
        postId: modContext.postId ?? requestContextFallback.context.postId,
        commentId: modContext.commentId ?? requestContextFallback.context.commentId,
        subredditName:
          modContext.subredditName ?? requestContextFallback.context.subredditName,
      };
    }

    if (!modContext) {
      console.error(
        'No moderation context found. Session:',
        sessionId,
        'Body:',
        body,
        'Fallback error:',
        requestContextFallback.error
      );
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: requestContextFallback.error
            ? `No moderation context found. ${requestContextFallback.error}. Please reload the summary.`
            : 'No moderation context found. Please reload the summary.',
        },
        400
      );
    }

    if (modContext.source === 'comment' && !modContext.commentId) {
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message:
            'Comment moderation context is incomplete (missing commentId). Please reload the summary.',
        },
        400
      );
    }

    if (modContext.source === 'post' && !modContext.postId) {
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message:
            'Post moderation context is incomplete (missing postId). Please reload the summary.',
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
    const body = (await c.req.json()) as Partial<ModerateRequestBody>;

    const sessionId = body.sessionId || getSessionId(c);
    let modContext = getContext(sessionId);
    const requestContextFallback = buildContextFromRequest(body);

    if (!modContext && requestContextFallback.context) {
      modContext = requestContextFallback.context;
      storeContext(sessionId, modContext);
    }

    if (modContext && requestContextFallback.context) {
      modContext = {
        ...modContext,
        postId: modContext.postId ?? requestContextFallback.context.postId,
        commentId: modContext.commentId ?? requestContextFallback.context.commentId,
        subredditName:
          modContext.subredditName ?? requestContextFallback.context.subredditName,
      };
    }

    if (!modContext) {
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: requestContextFallback.error
            ? `No moderation context found. ${requestContextFallback.error}.`
            : 'No moderation context found',
        },
        400
      );
    }

    if (modContext.source === 'comment' && !modContext.commentId) {
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: 'Comment context is incomplete (missing commentId)',
        },
        400
      );
    }

    if (modContext.source === 'post' && !modContext.postId) {
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: 'Post context is incomplete (missing postId)',
        },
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
