import { reddit } from '@devvit/web/server';
import { cacheService } from './cache';
import { createPrompts, detectContentType } from './prompts';
import { getSlangDictionary } from './languages';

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
  const found: Array<{ term: string; context: string; definition: string }> =
    [];
  if (!text) return found;

  // Get language-specific slang dictionary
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
  const apiKey = process.env.GEMINI_API_KEY;
  const apiUrl = process.env.GEMINI_API_URL;

  if (!apiKey || !apiUrl) {
    console.log('Gemini API not configured, using fallback analysis');
    return null;
  }

  // Detect content type for better prompts
  const contentType = detectContentType(
    text.split('\n')[0] || '', // First line as title
    text
  );

  // Create enhanced prompts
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
    console.log('Calling Gemini API with enhanced prompts...');
    console.log(
      'Content type:',
      contentType,
      'Language:',
      language,
      'Subreddit:',
      subredditName
    );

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

    const data = await response.json();
    console.log('Gemini API response received');

    const generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!generatedText) {
      console.error('No text in Gemini response:', JSON.stringify(data));
      return null;
    }

    // Parse the JSON response
    try {
      let cleanedText = generatedText.trim();
      if (cleanedText.startsWith('```json')) {
        cleanedText = cleanedText.slice(7);
      }
      if (cleanedText.startsWith('```')) {
        cleanedText = cleanedText.slice(3);
      }
      if (cleanedText.endsWith('```')) {
        cleanedText = cleanedText.slice(0, -3);
      }
      cleanedText = cleanedText.trim();

      const result = JSON.parse(cleanedText);
      console.log('Successfully parsed Gemini response');
      return result;
    } catch (parseError) {
      console.error('Failed to parse Gemini response as JSON:', parseError);
      console.log('Raw response:', generatedText.substring(0, 200) + '...');
      return null;
    }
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

  // Create cache key
  const cacheKey = `post_summary:${postId}:${language}`;

  // Try to get from cache first
  return cacheService
    .getOrSet(
      cacheKey,
      async () => {
        const post = await reddit.getPostById(ensurePostId(postId));
        const title = (post as any).title ?? '';
        const body = (post as any).body ?? '';
        const actualSubreddit =
          subredditName || (post as any).subredditName || '';

        const topComments = await fetchTopCommentsForPost(postId, 5);
        const joined = [
          `Title: ${title}`,
          `Body: ${body}`,
          ...topComments.slice(0, 3).map((c) => `Comment: ${c.body}`),
        ].join('\n\n');

        // Try Gemini first with enhanced prompts
        const geminiResult = await callGeminiForSummary(
          joined,
          'post',
          language,
          actualSubreddit
        );

        if (geminiResult && typeof geminiResult === 'object') {
          console.log('Using Gemini-powered summary');
          return {
            type: 'summary' as const,
            source: 'post' as const,
            summary: String(geminiResult.summary || basicSummary(joined, 400)),
            language,
            hostilityScore:
              Number(geminiResult.hostilityScore) || hostilityScore(joined),
            slangScore:
              Number(geminiResult.slangScore) ||
              (detectSlangs(joined, language).length
                ? Math.min(100, detectSlangs(joined, language).length * 10)
                : 0),
            slangs: Array.isArray(geminiResult.slangs)
              ? geminiResult.slangs
              : detectSlangs(joined, language),
            aggressiveComments: Array.isArray(geminiResult.aggressiveComments)
              ? geminiResult.aggressiveComments
              : topComments
                  .filter((c) => hostilityScore(c.body) > 0)
                  .slice(0, 5)
                  .map((c) => ({
                    author: c.author,
                    text: c.body,
                    brief: basicSummary(c.body, 140),
                  })),
          };
        }

        // Fallback to basic analysis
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
          slangScore: slangItems.length
            ? Math.min(100, slangItems.length * 10)
            : 0,
          slangs: slangItems,
          aggressiveComments: topComments
            .filter((c) => hostilityScore(c.body) > 0)
            .slice(0, 5)
            .map((c) => ({
              author: c.author,
              text: c.body,
              brief: basicSummary(c.body, 140),
            })),
        };
      },
      600000 // Cache for 10 minutes
    )
    .then((result) => result.data); // Extract just the data
}

export async function summarizeComment(
  commentId: string,
  language = 'English',
  subredditName?: string
) {
  console.log('Summarizing comment:', commentId, 'Language:', language);

  // Create cache key
  const cacheKey = `comment_summary:${commentId}:${language}`;

  // Try to get from cache first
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

        // Try Gemini first with enhanced prompts
        const geminiResult = await callGeminiForSummary(
          joined,
          'comment',
          language,
          actualSubreddit
        );

        if (geminiResult && typeof geminiResult === 'object') {
          console.log('Using Gemini-powered summary');
          return {
            type: 'summary' as const,
            source: 'comment' as const,
            summary: String(geminiResult.summary || basicSummary(joined, 400)),
            language,
            hostilityScore:
              Number(geminiResult.hostilityScore) || hostilityScore(joined),
            slangScore:
              Number(geminiResult.slangScore) ||
              (detectSlangs(joined, language).length
                ? Math.min(100, detectSlangs(joined, language).length * 10)
                : 0),
            slangs: Array.isArray(geminiResult.slangs)
              ? geminiResult.slangs
              : detectSlangs(joined, language),
            aggressiveComments: [],
            repliesSummary:
              geminiResult.repliesSummary || basicSummary(repliesText, 300),
            replyCount: Number(geminiResult.replyCount) || replies.length,
          };
        }

        // Fallback to basic analysis
        console.log('Using fallback summary for comment');
        return {
          type: 'summary' as const,
          source: 'comment' as const,
          summary: basicSummary(joined, 400),
          language,
          hostilityScore: hostilityScore(joined),
          slangScore: detectSlangs(joined, language).length
            ? Math.min(100, detectSlangs(joined, language).length * 10)
            : 0,
          slangs: detectSlangs(joined, language),
          aggressiveComments: [],
          repliesSummary: basicSummary(repliesText, 300),
          replyCount: replies.length,
        };
      },
      600000 // Cache for 10 minutes
    )
    .then((result) => result.data); // Extract just the data
}

export default { summarizePost, summarizeComment };
