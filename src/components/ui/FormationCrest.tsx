import type { Division } from '@/types/domain';
import { BrandLogo } from '@/components/ui/BrandLogo';

interface FormationCrestProps {
  displayNumber: number;
  division: Division;
  schoolName: string;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Geometric Cobalt Burst emblem used as an honest placeholder when a contingent
 * photo has not been uploaded yet (R-23), strictly derived from #014AAD (zero gold).
 */
export function FormationCrest({
  displayNumber,
  division,
  schoolName,
  size = 'md',
}: FormationCrestProps) {
  const padded = `#${String(displayNumber).padStart(2, '0')}`;
  const initials = schoolName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');

  const sizeClasses =
    size === 'lg'
      ? 'p-4 gap-1.5'
      : size === 'sm'
        ? 'p-2 gap-0.5'
        : 'p-3 gap-1';

  return (
    <div
      className={`relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#031536] via-[#013886] to-[#014AAD] text-white select-none ${sizeClasses}`}
    >
      <BrandLogo
        className="pointer-events-none absolute -right-4 -bottom-3 h-24 w-auto text-[#7DD3FC] opacity-15"
      />

      <span className="relative z-10 rounded-[6px] border border-white/20 bg-white/12 px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#BAE6FD]">
        {division} · {padded}
      </span>
      <span
        className={`figure relative z-10 font-extrabold leading-none text-white ${
          size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-lg' : 'text-2xl'
        }`}
      >
        {initials || padded}
      </span>
      {size !== 'sm' ? (
        <span className="relative z-10 text-[10px] font-medium text-blue-100/85">
          Foto belum diunggah
        </span>
      ) : null}
    </div>
  );
}
