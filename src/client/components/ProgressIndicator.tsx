type ProgressStep = {
  label: string;
  status: 'pending' | 'loading' | 'complete' | 'error';
};

type ProgressIndicatorProps = {
  steps: ProgressStep[];
  visible: boolean;
};

export const ProgressIndicator = ({
  steps,
  visible,
}: ProgressIndicatorProps) => {
  if (!visible) return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 20,
        right: 20,
        background: '#041025',
        border: '1px solid #10203a',
        borderRadius: 12,
        padding: 16,
        boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        zIndex: 1000,
        minWidth: 280,
      }}
    >
      <div
        style={{
          color: '#e6eef8',
          fontWeight: 700,
          marginBottom: 12,
          fontSize: 14,
        }}
      >
        ModLensAI Analysis
      </div>
      {steps.map((step, index) => (
        <div
          key={index}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            marginBottom: 8,
            opacity: step.status === 'pending' ? 0.5 : 1,
          }}
        >
          <div style={{ width: 20, display: 'flex', justifyContent: 'center' }}>
            {step.status === 'loading' && (
              <div
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: '50%',
                  border: '2px solid #3b82f6',
                  borderTopColor: 'transparent',
                  animation: 'spin 0.8s linear infinite',
                }}
              />
            )}
            {step.status === 'complete' && (
              <span style={{ color: '#10b981', fontSize: 14 }}>✓</span>
            )}
            {step.status === 'error' && (
              <span style={{ color: '#ef4444', fontSize: 14 }}>✗</span>
            )}
            {step.status === 'pending' && (
              <span style={{ color: '#475569', fontSize: 14 }}>○</span>
            )}
          </div>
          <span
            style={{
              color: '#cbd5e1',
              fontSize: 13,
              fontWeight: step.status === 'loading' ? 600 : 400,
            }}
          >
            {step.label}
          </span>
        </div>
      ))}
    </div>
  );
};
