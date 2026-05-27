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

export type SummaryResponse = {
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
  repliesSummary?: string;
  replyCount?: number;
};

export type ModerateRequest = {
  action: 'approve' | 'remove_warn' | 'remove_silent';
  message?: string;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};


// Add these new types after the existing types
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
};
