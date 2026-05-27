import type { ModerationContext } from '../../shared/api';

const contextStore = new Map<string, ModerationContext>();

function ensurePostId(id: string): `t3_${string}` {
  return (id.startsWith('t3_') ? id : `t3_${id}`) as `t3_${string}`;
}

function ensureCommentId(id: string): `t1_${string}` {
  return (id.startsWith('t1_') ? id : `t1_${id}`) as `t1_${string}`;
}

// Helper to normalize session ID (remove 'session_' prefix for consistent keys)
function normalizeSessionId(sessionId: string): string {
  return sessionId.replace('session_', '');
}

export function storeContext(sessionId: string, context: ModerationContext) {
  const key = normalizeSessionId(sessionId);

  contextStore.set(key, {
    ...context,
    postId: context.postId ? ensurePostId(context.postId) : undefined,
    commentId: context.commentId
      ? ensureCommentId(context.commentId)
      : undefined,
  });

  console.log(
    'STORE: key=' +
      key +
      ' size=' +
      contextStore.size +
      ' verified=' +
      (contextStore.has(key) ? 'YES' : 'NO')
  );
}

export function getContext(sessionId: string): ModerationContext | undefined {
  const key = normalizeSessionId(sessionId);
  const context = contextStore.get(key);

  console.log(
    'GET: key=' +
      key +
      ' size=' +
      contextStore.size +
      ' found=' +
      (context ? 'YES' : 'NO')
  );
  return context;
}

export function clearContext(sessionId: string) {
  const key = normalizeSessionId(sessionId);
  contextStore.delete(key);
  console.log('CLEAR: key=' + key + ' size=' + contextStore.size);
}

// DO NOT clear the entire store periodically - that breaks active sessions!
// Instead, we rely on individual clearContext calls after moderation actions
