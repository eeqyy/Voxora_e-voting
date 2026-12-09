interface BrandLogoProps {
  className?: string;
  decorative?: boolean;
  label?: string;
}

/**
 * Exact geometric vector mark of the official #014AAD asymmetric 6-ray burst logo
 * (measured directly from the 437x336 brand mark with 31px rounded-cap strokes).
 */
export function BrandLogo({
  className = 'h-7 w-auto',
  decorative = true,
  label = 'Logo Garuda Arena',
}: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 437 336"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={decorative ? 'true' : undefined}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
    >
      <path
        d="M23.5 154H411.5M276.5 21.5V92.5M276.5 154V314.5M178.5 56L358.5 236M169.5 261L411.5 19"
        stroke="currentColor"
        strokeWidth="31"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
