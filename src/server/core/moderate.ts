import { reddit } from '@devvit/web/server';
import type { ModerationContext } from '../../shared/api';

function ensurePostId(id: string): `t3_${string}` {
  return (id.startsWith('t3_') ? id : `t3_${id}`) as `t3_${string}`;
}

function ensureCommentId(id: string): `t1_${string}` {
  return (id.startsWith('t1_') ? id : `t1_${id}`) as `t1_${string}`;
}

export async function approveContent(context: ModerationContext) {
  try {
    if (context.source === 'post' && context.postId) {
      const postId = ensurePostId(context.postId);
      await reddit.approve(postId);
      console.log('Approved post:', postId);
      return { status: 'ok' as const, message: 'Post approved successfully' };
    } else if (context.source === 'comment' && context.commentId) {
      const commentId = ensureCommentId(context.commentId);
      await reddit.approve(commentId);
      console.log('Approved comment:', commentId);
      return {
        status: 'ok' as const,
        message: 'Comment approved successfully',
      };
    }
    throw new Error('Invalid context for approval');
  } catch (error) {
    console.error('Failed to approve content:', error);
    return {
      status: 'error' as const,
      message:
        'Failed to approve content. Make sure you have moderator permissions.',
    };
  }
}

export async function removeContent(context: ModerationContext) {
  try {
    if (context.source === 'post' && context.postId) {
      const postId = ensurePostId(context.postId);
      // Devvit's remove function requires (id, isSpam)
      await reddit.remove(postId, false);
      console.log('Removed post:', postId);
      return { status: 'ok' as const, message: 'Post removed successfully' };
    } else if (context.source === 'comment' && context.commentId) {
      const commentId = ensureCommentId(context.commentId);
      // Devvit's remove function requires (id, isSpam)
      await reddit.remove(commentId, false);
      console.log('Removed comment:', commentId);
      return { status: 'ok' as const, message: 'Comment removed successfully' };
    }
    throw new Error('Invalid context for removal');
  } catch (error) {
    console.error('Failed to remove content:', error);
    return {
      status: 'error' as const,
      message:
        'Failed to remove content. Make sure you have moderator permissions.',
    };
  }
}

export async function getContentAuthor(
  context: ModerationContext
): Promise<string | null> {
  try {
    if (context.source === 'post' && context.postId) {
      const post = await reddit.getPostById(ensurePostId(context.postId));
      const authorName =
        (post as any).authorName ?? (post as any).author ?? null;
      console.log('Post author:', authorName);
      return authorName;
    } else if (context.source === 'comment' && context.commentId) {
      const comment = await reddit.getCommentById(
        ensureCommentId(context.commentId)
      );
      const authorName =
        (comment as any).authorName ?? (comment as any).author ?? null;
      console.log('Comment author:', authorName);
      return authorName;
    }
    return null;
  } catch (error) {
    console.error('Failed to get author:', error);
    return null;
  }
}
