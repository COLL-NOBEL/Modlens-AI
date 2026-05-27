import { reddit } from '@devvit/web/server';
import { getGeminiConfig } from './geminiConfig';

async function generateAIWarning(
  context: string,
  userName: string,
  contentType: 'post' | 'comment'
): Promise<string | null> {
  const { apiKey, apiUrl } = await getGeminiConfig();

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
    const generatedMessage = data.candidates?.[0]?.content?.parts?.[0]?.text;

    return typeof generatedMessage === 'string' ? generatedMessage.trim() : null;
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
  const aiWarning = await generateAIWarning(
    reason || 'Community guidelines violation',
    userName,
    contentType
  );

  if (aiWarning && aiWarning.trim().length > 0) {
    return aiWarning;
  }

  const templates: string[] = [
    `Hi u/${userName}, your ${contentType} has been removed for violating our community guidelines. Please review the rules before posting again. We want to keep our community safe and respectful for everyone.`,

    `Hello u/${userName}, we've removed your ${contentType} as it didn't follow our subreddit's rules. Please take a moment to familiarize yourself with our community standards. We'd love to see you contribute positively!`,

    `Hey u/${userName}, your ${contentType} was removed because it went against our community guidelines. We encourage respectful and constructive discussions. Feel free to repost following our rules.`,
  ];

  const index = Math.floor(Math.random() * templates.length);
  return templates[index] as string;
}

export type WarningDeliveryResult =
  | {
      sent: true;
      channel: 'modmail' | 'private_message';
      conversationId?: string;
    }
  | {
      sent: false;
      error: string;
    };

const normalizeUserName = (value: string) => value.replace(/^u\//i, '').trim();

const normalizeSubredditName = (value: string) => value.replace(/^r\//i, '').trim();

export async function sendWarningToUser(
  userName: string,
  message: string,
  subredditName: string
): Promise<WarningDeliveryResult> {
  const normalizedUserName = normalizeUserName(userName);
  const normalizedSubredditName = normalizeSubredditName(subredditName);

  if (!normalizedUserName) {
    return {
      sent: false,
      error: 'Invalid username for warning delivery.',
    };
  }

  if (!normalizedSubredditName) {
    return {
      sent: false,
      error: 'Subreddit name is required to send moderator warnings.',
    };
  }

  const subject = `Regarding your removed content in r/${normalizedSubredditName}`;

  try {
    const modmail = await reddit.modMail.createConversation({
      subredditName: normalizedSubredditName,
      subject,
      body: message,
      to: `u/${normalizedUserName}`,
      isAuthorHidden: true,
    });

    return {
      sent: true,
      channel: 'modmail',
      conversationId: modmail.conversation.id,
    };
  } catch (modmailError) {
    const modmailMessage =
      modmailError instanceof Error ? modmailError.message : 'unknown modmail error';

    try {
      await reddit.sendPrivateMessage({
        to: normalizedUserName,
        subject,
        text: message,
      });

      return {
        sent: true,
        channel: 'private_message',
      };
    } catch (pmError) {
      const pmMessage =
        pmError instanceof Error ? pmError.message : 'unknown private-message error';

      return {
        sent: false,
        error: `modmail failed (${modmailMessage}); private message failed (${pmMessage})`,
      };
    }
  }
}
