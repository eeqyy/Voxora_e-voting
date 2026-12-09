# Design System: Garuda Cobalt Burst (Pure Cobalt Arena)

Direction for **E-Voting & Penilaian Juri LKBB Paskibra (SMP & SMA)**, anchored on the official asymmetric ray-burst logo (`#014AAD`) with a zero-gold monochromatic Cobalt-to-Ice palette and chunky geometric display typography.

## Design Read & Liveliness Dials
- **Design Read:** Live competition e-voting, 16:9 stage scoreboard, and mobile jury scoring platform for student supporters (13-22), MCs, and committee admins, in a Modern Cobalt Burst Arena style, dial **ENERGY 3 / RHYTHM 3 / MOTION 2**.
- **Identity Motif:** The **Asymmetric 6-Ray Burst Mark** (`#014AAD`, exact `0° / 45° / 90°` rounded-cap rays with detached upper vertical pill) paired with chunky **Unbounded** display numerals and sticky Scorebug HUD.

## Written Reasons (R-31 Purpose Log)
- **Primary Brand Color (`#014AAD` Cobalt Blue & `#0284C7` Ice Sky, Zero Gold):** Sampled directly from the official brand logo (`#014AAD`, 8.27:1 contrast vs white) with cool porcelain/ice-blue supporting tones and zero gold/yellow accents per brand mandate.
- **Typography (`Unbounded` 700/800/900 + `Plus Jakarta Sans` 400-800):** Wide, chunky `Unbounded` gives headlines, arena numbers, and live timers bold geometric mass matching the thick rounded strokes of the logo, while `Plus Jakarta Sans` keeps school names, forms, and tables effortless to read on 375px mobile screens.
- **Layout & Section Rhythm (`RHYTHM 3`):** Alternates a 7/5 live telemetry Hero, a 2-column Spotlight event board, and a 5/7 sticky-summary + numbered ledger workflow so no two sections repeat a template grid.
- **Radius Hierarchy (`16px` cards, `10px` controls, `7px` tactical plates):** Separates structural surfaces, interactive buttons, and compact bib/status plates without turning every element into pills.
- **Glassmorphism, Shadow & Spotlight Dose Caps:** Frosted blur (`backdrop-filter`) is restricted to the sticky top Scorebug bar; soft elevation shadows mark interactive cards only; React Bits pointer spotlight is subtle (`rgba(1, 74, 173, 0.09)`) so cards respond to cursor movement without neon glow clutter.
- **Light / Dark Theme Toggle:** Daylight Porcelain (`#F4F8FD`) serves outdoor field spectators under sunlight, while Midnight Cobalt (`#040B1A`) serves indoor stage operators and evening sessions.
- **Motion (`MOTION 2`):** Lightweight `IntersectionObserver` scroll-reveal (`240ms`), pointer-tracked card spotlight, and `160-220ms` button press/hover transitions, all disabled automatically under `prefers-reduced-motion: reduce`.

## Core Tokens (`src/styles/tokens.css`)
- **Light (`:root`, `[data-theme="light"]`):** Paper `#F4F8FD`, Recessed `#E7F0FB`, Plate `#FFFFFF`, Ink `#06152D`, Brand Cobalt `#014AAD`, Deep Cobalt `#00337C`, Ice Sky `#0284C7`.
- **Dark (`[data-theme="dark"]`, `[data-surface="night-pour"]`):** Paper `#040B1A`, Recessed `#091631`, Plate `#0B1A38`, Ink `#F2F7FF`, Brand Cobalt `#1E6BF1`, Bright Sky `#38BDF8`.
