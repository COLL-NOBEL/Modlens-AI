import { Hono } from 'hono';
import type { Form, FormField, UiResponse } from '@devvit/web/shared';
import { context, reddit } from '@devvit/web/server';
import { summarizeComment, summarizePost } from '../core/summarize';
import { storeContext } from '../core/context';
import { getModerationLockState } from '../core/actionLock';
import type {
  ActionLockState,
  ModerationAction,
  ModerationContext,
} from '../../shared/api';

export const menu = new Hono();

const REDDIT_ID_PATTERN = /^[a-z0-9]+$/i;
const REDDIT_FULLNAME_PATTERN = /^(t1|t3)_([a-z0-9]+)$/i;
const MODERATION_FORM_NAME = 'modlensModerationPopup';

type RawRequestContext = {
  postId?: string;
  commentId?: string;
  targetId?: string;
  subredditName?: string;
};

type ThingKind = 'post' | 'comment';
type ThingPrefix = 't3' | 't1';

type NormalizedThingId = {
  bareId: string;
  fullname: `t1_${string}` | `t3_${string}`;
};

type PopupSummary =
  | Awaited<ReturnType<typeof summarizePost>>
  | Awaited<ReturnType<typeof summarizeComment>>;

const kindToPrefix: Record<ThingKind, ThingPrefix> = {
  post: 't3',
  comment: 't1',
};

const asUserMessage = (error: unknown, fallback: string): string => {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  if (typeof error === 'string' && error.trim()) {
    return error;
  }

  return fallback;
};

