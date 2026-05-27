import { reddit } from '@devvit/web/server';
import { cacheService } from './cache';
import { createPrompts, detectContentType } from './prompts';
import { getSlangDictionary } from './languages';
import { getGeminiConfig } from './geminiConfig';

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

type SlangItem = {
  term: string;
  context: string;
  definition: string;
};

type AggressiveComment = {
  author: string;
  text: string;
  brief: string;
};

type GeminiModerationPayload = {
  summary: string;
  hostilityScore: number;
  slangScore: number;
  slangs: SlangItem[];
  aggressiveComments: AggressiveComment[];
  repliesSummary: string;
  replyCount: number;
};

const AI_PAYLOAD_KEYS = [
  'summary',
  'hostilityScore',
  'slangScore',
  'slangs',
  'aggressiveComments',
  'repliesSummary',
  'replyCount',
] as const;

const SLANG_KEYS = ['term', 'context', 'definition'] as const;
const AGGRESSIVE_COMMENT_KEYS = ['author', 'text', 'brief'] as const;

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

function detectSlangs(text: string, language: string = 'English') {
  const found: SlangItem[] = [];
  if (!text) return found;

  const slangDict = getSlangDictionary(language);

  const lower = text.toLowerCase();
  for (const term of Object.keys(slangDict)) {
    if (lower.includes(term.toLowerCase())) {
      const idx = lower.indexOf(term.toLowerCase());
      const start = Math.max(0, idx - 30);
      const context = text
        .slice(start, Math.min(text.length, idx + term.length + 30))
        .trim();
      found.push({ term, context, definition: slangDict[term] || '' });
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

const hasExactKeys = (
  value: Record<string, unknown>,
  keys: readonly string[]
): boolean => {
  const actualKeys = Object.keys(value).sort();
  const expectedKeys = [...keys].sort();

  if (actualKeys.length !== expectedKeys.length) {
    return false;
  }

  return expectedKeys.every((key, index) => key === actualKeys[index]);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const isFiniteNumberInRange = (
  value: unknown,
  min: number,
  max: number
): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

const isValidSlangItem = (value: unknown): value is SlangItem => {
  if (!isRecord(value) || !hasExactKeys(value, SLANG_KEYS)) {
    return false;
  }

  return (
    isString(value.term) &&
    typeof value.context === 'string' &&
    typeof value.definition === 'string'
  );
};

const isValidAggressiveComment = (value: unknown): value is AggressiveComment => {
  if (!isRecord(value) || !hasExactKeys(value, AGGRESSIVE_COMMENT_KEYS)) {
    return false;
  }

  return isString(value.author) && isString(value.text) && isString(value.brief);
};

const parseGeminiModerationPayload = (
  rawText: string
): GeminiModerationPayload | null => {
  try {
    const parsed = JSON.parse(rawText) as unknown;

    if (!isRecord(parsed) || !hasExactKeys(parsed, AI_PAYLOAD_KEYS)) {
      return null;
    }

    if (
      !isString(parsed.summary) ||
      !isFiniteNumberInRange(parsed.hostilityScore, 0, 100) ||
      !isFiniteNumberInRange(parsed.slangScore, 0, 100) ||
      !Array.isArray(parsed.slangs) ||
      !parsed.slangs.every(isValidSlangItem) ||
      !Array.isArray(parsed.aggressiveComments) ||
      !parsed.aggressiveComments.every(isValidAggressiveComment) ||
      typeof parsed.repliesSummary !== 'string' ||
      !isFiniteNumberInRange(parsed.replyCount, 0, 10000)
    ) {
      return null;
    }

    return {
      summary: parsed.summary,
      hostilityScore: Math.round(parsed.hostilityScore),
      slangScore: Math.round(parsed.slangScore),
      slangs: parsed.slangs,
      aggressiveComments: parsed.aggressiveComments,
      repliesSummary: parsed.repliesSummary,
      replyCount: Math.round(parsed.replyCount),
    };
  } catch {
    return null;
  }
};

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

async function callGeminiForSummary(
  text: string,
  source: 'post' | 'comment',
  language = 'English',
  subredditName?: string
) {
  const { apiKey, apiUrl } = await getGeminiConfig();

  if (!apiKey || !apiUrl) {
    console.log('Gemini API not configured, using fallback analysis');
    return null;
  }

  const contentType = detectContentType(
    text.split('\n')[0] || '',
    text
  );

  const promptBuilder = createPrompts({
    source,
    language,
    subredditName,
    contentType,
  });

  const systemPrompt = promptBuilder.buildSystemPrompt();
  const userPrompt = promptBuilder.buildContentPrompt(text);

  const requestBody = {
    contents: [
      {
        parts: [
          {
            text: `${systemPrompt}\n\n${userPrompt}`,
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 1000,
      topP: 0.85,
      topK: 40,
      responseMimeType: 'application/json',
    },
    safetySettings: [
      {
        category: 'HARM_CATEGORY_HARASSMENT',
        threshold: 'BLOCK_NONE',
      },
      {
        category: 'HARM_CATEGORY_HATE_SPEECH',
        threshold: 'BLOCK_NONE',
      },
    ],
  };

  try {
    const response = await fetch(`${apiUrl}?key=${apiKey}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Gemini API error:', response.status, errorText);
      return null;
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };

    const generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!generatedText) {
      console.error('No text in Gemini response');
      return null;
    }

    const parsedPayload = parseGeminiModerationPayload(generatedText.trim());

    if (!parsedPayload) {
      console.error('Gemini response failed strict JSON schema validation');
      return null;
    }

    return parsedPayload;
  } catch (err) {
    console.error('Gemini API call failed:', err);
    return null;
  }
}

export async function summarizePost(
  postId: string,
  language = 'English',
  subredditName?: string
) {
  console.log('Summarizing post:', postId, 'Language:', language);

  const cacheKey = `post_summary:${postId}:${language}`;

  return cacheService
    .getOrSet(
      cacheKey,
      async () => {
        const post = await reddit.getPostById(ensurePostId(postId));
        const title = (post as any).title ?? '';
        const body = (post as any).body ?? '';
        const actualSubreddit = subredditName || (post as any).subredditName || '';

        const topComments = await fetchTopCommentsForPost(postId, 5);
        const joined = [
          `Title: ${title}`,
          `Body: ${body}`,
          ...topComments.slice(0, 3).map((c) => `Comment: ${c.body}`),
        ].join('\n\n');

        const geminiResult = await callGeminiForSummary(
          joined,
          'post',
          language,
          actualSubreddit
        );

        if (geminiResult) {
          console.log('Using strict Gemini summary response');
          return {
            type: 'summary' as const,
            source: 'post' as const,
            summary: geminiResult.summary,
            language,
            hostilityScore: geminiResult.hostilityScore,
            slangScore: geminiResult.slangScore,
            slangs: geminiResult.slangs,
            aggressiveComments: geminiResult.aggressiveComments,
            repliesSummary: geminiResult.repliesSummary,
            replyCount: geminiResult.replyCount,
          };
        }

        console.log('Using fallback summary for post');
        const summaryText = basicSummary(joined, 400);
        const hostility = hostilityScore(joined);
        const slangItems = detectSlangs(joined, language);

        return {
          type: 'summary' as const,
          source: 'post' as const,
          summary: summaryText,
          language,
          hostilityScore: hostility,
          slangScore: slangItems.length ? Math.min(100, slangItems.length * 10) : 0,
          slangs: slangItems,
          aggressiveComments: topComments
            .filter((c) => hostilityScore(c.body) > 0)
            .slice(0, 5)
            .map((c) => ({
              author: c.author,
              text: c.body,
              brief: basicSummary(c.body, 140),
            })),
          repliesSummary: '',
          replyCount: topComments.length,
        };
      },
      600000
    )
    .then((result) => result.data);
}

export async function summarizeComment(
  commentId: string,
  language = 'English',
  subredditName?: string
) {
  console.log('Summarizing comment:', commentId, 'Language:', language);

  const cacheKey = `comment_summary:${commentId}:${language}`;

  return cacheService
    .getOrSet(
      cacheKey,
      async () => {
        const comment = await reddit.getCommentById(ensureCommentId(commentId));
        const body = (comment as any).body ?? '';
        const actualSubreddit =
          subredditName || (comment as any).subredditName || '';

        const parentPostId =
          (comment as any).linkId ?? (comment as any).postId ?? undefined;
        let repliesText = '';
        let replies: any[] = [];

        if (parentPostId) {
          try {
            const repliesListing = await reddit.getComments({
              postId: ensurePostId(String(parentPostId)),
              commentId: ensureCommentId(commentId),
              limit: 20,
            });
            replies = await repliesListing.all();
            repliesText = replies.map((r: any) => r.body ?? '').join('\n\n');
          } catch (err) {
            console.error('Failed to fetch replies:', err);
          }
        }

        const joined = [
          `Main comment: ${body}`,
          repliesText ? `Replies:\n${repliesText}` : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        const geminiResult = await callGeminiForSummary(
          joined,
          'comment',
          language,
          actualSubreddit
        );

        if (geminiResult) {
          console.log('Using strict Gemini summary response');
          return {
            type: 'summary' as const,
            source: 'comment' as const,
            summary: geminiResult.summary,
            language,
            hostilityScore: geminiResult.hostilityScore,
            slangScore: geminiResult.slangScore,
            slangs: geminiResult.slangs,
            aggressiveComments: geminiResult.aggressiveComments,
            repliesSummary: geminiResult.repliesSummary,
            replyCount: geminiResult.replyCount,
          };
        }

        console.log('Using fallback summary for comment');
        const slangItems = detectSlangs(joined, language);

        return {
          type: 'summary' as const,
          source: 'comment' as const,
          summary: basicSummary(joined, 400),
          language,
          hostilityScore: hostilityScore(joined),
          slangScore: slangItems.length ? Math.min(100, slangItems.length * 10) : 0,
          slangs: slangItems,
          aggressiveComments: [],
          repliesSummary: basicSummary(repliesText, 300),
          replyCount: replies.length,
        };
      },
      600000
    )
    .then((result) => result.data);
}

export default { summarizePost, summarizeComment };
