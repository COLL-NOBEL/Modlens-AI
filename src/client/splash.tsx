import './index.css';

import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LoadingSkeleton } from './components/LoadingSkeleton';
import { ErrorDisplay } from './components/ErrorDisplay';
import { Toast } from './components/Toast';
import { ProgressIndicator } from './components/ProgressIndicator';
import { useResponsive } from './hooks/useResponsive';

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
  sessionId?: string;
  postId?: string;
  commentId?: string;
};

type AnalysisStep = {
  label: string;
  status: 'pending' | 'loading' | 'complete' | 'error';
};

const languageOptions = [
  { code: 'en', name: 'English', flag: '🇬🇧' },
  { code: 'es', name: 'Spanish', flag: '🇪🇸' },
  { code: 'fr', name: 'French', flag: '🇫🇷' },
  { code: 'pt', name: 'Portuguese', flag: '🇧🇷' },
] as const;

type LanguageOption = (typeof languageOptions)[number]['name'];

type PathIds = {
  postId: string | undefined;
  commentId: string | undefined;
};

type ResolvedModerationContext = {
  source: 'post' | 'comment';
  postId: string | undefined;
  commentId: string | undefined;
  sessionId: string | undefined;
};

const normalizeThingId = (thingId?: string | null): string | undefined => {
  if (!thingId) {
    return undefined;
  }
  const normalized = thingId.trim();
  if (!normalized) {
    return undefined;
  }
  if (normalized.startsWith('t3_') || normalized.startsWith('t1_')) {
    return normalized.slice(3);
  }
  return normalized;
};

const normalizeSessionId = (value?: string | null): string | undefined => {
  if (!value) {
    return undefined;
  }
  const normalized = value.trim();
  return normalized || undefined;
};

const ensureThingId = (
  thingId: string | undefined,
  prefix: 't3_' | 't1_'
): string | undefined => {
  if (!thingId) {
    return undefined;
  }
  return thingId.startsWith(prefix) ? thingId : `${prefix}${thingId}`;
};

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
      : (() => {
          const commentIndex = segments.indexOf('comment');
          return commentIndex >= 0 && segments.length > commentIndex + 1
            ? segments[commentIndex + 1]
            : undefined;
        })();
  return { postId, commentId };
};

const resolveModerationContext = ({
  params,
  pathIds,
  summaryData,
  sessionId,
}: {
  params: URLSearchParams;
  pathIds: PathIds;
  summaryData: SummaryData | null;
  sessionId: string | undefined;
}): ResolvedModerationContext => {
  const queryPostId = normalizeThingId(params.get('postId'));
  const queryCommentId = normalizeThingId(params.get('commentId'));
  const pathPostId = normalizeThingId(pathIds.postId);
  const pathCommentId = normalizeThingId(pathIds.commentId);
  const summaryPostId = normalizeThingId(summaryData?.postId);
  const summaryCommentId = normalizeThingId(summaryData?.commentId);

  const resolvedPostId = summaryPostId ?? queryPostId ?? pathPostId;
  const resolvedCommentId = summaryCommentId ?? queryCommentId ?? pathCommentId;

  const resolvedSource: 'post' | 'comment' =
    summaryData?.source ??
    (params.get('source') === 'comment' || Boolean(resolvedCommentId)
      ? 'comment'
      : 'post');

  return {
    source: resolvedSource,
    postId: resolvedPostId,
    commentId: resolvedCommentId,
    sessionId:
      normalizeSessionId(sessionId) ??
      normalizeSessionId(summaryData?.sessionId) ??
      normalizeSessionId(params.get('sessionId')),
  };
};

// Compute initial values outside component to avoid setState in effect
const getInitialParams = () => {
  const params = new URLSearchParams(window.location.search);
  const pathIds = parseRedditPath(window.location.pathname);
  const initialContext = resolveModerationContext({
    params,
    pathIds,
    summaryData: null,
    sessionId: params.get('sessionId') ?? undefined,
  });

  return {
    params,
    pathIds,
    initialSource: initialContext.source,
  };
};

