import { redis } from '@devvit/web/server';
import type {
  ActionLockState,
  ModerationAction,
  ModerationContext,
} from '../../shared/api';

export type ModerationLockRecord = {
  itemKey: string;
  action: ModerationAction;
  lockedAt: string;
  moderatorUsername?: string;
  moderatorId?: string;
};

type AcquireModerationActionLockInput = {
  action: ModerationAction;
  moderatorUsername?: string;
  moderatorId?: string;
};

type AcquireModerationActionLockResult = {
  acquired: boolean;
  lock: ModerationLockRecord | undefined;
};

const LOCK_KEY_PREFIX = 'modlens:moderation-lock';
const REDDIT_ID_PATTERN = /^[a-z0-9]+$/i;
const REDDIT_FULLNAME_PATTERN = /^(t1|t3)_([a-z0-9]+)$/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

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

const parseAction = (value: unknown): ModerationAction | undefined => {
  if (
    value === 'approve' ||
    value === 'remove_silent' ||
    value === 'remove_warn'
  ) {
    return value;
  }

  return undefined;
};

const normalizeOptionalString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const parseModerationLockRecord = (
  rawValue: string | undefined
): ModerationLockRecord | undefined => {
  if (!rawValue) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(rawValue);
    if (!isRecord(parsed)) {
      return undefined;
    }

    const itemKeyCandidate = normalizeOptionalString(parsed.itemKey)?.toLowerCase();
    const action = parseAction(parsed.action);
    const lockedAt = normalizeOptionalString(parsed.lockedAt);

    if (!itemKeyCandidate || !action || !lockedAt) {
      return undefined;
    }

    if (!REDDIT_FULLNAME_PATTERN.test(itemKeyCandidate)) {
      return undefined;
    }

    return {
      itemKey: itemKeyCandidate,
      action,
      lockedAt,
      moderatorUsername: normalizeOptionalString(parsed.moderatorUsername),
      moderatorId: normalizeOptionalString(parsed.moderatorId),
    };
  } catch (error) {
    console.warn('Failed to parse moderation lock record from Redis', {
      error,
      rawValue,
    });
    return undefined;
  }
};

const toLockRedisKey = (itemKey: string) => `${LOCK_KEY_PREFIX}:${itemKey}`;

export const getModerationItemKey = (
  context: ModerationContext
): string | undefined => {
  if (context.source === 'comment') {
    return normalizeThingId(context.commentId, 't1');
  }

  return normalizeThingId(context.postId, 't3');
};

export const getModerationLock = async (
  context: ModerationContext
): Promise<ModerationLockRecord | undefined> => {
  const itemKey = getModerationItemKey(context);
  if (!itemKey) {
    return undefined;
  }

  const serializedRecord = await redis.get(toLockRedisKey(itemKey));
  return parseModerationLockRecord(serializedRecord);
};

export const acquireModerationActionLock = async (
  context: ModerationContext,
  input: AcquireModerationActionLockInput
): Promise<AcquireModerationActionLockResult> => {
  const itemKey = getModerationItemKey(context);
  if (!itemKey) {
    return { acquired: false, lock: undefined };
  }

  const lockRecord: ModerationLockRecord = {
    itemKey,
    action: input.action,
    lockedAt: new Date().toISOString(),
    moderatorUsername: input.moderatorUsername,
    moderatorId: input.moderatorId,
  };

  const setResult = await redis.set(
    toLockRedisKey(itemKey),
    JSON.stringify(lockRecord),
    {
      nx: true,
    }
  );

  if (setResult === 'OK') {
    return { acquired: true, lock: lockRecord };
  }

  const existingLock = await getModerationLock(context);
  return {
    acquired: false,
    lock: existingLock,
  };
};

export const releaseModerationActionLock = async (
  context: ModerationContext
): Promise<void> => {
  const itemKey = getModerationItemKey(context);
  if (!itemKey) {
    return;
  }

  await redis.del(toLockRedisKey(itemKey));
};

export const getModerationLockState = async (
  context: ModerationContext
): Promise<ActionLockState> => {
  const lock = await getModerationLock(context);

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
