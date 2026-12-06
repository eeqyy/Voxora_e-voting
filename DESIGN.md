# Design: E-Voting & Penilaian Juri Lomba Paskibra (LKBB)

The locked system. Every Hallmark run reads this first and pages share it. Change it on purpose; the file is the rule.

## System
- Genre: editorial
- Shape of the first page: app screen
- Theme: Formwork (deal 1/3, seed web-e-voting-dan-penilaian-a95c·ee2b2da4·2026-12-06·r0)
- Axes: mid/display-condensed/warm · posture: restrained

## Tokens
`src/app/tokens.css` is the source of truth. The core cast-concrete palette, typography, and geometry roles:
```css
:root {
  color-scheme: light;
  --color-paper: oklch(74% 0.008 80); --color-paper-2: oklch(69% 0.009 80); --color-paper-3: oklch(64% 0.01 80);
  --color-plate: oklch(82% 0.007 80); --color-plate-ink: oklch(95% 0.006 80);
  --color-ink: oklch(18% 0.005 270); --color-ink-2: oklch(28% 0.006 80); --color-muted: oklch(31.5% 0.008 80);
  --color-rule: oklch(64% 0.01 80);
  --color-accent: oklch(66% 0.21 38); --color-accent-ink: oklch(18% 0.005 270); --color-focus: oklch(42% 0.15 38);
  --color-accent-deep: oklch(48% 0.17 38);
  --color-error: oklch(52% 0.19 27); --color-success: oklch(50% 0.12 150);
  --texture-opacity: 0.05;
  --font-display: "Oswald", ui-sans-serif, sans-serif;
  --font-body: "Archivo", ui-sans-serif, sans-serif;
  --font-outlier: "Archivo Narrow", ui-sans-serif, sans-serif;
  --radius-card: 0; --radius-pill: 0; --rule-hair: 1px; --rule-bar: 3px;
  --shadow-card: 6px 6px 0 var(--color-ink);
  --tracking-display: -0.005em; --display-weight: 700;
}
```
The spacing scale (`--space-3xs`..`--space-4xl`), type scale (`--text-xs`..`--text-3xl`), easings, and durations live in `src/app/tokens.css`.
- **Display (`--font-display`):** Oswald 700, uppercase, `--tracking-display`, line-height `1.0`–`1.05`. Never lowercase or light weight.
- **Body (`--font-body`):** Archivo 400 and 500, `16px`+, line-height `1.5`, untracked sentence case for labels/captions/table heads.
- **Figures (`--font-outlier`):** Archivo Narrow 500 with `font-variant-numeric: tabular-nums` for vote totals, countdowns, jury scores, prices, and contingent numbers (`#01`).
- **Photography:** Hard monochrome (`saturate(0) contrast(1.35) brightness(1.08)`) inside square `2px solid var(--color-ink)` frames; safety orange stays the single chromatic signal (<5% of screen area).

## Controls
- **Primary action:** Safety orange (`--color-accent`) with `--color-accent-ink` text, `0` radius, `3px` hard bottom ledge (`0 3px 0 var(--color-accent-deep)`) that depresses `3px` on `:active`. Oswald 700 uppercase.
- **Secondary action & Inputs:** `--color-paper-2` fill, `2px solid var(--color-ink)` border, `0` radius, pressed-in shadow (`inset 0 2px 3px`).
- **Cards / Plates:** `--color-plate` background, `--rule-bar` (`3px`) solid `--color-ink` border, hard `--shadow-card` (`6px 6px 0 var(--color-ink)`), zero blur, zero rounded corners.
- **Interactive states:** Instant `:focus-visible` (`2px solid var(--color-focus)`, `outline-offset: 2px`), clear `:disabled` and loading states, zero `transition: all`.

## Motion
- Character: still / severe (`--dur-micro: 120ms` on `--ease-out`). Controls press in immediately; state lands without ambient drift or scroll animations. Under `prefers-reduced-motion: reduce`, all transitions and animations settle immediately.

## Screen State Behavior
- **Public Voting (`/` and `/vote/[slug]`):** Mobile-first (`360px–430px`) Cast surface. Division switcher (`SMP` | `SMA`) separates categories and contingents cleanly. When `is_frozen = true`, vote counts and sort-by-votes are replaced with locked indicators while free and QRIS vote CTAs remain active until `voting_end_at`. When closed/unopened, countdown banner switches to high-contrast status badge and disables vote submission.
- **Admin & Multi-HP Jury Scoring (`/admin/*`):** Cast surface with large tap targets, `inputmode="numeric"` score plates, `0/4`–`4/4` completion badges, `localStorage` unsaved-draft indicator, and blocking conflict modal when `expected_updated_at` mismatches another companion device.

## Variants
- **Night Pour (`[data-surface="night-pour"]`) — `/leaderboard/[slug]`:** Full-viewport 16:9 (`1920x1080`) stage projector surface for dark venues. Overrides `:root` tokens inside `[data-surface="night-pour"]` (and `color-scheme: dark`):
  ```css
  [data-surface="night-pour"] {
    color-scheme: dark;
    --color-paper: oklch(27% 0.006 270);
    --color-paper-2: oklch(23% 0.006 270);
    --color-paper-3: oklch(20% 0.006 270);
    --color-plate: oklch(32% 0.006 270);
    --color-plate-ink: oklch(95% 0.006 80);
    --color-ink: oklch(95% 0.006 80);
    --color-ink-2: oklch(86% 0.006 80);
    --color-muted: oklch(72% 0.008 80);
    --color-rule: oklch(38% 0.008 270);
    --color-accent: oklch(70% 0.21 40);
    --color-accent-ink: oklch(18% 0.005 270);
    --color-accent-deep: oklch(52% 0.18 40);
    --color-focus: oklch(78% 0.18 40);
    --shadow-card: 6px 6px 0 oklch(12% 0.005 270);
  }
  ```
  Grain texture is screened over the dark surface; Freeze Mode masks podium numbers, bar graphs, and replaces the bottom ticker with neutral static copy; Realtime disconnect displays a non-destructive reconnecting corner banner while preserving last known standings.

## Exports
`src/app/tokens.css` (Tailwind v4 `@theme static` design utilities + `:root` scale + `[data-surface="night-pour"]` overrides), `src/app/base.css` (imported as `layer(base)`), and `src/app/globals.css` (`@import "tailwindcss";` + `@import "./tokens.css";` + `@import "./base.css" layer(base);`, paired with `Oswald`, `Archivo`, `Archivo Narrow` Google Fonts in `src/app/layout.tsx`).
