import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, reddit } from '@devvit/web/server';
import { storeContext } from '../core/context';

type Source = 'post' | 'comment';
type ThingKind = 'post' | 'comment';

type NormalizedPostId = {
  bareId: string;
  fullname: `t3_${string}`;
};

type NormalizedCommentId = {
  bareId: string;
  fullname: `t1_${string}`;
};

type BodyScope = Record<string, unknown>;

const REDDIT_ID_PATTERN = /^[a-z0-9]+$/i;
const REDDIT_FULLNAME_PATTERN = /^(t1|t3)_([a-z0-9]+)$/i;
const rawContext = context as unknown as Record<string, unknown>;

const createSessionId = () =>
  `session_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

const toAbsoluteRedditUrl = (urlLike: string) => {
  if (urlLike.startsWith('http://') || urlLike.startsWith('https://')) {
    return urlLike;
  }

  if (urlLike.startsWith('/')) {
    return `https://www.reddit.com${urlLike}`;
  }

  return `https://www.reddit.com/${urlLike}`;
};

function normalizeThingIdForKind(
  value: unknown,
  kind: 'post'
): NormalizedPostId | undefined;
function normalizeThingIdForKind(
  value: unknown,
  kind: 'comment'
): NormalizedCommentId | undefined;
function normalizeThingIdForKind(
  value: unknown,
  kind: ThingKind
): NormalizedPostId | NormalizedCommentId | undefined {
  if (typeof value !== 'string') {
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

    if (!bareId) {
      return undefined;
    }

    if (kind === 'post' && prefix !== 't3') {
      return undefined;
    }

    if (kind === 'comment' && prefix !== 't1') {
      return undefined;
    }

    if (kind === 'post') {
      return {
        bareId,
        fullname: `t3_${bareId}` as `t3_${string}`,
      };
    }

    return {
      bareId,
      fullname: `t1_${bareId}` as `t1_${string}`,
    };
  }

  if (!REDDIT_ID_PATTERN.test(trimmed)) {
    return undefined;
  }

  const bareId = trimmed.toLowerCase();

  if (kind === 'post') {
    return {
      bareId,
      fullname: `t3_${bareId}` as `t3_${string}`,
    };
  }

  return {
    bareId,
    fullname: `t1_${bareId}` as `t1_${string}`,
  };
}

const getBodyScopes = (body: unknown): BodyScope[] => {
  if (!body || typeof body !== 'object') {
    return [];
  }

  const root = body as BodyScope;
  const scopes: BodyScope[] = [root];

  for (const key of ['metadata', 'payload', 'data', 'context']) {
    const nested = root[key];
    if (nested && typeof nested === 'object') {
      scopes.push(nested as BodyScope);
    }
  }

  return scopes;
};

const getSubredditFromScopes = (scopes: BodyScope[]): string | undefined => {
  for (const scope of scopes) {
    const subredditName = scope.subredditName;
    if (typeof subredditName === 'string' && subredditName.trim()) {
      return subredditName.trim();
    }
  }

  return undefined;
};

function getFirstMatchingId(
  scopes: BodyScope[],
  keys: readonly string[],
  kind: 'post'
): NormalizedPostId | undefined;
function getFirstMatchingId(
  scopes: BodyScope[],
  keys: readonly string[],
  kind: 'comment'
): NormalizedCommentId | undefined;
function getFirstMatchingId(
  scopes: BodyScope[],
  keys: readonly string[],
  kind: ThingKind
): NormalizedPostId | NormalizedCommentId | undefined {
  for (const key of keys) {
    for (const scope of scopes) {
      const normalized =
        kind === 'post'
          ? normalizeThingIdForKind(scope[key], 'post')
          : normalizeThingIdForKind(scope[key], 'comment');

      if (normalized) {
        return normalized;
      }
    }
  }

  return undefined;
}

const getLaunchPostUrl = (post: unknown): string => {
  const maybePost = post as { url?: unknown; permalink?: unknown };

  if (typeof maybePost.url === 'string' && maybePost.url.trim()) {
    return toAbsoluteRedditUrl(maybePost.url);
  }

  if (typeof maybePost.permalink === 'string' && maybePost.permalink.trim()) {
    return toAbsoluteRedditUrl(maybePost.permalink);
  }

  throw new Error('Could not determine the launch post URL.');
};

const buildLaunchUrl = (
  post: unknown,
  launchContext: {
    source: Source;
    postId: string;
    commentId?: string;
    sessionId: string;
  }
) => {
  const launchUrl = new URL(getLaunchPostUrl(post));
  launchUrl.searchParams.set('source', launchContext.source);
  launchUrl.searchParams.set('postId', launchContext.postId);

  if (launchContext.commentId) {
    launchUrl.searchParams.set('commentId', launchContext.commentId);
  }

  launchUrl.searchParams.set('sessionId', launchContext.sessionId);
  return launchUrl.toString();
};

