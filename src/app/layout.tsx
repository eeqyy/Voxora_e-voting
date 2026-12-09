import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, Unbounded } from 'next/font/google';
import '@/styles/globals.css';

const unbounded = Unbounded({
  subsets: ['latin'],
  weight: ['700', '800', '900'],
  variable: '--font-unbounded',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'Garuda Arena | E-Voting & Klasemen Resmi LKBB Paskibra',
    template: '%s | Garuda Arena LKBB',
  },
  description:
    'Platform E-Voting Publik Hybrid (SMP & SMA), Papan Klasemen Panggung 16:9 Real-Time, dan Rekap Penilaian Juri Lomba Paskibra.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#014AAD' },
    { media: '(prefers-color-scheme: dark)', color: '#040B1A' },
  ],
};

const themeInitScript = `(function(){try{var s=localStorage.getItem('evoting:theme');var d=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.setAttribute('data-theme',s==='dark'||s==='light'?s:d);}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      suppressHydrationWarning
      className={`${unbounded.variable} ${plusJakarta.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-dvh bg-paper text-ink antialiased">{children}</body>
    </html>
  );
}
