type PromptContext = {
  source: 'post' | 'comment';
  language: string;
  subredditName?: string;
  contentType?:
    | 'discussion'
    | 'question'
    | 'announcement'
    | 'media'
    | 'general';
};

class PromptBuilder {
  private context: PromptContext;

  constructor(context: PromptContext) {
    this.context = context;
  }

  private getLanguageInstruction(): string {
    const languageMap: Record<string, string> = {
      English: 'English',
      Spanish: 'Spanish (Español)',
      French: 'French (Français)',
      Portuguese: 'Portuguese (Português)',
    };

    const targetLang = languageMap[this.context.language] || 'English';

    if (targetLang === 'English') {
      return 'Provide the summary in clear, concise English.';
    }

    return `Provide the summary in ${targetLang}. Ensure the translation is natural and contextually accurate.`;
  }

  private getContentTypeGuidance(): string {
    const defaultGuidance =
      'Provide a balanced summary covering the main points and community reaction.';

    const guidance: Record<string, string> = {
      discussion:
        'Focus on the main arguments and different viewpoints in the discussion.',
      question:
        'Summarize the question and highlight the most helpful or upvoted answers.',
      announcement:
        'Focus on the key information, rules, or updates being announced.',
      media: 'Describe the media content and summarize the community reaction.',
      general: defaultGuidance,
    };

    const key = this.context.contentType || 'general';
    return guidance[key] || defaultGuidance;
  }

  private getSubredditContext(): string {
    if (this.context.subredditName) {
      return `This content is from r/${this.context.subredditName}. Consider the subreddit's typical content style and community norms when analyzing.`;
    }
    return '';
  }

  private getHostilityGuidelines(): string {
    return `
When scoring hostility (0-100), consider:
- Personal attacks, insults, or harassment (score 70+)
- Aggressive language or threats (score 80+)
- Passive-aggressive behavior or subtle bullying (score 40-60)
- Constructive criticism without hostility (score 0-20)
- Neutral or positive tone (score 0-10)

Also identify specific aggressive comments with brief explanations of why they're problematic.`;
  }

  private getSlangGuidelines(): string {
    return `
When detecting slang/jargon (score 0-100), consider:
- Internet slang and acronyms (LOL, TLDR, OP, etc.)
- Subreddit-specific terminology
- Gaming or tech jargon
- Regional or cultural slang
- New or trending terms

For each slang term found, provide:
- The term itself
- A brief context snippet where it appears
- A clear, simple definition`;
  }

  private getJsonFormatInstructions(): string {
    return `
Return STRICT JSON only. Do not wrap in markdown code fences. Do not add commentary.
The response MUST be exactly one JSON object with exactly these keys (no extra keys):
{
  "summary": "Concise summary in the requested language (max 3-4 sentences)",
  "hostilityScore": 0-100 number,
  "slangScore": 0-100 number,
  "slangs": [
    {
      "term": "slang term",
      "context": "brief context from text",
      "definition": "clear meaning explanation"
    }
  ],
  "aggressiveComments": [
    {
      "author": "username",
      "text": "the problematic text",
      "brief": "why it's problematic"
    }
  ],
  "repliesSummary": "brief summary of replies if applicable, or empty string",
  "replyCount": non-negative number
}
Rules:
- Every key above is required.
- Use empty arrays/empty string/0 when data is unavailable.
- Output must be valid JSON parseable by JSON.parse without preprocessing.`;
  }

  buildSystemPrompt(): string {
    const parts = [
      `You are ModLensAI, an advanced content moderation assistant for Reddit moderators.`,
      ``,
      `Your task is to analyze a Reddit ${this.context.source} and provide a comprehensive moderation report.`,
      ``,
      this.getLanguageInstruction(),
      ``,
      this.getContentTypeGuidance(),
      ``,
      this.getSubredditContext(),
      ``,
      this.getHostilityGuidelines(),
      ``,
      this.getSlangGuidelines(),
      ``,
      `CRITICAL INSTRUCTIONS:`,
      `1. Be objective and fair in your analysis`,
      `2. Consider context and intent, not just keywords`,
      `3. Flag genuinely problematic content, not minor disagreements`,
      `4. Provide actionable insights for moderators`,
      `5. If content is in a different language, still analyze it but summarize in the requested language`,
      ``,
      this.getJsonFormatInstructions(),
    ];

    return parts.filter((p) => p !== '').join('\n');
  }

  buildContentPrompt(content: string): string {
    return `CONTENT TO ANALYZE:
    
${content}

Remember: Provide ONLY the JSON response. No explanations, no markdown formatting.`;
  }
}

export function createPrompts(context: PromptContext) {
  return new PromptBuilder(context);
}

// Template for warning messages
export function createWarningPrompt(
  userName: string,
  contentType: 'post' | 'comment',
  reason: string,
  language: string = 'English'
): string {
  const languageInstruction =
    language !== 'English' ? `Write the warning in ${language}.` : '';

  return `Generate a professional and respectful warning message from a Reddit moderator to user "${userName}" whose ${contentType} was removed.

Reason for removal: ${reason}

Guidelines for the warning:
1. Start with a polite greeting
2. Clearly explain why the content was removed
3. Reference specific community guidelines
4. Be constructive and encouraging
5. Offer guidance for future participation
6. End on a positive note

${languageInstruction}

Keep the message to 3-4 sentences maximum. Write ONLY the warning message, nothing else.`;
}

// Template for content type detection
export function detectContentType(
  title: string,
  body: string
): PromptContext['contentType'] {
  const combined = `${title} ${body}`.toLowerCase();

  if (
    combined.includes('?') ||
    combined.includes('question') ||
    combined.includes('help') ||
    combined.includes('how to')
  ) {
    return 'question';
  }

  if (
    combined.includes('announcement') ||
    combined.includes('update') ||
    combined.includes('rule') ||
    combined.includes('mod post')
  ) {
    return 'announcement';
  }

  if (
    combined.includes('video') ||
    combined.includes('image') ||
    combined.includes('gif') ||
    combined.includes('link')
  ) {
    return 'media';
  }

  if (
    combined.includes('discuss') ||
    combined.includes('opinion') ||
    combined.includes('think') ||
    combined.includes('agree')
  ) {
    return 'discussion';
  }

  return 'general';
}
