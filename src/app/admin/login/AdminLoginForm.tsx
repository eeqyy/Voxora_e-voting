'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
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
          className="rounded-[10px] border border-error/50 bg-paper-2 px-3.5 py-3 text-sm font-medium text-error"
        >
          {errorMessage}
        </div>
      ) : null}

      <div>
        <label htmlFor="admin-email" className="block text-sm font-semibold text-ink">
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
          className="mt-1.5 min-h-[46px] w-full rounded-[10px] border border-rule bg-paper px-3.5 py-2 text-sm text-ink placeholder:text-muted focus:border-accent disabled:cursor-not-allowed disabled:opacity-60"
        />
      </div>

      <div>
        <label htmlFor="admin-password" className="block text-sm font-semibold text-ink">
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
            className="min-h-[46px] min-w-0 flex-1 rounded-[10px] border border-rule bg-paper px-3.5 py-2 text-sm text-ink placeholder:text-muted focus:border-accent disabled:cursor-not-allowed disabled:opacity-60"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={isSubmitting}
            aria-pressed={showPassword}
            className="btn btn--secondary min-h-[46px] shrink-0 px-3 text-xs"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{showPassword ? 'Sembunyi' : 'Lihat'}</span>
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        aria-disabled={isSubmitting}
        className="btn btn--primary min-h-[48px] w-full text-sm font-bold"
      >
        <LockKeyhole className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{isSubmitting ? 'Memverifikasi sesi...' : 'Masuk Dashboard Admin'}</span>
      </button>
    </form>
  );
}
