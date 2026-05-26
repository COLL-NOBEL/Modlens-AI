import { reddit } from '@devvit/web/server';
import type { SummaryResponse } from '../../shared/api';

const HOSTILITY_WORDS = [
  'kill',
  'die',
  'hate',
  'stfu',
  'idiot',
  'stupid',
  'trash',
  'scum',
  'bitch',
  'asshole',
  'fuck',
  'fucking',
];

const SLANG_DICTIONARY: Record<string, string> = {
  OP: 'Original Poster',
  troll:
    'A user who posts inflammatory or off-topic messages to provoke others',
  IMO: 'In my opinion',
  FWIW: "For what it's worth",
  AMA: 'Ask me anything',
};

function basicSummary(text: string, maxLen = 300) {
  if (!text) return '';
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return trimmed.slice(0, maxLen).trim() + '…';
}

function hostilityScore(text: string) {
  if (!text) return 0;
  const words = text.toLowerCase().split(/\W+/).filter(Boolean);
  if (words.length === 0) return 0;
  let matches = 0;
  for (const w of words) {
    if (HOSTILITY_WORDS.includes(w)) matches++;
  }
  return Math.min(100, Math.round((matches / words.length) * 100));
}

function detectSlangs(text: string) {
  const found: Array<{ term: string; context: string; definition: string }> =
    [];
  if (!text) return found;
  const lower = text.toLowerCase();
  for (const term of Object.keys(SLANG_DICTIONARY)) {
    if (lower.includes(term.toLowerCase())) {
      const idx = lower.indexOf(term.toLowerCase());
      const start = Math.max(0, idx - 30);
      const context = text
        .slice(start, Math.min(text.length, idx + term.length + 30))
        .trim();
      found.push({ term, context, definition: SLANG_DICTIONARY[term] || '' });
    }
  }
  return found;
}

function ensurePostId(id: string) {
  return (id.startsWith('t3_') ? id : `t3_${id}`) as `t3_${string}`;
}

function ensureCommentId(id: string) {
  return (id.startsWith('t1_') ? id : `t1_${id}`) as `t1_${string}`;
}

async function fetchTopCommentsForPost(postId: string, limit = 5) {
  try {
    const listing = await reddit.getComments({
      postId: ensurePostId(postId),
      limit,
    });
    const items = await listing.all();
    return items.map((c: any) => ({
      author: c.authorName ?? c.author ?? 'unknown',
      body: c.body ?? c.text ?? '',
    }));
  } catch (err) {
    console.error('Failed to fetch comments for post', postId, err);
    return [] as Array<{ author: string; body: string }>;
  }
}

export async function summarizePost(postId: string, language = 'English') {
  // postId may come as 't3_xxx' or the short id — reddit.getPostById handles both
  const post = await reddit.getPostById(ensurePostId(postId));
  const title = (post as any).title ?? '';
  const body = (post as any).body ?? '';

  const topComments = await fetchTopCommentsForPost(postId, 5);
  const joined = [
    title,
    body,
    ...topComments.slice(0, 3).map((c) => c.body),
  ].join('\n\n');

  const summaryText = basicSummary(joined, 400);
  const hostility = hostilityScore(joined);
  const slangItems = detectSlangs(joined);

  const aggressiveComments = topComments
    .filter((c) => hostilityScore(c.body) > 0)
    .slice(0, 5)
    .map((c) => ({
      author: c.author,
      text: c.body,
      brief: basicSummary(c.body, 140),
    }));

  const resp: SummaryResponse = {
    type: 'summary',
    source: 'post',
    summary: summaryText,
    language,
    hostilityScore: hostility,
    slangScore: slangItems.length ? Math.min(100, slangItems.length * 10) : 0,
    slangs: slangItems,
    aggressiveComments,
  };
  return resp;
}

export async function summarizeComment(
  commentId: string,
  language = 'English'
) {
  const comment = await reddit.getCommentById(ensureCommentId(commentId));
  const body = (comment as any).body ?? '';

  const parentPostId =
    (comment as any).linkId ?? (comment as any).postId ?? undefined;
  const repliesListing = await reddit.getComments({
    postId: parentPostId
      ? ensurePostId(String(parentPostId))
      : (undefined as any),
    commentId: ensureCommentId(commentId),
    limit: 20,
  });
  const replies = await repliesListing.all();
  const repliesText = replies.map((r: any) => r.body ?? '').join('\n\n');

  const joined = [body, repliesText].join('\n\n');
  const summaryText = basicSummary(joined, 400);
  const hostility = hostilityScore(joined);
  const slangItems = detectSlangs(joined);

  const resp: SummaryResponse = {
    type: 'summary',
    source: 'comment',
    summary: summaryText,
    language,
    hostilityScore: hostility,
    slangScore: slangItems.length ? Math.min(100, slangItems.length * 10) : 0,
    slangs: slangItems,
    aggressiveComments: [],
    repliesSummary: basicSummary(repliesText, 300),
    replyCount: replies.length,
  };

  return resp;
}

export default { summarizePost, summarizeComment };
