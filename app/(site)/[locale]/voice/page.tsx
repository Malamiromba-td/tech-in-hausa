
import type { Metadata } from 'next';
import VoiceClient from './VoiceClient';

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL || 'https://techinhausa.org';

export const metadata: Metadata = {
  title: 'VOX – Hausa Text to Speech',

  description:
    'Turn Hausa text into speech with VOX. Listen to your audio and download it.',

  metadataBase: new URL(siteUrl),

  alternates: {
    canonical: '/voice',
  },

  openGraph: {
    title: 'VOX – Hausa Text to Speech',
    description:
      'Generate and download Hausa voice recordings with VOX.',
    url: '/voice',
    siteName: 'TechInHausa',
    type: 'website',
    locale: 'en_NG',
    images: [
      {
        url: '/voice-og.png',
        width: 1200,
        height: 630,
        alt: 'VOX – Hausa Text to Speech',
      },
    ],
  },

  twitter: {
    card: 'summary_large_image',
    title: 'VOX – Hausa Text to Speech',
    description:
      'Turn your Hausa script into audio.',
    images: ['/voice-og.png'],
  },

  robots: {
    index: true,
    follow: true,
  },
};

export default function VoicePage() {
  return <VoiceClient />;
}
