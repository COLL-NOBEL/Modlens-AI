export const LoadingSkeleton = () => {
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
          <div
            style={{
              width: 200,
              height: 28,
              background: '#0a1628',
              borderRadius: 6,
              animation: 'pulse 1.5s infinite',
            }}
          />
          <div
            style={{
              width: 140,
              height: 36,
              background: '#0a1628',
              borderRadius: 8,
              animation: 'pulse 1.5s infinite',
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
          {/* Summary skeleton */}
          <div
            style={{
              flex: 1,
              minWidth: 320,
              padding: 18,
              borderRadius: 12,
              background: '#071022',
              border: '2px solid rgba(255,255,255,0.04)',
            }}
          >
            <div
              style={{
                width: 100,
                height: 24,
                background: '#0a1628',
                borderRadius: 6,
                marginBottom: 16,
                animation: 'pulse 1.5s infinite',
              }}
            />
            <div
              style={{
                width: '100%',
                height: 16,
                background: '#0a1628',
                borderRadius: 6,
                marginBottom: 10,
                animation: 'pulse 1.5s infinite',
              }}
            />
            <div
              style={{
                width: '90%',
                height: 16,
                background: '#0a1628',
                borderRadius: 6,
                marginBottom: 10,
                animation: 'pulse 1.5s infinite',
              }}
            />
            <div
              style={{
                width: '80%',
                height: 16,
                background: '#0a1628',
                borderRadius: 6,
                marginBottom: 10,
                animation: 'pulse 1.5s infinite',
              }}
            />
            <div
              style={{
                marginTop: 20,
                display: 'flex',
                gap: 8,
              }}
            >
              <div
                style={{
                  width: 100,
                  height: 32,
                  background: '#0a1628',
                  borderRadius: 10,
                  animation: 'pulse 1.5s infinite',
                }}
              />
              <div
                style={{
                  width: 100,
                  height: 32,
                  background: '#0a1628',
                  borderRadius: 10,
                  animation: 'pulse 1.5s infinite',
                }}
              />
            </div>
          </div>

          {/* Slang skeleton */}
          <div
            style={{
              width: 220,
              padding: 18,
              borderRadius: 12,
              background: '#071022',
              border: '2px solid rgba(255,255,255,0.04)',
            }}
          >
            <div
              style={{
                width: 120,
                height: 20,
                background: '#0a1628',
                borderRadius: 6,
                marginBottom: 16,
                animation: 'pulse 1.5s infinite',
              }}
            />
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                style={{
                  width: '100%',
                  height: 48,
                  background: '#0a1628',
                  borderRadius: 10,
                  marginBottom: 8,
                  animation: 'pulse 1.5s infinite',
                }}
              />
            ))}
          </div>

          {/* Comments skeleton */}
          <div
            style={{
              width: 220,
              padding: 18,
              borderRadius: 12,
              background: '#071022',
              border: '2px solid rgba(255,255,255,0.04)',
            }}
          >
            <div
              style={{
                width: 120,
                height: 20,
                background: '#0a1628',
                borderRadius: 6,
                marginBottom: 16,
                animation: 'pulse 1.5s infinite',
              }}
            />
            {[1, 2].map((i) => (
              <div
                key={i}
                style={{
                  width: '100%',
                  height: 48,
                  background: '#0a1628',
                  borderRadius: 10,
                  marginBottom: 8,
                  animation: 'pulse 1.5s infinite',
                }}
              />
            ))}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: 12,
            justifyContent: 'space-between',
            marginTop: 18,
          }}
        >
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              style={{
                flex: 1,
                height: 44,
                background: '#0a1628',
                borderRadius: 10,
                animation: 'pulse 1.5s infinite',
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
