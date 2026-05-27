export type InitResponse = {
  type: 'init';
  postId: string;
  count: number;
  username: string;
};

export type IncrementResponse = {
  type: 'increment';
  postId: string;
  count: number;
};

export type DecrementResponse = {
  type: 'decrement';
  postId: string;
  count: number;
};

export type ModerationAction = 'approve' | 'remove_warn' | 'remove_silent';

export type ActionLockState = {
  isActionLocked: boolean;
  lockedAction?: ModerationAction;
  lockedAt?: string;
};

export type SummaryResponse = ActionLockState & {
  type: 'summary';
  source: 'post' | 'comment';
  summary: string;
  language: string;
  hostilityScore: number;
  slangScore: number;
  slangs: Array<{
    term: string;
    context: string;
    definition: string;
  }>;
  aggressiveComments: Array<{
    author: string;
    text: string;
    brief: string;
  }>;
  repliesSummary: string;
  replyCount: number;
  sessionId?: string;
  postId?: string;
  commentId?: string;
};

export type ModerateRequest = {
  action: ModerationAction;
  message?: string;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};

export type ModerationContext = {
  postId?: string;
  commentId?: string;
  source: 'post' | 'comment';
  subredditName?: string;
  authorName?: string;
};

export type ModerateResponse = {
  status: 'ok' | 'error';
  message: string;
  code?:
    | 'already_moderated'
    | 'warning_delivery_failed'
    | 'invalid_context'
    | 'unknown_action';
  lockedAction?: ModerationAction;
  lockedAt?: string;
  warningDelivery?: {
    channel: 'modmail' | 'private_message';
    conversationId?: string;
  };
};
