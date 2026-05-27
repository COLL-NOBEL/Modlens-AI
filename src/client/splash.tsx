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

type ModerationAction = 'approve' | 'remove_warn' | 'remove_silent';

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
  isActionLocked?: boolean;
  lockedAction?: ModerationAction;
  lockedAt?: string;
};

type ModerateApiResponse = {
  status: 'ok' | 'error';
  message?: string;
  code?: 'already_moderated' | 'warning_delivery_failed' | string;
  lockedAction?: ModerationAction;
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

type ModerationPayloadContext = {
  source: 'post' | 'comment';
  postId: string | undefined;
  commentId: string | undefined;
};

type InitialParams = {
  pathIds: {
    postId: string | undefined;
    commentId: string | undefined;
  };
  queryPostId: string | undefined;
  queryCommentId: string | undefined;
  urlSessionId: string | undefined;
  initialSource: 'post' | 'comment';
};

const REDDIT_ID_PATTERN = /^[a-z0-9]+$/i;
const REDDIT_FULLNAME_PATTERN = /^(t1|t3)_([a-z0-9]+)$/i;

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

const normalizeSessionId = (...candidates: Array<string | null | undefined>) => {
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }

  return undefined;
};

const normalizeThingId = (
  value: string | null | undefined,
  expectedPrefix: 't1' | 't3'
) => {
  if (!value) {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  const fullnameMatch = trimmed.match(REDDIT_FULLNAME_PATTERN);
  if (fullnameMatch) {
    const prefix = fullnameMatch[1]?.toLowerCase();
    const bareId = fullnameMatch[2]?.toLowerCase();
    if (!bareId || prefix !== expectedPrefix) {
      return undefined;
    }
    return bareId;
  }

  if (!REDDIT_ID_PATTERN.test(trimmed)) {
    return undefined;
  }

  return trimmed.toLowerCase();
};

const toPrefixedThingId = (
  value: string | null | undefined,
  expectedPrefix: 't1' | 't3'
) => {
  const bareId = normalizeThingId(value, expectedPrefix);
  return bareId ? `${expectedPrefix}_${bareId}` : undefined;
};

const resolveUrlContext = (
  params: URLSearchParams,
  pathIds: ReturnType<typeof parseRedditPath>
): ModerationPayloadContext => {
  const postId = toPrefixedThingId(
    params.get('postId') ?? pathIds.postId,
    't3'
  );
  const commentId = toPrefixedThingId(
    params.get('commentId') ?? pathIds.commentId,
    't1'
  );
  const sourceParam = params.get('source');

  const source: 'post' | 'comment' =
    sourceParam === 'comment'
      ? 'comment'
      : sourceParam === 'post'
        ? 'post'
        : commentId
          ? 'comment'
          : 'post';

  return {
    source,
    postId,
    commentId,
  };
};

const resolveModerationPayloadContext = (
  summaryData: SummaryData | null,
  params: URLSearchParams,
  pathIds: ReturnType<typeof parseRedditPath>
): ModerationPayloadContext => {
  const urlContext = resolveUrlContext(params, pathIds);

  const summarySource =
    summaryData?.source === 'comment'
      ? 'comment'
      : summaryData?.source === 'post'
        ? 'post'
        : undefined;

  const summaryPostId = toPrefixedThingId(summaryData?.postId, 't3');
  const summaryCommentId = toPrefixedThingId(summaryData?.commentId, 't1');

  const source = summarySource ?? urlContext.source;
  const postId = summaryPostId ?? urlContext.postId;
  const commentId =
    source === 'comment' ? summaryCommentId ?? urlContext.commentId : undefined;

  return {
    source,
    postId,
    commentId,
  };
};

// Compute initial values outside component to avoid setState in effect
const getInitialParams = (): InitialParams => {
  const params = new URLSearchParams(window.location.search);
  const pathIds = parseRedditPath(window.location.pathname);
  const queryPostId = toPrefixedThingId(params.get('postId'), 't3');
  const queryCommentId = toPrefixedThingId(params.get('commentId'), 't1');
  const normalizedPathIds = {
    postId: toPrefixedThingId(pathIds.postId, 't3'),
    commentId: toPrefixedThingId(pathIds.commentId, 't1'),
  };

  const sourceParam = params.get('source');
  const initialSource =
    sourceParam === 'comment' ||
    (sourceParam !== 'post' &&
      (Boolean(queryCommentId) || Boolean(normalizedPathIds.commentId)))
      ? 'comment'
      : 'post';

  return {
    pathIds: normalizedPathIds,
    queryPostId,
    queryCommentId,
    urlSessionId: normalizeSessionId(params.get('sessionId')),
    initialSource,
  };
};

const formatActionLabel = (action?: ModerationAction | null) => {
  switch (action) {
    case 'approve':
      return 'approve';
    case 'remove_silent':
      return 'delete silently';
    case 'remove_warn':
      return 'delete and warn';
    default:
      return 'moderate';
  }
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
    initialParams.initialSource
  );
  const [summaryData, setSummaryData] = useState<SummaryData | null>(null);
  const [sessionId, setSessionId] = useState<string>(
    initialParams.urlSessionId ?? ''
  );
  const [analysisSteps, setAnalysisSteps] = useState<AnalysisStep[]>([
    { label: 'Fetching content...', status: 'loading' },
    { label: 'Analyzing with AI...', status: 'pending' },
    { label: 'Detecting slang terms...', status: 'pending' },
    { label: 'Checking hostility...', status: 'pending' },
  ]);
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [actionLock, setActionLock] = useState<{
    isLocked: boolean;
    lockedAction: ModerationAction | null;
  }>({
    isLocked: false,
    lockedAction: null,
  });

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
    const { queryPostId, queryCommentId, initialSource, pathIds, urlSessionId } =
      initialParams;

    console.debug('splash parsed', {
      pathname: window.location.pathname,
      search: window.location.search,
      pathIds,
      queryPostId,
      queryCommentId,
      initialSource,
      urlSessionId,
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

        const queryParts = [
          `source=${encodeURIComponent(initialSource)}`,
          `language=${encodeURIComponent(language)}`,
        ];
        const finalPostId = queryPostId ?? pathIds.postId;
        const finalCommentId = queryCommentId ?? pathIds.commentId;

        if (urlSessionId) {
          queryParts.push(`sessionId=${encodeURIComponent(urlSessionId)}`);
        }

        if (finalPostId) {
          queryParts.push(`postId=${encodeURIComponent(finalPostId)}`);
        }
        if (finalCommentId) {
          queryParts.push(`commentId=${encodeURIComponent(finalCommentId)}`);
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
        const json = await response.json();

        setAnalysisSteps([
          { label: 'Fetching content...', status: 'complete' },
          { label: 'Analyzing with AI...', status: 'complete' },
          { label: 'Detecting slang terms...', status: 'complete' },
          { label: 'Checking hostility...', status: 'complete' },
        ]);

        if (!response.ok) {
          throw new Error(json?.message ?? 'Failed to load summary');
        }

        const summary = json as SummaryData;
        setSessionId((prev) =>
          normalizeSessionId(summary.sessionId, urlSessionId, prev) ?? prev
        );

        setSummaryData(summary);
        if (summary.source) {
          setSource(summary.source);
        }

        const isLocked = Boolean(summary.isActionLocked);
        setActionLock({
          isLocked,
          lockedAction: summary.lockedAction ?? null,
        });

        if (isLocked) {
          setShowWarnBox(false);
          setStatus(
            `This item already has a moderation action (${formatActionLabel(summary.lockedAction)}).`
          );
          showToast('Item already moderated; additional actions are disabled.', 'warning');
        } else {
          setStatus(null);
          showToast('Analysis complete!', 'success');
        }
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
  }, [initialParams, language]);

  const sendAction = async (action: ModerationAction, message?: string) => {
    if (actionLock.isLocked) {
      const lockMessage = `A moderation action was already applied (${formatActionLabel(actionLock.lockedAction)}).`;
      setStatus(lockMessage);
      showToast(lockMessage, 'warning');
      return;
    }

    if (isSubmittingAction) {
      return;
    }

    setIsSubmittingAction(true);
    setStatus('Applying action...');

    try {
      const urlParams = new URLSearchParams(window.location.search);
      const moderationContext = resolveModerationPayloadContext(
        summaryData,
        urlParams,
        parseRedditPath(window.location.pathname)
      );
      const effectiveSessionId = normalizeSessionId(
        sessionId,
        summaryData?.sessionId,
        urlParams.get('sessionId')
      );

      const response = await fetch('/api/moderate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          message,
          sessionId: effectiveSessionId,
          postId: moderationContext.postId,
          commentId: moderationContext.commentId,
          source: moderationContext.source,
        }),
      });

      const json = (await response.json()) as ModerateApiResponse;

      if (response.ok) {
        const successMessage = json.message ?? 'Action completed';
        setStatus(successMessage);
        showToast(successMessage, 'success');
        setActionLock({ isLocked: true, lockedAction: action });
        setShowWarnBox(false);
      } else {
        const failureMessage = json.message ?? 'Action failed';
        setStatus(failureMessage);
        showToast(failureMessage, 'error');

        if (
          json.code === 'already_moderated' ||
          json.code === 'warning_delivery_failed'
        ) {
          setActionLock({
            isLocked: true,
            lockedAction:
              json.lockedAction ??
              (json.code === 'warning_delivery_failed' ? 'remove_warn' : null),
          });
          setShowWarnBox(false);
        }
      }
    } catch {
      setStatus('Network error');
      showToast('Network error occurred', 'error');
    } finally {
      setIsSubmittingAction(false);
      setTimeout(() => setStatus(null), 2500);
    }
  };

  const autoGenerate = async () => {
    if (actionLock.isLocked || isSubmittingAction) {
      return;
    }

    try {
      setStatus('Generating AI warning...');
      const urlParams = new URLSearchParams(window.location.search);
      const moderationContext = resolveModerationPayloadContext(
        summaryData,
        urlParams,
        parseRedditPath(window.location.pathname)
      );
      const effectiveSessionId = normalizeSessionId(
        sessionId,
        summaryData?.sessionId,
        urlParams.get('sessionId')
      );

      const response = await fetch('/api/generate-warning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: effectiveSessionId,
          postId: moderationContext.postId,
          commentId: moderationContext.commentId,
          source: moderationContext.source,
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
  const moderationControlsDisabled =
    actionLock.isLocked || isSubmittingAction;
  const actionLockStatusMessage = actionLock.isLocked
    ? `One-action guard active: already moderated via ${formatActionLabel(actionLock.lockedAction)}.`
    : null;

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
              disabled={moderationControlsDisabled}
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
                cursor: moderationControlsDisabled ? 'not-allowed' : 'pointer',
                opacity: moderationControlsDisabled ? 0.6 : 1,
                transition: 'all 0.2s ease',
                fontSize: isMobile ? 12 : 14,
              }}
              onMouseEnter={(e) => {
                if (!moderationControlsDisabled) {
                  e.currentTarget.style.background = '#1a2332';
                }
              }}
              onMouseLeave={(e) => {
                if (!moderationControlsDisabled) {
                  e.currentTarget.style.background = '#0f1724';
                }
              }}
            >
              Approve
            </button>
            <button
              disabled={moderationControlsDisabled}
              onClick={() => {
                if (!moderationControlsDisabled) {
                  setShowWarnBox(true);
                }
              }}
              style={{
                flex: 1,
                minWidth: isMobile ? '100%' : 120,
                padding: isMobile ? '10px 12px' : '12px 14px',
                borderRadius: 10,
                background: '#1f2937',
                color: '#f8e6b9',
                fontWeight: 700,
                border: '1px solid #d97706',
                cursor: moderationControlsDisabled ? 'not-allowed' : 'pointer',
                opacity: moderationControlsDisabled ? 0.6 : 1,
                transition: 'all 0.2s ease',
                fontSize: isMobile ? 12 : 14,
              }}
              onMouseEnter={(e) => {
                if (!moderationControlsDisabled) {
                  e.currentTarget.style.background = '#2d3748';
                }
              }}
              onMouseLeave={(e) => {
                if (!moderationControlsDisabled) {
                  e.currentTarget.style.background = '#1f2937';
                }
              }}
            >
              {source === 'post' ? 'Delete & warn' : 'Remove & warn'}
            </button>
            <button
              disabled={moderationControlsDisabled}
              onClick={() => {
                if (moderationControlsDisabled) {
                  return;
                }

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
                cursor: moderationControlsDisabled ? 'not-allowed' : 'pointer',
                opacity: moderationControlsDisabled ? 0.6 : 1,
                transition: 'all 0.2s ease',
                fontSize: isMobile ? 12 : 14,
              }}
              onMouseEnter={(e) => {
                if (!moderationControlsDisabled) {
                  e.currentTarget.style.background = '#162032';
                }
              }}
              onMouseLeave={(e) => {
                if (!moderationControlsDisabled) {
                  e.currentTarget.style.background = '#0b1220';
                }
              }}
            >
              {source === 'post' ? 'Delete silently' : 'Remove silently'}
            </button>
          </div>

          {actionLockStatusMessage && (
            <div
              style={{
                marginTop: 12,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #3f3f46',
                background: '#0b1220',
                color: '#cbd5e1',
                fontSize: isMobile ? 12 : 13,
              }}
            >
              {actionLockStatusMessage}
            </div>
          )}

          {/* Warning Box */}
          {showWarnBox && !actionLock.isLocked && (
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
                  disabled={isSubmittingAction}
                  onClick={() => setShowWarnBox(false)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#94a3b8',
                    cursor: isSubmittingAction ? 'not-allowed' : 'pointer',
                    opacity: isSubmittingAction ? 0.6 : 1,
                    fontSize: isMobile ? 14 : 16,
                  }}
                >
                  Close
                </button>
              </div>
              <textarea
                disabled={isSubmittingAction}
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
                  opacity: isSubmittingAction ? 0.6 : 1,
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
                  disabled={moderationControlsDisabled}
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
                    cursor: moderationControlsDisabled ? 'not-allowed' : 'pointer',
                    opacity: moderationControlsDisabled ? 0.6 : 1,
                    transition: 'all 0.2s ease',
                    fontSize: isMobile ? 12 : 14,
                  }}
                  onMouseEnter={(e) => {
                    if (!moderationControlsDisabled) {
                      e.currentTarget.style.background = '#1a2332';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!moderationControlsDisabled) {
                      e.currentTarget.style.background = '#0f1724';
                    }
                  }}
                >
                  Auto-generate
                </button>
                <button
                  disabled={moderationControlsDisabled}
                  onClick={() => {
                    if (moderationControlsDisabled) {
                      return;
                    }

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
                    cursor: moderationControlsDisabled ? 'not-allowed' : 'pointer',
                    opacity: moderationControlsDisabled ? 0.6 : 1,
                    transition: 'all 0.2s ease',
                    fontSize: isMobile ? 12 : 14,
                  }}
                  onMouseEnter={(e) => {
                    if (!moderationControlsDisabled) {
                      e.currentTarget.style.background = '#2d3748';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!moderationControlsDisabled) {
                      e.currentTarget.style.background = '#1f2937';
                    }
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
