import type { ModerationAction, ModerationContext } from '../../shared/api';

type ModerationLockRecord = {
  itemKey: string;
  action: ModerationAction;
  lockedAt: string;
};

const moderationLocks = new Map<string, ModerationLockRecord>();

const REDDIT_ID_PATTERN = /^[a-z0-9]+$/i;
const REDDIT_FULLNAME_PATTERN = /^(t1|t3)_([a-z0-9]+)$/i;

const normalizeThingId = (
  value: string | undefined,
  expectedPrefix: 't1' | 't3'
): string | undefined => {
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

    return `${expectedPrefix}_${bareId}`;
  }

  if (!REDDIT_ID_PATTERN.test(trimmed)) {
    return undefined;
  }

  return `${expectedPrefix}_${trimmed.toLowerCase()}`;
};

export const getModerationItemKey = (
  context: ModerationContext
): string | undefined => {
  if (context.source === 'comment') {
    const normalizedCommentId = normalizeThingId(context.commentId, 't1');
    if (normalizedCommentId) {
      return `comment:${normalizedCommentId}`;
    }
  }

  const normalizedPostId = normalizeThingId(context.postId, 't3');
  if (normalizedPostId) {
    return `post:${normalizedPostId}`;
  }

  return undefined;
};

export const getModerationLock = (
  context: ModerationContext
): ModerationLockRecord | undefined => {
  const itemKey = getModerationItemKey(context);
  if (!itemKey) {
    return undefined;
  }

  return moderationLocks.get(itemKey);
};

export const lockModerationAction = (
  context: ModerationContext,
  action: ModerationAction
): ModerationLockRecord | undefined => {
  const itemKey = getModerationItemKey(context);
  if (!itemKey) {
    return undefined;
  }

  const existing = moderationLocks.get(itemKey);
  if (existing) {
    return existing;
  }

  const record: ModerationLockRecord = {
    itemKey,
    action,
    lockedAt: new Date().toISOString(),
  };

  moderationLocks.set(itemKey, record);
  return record;
};

export const getModerationLockState = (context: ModerationContext) => {
  const lock = getModerationLock(context);

  if (!lock) {
    return {
      isActionLocked: false,
      lockedAction: undefined,
      lockedAt: undefined,
    };
  }

  return {
    isActionLocked: true,
    lockedAction: lock.action,
    lockedAt: lock.lockedAt,
  };
};
