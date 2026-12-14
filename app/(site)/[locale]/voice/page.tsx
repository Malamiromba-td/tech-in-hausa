
import type { Metadata } from 'next';
import VoiceClient from './VoiceClient';

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL || 'https://techinhausa.org';

export const metadata: Metadata = {
  title: 'VOX – Rubutu zuwa Murya da Hausa',

  description:
    'Maida rubutunka na Hausa zuwa murya cikin sauƙi da VOX. Rubuta, samar da sauti, saurara kuma sauke sautinka.',

  metadataBase: new URL(siteUrl),

  alternates: {
    canonical: '/voice',
  },

  openGraph: {
    title: 'VOX – Ka Maida Rubutu Zuwa Murya',
    description:
      'Gwada VOX: Kayan aiki kyauta don maida rubutun Hausa zuwa murya.',
    url: '/voice',
    siteName: 'TechInHausa',
    type: 'website',
    locale: 'ha_NG',
    images: [
      {
        url: '/voice-og.png',
        width: 1200,
        height: 630,
        alt: 'VOX – Rubutu zuwa Murya',
      },
    ],
  },

  twitter: {
    card: 'summary_large_image',
    title: 'VOX – Rubutu zuwa Murya',
    description:
      'Maida rubutunka na Hausa zuwa murya cikin sauƙi.',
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
