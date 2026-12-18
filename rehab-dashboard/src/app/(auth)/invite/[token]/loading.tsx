/**
 * Shown while the invitation is being checked.
 *
 * Verifying a token costs two sequential round-trips to Google - the Firestore
 * lookup, then the Auth lookup that needs the email it returns - which is
 * roughly half a second even warm. Without this file Next has nothing to send
 * until both finish, so the browser paints white for that whole time.
 *
 * Next streams this immediately and swaps in the real page when it resolves,
 * so the invitee sees the branded panel and a form-shaped skeleton at once.
 */

const BORDER = '#e2eae7';
const SHIMMER = '#eef3f1';

function Line({ width, height = '1rem' }: { width: string; height?: string }) {
  return (
    <div
      style={{
        width,
        height,
        borderRadius: '6px',
        backgroundColor: SHIMMER,
        animation: 'invitePulse 1.4s ease-in-out infinite',
      }}
    />
  );
}

function Box() {
  return (
    <div
      style={{
        width: '100%',
        height: '3.1rem',
        borderRadius: '10px',
        border: `1px solid ${BORDER}`,
        backgroundColor: '#fbfdfc',
        animation: 'invitePulse 1.4s ease-in-out infinite',
      }}
    />
  );
}

export default function Loading() {
  return (
    <div style={{ maxWidth: '26rem' }} aria-busy="true" aria-label="Checking your invitation">
      {/* Keyframes inline: this file must not wait on a stylesheet either. */}
      <style>{`@keyframes invitePulse { 0%,100% { opacity: 1 } 50% { opacity: 0.55 } }`}</style>

      <div style={{ display: 'grid', gap: '0.6rem', marginBottom: '1.6rem' }}>
        <Line width="72%" height="2rem" />
        <Line width="90%" height="0.95rem" />
      </div>

      <div style={{ display: 'grid', gap: '1rem' }}>
        {['Email', 'Your name', 'Password', 'Confirm password'].map((label) => (
          <div key={label} style={{ display: 'grid', gap: '0.4rem' }}>
            <Line width="6.5rem" height="0.8rem" />
            <Box />
          </div>
        ))}
      </div>

      <div
        style={{
          width: '100%',
          height: '3.2rem',
          borderRadius: '10px',
          marginTop: '1.5rem',
          backgroundColor: '#0f4032',
          opacity: 0.35,
          animation: 'invitePulse 1.4s ease-in-out infinite',
        }}
      />
    </div>
  );
}
