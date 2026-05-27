import { context as requestContext } from '@devvit/web/server';
import type {
  ModerateResponse,
  ModerationAction,
  ModerationContext,
} from '../../shared/api';
import { analyticsService } from './analytics';
import { getContentAuthor, approveContent, removeContent } from './moderate';
import { createWarningMessage, sendWarningToUser } from './warnings';
import {
  acquireModerationActionLock,
  getModerationItemKey,
  releaseModerationActionLock,
} from './actionLock';

const getContentLabel = (source: ModerationContext['source']) =>
  source === 'post' ? 'Post' : 'Comment';

const actionToLabel = (action: ModerationAction) => {
  switch (action) {
    case 'approve':
      return 'approve';
    case 'remove_silent':
      return 'delete silently';
    case 'remove_warn':
      return 'delete and warn';
    default:
      return action;
  }
};

export async function executeModerationAction(
  moderationContext: ModerationContext,
  action: ModerationAction,
  warningMessage?: string
): Promise<ModerateResponse> {
  const itemKey = getModerationItemKey(moderationContext);

  if (!itemKey) {
    return {
      status: 'error',
      code: 'invalid_context',
      message:
        'Could not determine which Reddit item to moderate. Please reload and try again.',
    };
  }

  const lockAttempt = await acquireModerationActionLock(moderationContext, {
    action,
    moderatorUsername: requestContext.username,
    moderatorId: requestContext.userId,
  });

  if (!lockAttempt.acquired) {
    const existingAction = lockAttempt.lock?.action;
    return {
      status: 'error',
      code: 'already_moderated',
      message: existingAction
        ? `This item already has a completed moderation action (${actionToLabel(existingAction)}).`
        : 'This item already has a completed moderation action.',
      lockedAction: existingAction,
      lockedAt: lockAttempt.lock?.lockedAt,
    };
  }

  if (action === 'approve') {
    const result = await approveContent(moderationContext);

    if (result.status === 'ok') {
      analyticsService.trackModeration('approve');
      return result;
    }

    await releaseModerationActionLock(moderationContext);
    return result;
  }

  if (action === 'remove_silent') {
    const result = await removeContent(moderationContext);

    if (result.status === 'ok') {
      analyticsService.trackModeration('remove_silent');
      return result;
    }

    await releaseModerationActionLock(moderationContext);
    return result;
  }

  const removeResult = await removeContent(moderationContext);
  if (removeResult.status === 'error') {
    await releaseModerationActionLock(moderationContext);
    return removeResult;
  }

  analyticsService.trackModeration('remove_warn');

  const authorName = await getContentAuthor(moderationContext);
  const contentLabel = getContentLabel(moderationContext.source);

  if (!authorName) {
    return {
      status: 'error',
      code: 'warning_delivery_failed',
      message: `${contentLabel} removed, but warning delivery failed because the author could not be determined.`,
      lockedAction: 'remove_warn',
      lockedAt: lockAttempt.lock?.lockedAt,
    };
  }

  const messageToSend =
    warningMessage?.trim() ||
    (await createWarningMessage(
      authorName,
      moderationContext.source,
      'Community guidelines violation'
    ));

  const warningResult = await sendWarningToUser(
    authorName,
    messageToSend,
    moderationContext.subredditName || ''
  );

  if (!warningResult.sent) {
    return {
      status: 'error',
      code: 'warning_delivery_failed',
      message: `${contentLabel} removed, but warning delivery failed: ${warningResult.error || 'unknown delivery error'}.`,
      lockedAction: 'remove_warn',
      lockedAt: lockAttempt.lock?.lockedAt,
    };
  }

  return {
    status: 'ok',
    message: `${contentLabel} removed and warning sent to u/${authorName}.`,
    warningDelivery: {
      channel: warningResult.channel,
      conversationId: warningResult.conversationId,
    },
  };
}