const CompactUI = () => {
  // Get initial params once
  const initialParams = useMemo(() => getInitialParams(), []);

  const [status, setStatus] = useState<string | null>(null);
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState<
    'success' | 'error' | 'warning' | 'info'
  >('info');
  const [showWarnBox, setShowWarnBox] = useState(false);
  const [warningText, setWarningText] = useState('');
  const [language, setLanguage] = useState<LanguageOption>('English');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<'post' | 'comment'>(
    initialParams.initialSource as 'post' | 'comment'
  );
  const [summaryData, setSummaryData] = useState<SummaryData | null>(null);
  const [sessionId, setSessionId] = useState<string>('');
  const [analysisSteps, setAnalysisSteps] = useState<AnalysisStep[]>([
    { label: 'Fetching content...', status: 'loading' },
    { label: 'Analyzing with AI...', status: 'pending' },
    { label: 'Detecting slang terms...', status: 'pending' },
    { label: 'Checking hostility...', status: 'pending' },
  ]);

  const { breakpoint } = useResponsive();

  const showToast = (
    message: string,
    type: 'success' | 'error' | 'warning' | 'info' = 'info'
  ) => {
    setToastMessage(message);
    setToastType(type);
    setToastVisible(true);
  };

  useEffect(() => {
    const { params, pathIds, initialSource } = initialParams;

    const initialContext = resolveModerationContext({
      params,
      pathIds,
      summaryData: null,
      sessionId: params.get('sessionId') ?? undefined,
    });

    console.debug('splash parsed', {
      pathname: window.location.pathname,
      search: window.location.search,
      pathIds,
      initialSource,
      initialContext,
    });

    const loadSummary = async () => {
      setLoading(true);
      setError(null);

      try {
        setAnalysisSteps([
          { label: 'Fetching content...', status: 'loading' },
          { label: 'Analyzing with AI...', status: 'pending' },
          { label: 'Detecting slang terms...', status: 'pending' },
          { label: 'Checking hostility...', status: 'pending' },
        ]);

        const requestContext = resolveModerationContext({
          params,
          pathIds,
          summaryData: null,
          sessionId: params.get('sessionId') ?? undefined,
        });

        if (requestContext.sessionId) {
          setSessionId(requestContext.sessionId);
        }

        const queryParts = [
          `source=${encodeURIComponent(requestContext.source)}`,
          `language=${encodeURIComponent(language)}`,
        ];
        if (requestContext.postId) {
          queryParts.push(`postId=${encodeURIComponent(requestContext.postId)}`);
        }
        if (requestContext.commentId) {
          queryParts.push(
            `commentId=${encodeURIComponent(requestContext.commentId)}`
          );
        }
        if (requestContext.sessionId) {
          queryParts.push(
            `sessionId=${encodeURIComponent(requestContext.sessionId)}`
          );
        }

        setTimeout(() => {
          setAnalysisSteps([
            { label: 'Fetching content...', status: 'complete' },
            { label: 'Analyzing with AI...', status: 'loading' },
            { label: 'Detecting slang terms...', status: 'pending' },
            { label: 'Checking hostility...', status: 'pending' },
          ]);
        }, 500);

        const response = await fetch(`/api/summary?${queryParts.join('&')}`);
        const json = (await response.json()) as any;

        setAnalysisSteps([
          { label: 'Fetching content...', status: 'complete' },
          { label: 'Analyzing with AI...', status: 'complete' },
          { label: 'Detecting slang terms...', status: 'complete' },
          { label: 'Checking hostility...', status: 'complete' },
        ]);

        if (!response.ok) {
          throw new Error(json?.message ?? 'Failed to load summary');
        }

        if (json.sessionId) {
          setSessionId(json.sessionId);
        }

        setSummaryData(json as SummaryData);
        if ((json as SummaryData).source) {
          setSource((json as SummaryData).source);
        }

        showToast('Analysis complete!', 'success');
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Unknown error';
        setError(errorMessage);
        setAnalysisSteps((prev) =>
          prev.map((s) =>
            s.status === 'loading' ? { ...s, status: 'error' as const } : s
          )
        );
        showToast('Failed to analyze content', 'error');
      } finally {
        setLoading(false);
      }
    };

    void loadSummary();
  }, [language, initialParams]);

  const sendAction = async (
    action: 'approve' | 'remove_warn' | 'remove_silent',
    message?: string
  ) => {
    setStatus('Applying action...');
    try {
      const resolvedContext = resolveModerationContext({
        params: initialParams.params,
        pathIds: initialParams.pathIds,
        summaryData,
        sessionId,
      });

      if (resolvedContext.source === 'comment' && !resolvedContext.commentId) {
        throw new Error(
          'Missing comment context for moderation action. Please reload the summary.'
        );
      }
      if (resolvedContext.source === 'post' && !resolvedContext.postId) {
        throw new Error(
          'Missing post context for moderation action. Please reload the summary.'
        );
      }

      const response = await fetch('/api/moderate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          message,
          sessionId: resolvedContext.sessionId,
          postId: ensureThingId(resolvedContext.postId, 't3_'),
          commentId: ensureThingId(resolvedContext.commentId, 't1_'),
          source: resolvedContext.source,
        }),
      });

      const json = await response.json();
      if (response.ok) {
        setStatus(json.message ?? 'Action completed');
        showToast(json.message ?? 'Action completed', 'success');
      } else {
        setStatus(json.message ?? 'Action failed');
        showToast(json.message ?? 'Action failed', 'error');
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'Network error occurred';
      setStatus(errorMessage);
      showToast(errorMessage, 'error');
    }

    setTimeout(() => setStatus(null), 2500);
  };

  const autoGenerate = async () => {
    try {
      setStatus('Generating AI warning...');
      const resolvedContext = resolveModerationContext({
        params: initialParams.params,
        pathIds: initialParams.pathIds,
        summaryData,
        sessionId,
      });

      if (resolvedContext.source === 'comment' && !resolvedContext.commentId) {
        throw new Error(
          'Missing comment context for warning generation. Please reload the summary.'
        );
      }
      if (resolvedContext.source === 'post' && !resolvedContext.postId) {
        throw new Error(
          'Missing post context for warning generation. Please reload the summary.'
        );
      }

      const response = await fetch('/api/generate-warning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: resolvedContext.sessionId,
          postId: ensureThingId(resolvedContext.postId, 't3_'),
          commentId: ensureThingId(resolvedContext.commentId, 't1_'),
          source: resolvedContext.source,
        }),
      });

      const json = await response.json();
      if (response.ok && json.message) {
        setWarningText(json.message);
        setStatus('AI warning generated!');
        showToast('AI warning generated', 'success');
      } else {
        setWarningText(
          'Hello, your content was removed because it violated subreddit rules. Please review the rules before posting again.'
        );
        setStatus('Using template warning');
      }
    } catch {
      setWarningText(
        'Hello, your content was removed because it violated subreddit rules. Please review the rules before posting again.'
      );
      setStatus('Using template warning');
    }

    setTimeout(() => setStatus(null), 2500);
  };

  // Error state
  if (error) {
    return (
      <ErrorDisplay
        error={error}
        onRetry={() => {
          setError(null);
          setLoading(true);
          window.location.reload();
        }}
      />
    );
  }

  // Loading state
  if (loading) {
    return (
      <>
        <LoadingSkeleton />
        <ProgressIndicator steps={analysisSteps} visible={true} />
      </>
    );
  }

  const summary = summaryData;
  const hasAggressiveComments = summary?.aggressiveComments.length
    ? summary.aggressiveComments.length > 0
    : false;

  const isMobile = breakpoint === 'mobile';
  const isTablet = breakpoint === 'tablet';

  return (
    <>
      <Toast
        message={toastMessage}
        type={toastType}
        visible={toastVisible}
        onClose={() => setToastVisible(false)}
      />

      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: isMobile ? 10 : 20,
          background: '#03111e',
          color: '#e6eef8',
        }}
      >
        <div
          style={{
            width: isMobile ? '100%' : isTablet ? 700 : 760,
            borderRadius: 16,
            padding: isMobile ? 12 : 18,
            background: '#041025',
            border: '1px solid #10203a',
            boxShadow: '0 16px 30px rgba(0,0,0,0.35)',
            transition: 'all 0.3s ease',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 16,
              flexWrap: isMobile ? 'wrap' : 'nowrap',
              gap: isMobile ? 10 : 0,
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: isMobile ? 18 : 22,
                fontWeight: 800,
              }}
            >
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
                cursor: 'pointer',
                minWidth: isMobile ? '100%' : 160,
                width: isMobile ? '100%' : 'auto',
              }}
              aria-label="Language"
            >
              {languageOptions.map((option) => (
                <option key={option.code} value={option.name}>
                  {option.flag} {option.name}
                </option>
              ))}
            </select>
          </div>

          <div
            style={{
              display: 'flex',
              gap: isMobile ? 12 : 18,
              flexWrap: 'wrap',
              flexDirection: isMobile ? 'column' : 'row',
            }}
          >
            {/* Summary Block */}
            <div
              style={{
                flex: 1,
                minWidth: isMobile ? '100%' : 320,
                padding: isMobile ? 14 : 18,
                borderRadius: 12,
                background: '#071022',
                border: '2px solid rgba(255,255,255,0.04)',
                boxShadow: '0 4px 10px rgba(2,6,23,0.45)',
                transition: 'all 0.3s ease',
              }}
            >
              <h3
                style={{
                  margin: 0,
                  fontSize: isMobile ? 16 : 18,
                  fontWeight: 800,
                }}
              >
                Summary
              </h3>
              <p
                style={{
                  marginTop: 10,
                  color: '#cbd5e1',
                  lineHeight: 1.7,
                  fontSize: isMobile ? 13 : 14,
                }}
              >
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
                    fontSize: isMobile ? 12 : 14,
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
                    fontSize: isMobile ? 12 : 14,
                  }}
                >
                  Slang risk: {summary?.slangScore}%
                </div>
              </div>
            </div>

            {/* Slang/Jargon Block */}
            <div
              style={{
                width: isMobile ? '100%' : 220,
                padding: isMobile ? 14 : 18,
                borderRadius: 12,
                background: '#071022',
                border: '2px solid rgba(255,255,255,0.04)',
                boxShadow: '0 4px 10px rgba(2,6,23,0.45)',
                transition: 'all 0.3s ease',
              }}
            >
              <h4
                style={{
                  marginTop: 0,
                  marginBottom: 10,
                  fontSize: isMobile ? 14 : 16,
                }}
              >
                Slang / Jargon
              </h4>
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
                      <summary
                        style={{
                          cursor: 'pointer',
                          fontWeight: 700,
                          fontSize: isMobile ? 12 : 14,
                        }}
                      >
                        {item.term}
                      </summary>
                      <div
                        style={{
                          marginTop: 8,
                          fontSize: isMobile ? 11 : 13,
                          color: '#cbd5e1',
                        }}
                      >
                        {item.definition}
                      </div>
                    </details>
                  ))}
                </div>
              ) : (
                <p
                  style={{
                    margin: 0,
                    color: '#94a3b8',
                    fontSize: isMobile ? 12 : 14,
                  }}
                >
                  None detected
                </p>
              )}
            </div>

            {/* Risky Comments/Replies Block */}
            <div
              style={{
                width: isMobile ? '100%' : 220,
                padding: isMobile ? 14 : 18,
                borderRadius: 12,
                background: '#071022',
                border: '2px solid rgba(255,255,255,0.04)',
                boxShadow: '0 4px 10px rgba(2,6,23,0.45)',
                transition: 'all 0.3s ease',
              }}
            >
              <h4
                style={{
                  marginTop: 0,
                  marginBottom: 10,
                  fontSize: isMobile ? 14 : 16,
                }}
              >
                {source === 'post' ? 'Risky commenters' : 'Comment replies'}
              </h4>
              {source === 'comment' ? (
                <p
                  style={{
                    margin: 0,
                    color: '#cbd5e1',
                    lineHeight: 1.6,
                    fontSize: isMobile ? 12 : 14,
                  }}
                >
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
                      <summary
                        style={{
                          cursor: 'pointer',
                          fontWeight: 700,
                          fontSize: isMobile ? 12 : 14,
                        }}
                      >
                        {item.author}
                      </summary>
                      <div
                        style={{
                          marginTop: 8,
                          fontSize: isMobile ? 11 : 13,
                          color: '#cbd5e1',
                        }}
                      >
                        {item.brief}
                      </div>
                    </details>
                  ))}
                </div>
              ) : (
                <p
                  style={{
                    margin: 0,
                    color: '#94a3b8',
                    fontSize: isMobile ? 12 : 14,
                  }}
                >
                  None
                </p>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div
            style={{
              display: 'flex',
              gap: 12,
              justifyContent: 'space-between',
              marginTop: 18,
              flexWrap: isMobile ? 'wrap' : 'nowrap',
            }}
          >
            <button
              onClick={() => {
                void sendAction('approve');
              }}
              style={{
                flex: 1,
                minWidth: isMobile ? '100%' : 120,
                padding: isMobile ? '10px 12px' : '12px 14px',
                borderRadius: 10,
                background: '#0f1724',
                color: '#cbd5e1',
                fontWeight: 700,
                border: '1px solid #2563eb',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                fontSize: isMobile ? 12 : 14,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = '#1a2332';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = '#0f1724';
              }}
            >
              Approve
            </button>
            <button
              onClick={() => setShowWarnBox(true)}
              style={{
                flex: 1,
                minWidth: isMobile ? '100%' : 120,
                padding: isMobile ? '10px 12px' : '12px 14px',
                borderRadius: 10,
                background: '#1f2937',
                color: '#f8e6b9',
                fontWeight: 700,
                border: '1px solid #d97706',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                fontSize: isMobile ? 12 : 14,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = '#2d3748';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = '#1f2937';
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
                  void sendAction('remove_silent');
                }
              }}
              style={{
                flex: 1,
                minWidth: isMobile ? '100%' : 120,
                padding: isMobile ? '10px 12px' : '12px 14px',
                borderRadius: 10,
                background: '#0b1220',
                color: '#cbd5e1',
                fontWeight: 700,
                border: '1px solid #475569',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                fontSize: isMobile ? 12 : 14,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = '#162032';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = '#0b1220';
              }}
            >
              {source === 'post' ? 'Delete silently' : 'Remove silently'}
            </button>
          </div>

          {/* Warning Box */}
          {showWarnBox && (
            <div
              style={{
                marginTop: 16,
                padding: isMobile ? 12 : 14,
                background: '#061026',
                borderRadius: 12,
                border: '1px solid #10203a',
                transition: 'all 0.3s ease',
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
                <span
                  style={{
                    color: '#cbd5e1',
                    fontWeight: 700,
                    fontSize: isMobile ? 12 : 14,
                  }}
                >
                  Warning message
                </span>
                <button
                  onClick={() => setShowWarnBox(false)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    fontSize: isMobile ? 14 : 16,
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
                  minHeight: isMobile ? 80 : 96,
                  borderRadius: 12,
                  padding: 12,
                  background: '#071022',
                  color: '#e6eef8',
                  border: '1px solid #10203a',
                  resize: 'vertical',
                  fontSize: isMobile ? 12 : 14,
                  boxSizing: 'border-box',
                }}
              />
              <div
                style={{
                  marginTop: 10,
                  display: 'flex',
                  gap: 10,
                  flexWrap: isMobile ? 'wrap' : 'nowrap',
                }}
              >
                <button
                  onClick={() => {
                    void autoGenerate();
                  }}
                  style={{
                    flex: 1,
                    minWidth: isMobile ? '100%' : 120,
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: '#0f1724',
                    color: '#cbd5e1',
                    fontWeight: 700,
                    border: '1px solid #0ea5a0',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    fontSize: isMobile ? 12 : 14,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = '#1a2332';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = '#0f1724';
                  }}
                >
                  Auto-generate
                </button>
                <button
                  onClick={() => {
                    void sendAction('remove_warn', warningText);
                    setShowWarnBox(false);
                    setWarningText('');
                  }}
                  style={{
                    flex: 1,
                    minWidth: isMobile ? '100%' : 120,
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: '#1f2937',
                    color: '#f8e6b9',
                    fontWeight: 700,
                    border: '1px solid #d97706',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    fontSize: isMobile ? 12 : 14,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = '#2d3748';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = '#1f2937';
                  }}
                >
                  Send & {source === 'post' ? 'delete' : 'remove'}
                </button>
              </div>
            </div>
          )}

          {/* Status Message */}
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
                transition: 'all 0.3s ease',
                fontSize: isMobile ? 12 : 14,
              }}
            >
              {status}
            </div>
          )}
        </div>
      </div>
    </>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CompactUI />
  </StrictMode>
);