const createLaunchPost = async (
  subredditName: string,
  source: Source,
  launchContext: {
    postId: NormalizedPostId;
    commentId?: NormalizedCommentId;
    sessionId: string;
  }
) => {
  return reddit.submitCustomPost({
    subredditName,
    title:
      source === 'post' ? 'ModLensAI post summary' : 'ModLensAI comment review',
    entry: 'default',
    postData: {
      source,
      postId: launchContext.postId.fullname,
      sessionId: launchContext.sessionId,
      ...(launchContext.commentId
        ? { commentId: launchContext.commentId.fullname }
        : {}),
    },
  });
};

const deriveParentPostId = async (
  commentId: NormalizedCommentId
): Promise<NormalizedPostId | undefined> => {
  const comment = (await reddit.getCommentById(commentId.fullname)) as unknown as
    | Record<string, unknown>
    | undefined;

  if (!comment) {
    return undefined;
  }

  const nestedPost = comment.post as { id?: unknown } | undefined;
  const candidates: Array<unknown> = [
    comment.postId,
    comment.linkId,
    comment.parentId,
    nestedPost?.id,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeThingIdForKind(candidate, 'post');
    if (normalized) {
      return normalized;
    }
  }

  return undefined;
};

const asUserMessage = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

export const menu = new Hono();

menu.post('/post-summary', async (c) => {
  const body = (await c.req.json().catch(() => null)) as unknown;
  const scopes = getBodyScopes(body);

  try {
    const subredditName =
      (typeof context.subredditName === 'string' && context.subredditName) ||
      getSubredditFromScopes(scopes);

    const postId =
      normalizeThingIdForKind(context.postId, 'post') ??
      normalizeThingIdForKind(rawContext.targetId, 'post') ??
      getFirstMatchingId(
        scopes,
        ['postId', 'thingId', 'targetId', 'id'],
        'post'
      );

    if (!subredditName) {
      throw new Error(
        'Unable to open ModLensAI for this post because the subreddit was not provided.'
      );
    }

    if (!postId) {
      throw new Error(
        'Unable to open ModLensAI for this post because a valid post ID was not provided.'
      );
    }

    const sessionId = createSessionId();

    const launchPost = await createLaunchPost(subredditName, 'post', {
      postId,
      sessionId,
    });

    storeContext(sessionId, {
      postId: postId.fullname,
      commentId: undefined,
      source: 'post',
      subredditName,
    });

    const navigateTo = buildLaunchUrl(launchPost, {
      source: 'post',
      postId: postId.bareId,
      sessionId,
    });

    return c.json<UiResponse>(
      {
        navigateTo,
        showToast: 'ModLensAI: Analyzing post...',
      },
      200
    );
  } catch (error) {
    console.error('Error in post-summary handler', {
      error,
      context: {
        subredditName: context.subredditName,
        postId: context.postId,
        targetId: rawContext.targetId,
      },
      body,
    });

    return c.json<UiResponse>(
      {
        showToast: asUserMessage(
          error,
          'Unable to open ModLensAI for this post. Please try again.'
        ),
      },
      400
    );
  }
});

menu.post('/comment-summary', async (c) => {
  const body = (await c.req.json().catch(() => null)) as unknown;
  const scopes = getBodyScopes(body);

  try {
    const subredditName =
      (typeof context.subredditName === 'string' && context.subredditName) ||
      getSubredditFromScopes(scopes);

    const commentId =
      normalizeThingIdForKind(context.commentId, 'comment') ??
      normalizeThingIdForKind(rawContext.targetId, 'comment') ??
      getFirstMatchingId(
        scopes,
        ['commentId', 'comment_id', 'targetId', 'thingId', 'id'],
        'comment'
      );

    if (!subredditName) {
      throw new Error(
        'Unable to open ModLensAI for this comment because the subreddit was not provided.'
      );
    }

    if (!commentId) {
      throw new Error(
        'Unable to open ModLensAI for this comment because a valid comment ID was not provided.'
      );
    }

    let postId =
      normalizeThingIdForKind(context.postId, 'post') ??
      getFirstMatchingId(scopes, ['postId', 'post_id', 'targetId'], 'post');

    if (!postId) {
      postId = await deriveParentPostId(commentId);
    }

    if (!postId) {
      throw new Error(
        'Unable to open ModLensAI for this comment because the parent post could not be determined.'
      );
    }

    const sessionId = createSessionId();

    const launchPost = await createLaunchPost(subredditName, 'comment', {
      postId,
      commentId,
      sessionId,
    });

    storeContext(sessionId, {
      postId: postId.fullname,
      commentId: commentId.fullname,
      source: 'comment',
      subredditName,
    });

    const navigateTo = buildLaunchUrl(launchPost, {
      source: 'comment',
      postId: postId.bareId,
      commentId: commentId.bareId,
      sessionId,
    });

    return c.json<UiResponse>(
      {
        navigateTo,
        showToast: 'ModLensAI: Analyzing comment thread...',
      },
      200
    );
  } catch (error) {
    console.error('Error in comment-summary handler', {
      error,
      context: {
        subredditName: context.subredditName,
        postId: context.postId,
        commentId: context.commentId,
        targetId: rawContext.targetId,
      },
      body,
    });

    return c.json<UiResponse>(
      {
        showToast: asUserMessage(
          error,
          'Unable to open ModLensAI for this comment. Please try again.'
        ),
      },
      400
    );
  }
});
