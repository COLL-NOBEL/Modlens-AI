import './index.css';

import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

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

type SummaryData = {
  type: 'summary';
  source: 'post' | 'comment';
  summary: string;
  language: string;
  hostilityScore: number;
  slangScore: number;
  slangs: SlangItem[];
  aggressiveComments: AggressiveComment[];
  repliesSummary?: string;
  replyCount?: number;
};

const languageOptions = ['English', 'Spanish', 'French', 'Portuguese'] as const;

type LanguageOption = (typeof languageOptions)[number];

const parseRedditPath = (pathname: string) => {
  const segments = pathname.split('/').filter(Boolean);
  const commentsIndex = segments.indexOf('comments');
  const postId =
    commentsIndex >= 0 && segments.length > commentsIndex + 1
      ? segments[commentsIndex + 1]
      : undefined;
  const underscoreIndex = segments.indexOf('_');
  const commentId =
    underscoreIndex >= 0 && segments.length > underscoreIndex + 1
      ? segments[underscoreIndex + 1]
      : undefined;
  return { postId, commentId };
};

const CompactUI = () => {
  const [status, setStatus] = useState<string | null>(null);
  const [showWarnBox, setShowWarnBox] = useState(false);
  const [warningText, setWarningText] = useState('');
  const [language, setLanguage] = useState<LanguageOption>('English');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<'post' | 'comment'>('post');
  const [summaryData, setSummaryData] = useState<SummaryData | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pathIds = parseRedditPath(window.location.pathname);
    // Prefer explicit query params (added by menu handlers) over pathname parsing
    const queryPostId = params.get('postId') ?? undefined;
    const queryCommentId = params.get('commentId') ?? undefined;
    const initialSource =
      params.get('source') === 'comment' ||
      Boolean(queryCommentId) ||
      Boolean(pathIds.commentId)
        ? 'comment'
        : 'post';
    // Debugging: log parsed IDs
    console.debug('splash parsed', {
      pathname: window.location.pathname,
      search: window.location.search,
      pathIds,
      queryPostId,
      queryCommentId,
      initialSource,
    });
    setSource(initialSource);

    const loadSummary = async () => {
      setLoading(true);
      setError(null);

      try {
        const queryParts = [
          `source=${encodeURIComponent(initialSource)}`,
          `language=${encodeURIComponent(language)}`,
        ];
        // Use query params if present, otherwise fall back to parsed pathname ids
        const finalPostId = queryPostId ?? pathIds.postId;
        const finalCommentId = queryCommentId ?? pathIds.commentId;
        if (finalPostId) {
          queryParts.push(`postId=${encodeURIComponent(finalPostId)}`);
        }
        if (finalCommentId) {
          queryParts.push(`commentId=${encodeURIComponent(finalCommentId)}`);
        }

        const response = await fetch(`/api/summary?${queryParts.join('&')}`);
        const json = await response.json();

        if (!response.ok) {
          throw new Error(json?.message ?? 'Failed to load summary');
        }

        setSummaryData(json as SummaryData);
        if ((json as SummaryData).source) {
          setSource((json as SummaryData).source);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        setLoading(false);
      }
    };

    loadSummary();
  }, [language]);

  const sendAction = async (
    action: 'approve' | 'remove_warn' | 'remove_silent',
    message?: string
  ) => {
    setStatus('Applying action...');
    try {
      const response = await fetch('/api/moderate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, message }),
      });

      const json = await response.json();
      if (response.ok) {
        setStatus(json.message ?? 'Action completed');
      } else {
        setStatus(json.message ?? 'Action failed');
      }
    } catch (err) {
      setStatus('Network error');
    }

    setTimeout(() => setStatus(null), 2500);
  };

  const autoGenerate = () => {
    setWarningText(
      'Hello, your content was removed because it violated subreddit rules. Please review the rules before posting again.'
    );
  };

  const summary = summaryData;
  const hasAggressiveComments = summary?.aggressiveComments.length
    ? summary.aggressiveComments.length > 0
    : false;

  if (loading) {
    return (
      <div className="loading-screen">
        <div>Loading ModLensAI summary…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="loading-screen">
        <div style={{ color: '#f8b4b4' }}>Error: {error}</div>
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        background: '#03111e',
        color: '#e6eef8',
      }}
    >
      <div
        style={{
          width: 760,
          borderRadius: 16,
          padding: 18,
          background: '#041025',
          border: '1px solid #10203a',
          boxShadow: '0 16px 30px rgba(0,0,0,0.35)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 16,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>
            ModLensAI {source === 'post' ? 'post summary' : 'comment review'}
          </h2>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as LanguageOption)}
            style={{
              background: '#061226',
              color: '#cbd5e1',
              border: '1px solid #0d1c30',
              padding: '8px 10px',
              borderRadius: 8,
              appearance: 'auto',
              WebkitAppearance: 'menulist',
              MozAppearance: 'listbox',
              cursor: 'pointer',
              minWidth: 140,
            }}
            aria-label="Language"
          >
            {languageOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
          <div
            style={{
              flex: 1,
              minWidth: 320,
              padding: 18,
              borderRadius: 12,
              background: '#071022',
              border: '2px solid rgba(255,255,255,0.04)',
              boxShadow: '0 4px 10px rgba(2,6,23,0.45)',
            }}
          >
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              Summary
            </h3>
            <p style={{ marginTop: 10, color: '#cbd5e1', lineHeight: 1.7 }}>
              {summary?.summary}
            </p>
            <div
              style={{
                marginTop: 14,
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div
                style={{
                  background: '#112635',
                  padding: '8px 12px',
                  borderRadius: 10,
                  color: '#ffb3b3',
                  fontWeight: 700,
                }}
              >
                Hostility: {summary?.hostilityScore}%
              </div>
              <div
                style={{
                  background: '#121813',
                  padding: '8px 12px',
                  borderRadius: 10,
                  color: '#ffd6a6',
                  fontWeight: 700,
                }}
              >
                Slang risk: {summary?.slangScore}%
              </div>
            </div>
          </div>

          <div
            style={{
              width: 220,
              padding: 18,
              borderRadius: 12,
              background: '#071022',
              border: '2px solid rgba(255,255,255,0.04)',
              boxShadow: '0 4px 10px rgba(2,6,23,0.45)',
            }}
          >
            <h4 style={{ marginTop: 0, marginBottom: 10 }}>Slang / Jargon</h4>
            {summary?.slangs.length ? (
              <div style={{ display: 'grid', gap: 8 }}>
                {summary.slangs.map((item) => (
                  <details
                    key={item.term}
                    style={{
                      background: '#081426',
                      padding: 10,
                      borderRadius: 10,
                      color: '#cbd5e1',
                    }}
                  >
                    <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
                      {item.term}
                    </summary>
                    <div
                      style={{ marginTop: 8, fontSize: 13, color: '#cbd5e1' }}
                    >
                      {item.definition}
                    </div>
                  </details>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, color: '#94a3b8' }}>None detected</p>
            )}
          </div>

          <div
            style={{
              width: 220,
              padding: 18,
              borderRadius: 12,
              background: '#071022',
              border: '2px solid rgba(255,255,255,0.04)',
              boxShadow: '0 4px 10px rgba(2,6,23,0.45)',
            }}
          >
            <h4 style={{ marginTop: 0, marginBottom: 10 }}>
              {source === 'post' ? 'Risky commenters' : 'Comment replies'}
            </h4>
            {source === 'comment' ? (
              <p style={{ margin: 0, color: '#cbd5e1', lineHeight: 1.6 }}>
                {summary?.repliesSummary ?? 'No reply summary available.'}
              </p>
            ) : hasAggressiveComments ? (
              <div style={{ display: 'grid', gap: 10 }}>
                {summary?.aggressiveComments.map((item) => (
                  <details
                    key={item.author}
                    style={{
                      background: '#081426',
                      padding: 10,
                      borderRadius: 10,
                      color: '#cbd5e1',
                    }}
                  >
                    <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
                      {item.author}
                    </summary>
                    <div
                      style={{ marginTop: 8, fontSize: 13, color: '#cbd5e1' }}
                    >
                      {item.brief}
                    </div>
                  </details>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, color: '#94a3b8' }}>None</p>
            )}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 12,
            justifyContent: 'space-between',
            marginTop: 18,
            flexWrap: 'wrap',
          }}
        >
          <button
            onClick={() => sendAction('approve')}
            style={{
              flex: 1,
              minWidth: 120,
              padding: '12px 14px',
              borderRadius: 10,
              background: '#0f1724',
              color: '#cbd5e1',
              fontWeight: 700,
              border: '1px solid #2563eb',
            }}
          >
            Approve
          </button>
          <button
            onClick={() => setShowWarnBox(true)}
            style={{
              flex: 1,
              minWidth: 120,
              padding: '12px 14px',
              borderRadius: 10,
              background: '#1f2937',
              color: '#f8e6b9',
              fontWeight: 700,
              border: '1px solid #d97706',
            }}
          >
            {source === 'post' ? 'Delete & warn' : 'Remove & warn'}
          </button>
          <button
            onClick={() => {
              if (
                confirm(
                  source === 'post' ? 'Delete silently?' : 'Remove silently?'
                )
              ) {
                sendAction('remove_silent');
              }
            }}
            style={{
              flex: 1,
              minWidth: 120,
              padding: '12px 14px',
              borderRadius: 10,
              background: '#0b1220',
              color: '#cbd5e1',
              fontWeight: 700,
              border: '1px solid #475569',
            }}
          >
            {source === 'post' ? 'Delete silently' : 'Remove silently'}
          </button>
        </div>

        {showWarnBox && (
          <div
            style={{
              marginTop: 16,
              padding: 14,
              background: '#061026',
              borderRadius: 12,
              border: '1px solid #10203a',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 10,
              }}
            >
              <span style={{ color: '#cbd5e1', fontWeight: 700 }}>
                Warning message
              </span>
              <button
                onClick={() => setShowWarnBox(false)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#94a3b8',
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
            <textarea
              value={warningText}
              onChange={(e) => setWarningText(e.target.value)}
              style={{
                width: '100%',
                minHeight: 96,
                borderRadius: 12,
                padding: 12,
                background: '#071022',
                color: '#e6eef8',
                border: '1px solid #10203a',
                resize: 'vertical',
                fontSize: 14,
              }}
            />
            <div
              style={{
                marginTop: 10,
                display: 'flex',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <button
                onClick={autoGenerate}
                style={{
                  flex: 1,
                  minWidth: 120,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: '#0f1724',
                  color: '#cbd5e1',
                  fontWeight: 700,
                  border: '1px solid #0ea5a0',
                }}
              >
                Auto-generate
              </button>
              <button
                onClick={() => {
                  sendAction('remove_warn', warningText);
                  setShowWarnBox(false);
                  setWarningText('');
                }}
                style={{
                  flex: 1,
                  minWidth: 120,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: '#1f2937',
                  color: '#f8e6b9',
                  fontWeight: 700,
                  border: '1px solid #d97706',
                }}
              >
                Send & {source === 'post' ? 'delete' : 'remove'}
              </button>
            </div>
          </div>
        )}

        {status && (
          <div
            style={{
              marginTop: 16,
              padding: 12,
              background: '#061026',
              borderRadius: 12,
              border: '1px solid #0d1c30',
              textAlign: 'center',
              color: '#cbd5e1',
            }}
          >
            {status}
          </div>
        )}
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CompactUI />
  </StrictMode>
);
