import { useEffect } from 'react';

type ToastType = 'success' | 'error' | 'warning' | 'info';

type ToastProps = {
  message: string;
  type: ToastType;
  visible: boolean;
  onClose: () => void;
  duration?: number;
};

export const Toast = ({
  message,
  type,
  visible,
  onClose,
  duration = 3000,
}: ToastProps) => {
  useEffect(() => {
    if (visible && duration > 0) {
      const timer = setTimeout(onClose, duration);
      return () => clearTimeout(timer);
    }
  }, [visible, duration, onClose]);

  if (!visible) return null;

  const colors = {
    success: { bg: '#064e3b', border: '#10b981', icon: '✓' },
    error: { bg: '#7f1d1d', border: '#ef4444', icon: '✗' },
    warning: { bg: '#78350f', border: '#f59e0b', icon: '⚠' },
    info: { bg: '#1e3a5f', border: '#3b82f6', icon: 'ℹ' },
  };

  const color = colors[type];

  return (
    <div
      style={{
        position: 'fixed',
        top: 20,
        right: 20,
        background: color.bg,
        border: `1px solid ${color.border}`,
        borderRadius: 10,
        padding: '12px 20px',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
        zIndex: 1000,
        maxWidth: 400,
        animation: 'slideIn 0.3s ease-out',
      }}
    >
      <span style={{ fontSize: 18 }}>{color.icon}</span>
      <span style={{ color: '#e6eef8', fontSize: 14, flex: 1 }}>{message}</span>
      <button
        onClick={onClose}
        style={{
          background: 'transparent',
          border: 'none',
          color: '#94a3b8',
          cursor: 'pointer',
          padding: '0 4px',
          fontSize: 16,
        }}
      >
        ×
      </button>
    </div>
  );
};
