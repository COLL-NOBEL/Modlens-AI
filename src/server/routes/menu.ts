import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, reddit } from '@devvit/web/server';
import { storeContext } from '../core/context';

const normalizeThingId = (thingId: string) =>
  thingId.startsWith('t3_') || thingId.startsWith('t1_')
    ? thingId.slice(3)
    : thingId;

const buildPostAppUrl = (
  subredditName: string,
  postId: string,
  sessionId: string
) => {
  const normalizedPostId = normalizeThingId(postId);

  return `https://www.reddit.com/r/${subredditName}/comments/${normalizedPostId}/app/modlens-ai?source=post&postId=${encodeURIComponent(
    normalizedPostId
  )}&sessionId=${sessionId}`;
};

const buildCommentAppUrl = (
  subredditName: string,
  postId: string,
  commentId: string,
  sessionId: string
) => {
  const normalizedPostId = normalizeThingId(postId);
  const normalizedCommentId = normalizeThingId(commentId);

  return `https://www.reddit.com/r/${subredditName}/comments/${normalizedPostId}/_/${normalizedCommentId}/app/modlens-ai?source=comment&postId=${encodeURIComponent(
    normalizedPostId
  )}&commentId=${encodeURIComponent(normalizedCommentId)}&sessionId=${sessionId}`;
};

export const menu = new Hono();

menu.post('/post-summary', async (c) => {
  try {
    let subredditName: string | undefined = context.subredditName;
    let postId: string | undefined = context.postId;
    const body = (await c.req.json().catch(() => null)) as any;

    if (!subredditName) {
      subredditName =
        body?.metadata?.subredditName ??
        body?.subredditName ??
        body?.payload?.subredditName ??
        body?.data?.subredditName ??
        body?.context?.subredditName;
    }

    if (!postId) {
      postId =
        body?.postId ??
        body?.thingId ??
        body?.metadata?.postId ??
        body?.metadata?.thingId ??
        body?.payload?.postId ??
        body?.payload?.thingId ??
        body?.data?.postId ??
        body?.data?.thingId ??
        body?.context?.postId ??
        body?.context?.thingId;
      if (typeof postId === 'string') {
        postId = normalizeThingId(postId);
      }
    }

    if (!subredditName || !postId) {
      console.error('Post summary context/body missing required fields', {
        context: {
          subredditName: context.subredditName,
          postId: context.postId,
        },
        body,
      });
      throw new Error('Missing subredditName or postId in context');
    }

    // Generate session ID and store context BEFORE navigation
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const fullPostId = postId.startsWith('t3_') ? postId : `t3_${postId}`;

    storeContext(sessionId, {
      postId: fullPostId,
      commentId: undefined,
      source: 'post',
      subredditName,
    });

    console.log('Menu stored context for session:', sessionId);

    const navigateTo = buildPostAppUrl(subredditName, postId, sessionId);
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
    let subredditName: string | undefined = context.subredditName;
    let postId: string | undefined = context.postId;
    let commentId: string | undefined = context.commentId;

    const body = (await c.req.json().catch(() => null)) as any;
    if (!subredditName) {
      subredditName =
        body?.metadata?.subredditName ??
        body?.subredditName ??
        body?.payload?.subredditName ??
        body?.data?.subredditName;
    }

    if (!commentId) {
      commentId =
        body?.commentId ??
        body?.comment_id ??
        body?.thingId ??
        body?.id ??
        body?.metadata?.commentId ??
        body?.metadata?.comment_id ??
        body?.metadata?.thingId ??
        body?.payload?.commentId ??
        body?.payload?.comment_id ??
        body?.payload?.thingId ??
        body?.data?.commentId ??
        body?.data?.thingId ??
        body?.context?.commentId ??
        body?.context?.comment_id ??
        body?.context?.thingId;
    }

    if (typeof commentId === 'string') {
      commentId = normalizeThingId(commentId);
    }

    if (!subredditName || !commentId) {
      console.error('Comment summary context/body missing required fields', {
        context: {
          subredditName: context.subredditName,
          postId: context.postId,
          commentId: context.commentId,
        },
        body,
      });
      throw new Error('Missing subredditName or commentId in context');
    }

    if (!postId) {
      const lookupId = commentId!.startsWith('t1_')
        ? commentId!
        : `t1_${commentId!}`;
      const comment = await reddit.getCommentById(lookupId as any);
      postId = (comment as any).linkId ?? (comment as any).postId;
      if (typeof postId === 'string' && postId.startsWith('t3_')) {
        postId = postId.slice(3);
      }
    }

    if (!postId) {
      throw new Error('Unable to determine parent postId for comment');
    }

    // Generate session ID and store context BEFORE navigation
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const fullCommentId = commentId.startsWith('t1_')
      ? commentId
      : `t1_${commentId}`;

    storeContext(sessionId, {
      postId: postId.startsWith('t3_') ? postId : `t3_${postId}`,
      commentId: fullCommentId,
      source: 'comment',
      subredditName,
    });

    console.log('Menu stored context for session:', sessionId);

    const navigateTo = buildCommentAppUrl(
      subredditName,
      postId,
      commentId,
      sessionId
    );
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
