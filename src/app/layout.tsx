import type { Metadata } from 'next';
import { Archivo, Archivo_Narrow, Oswald } from 'next/font/google';
import './globals.css';

const oswald = Oswald({
  subsets: ['latin'],
  weight: '700',
  variable: '--font-oswald',
});

const archivo = Archivo({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-archivo',
});

const archivoNarrow = Archivo_Narrow({
  subsets: ['latin'],
  weight: '500',
  variable: '--font-archivo-narrow',
});

export const metadata: Metadata = {
  title: 'E-Voting & Penilaian Juri LKBB Paskibra',
  description: 'Sistem E-Voting Publik Hybrid dan Penilaian Dewan Juri Lomba Paskibra (SMP & SMA)',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${oswald.variable} ${archivo.variable} ${archivoNarrow.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
