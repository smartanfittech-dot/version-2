import type { Metadata } from 'next';
import { Inter, Poppins, IBM_Plex_Sans, IBM_Plex_Mono } from 'next/font/google';
import '@/styles/tokens.css';
import './globals.css';

// Poppins: version 1's typeface. Still applied app-wide so the /dashboard
// screens are untouched while version 2 is built alongside them.
const poppins = Poppins({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-poppins',
  display: 'swap',
});

/*
 * IBM Plex: version 2's single family, per docs/DESIGN.md. Plain technical
 * shapes suit clinical data, and its TABULAR FIGURES keep sets, reps and
 * percentages aligned in columns - which is the actual reason for the choice,
 * not the look.
 *
 * Both are self-hosted by next/font, so neither costs a CDN request.
 */
const plexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex-sans',
  display: 'swap',
});

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-plex-mono',
  display: 'swap',
});

/** Inter: the dashboard's typeface, per the Smartan Rehab wireflow. */
const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Smartan Rehab - Recovery. Guided. Measured.',
  description: 'A standalone rehabilitation platform connecting doctors, physios, and patients.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${poppins.variable} ${plexSans.variable} ${plexMono.variable}`}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
