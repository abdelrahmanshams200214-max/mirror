'use client';

export interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Root error boundary rendered outside NextIntlClientProvider (ADR-13).
 * Explicitly exempt from mirror/no-hardcoded-jsx-text; never renders error.message or stack.
 */
export default function GlobalError({ reset }: GlobalErrorProps) {
  return (
    <html lang="ar" dir="rtl">
      <body
        style={{
          margin: 0,
          minHeight: '100dvh',
          backgroundColor: '#0a0d11',
          color: '#e9eff7',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
        }}
      >
        <main
          style={{
            width: '100%',
            maxWidth: '480px',
            backgroundColor: '#12171f',
            border: '1px solid #1e2631',
            borderRadius: '16px',
            padding: '24px',
          }}
        >
          <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>
            تعذّر عرض التطبيق
          </h1>
          <p
            style={{
              marginTop: '8px',
              marginBottom: '16px',
              fontSize: '14px',
              color: '#94a1b1',
              lineHeight: 1.7,
            }}
          >
            حدث خلل غير متوقع. بياناتك المحلية محفوظة ولم تُمس.
          </p>
          <p
            dir="ltr"
            lang="en"
            style={{
              marginTop: 0,
              marginBottom: '20px',
              fontSize: '14px',
              color: '#7b8798',
              lineHeight: 1.5,
            }}
          >
            Unable to display the application. Your local records remain intact.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              minHeight: '48px',
              minWidth: '48px',
              padding: '12px 20px',
              borderRadius: '12px',
              border: 'none',
              backgroundColor: '#4cc98d',
              color: '#0a0d11',
              fontSize: '14px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            إعادة المحاولة · Try again
          </button>
        </main>
      </body>
    </html>
  );
}
