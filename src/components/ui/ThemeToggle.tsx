'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

interface ThemeToggleProps {
  defaultDark?: boolean;
  compact?: boolean;
  onDarkHero?: boolean;
}

export function ThemeToggle({
  defaultDark = false,
  compact = false,
  onDarkHero = false,
}: ThemeToggleProps) {
  const [theme, setTheme] = useState<'light' | 'dark'>(defaultDark ? 'dark' : 'light');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const currentAttr = document.documentElement.getAttribute('data-theme');
      if (currentAttr === 'dark' || currentAttr === 'light') {
        setTheme(currentAttr);
        return;
      }
      const saved = window.localStorage.getItem('evoting:theme');
      const resolved = saved === 'dark' || saved === 'light' ? saved : defaultDark ? 'dark' : 'light';
      setTheme(resolved);
      document.documentElement.setAttribute('data-theme', resolved);
    } catch {
      // Ignore storage restrictions
    }
  }, [defaultDark]);

  function handleToggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    try {
      window.localStorage.setItem('evoting:theme', next);
    } catch {
      // Ignore storage restrictions
    }
  }

  const isDark = mounted ? theme === 'dark' : defaultDark;
  const label = isDark ? 'Beralih ke mode terang lapangan' : 'Beralih ke mode gelap arena';

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={label}
      title={label}
      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-[10px] px-3 text-xs font-bold transition-all duration-[160ms] active:translate-y-[1px] ${
        onDarkHero
          ? 'border border-white/25 bg-white/10 text-white hover:bg-white/20'
          : 'border border-rule bg-paper-2 text-ink hover:border-accent hover:bg-paper-3'
      }`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      {!compact ? <span>{isDark ? 'Terang' : 'Gelap'}</span> : null}
    </button>
  );
}
