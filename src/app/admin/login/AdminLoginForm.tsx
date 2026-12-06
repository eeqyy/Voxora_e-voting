'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserSupabase } from '@/lib/supabase/client';

interface AdminLoginFormProps {
  nextPath: string;
  initialError?: string | null;
}

export function AdminLoginForm({ nextPath, initialError = null }: AdminLoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const normalizedEmail = email.trim();
    if (!normalizedEmail || !password) {
      setErrorMessage('Masukkan email dan kata sandi panitia terlebih dahulu.');
      return;
    }

    setIsSubmitting(true);

    try {
      const supabase = createBrowserSupabase();
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        setErrorMessage('Email atau kata sandi tidak valid, atau akun belum terdaftar.');
        setIsSubmitting(false);
        return;
      }

      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMessage('Gagal terhubung ke layanan autentikasi. Coba beberapa saat lagi.');
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
      {errorMessage ? (
        <div
          role="alert"
          className="border-2 border-error bg-paper-2 px-3 py-2.5 text-sm font-medium text-error"
        >
          {errorMessage}
        </div>
      ) : null}

      <div>
        <label htmlFor="admin-email" className="block text-sm font-medium text-ink">
          Email panitia
        </label>
        <input
          id="admin-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={isSubmitting}
          placeholder="panitia@paskibra.id"
          className="mt-1.5 w-full min-h-[44px] rounded-none border-2 border-ink bg-paper-2 px-3 py-2 text-md text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        />
      </div>

      <div>
        <label htmlFor="admin-password" className="block text-sm font-medium text-ink">
          Kata sandi
        </label>
        <div className="mt-1.5 flex items-stretch gap-2">
          <input
            id="admin-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={isSubmitting}
            placeholder="Masukkan kata sandi"
            className="min-w-0 flex-1 min-h-[44px] rounded-none border-2 border-ink bg-paper-2 px-3 py-2 text-md text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={isSubmitting}
            aria-pressed={showPassword}
            className="btn btn--secondary min-h-[44px] min-w-[44px] shrink-0 px-3 text-xs normal-case hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
          >
            {showPassword ? 'Sembunyi' : 'Lihat'}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        aria-disabled={isSubmitting}
        className="btn btn--primary w-full min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-[3px] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? 'Memverifikasi sesi...' : 'Masuk Dashboard Admin'}
      </button>
    </form>
  );
}
