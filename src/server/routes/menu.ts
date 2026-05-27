import { Hono } from 'hono';
import type { MenuItemRequest, UiResponse } from '@devvit/web/shared';
import { context, reddit } from '@devvit/web/server';
import { storeContext } from '../core/context';

const APP_HOST = 'https://www.reddit.com';
const APP_ENTRY_PATH = 'app/modlens-ai';

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord | undefined =>
  value !== null && typeof value === 'object'
    ? (value as UnknownRecord)
    : undefined;

const firstString = (...values: Array<unknown>): string | undefined => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
};

const normalizeThingId = (thingId: string): string =>
  thingId.startsWith('t3_') ||
  thingId.startsWith('t1_') ||
  thingId.startsWith('t5_')
    ? thingId.slice(3)
    : thingId;

const ensurePostId = (postId: string): `t3_${string}` =>
  (postId.startsWith('t3_') ? postId : `t3_${postId}`) as `t3_${string}`;

const ensureCommentId = (commentId: string): `t1_${string}` =>
  (commentId.startsWith('t1_') ? commentId : `t1_${commentId}`) as `t1_${string}`;

const extractTargetId = (body: UnknownRecord | null): string | undefined => {
  if (!body) {
    return undefined;
  }

  const metadata = asRecord(body.metadata);
  const payload = asRecord(body.payload);
  const data = asRecord(body.data);
  const bodyContext = asRecord(body.context);

  return firstString(
    body.targetId,
    body.target_id,
    metadata?.targetId,
    metadata?.target_id,
    payload?.targetId,
    payload?.target_id,
    data?.targetId,
    data?.target_id,
    bodyContext?.targetId,
    bodyContext?.target_id
  );
};

const buildAppUrl = async ({
  postId,
  subredditName,
  source,
  sessionId,
  commentId,
}: {
  postId: string;
  subredditName?: string;
  source: 'post' | 'comment';
  sessionId: string;
  commentId?: string;
}): Promise<string> => {
  const normalizedPostId = normalizeThingId(postId);
  const normalizedCommentId = commentId ? normalizeThingId(commentId) : undefined;

  let baseUrl: URL | undefined;
  try {
    const post = await reddit.getPostById(ensurePostId(normalizedPostId));
    const permalink = firstString((post as any).permalink);
    if (permalink) {
      baseUrl = new URL(permalink, APP_HOST);
      subredditName = subredditName ?? firstString((post as any).subredditName);
    }
  } catch (error) {
    console.warn('Unable to resolve post permalink for app launch URL', {
      postId: normalizedPostId,
      error,
    });
  }

  if (!baseUrl) {
    if (!subredditName) {
      throw new Error(
        'Missing subredditName and unable to resolve post permalink'
      );
    }
    baseUrl = new URL(
      `/r/${subredditName}/comments/${normalizedPostId}/`,
      APP_HOST
    );
  }

  const normalizedPath = baseUrl.pathname.endsWith('/')
    ? baseUrl.pathname
    : `${baseUrl.pathname}/`;
  baseUrl.pathname = `${normalizedPath}${APP_ENTRY_PATH}`;
  baseUrl.searchParams.set('source', source);
  baseUrl.searchParams.set('postId', normalizedPostId);
  if (normalizedCommentId) {
    baseUrl.searchParams.set('commentId', normalizedCommentId);
  }
  baseUrl.searchParams.set('sessionId', sessionId);

  return baseUrl.toString();
};

export const menu = new Hono();

