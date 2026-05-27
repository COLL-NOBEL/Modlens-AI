import { useState } from 'react';

type BatchStats = {
  total: number;
  selected: number;
  highRisk: number;
  withSlang: number;
  averageHostility: number;
};

type BatchModerationProps = {
  stats: BatchStats;
  onExecuteAction: (action: string, message?: string) => void;
  onClear: () => void;
};

export const BatchModeration = ({
  stats,
  onExecuteAction,
  onClear,
}: BatchModerationProps) => {
  const [showConfirm, setShowConfirm] = useState(false);
  const [warningMessage, setWarningMessage] = useState('');

  if (stats.total === 0) return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 20,
        left: '50%',
        transform: 'translateX(-50%)',
        background: '#041025',
        border: '1px solid #10203a',
        borderRadius: 12,
        padding: 16,
        boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        zIndex: 1000,
        minWidth: 400,
        maxWidth: '90%',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 12,
        }}
      >
        <div>
          <span style={{ color: '#e6eef8', fontWeight: 700, fontSize: 16 }}>
            Batch Moderation Queue
          </span>
          <div style={{ color: '#94a3b8', fontSize: 12, marginTop: 4 }}>
            {stats.selected} of {stats.total} items selected • Avg Hostility:{' '}
            {stats.averageHostility.toFixed(1)}% • High Risk: {stats.highRisk} •
            Slang: {stats.withSlang}
          </div>
        </div>
        <button
          onClick={onClear}
          style={{
            background: 'transparent',
            border: '1px solid #475569',
            color: '#94a3b8',
            padding: '4px 12px',
            borderRadius: 6,
            cursor: 'pointer',
            fontSize: 12,
          }}
        >
          Clear Queue
        </button>
      </div>

      {!showConfirm ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            onClick={() => onExecuteAction('approve_all')}
            style={{
              flex: 1,
              padding: '10px',
              borderRadius: 8,
              background: '#0f1724',
              color: '#cbd5e1',
              fontWeight: 700,
              border: '1px solid #2563eb',
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            Approve All ({stats.selected})
          </button>
          <button
            onClick={() => setShowConfirm(true)}
            style={{
              flex: 1,
              padding: '10px',
              borderRadius: 8,
              background: '#1f2937',
              color: '#f8e6b9',
              fontWeight: 700,
              border: '1px solid #d97706',
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            Remove All ({stats.selected})
          </button>
        </div>
      ) : (
        <div>
          <textarea
            value={warningMessage}
            onChange={(e) => setWarningMessage(e.target.value)}
            placeholder="Optional warning message for all users..."
            style={{
              width: '100%',
              minHeight: 60,
              borderRadius: 8,
              padding: 8,
              background: '#071022',
              color: '#e6eef8',
              border: '1px solid #10203a',
              resize: 'vertical',
              fontSize: 12,
              marginBottom: 8,
              boxSizing: 'border-box',
            }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => {
                onExecuteAction('remove_warn_all', warningMessage);
                setShowConfirm(false);
                setWarningMessage('');
              }}
              style={{
                flex: 1,
                padding: '10px',
                borderRadius: 8,
                background: '#1f2937',
                color: '#f8e6b9',
                fontWeight: 700,
                border: '1px solid #d97706',
                cursor: 'pointer',
                fontSize: 13,
              }}
            >
              Remove & Warn All
            </button>
            <button
              onClick={() => {
                onExecuteAction('remove_all');
                setShowConfirm(false);
                setWarningMessage('');
              }}
              style={{
                flex: 1,
                padding: '10px',
                borderRadius: 8,
                background: '#0b1220',
                color: '#cbd5e1',
                fontWeight: 700,
                border: '1px solid #475569',
                cursor: 'pointer',
                fontSize: 13,
              }}
            >
              Remove Silently
            </button>
            <button
              onClick={() => setShowConfirm(false)}
              style={{
                padding: '10px 16px',
                borderRadius: 8,
                background: 'transparent',
                color: '#94a3b8',
                border: '1px solid #475569',
                cursor: 'pointer',
                fontSize: 13,
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