const createSessionId = () =>
  `session_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

const normalizeThingIdForKind = (
  value: string | undefined,
  kind: ThingKind
): NormalizedThingId | undefined => {
  if (!value) {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  const expectedPrefix = kindToPrefix[kind];

  const fullnameMatch = trimmed.match(REDDIT_FULLNAME_PATTERN);
  if (fullnameMatch) {
    const prefix = fullnameMatch[1]?.toLowerCase();
    const bareId = fullnameMatch[2]?.toLowerCase();

    if (!bareId || prefix !== expectedPrefix) {
      return undefined;
    }

    return {
      bareId,
      fullname: `${expectedPrefix}_${bareId}` as `t1_${string}` | `t3_${string}`,
    };
  }

  if (!REDDIT_ID_PATTERN.test(trimmed)) {
    return undefined;
  }

  const bareId = trimmed.toLowerCase();

  return {
    bareId,
    fullname: `${expectedPrefix}_${bareId}` as `t1_${string}` | `t3_${string}`,
  };
};

const pickBodyObject = (body: unknown): Record<string, unknown> => {
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    return body as Record<string, unknown>;
  }

  return {};
};

const getFieldCandidates = (value: unknown): string[] => {
  if (typeof value === 'string') {
    return [value];
  }

  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === 'string');
  }

  if (value && typeof value === 'object') {
    const maybeId = (value as Record<string, unknown>).id;
    if (typeof maybeId === 'string') {
      return [maybeId];
    }
  }

  return [];
};

const getFirstMatchingId = (
  scopes: Record<string, unknown>,
  keys: readonly string[],
  kind: ThingKind
): NormalizedThingId | undefined => {
  for (const key of keys) {
    const candidates = getFieldCandidates(scopes[key]);
    for (const candidate of candidates) {
      const normalized = normalizeThingIdForKind(candidate, kind);
      if (normalized) {
        return normalized;
      }
    }
  }

  return undefined;
};

const deriveParentPostId = async (
  commentId: NormalizedThingId
): Promise<NormalizedThingId | undefined> => {
  try {
    const comment = await reddit.getCommentById(commentId.fullname as `t1_${string}`);
    const linkId = (comment as any).linkId;

    if (typeof linkId === 'string') {
      return normalizeThingIdForKind(linkId, 'post');
    }
  } catch (error) {
    console.error('Unable to derive parent post ID for comment', {
      commentId: commentId.fullname,
      error,
    });
  }

  return undefined;
};

const formatModerationAction = (action: ModerationAction | undefined) => {
  switch (action) {
    case 'approve':
      return 'approve';
    case 'remove_silent':
      return 'delete silently';
    case 'remove_warn':
      return 'delete and warn';
    default:
      return 'unknown action';
  }
};

const truncateForForm = (value: string, maxLength = 850): string => {
  const trimmed = value.trim();

  if (!trimmed) {
    return '';
  }

  if (trimmed.length <= maxLength) {
    return trimmed;
  }

  return `${trimmed.slice(0, maxLength - 1).trimEnd()}…`;
};

const buildSlangDigest = (summary: PopupSummary): string => {
  if (!summary.slangs.length) {
    return 'No slang or jargon detected.';
  }

  return summary.slangs
    .slice(0, 6)
    .map((item) => `• ${item.term}: ${item.definition || 'No definition available.'}`)
    .join('\n');
};

const buildContextSignalsDigest = (summary: PopupSummary): string => {
  if (summary.source === 'comment') {
    const replyCount = summary.replyCount ?? 0;
    const repliesSummary = truncateForForm(
      summary.repliesSummary || 'No replies summary available.',
      420
    );

    return `Replies analyzed: ${replyCount}\n${repliesSummary}`;
  }

  if (!summary.aggressiveComments.length) {
    return 'No aggressive comments flagged.';
  }

  return summary.aggressiveComments
    .slice(0, 4)
    .map((comment) => `• u/${comment.author}: ${truncateForForm(comment.brief, 180)}`)
    .join('\n');
};

const buildModerationForm = (
  summary: PopupSummary,
  lockState: ActionLockState
): Form => {
  const fields: FormField[] = [
    {
      type: 'paragraph',
      name: 'summaryText',
      label: 'Summary',
      disabled: true,
      defaultValue: truncateForForm(summary.summary, 1200),
      lineHeight: 6,
    },
    {
      type: 'number',
      name: 'hostilityScoreDisplay',
      label: 'Hostility score (0-100)',
      disabled: true,
      defaultValue: summary.hostilityScore,
    },
    {
      type: 'number',
      name: 'slangScoreDisplay',
      label: 'Slang / jargon score (0-100)',
      disabled: true,
      defaultValue: summary.slangScore,
    },
    {
      type: 'paragraph',
      name: 'slangDigest',
      label: 'Detected slang / jargon',
      disabled: true,
      defaultValue: buildSlangDigest(summary),
      lineHeight: 5,
    },
    {
      type: 'paragraph',
      name: 'contextSignals',
      label:
        summary.source === 'post'
          ? 'Potentially aggressive context'
          : 'Reply thread context',
      disabled: true,
      defaultValue: buildContextSignalsDigest(summary),
      lineHeight: 5,
    },
  ];

  if (lockState.isActionLocked) {
    fields.push({
      type: 'paragraph',
      name: 'actionLockNotice',
      label: 'Moderation status',
      disabled: true,
      defaultValue: `This item already has a completed moderation action (${formatModerationAction(lockState.lockedAction)}). Additional actions are disabled.`,
      lineHeight: 3,
    });
  }

  fields.push({
    type: 'select',
    name: 'actionSelection',
    label: 'Moderation action',
    required: true,
    disabled: lockState.isActionLocked,
    multiSelect: false,
    options: [
      { label: 'Approve', value: 'approve' },
      {
        label: summary.source === 'post' ? 'Delete silently' : 'Remove silently',
        value: 'remove_silent',
      },
      {
        label: summary.source === 'post' ? 'Delete and warn' : 'Remove and warn',
        value: 'remove_warn',
      },
    ],
  });

  fields.push({
    type: 'paragraph',
    name: 'warningMessage',
    label:
      summary.source === 'post'
        ? 'Warning message (used only for delete and warn)'
        : 'Warning message (used only for remove and warn)',
    helpText:
      'Leave blank to auto-generate a warning. This field is ignored for approve/delete silently.',
    disabled: lockState.isActionLocked,
    lineHeight: 5,
  });

  return {
    title:
      summary.source === 'post'
        ? 'ModLensAI: Post moderation'
        : 'ModLensAI: Comment moderation',
    description: lockState.isActionLocked
      ? 'An action has already been applied to this item. Review details below.'
      : 'Review analysis, then choose one moderation action.',
    acceptLabel: lockState.isActionLocked ? 'Close' : 'Apply action',
    cancelLabel: 'Cancel',
    fields,
  };
};

const buildSummaryPayload = async (
  moderationContext: ModerationContext
): Promise<PopupSummary> => {
  if (moderationContext.source === 'comment') {
    if (!moderationContext.commentId) {
      throw new Error('A valid comment ID is required to summarize this comment.');
    }

    return summarizeComment(
      moderationContext.commentId,
      'English',
      moderationContext.subredditName
    );
  }

  if (!moderationContext.postId) {
    throw new Error('A valid post ID is required to summarize this post.');
  }

  return summarizePost(
    moderationContext.postId,
    'English',
    moderationContext.subredditName
  );
};

menu.post('/post-summary', async (c) => {
  const rawBody = await c.req.json().catch(() => ({}));
  const body = pickBodyObject(rawBody);
  const scopes = pickBodyObject(body.scopes);
  const rawContext = pickBodyObject(body.context) as RawRequestContext;

  try {
    const subredditName =
      context.subredditName ||
      rawContext.subredditName ||
      (typeof scopes.subredditName === 'string' ? scopes.subredditName : undefined);

    const postId =
      normalizeThingIdForKind(context.postId, 'post') ??
      normalizeThingIdForKind(rawContext.postId, 'post') ??
      normalizeThingIdForKind(rawContext.targetId, 'post') ??
      getFirstMatchingId(scopes, ['postId', 'post_id', 'targetId'], 'post');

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

    const moderationContext: ModerationContext = {
      source: 'post',
      postId: postId.fullname,
      commentId: undefined,
      subredditName,
    };

    const lockState = await getModerationLockState(moderationContext);

    const sessionId = createSessionId();
    storeContext(sessionId, moderationContext);

    const summary = await buildSummaryPayload(moderationContext);
    const form = buildModerationForm(summary, lockState);

    return c.json<UiResponse>(
      {
        showForm: {
          name: MODERATION_FORM_NAME,
          form,
          data: {
            actionSelection: [lockState.lockedAction ?? 'approve'],
            warningMessage: '',
          },
        },
        showToast: lockState.isActionLocked
          ? `This post already has a moderation action (${formatModerationAction(lockState.lockedAction)}).`
          : 'ModLensAI analysis ready.',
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
      200
    );
  }
});

menu.post('/comment-summary', async (c) => {
  const rawBody = await c.req.json().catch(() => ({}));
  const body = pickBodyObject(rawBody);
  const scopes = pickBodyObject(body.scopes);
  const rawContext = pickBodyObject(body.context) as RawRequestContext;

  try {
    const subredditName =
      context.subredditName ||
      rawContext.subredditName ||
      (typeof scopes.subredditName === 'string' ? scopes.subredditName : undefined);

    const commentId =
      normalizeThingIdForKind(context.commentId, 'comment') ??
      normalizeThingIdForKind(rawContext.commentId, 'comment') ??
      normalizeThingIdForKind(rawContext.targetId, 'comment') ??
      getFirstMatchingId(scopes, ['commentId', 'comment_id', 'targetId'], 'comment');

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
      normalizeThingIdForKind(rawContext.postId, 'post') ??
      getFirstMatchingId(scopes, ['postId', 'post_id'], 'post');

    if (!postId) {
      postId = await deriveParentPostId(commentId);
    }

    const moderationContext: ModerationContext = {
      source: 'comment',
      postId: postId?.fullname,
      commentId: commentId.fullname,
      subredditName,
    };

    const lockState = await getModerationLockState(moderationContext);

    const sessionId = createSessionId();
    storeContext(sessionId, moderationContext);

    const summary = await buildSummaryPayload(moderationContext);
    const form = buildModerationForm(summary, lockState);

    return c.json<UiResponse>(
      {
        showForm: {
          name: MODERATION_FORM_NAME,
          form,
          data: {
            actionSelection: [lockState.lockedAction ?? 'approve'],
            warningMessage: '',
          },
        },
        showToast: lockState.isActionLocked
          ? `This comment already has a moderation action (${formatModerationAction(lockState.lockedAction)}).`
          : 'ModLensAI analysis ready.',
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
      200
    );
  }
});