menu.post('/post-summary', async (c) => {
  try {
    const body = (await c.req.json().catch(() => null)) as UnknownRecord | null;
    const metadata = asRecord(body?.metadata);
    const payload = asRecord(body?.payload);
    const data = asRecord(body?.data);
    const bodyContext = asRecord(body?.context);
    const requestTargetId =
      extractTargetId(body) ?? firstString((body as MenuItemRequest | null)?.targetId);

    const subredditName: string | undefined =
      context.subredditName ??
      firstString(
        metadata?.subredditName,
        body?.subredditName,
        payload?.subredditName,
        data?.subredditName,
        bodyContext?.subredditName
      );

    const targetPostId =
      requestTargetId &&
      !requestTargetId.startsWith('t1_') &&
      !requestTargetId.startsWith('t5_')
        ? requestTargetId
        : undefined;

    let postId = firstString(
      targetPostId,
      context.postId,
      body?.postId,
      body?.thingId,
      metadata?.postId,
      metadata?.thingId,
      payload?.postId,
      payload?.thingId,
      data?.postId,
      data?.thingId,
      bodyContext?.postId,
      bodyContext?.thingId
    );

    if (postId) {
      postId = normalizeThingId(postId);
    }

    if (!postId) {
      console.error('Post summary context/body missing required fields', {
        context: {
          subredditName: context.subredditName,
          postId: context.postId,
        },
        body,
      });
      throw new Error('Missing postId in context');
    }

    // Generate session ID and store context BEFORE navigation
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    storeContext(sessionId, {
      postId: ensurePostId(postId),
      commentId: undefined,
      source: 'post',
      subredditName,
    });

    console.log('Menu stored context for session:', sessionId);

    const navigateTo = await buildAppUrl({
      postId,
      subredditName,
      source: 'post',
      sessionId,
    });
    console.log('post-summary navigateTo', navigateTo);

    return c.json<UiResponse>(
      {
        navigateTo,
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
    const body = (await c.req.json().catch(() => null)) as UnknownRecord | null;
    const metadata = asRecord(body?.metadata);
    const payload = asRecord(body?.payload);
    const data = asRecord(body?.data);
    const bodyContext = asRecord(body?.context);
    const requestTargetId =
      extractTargetId(body) ?? firstString((body as MenuItemRequest | null)?.targetId);

    let subredditName: string | undefined =
      context.subredditName ??
      firstString(
        metadata?.subredditName,
        body?.subredditName,
        payload?.subredditName,
        data?.subredditName,
        bodyContext?.subredditName
      );

    const targetCommentId =
      requestTargetId &&
      !requestTargetId.startsWith('t3_') &&
      !requestTargetId.startsWith('t5_')
        ? requestTargetId
        : undefined;

    let commentId = firstString(
      targetCommentId,
      context.commentId,
      body?.commentId,
      body?.comment_id,
      body?.thingId,
      body?.id,
      metadata?.commentId,
      metadata?.comment_id,
      metadata?.thingId,
      payload?.commentId,
      payload?.comment_id,
      payload?.thingId,
      data?.commentId,
      data?.thingId,
      bodyContext?.commentId,
      bodyContext?.comment_id,
      bodyContext?.thingId
    );

    if (commentId) {
      commentId = normalizeThingId(commentId);
    }

    let postId = firstString(
      context.postId,
      body?.postId,
      body?.linkId,
      metadata?.postId,
      metadata?.linkId,
      payload?.postId,
      payload?.linkId,
      data?.postId,
      data?.linkId,
      bodyContext?.postId,
      bodyContext?.linkId
    );

    if (postId) {
      postId = normalizeThingId(postId);
    }

    if (!commentId) {
      console.error('Comment summary context/body missing required fields', {
        context: {
          subredditName: context.subredditName,
          postId: context.postId,
          commentId: context.commentId,
        },
        body,
      });
      throw new Error('Missing commentId in context');
    }

    if (!postId || !subredditName) {
      const comment = await reddit.getCommentById(ensureCommentId(commentId));
      postId = postId ?? firstString((comment as any).linkId, (comment as any).postId);
      if (postId) {
        postId = normalizeThingId(postId);
      }
      subredditName = subredditName ?? firstString((comment as any).subredditName);
    }

    if (!postId) {
      throw new Error('Unable to determine parent postId for comment');
    }

    // Generate session ID and store context BEFORE navigation
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    storeContext(sessionId, {
      postId: ensurePostId(postId),
      commentId: ensureCommentId(commentId),
      source: 'comment',
      subredditName,
    });

    console.log('Menu stored context for session:', sessionId);

    const navigateTo = await buildAppUrl({
      postId,
      commentId,
      subredditName,
      source: 'comment',
      sessionId,
    });
    console.log('comment-summary navigateTo', navigateTo);

    return c.json<UiResponse>(
      {
        navigateTo,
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
