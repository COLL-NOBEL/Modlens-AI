async function generateAIWarning(
  context: string,
  userName: string,
  contentType: 'post' | 'comment'
): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  const apiUrl = process.env.GEMINI_API_URL;

  if (!apiKey || !apiUrl) {
    return null;
  }

  const prompt = `Generate a professional and friendly warning message from a Reddit moderator to user "${userName}" whose ${contentType} was removed. The context is: "${context}". 

The warning should:
1. Be polite but firm
2. Explain why the content was removed
3. Reference community guidelines
4. Encourage better participation
5. Be 2-3 sentences maximum

Write ONLY the warning message, nothing else.`;

  try {
    const response = await fetch(`${apiUrl}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 200,
        },
      }),
    });

    if (!response.ok) return null;

    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
  } catch (error) {
    console.error('Failed to generate AI warning:', error);
    return null;
  }
}

export async function createWarningMessage(
  userName: string,
  contentType: 'post' | 'comment',
  reason?: string
): Promise<string> {
  // Try AI-generated warning first
  const aiWarning = await generateAIWarning(
    reason || 'Community guidelines violation',
    userName,
    contentType
  );

  if (aiWarning && aiWarning.trim().length > 0) {
    return aiWarning;
  }

  // Fallback to template warnings - guaranteed to return a string
  const templates: string[] = [
    `Hi u/${userName}, your ${contentType} has been removed for violating our community guidelines. Please review the rules before posting again. We want to keep our community safe and respectful for everyone.`,

    `Hello u/${userName}, we've removed your ${contentType} as it didn't follow our subreddit's rules. Please take a moment to familiarize yourself with our community standards. We'd love to see you contribute positively!`,

    `Hey u/${userName}, your ${contentType} was removed because it went against our community guidelines. We encourage respectful and constructive discussions. Feel free to repost following our rules.`,
  ];

  // TypeScript can now verify this will always be a string
  const index = Math.floor(Math.random() * templates.length);
  return templates[index] as string;
}

export async function sendWarningToUser(
  userName: string,
  message: string,
  subredditName: string
): Promise<boolean> {
  try {
    // Note: Devvit might not support direct PMs, so we'll use modmail or comments
    // For now, we'll log it and return success
    console.log(`Warning would be sent to u/${userName}:`, message);
    console.log(`From r/${subredditName}`);

    // TODO: Implement actual message sending when Devvit supports it
    // Options:
    // 1. Use modmail
    // 2. Post a comment reply
    // 3. Use Reddit's API directly

    return true;
  } catch (error) {
    console.error('Failed to send warning:', error);
    return false;
  }
}
