import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import type { ModerationAction, ModerationContext } from '../../shared/api';
import { executeModerationAction } from '../core/executeModerationAction';

const REDDIT_ID_PATTERN = /^[a-z0-9]+$/i;
const REDDIT_FULLNAME_PATTERN = /^(t1|t3)_([a-z0-9]+)$/i;

const normalizeThingId = (
  value: unknown,
  expectedPrefix: 't1' | 't3'
): string | undefined => {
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

    if (!bareId || prefix !== expectedPrefix) {
      return undefined;
    }

    return `${expectedPrefix}_${bareId}`;
  }

  if (!REDDIT_ID_PATTERN.test(trimmed)) {
    return undefined;
  }

  return `${expectedPrefix}_${trimmed.toLowerCase()}`;
};

const resolveAction = (value: unknown): ModerationAction | undefined => {
  const candidate =
    typeof value === 'string'
      ? value
      : Array.isArray(value)
        ? value.find((entry) => typeof entry === 'string')
        : undefined;

  if (
    candidate === 'approve' ||
    candidate === 'remove_silent' ||
    candidate === 'remove_warn'
  ) {
    return candidate;
  }

  return undefined;
};

const buildModerationContext = (
  body: Record<string, unknown>
): ModerationContext | undefined => {
  const bodySource = body.source;
  const source: 'post' | 'comment' =
    bodySource === 'comment' || context.commentId ? 'comment' : 'post';

  const normalizedPostId =
    normalizeThingId(context.postId, 't3') ?? normalizeThingId(body.postId, 't3');
  const normalizedCommentId =
    normalizeThingId(context.commentId, 't1') ??
    normalizeThingId(body.commentId, 't1');

  if (source === 'post' && !normalizedPostId) {
    return undefined;
  }

  if (source === 'comment' && !normalizedCommentId) {
    return undefined;
  }

  return {
    source,
    postId: normalizedPostId,
    commentId: source === 'comment' ? normalizedCommentId : undefined,
    subredditName: context.subredditName,
  };
};

export const forms = new Hono();

forms.post('/moderation-popup', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as unknown;

  if (!body || typeof body !== 'object') {
    return c.json<UiResponse>(
      {
        showToast: 'Unable to process the moderation form submission.',
      },
      200
    );
  }

  const formValues = body as Record<string, unknown>;

  const action =
    resolveAction(formValues.actionSelection) ?? resolveAction(formValues.action);

  if (!action) {
    return c.json<UiResponse>(
      {
        showToast: 'Choose a moderation action before submitting.',
      },
      200
    );
  }

  const moderationContext = buildModerationContext(formValues);

  if (!moderationContext) {
    return c.json<UiResponse>(
      {
        showToast:
          'Could not determine which Reddit item to moderate. Reopen the menu and try again.',
      },
      200
    );
  }

  const warningMessage =
    typeof formValues.warningMessage === 'string'
      ? formValues.warningMessage.trim()
      : undefined;

  const result = await executeModerationAction(
    moderationContext,
    action,
    warningMessage
  );

  return c.json<UiResponse>(
    {
      showToast:
        result.status === 'ok'
          ? { text: result.message, appearance: 'success' }
          : result.message,
    },
    200
  );
});
