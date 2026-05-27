import { context, reddit } from '@devvit/web/server';
import type {
  ModerationAction,
  ModerationContext,
  SummaryResponse,
} from '../../shared/api';
import {
  acquireModerationActionLock,
  releaseModerationActionLock,
} from './actionLock';

type BatchItem = {
  id: string;
  type: 'post' | 'comment';
  summary: SummaryResponse;
  selected: boolean;
};

type BatchAction = 'approve_all' | 'remove_all' | 'remove_warn_all';

type BatchResult = {
  total: number;
  successful: number;
  failed: number;
  details: Array<{
    id: string;
    status: 'success' | 'error';
    message: string;
  }>;
};

function ensurePostId(id: string): `t3_${string}` {
  return (id.startsWith('t3_') ? id : `t3_${id}`) as `t3_${string}`;
}

function ensureCommentId(id: string): `t1_${string}` {
  return (id.startsWith('t1_') ? id : `t1_${id}`) as `t1_${string}`;
}

const resolveModerationAction = (action: BatchAction): ModerationAction => {
  switch (action) {
    case 'approve_all':
      return 'approve';
    case 'remove_warn_all':
      return 'remove_warn';
    case 'remove_all':
    default:
      return 'remove_silent';
  }
};

const formatModerationAction = (action: ModerationAction): string => {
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

const toModerationContext = (item: BatchItem): ModerationContext => {
  if (item.type === 'post') {
    return {
      source: 'post',
      postId: ensurePostId(item.id),
      commentId: undefined,
      subredditName: context.subredditName,
    };
  }

  return {
    source: 'comment',
    postId: undefined,
    commentId: ensureCommentId(item.id),
    subredditName: context.subredditName,
  };
};

export class BatchModerationService {
  private batch: BatchItem[] = [];

  addItem(item: BatchItem) {
    // Check if item already exists
    const existingIndex = this.batch.findIndex((i) => i.id === item.id);
    if (existingIndex >= 0) {
      this.batch[existingIndex] = item;
    } else {
      this.batch.push(item);
    }
  }

  removeItem(id: string) {
    this.batch = this.batch.filter((item) => item.id !== id);
  }

  toggleItem(id: string) {
    const item = this.batch.find((i) => i.id === id);
    if (item) {
      item.selected = !item.selected;
    }
  }

  selectAll() {
    this.batch.forEach((item) => (item.selected = true));
  }

  deselectAll() {
    this.batch.forEach((item) => (item.selected = false));
  }

  getSelectedItems(): BatchItem[] {
    return this.batch.filter((item) => item.selected);
  }

  getBatch(): BatchItem[] {
    return this.batch;
  }

  clearBatch() {
    this.batch = [];
  }

  async executeAction(action: BatchAction): Promise<BatchResult> {
    const selectedItems = this.getSelectedItems();
    const result: BatchResult = {
      total: selectedItems.length,
      successful: 0,
      failed: 0,
      details: [],
    };

    const moderationAction = resolveModerationAction(action);

    for (const item of selectedItems) {
      const moderationContext = toModerationContext(item);
      const lockAttempt = await acquireModerationActionLock(moderationContext, {
        action: moderationAction,
        moderatorUsername: context.username,
        moderatorId: context.userId,
      });

      if (!lockAttempt.acquired) {
        result.failed++;
        result.details.push({
          id: item.id,
          status: 'error',
          message: lockAttempt.lock?.action
            ? `${item.type} already moderated via ${formatModerationAction(lockAttempt.lock.action)}`
            : `${item.type} already moderated`,
        });
        continue;
      }

      try {
        switch (action) {
          case 'approve_all':
            if (item.type === 'post') {
              await reddit.approve(ensurePostId(item.id));
            } else {
              await reddit.approve(ensureCommentId(item.id));
            }
            result.successful++;
            result.details.push({
              id: item.id,
              status: 'success',
              message: `${item.type} approved`,
            });
            break;

          case 'remove_all':
          case 'remove_warn_all':
            if (item.type === 'post') {
              await reddit.remove(ensurePostId(item.id), false);
            } else {
              await reddit.remove(ensureCommentId(item.id), false);
            }
            result.successful++;
            result.details.push({
              id: item.id,
              status: 'success',
              message: `${item.type} removed`,
            });
            break;
        }
      } catch (error) {
        await releaseModerationActionLock(moderationContext);
        result.failed++;
        result.details.push({
          id: item.id,
          status: 'error',
          message: error instanceof Error ? error.message : 'Unknown error',
        });
        console.error(`Failed to process ${item.type} ${item.id}:`, error);
      }
    }

    // Clear the batch after successful execution
    if (result.successful > 0) {
      this.clearBatch();
    }

    return result;
  }

  getHighRiskItems(threshold: number = 70): BatchItem[] {
    return this.batch.filter((item) => item.summary.hostilityScore >= threshold);
  }

  getItemsWithSlang(): BatchItem[] {
    return this.batch.filter((item) => item.summary.slangs.length > 0);
  }
}

// Singleton instance
export const batchModerationService = new BatchModerationService();

export default batchModerationService;
