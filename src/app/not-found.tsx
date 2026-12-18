/**
 * 404 - shown for any route that doesn't exist.
 */

export default function NotFound() {
  return (
    <div
      className="min-h-screen flex items-center justify-center"
      style={{ backgroundColor: '#f5f7f6', padding: '2rem' }}
    >
      <div style={{ textAlign: 'center', maxWidth: '440px' }}>
        <img
          src="/images/branding/logo.png"
          alt="Smartan Fittech"
          style={{ width: '48px', height: '48px', objectFit: 'contain', margin: '0 auto 1.5rem' }}
        />
        <p className="font-bold" style={{ fontSize: '3rem', color: '#2ecc71', lineHeight: 1 }}>
          404
        </p>
        <h1 className="font-bold" style={{ fontSize: '1.5rem', color: '#0e1f1a', margin: '0.75rem 0 0.5rem' }}>
          Page not found
        </h1>
        <p style={{ color: '#5b7a72', fontSize: '0.95rem', marginBottom: '1.75rem' }}>
          The page you’re looking for doesn’t exist or has moved.
        </p>
        <a
          href="/dashboard"
          className="inline-block font-semibold"
          style={{
            padding: '0.75rem 1.4rem',
            borderRadius: '10px',
            backgroundColor: '#0f4032',
            color: '#ffffff',
            fontSize: '0.9rem',
            textDecoration: 'none',
          }}
        >
          Back to dashboard
        </a>
      </div>
    </div>
  );
}
