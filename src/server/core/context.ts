import type { ModerationContext } from '../../shared/api';

// In-memory store for moderation context
// In production, you'd want to use Redis or a database
const contextStore = new Map<string, ModerationContext>();

function ensurePostId(id: string): `t3_${string}` {
  return (id.startsWith('t3_') ? id : `t3_${id}`) as `t3_${string}`;
}

function ensureCommentId(id: string): `t1_${string}` {
  return (id.startsWith('t1_') ? id : `t1_${id}`) as `t1_${string}`;
}

export function storeContext(sessionId: string, context: ModerationContext) {
  contextStore.set(sessionId, {
    ...context,
    postId: context.postId ? ensurePostId(context.postId) : undefined,
    commentId: context.commentId
      ? ensureCommentId(context.commentId)
      : undefined,
  });
  console.log('Context stored for session:', sessionId, context);
}

export function getContext(sessionId: string): ModerationContext | undefined {
  const context = contextStore.get(sessionId);
  console.log('Context retrieved for session:', sessionId, context);
  return context;
}

export function clearContext(sessionId: string) {
  contextStore.delete(sessionId);
}

// Clean up old contexts every hour
setInterval(() => {
  // Clear all contexts periodically to prevent memory leaks
  console.log('Clearing moderation context store');
  contextStore.clear();
}, 3600000);
