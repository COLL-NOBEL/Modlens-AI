type ErrorDisplayProps = {
  error: string;
  onRetry?: () => void;
  onDismiss?: () => void;
};

export const ErrorDisplay = ({
  error,
  onRetry,
  onDismiss,
}: ErrorDisplayProps) => {
  const getErrorIcon = () => {
    if (error.includes('network') || error.includes('fetch')) return '🌐';
    if (error.includes('permission') || error.includes('moderator'))
      return '🔒';
    if (error.includes('timeout')) return '⏱️';
    if (error.includes('rate limit')) return '🚦';
    return '⚠️';
  };

  const getErrorTitle = () => {
    if (error.includes('network') || error.includes('fetch'))
      return 'Connection Error';
    if (error.includes('permission') || error.includes('moderator'))
      return 'Permission Denied';
    if (error.includes('timeout')) return 'Request Timeout';
    if (error.includes('rate limit')) return 'Rate Limit Reached';
    return 'Something Went Wrong';
  };

  const getErrorSuggestion = () => {
    if (error.includes('network') || error.includes('fetch'))
      return 'Please check your internet connection and try again.';
    if (error.includes('permission') || error.includes('moderator'))
      return 'You need moderator permissions to perform this action.';
    if (error.includes('timeout'))
      return 'The request took too long. The content might be very large.';
    if (error.includes('rate limit'))
      return "You've made too many requests. Please wait a moment before trying again.";
    return 'An unexpected error occurred. Please try again.';
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        background: '#03111e',
      }}
    >
      <div
        style={{
          width: 500,
          borderRadius: 16,
          padding: 32,
          background: '#041025',
          border: '1px solid #10203a',
          boxShadow: '0 16px 30px rgba(0,0,0,0.35)',
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: 48, marginBottom: 16 }}>{getErrorIcon()}</div>

        <h2
          style={{
            margin: '0 0 8px 0',
            fontSize: 24,
            fontWeight: 800,
            color: '#f8b4b4',
          }}
        >
          {getErrorTitle()}
        </h2>

        <p
          style={{
            color: '#94a3b8',
            marginBottom: 16,
            lineHeight: 1.6,
          }}
        >
          {getErrorSuggestion()}
        </p>

        <div
          style={{
            background: '#0a1628',
            padding: 12,
            borderRadius: 8,
            marginBottom: 24,
            color: '#cbd5e1',
            fontSize: 14,
          }}
        >
          {error}
        </div>

        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
          {onRetry && (
            <button
              onClick={onRetry}
              style={{
                padding: '12px 24px',
                borderRadius: 10,
                background: '#1f2937',
                color: '#f8e6b9',
                fontWeight: 700,
                border: '1px solid #d97706',
                cursor: 'pointer',
              }}
            >
              Try Again
            </button>
          )}
          {onDismiss && (
            <button
              onClick={onDismiss}
              style={{
                padding: '12px 24px',
                borderRadius: 10,
                background: '#0f1724',
                color: '#cbd5e1',
                fontWeight: 700,
                border: '1px solid #475569',
                cursor: 'pointer',
              }}
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
