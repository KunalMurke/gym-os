# Design System — GYM OS

## 1. Creative Direction
- **Aesthetic**: Athletic Futurism + Cinematic Luxury + Financial Intelligence.
- **Principles**: Precision over decoration; dark-first industrial metallic surfaces with surgical Volt accents; editorial numerical clarity; zero generic admin-template look (no Bootstrap/MUI card grids, no rainbow gradients, no heavy neon bloom).
- **Platform Parity**: Designed mobile-first for single-handed owner workflows on the gym floor, expanding seamlessly into asymmetrical bento-grid desktop views.

## 2. Color Tokens
### Core Brand & Dark Theme (Default)
| Token | Hex | Role |
|---|---|---|
| `obsidian` | `#090B0A` | Primary canvas background |
| `carbon` | `#171C18` | Elevated surface / panel base |
| `volt` | `#C6FF38` | Primary high-contrast action & key focal indicator |
| `ice` | `#F4F6F1` | Primary text & crisp foreground contrast |
| `titanium` | `#818B82` | Muted text, hairlines, secondary labels |

### Light Theme (Separately Designed)
- Warm mineral/stone off-white canvas (derived from `#F4F6F1` Ice), crisp charcoal ink (`#090B0A` Obsidian), brushed-slate borders, and dark-accessible Volt/olive-lime accent variants so contrast remains WCAG AA+ without eye strain.

### Semantic Status Tokens (Accessible in Both Themes)
- **Success (Paid / Verified / Active)**: Crisp emerald/mint (`#22C55E` dark / `#15803D` light).
- **Pending (Due Soon / Partial / Awaiting Webhook)**: Amber-gold (`#F59E0B` dark / `#B45309` light).
- **Warning (Unverified Record / Consent Missing)**: Warm copper-orange (`#FB923C` dark / `#C2410C` light).
- **Error (Overdue / Failed / Opted Out)**: Signal crimson (`#EF4444` dark / `#B91C1C` light).

*Multi-tenant gym branding overrides secondary accent/logo slots safely while preserving semantic status legibility.*

## 3. Typography
- **Display**: `Space Grotesk` — headlines, section titles, large financial KPI numerals (`tabular-nums`).
- **Interface**: `Inter` — tables, forms, dense financial ledgers, WhatsApp inbox, mobile controls (`tabular-nums` for all `₹` amounts).
- **Licensing Note**: Verify SIL Open Font License (OFL) bundling/self-hosting vs Google Fonts during Phase 1 setup.

## 4. Layout, Components & Signature Visuals
- **Consumer-First Minimalism + Athletic Futurism**: Clean tonal surface layering (`bg-canvas`, `bg-surface`, `bg-surface-elevated`) with minimal borders, generous whitespace, and plain business English.
- **Responsive Navigation**: Mobile bottom bar (`Home`, `Members`, `Payments`, `WhatsApp`, `More`); collapsible desktop sidebar (`Home`, `Members` with grouped `Plans & renewals`, `Payments`, `WhatsApp`, `Automations`, `Reports`, `Settings`).
- **Home Dashboard Hierarchy**:
  - Compact personal greeting with gym branding.
  - Four primary metrics (`Collections this month`, `Active members`, `Pending payments`, `Expiring this week`) with honest unavailable states when not derivable.
  - Two prominent quick actions (`Add Member`, `Record Payment`).
  - `Today's tasks` queue (overdue, instalments, unread WhatsApp, to verify) with Digital Membership Card preview.
  - Compact automatic-reminders summary strip.
- **Detailed Views**: Detailed Recharts revenue analytics and date-range filters live under `Reports`; detailed reminder eligibility and job states live under `Automations`.
- **Micro-Interactions & States**: Subtle Motion transitions and counters respecting `prefers-reduced-motion`. Explicit designed states for Loading (skeletons), Empty, Error, and Success.

## 5. Cinematic Experience Specification (Deferred to Phase 7)
- **Scope**: First-time visits and Sales Demo Mode only.
- **Contents**: Commercially licensed real gym footage + animated display typography + custom Three.js / React Three Fiber metallic brand object.
- **Guardrails**: Muted by default, immediately skippable, lazy-loaded (never blocks dashboard access or initial bundle), static fallback image + `prefers-reduced-motion` bypass. Zero unlicensed or paid media.

## 6. Resolved Asset & Typography Decisions
- **Typography**: Self-host SIL OFL `Space Grotesk` and `Inter` (e.g., via `@fontsource` WOFF2 packages) where practical, with safe system fallbacks.
- **Cinematic Footage**: Commercially licensed / verified-free gym footage will be selected during the dedicated cinematic phase (Phase 7).
