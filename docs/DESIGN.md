# Klypwise — Design Brief & Design System

Source of truth for all UI work from M2 onward. The approved mockups are in `design/mockups/` (Beranda, Pilih rentang, Editor, Token). Where this file and a mockup disagree on a measurement, the mockup wins; tell the owner and update this file.

## 1. Product feel

Klypwise helps clippers turn a long livestream into a campaign-ready vertical clip quickly. The interface should feel like a **precise tool**, not a dashboard: dark, calm, dense but breathable, keyboard-friendly, fast.

References (what we borrow): **Linear** (restraint, elegant dark, tidy navigation), **CapCut Desktop** (one editing workspace: preview + tool panel + timeline), **Notion** (organized, flexible information), **Raycast** (speed, compact controls, `Ctrl K`), **Arc** (efficient sidebar, smooth feel).

### Principles
1. **One main task per screen.** The primary action is obvious and there is only one.
2. **Time and numbers are first-class.** Timecodes, durations, sizes and ETAs use the mono font, aligned, never truncated.
3. **Progress is always honest and visible** (stage, percent, ETA, what the user can do).
4. **Keyboard first, mouse friendly.** Every frequent action has a shortcut and appears in the command palette.
5. **Restraint.** The lime accent marks the primary action and the active state only.
6. **Plain Indonesian.** Short sentences; say what happened, what the app did, what to do next.

### Anti-slop rules (reviewers will reject violations)
No gradient washes, glows or glassmorphism; no purple/blue "AI" palette; no emoji as icons; no icon-in-a-circle feature grids; no card-inside-card nesting; no left-border accent cards; no centered marketing hero inside the app; no decorative illustrations; no more than one accent color; no placeholder lorem ipsum (use real project data); no inconsistent radii/spacings (tokens only); no shadows except on floating layers.

## 2. Brand

- Name: **Klypwise**. Mark: bold **K** with a lime **diamond** nested in the notch.
- Vector geometry (viewBox `0 0 296 348`, measured from the supplied artwork; re-trace from the original files in `design/brand/source/` if available):
  - K path: `M0 0H72V123L195 0H296L123 173L296 348H195L72 225V348H0Z`
  - Diamond polygon: `217,109 283,174 217,239 152,174`
- Colors (sampled exact values from `design/brand/source/*.png` and stored in `design/brand/tokens.json`): K on light = near-black `#17191F`; K on dark = off-white `#F4F3EF`; diamond = lime `#A6E56D`; tile fill = `#12131D`.
- App tile: dark rounded square (`#12131D`, radius ≈ 22% of the side), off-white `#F4F3EF` K, lime `#A6E56D` diamond (`design/brand/klypwise-tile.svg`). Use the tile for the app icon, installer and window icon; the bare mark (`design/brand/klypwise-mark.svg`) for the sidebar (22 px) next to the wordmark "Klypwise" (Inter 600, 14 px).
- Minimum sizes: mark 16 px, tile 16 px. Clear space = the diamond's width. Never recolor, outline, add gradients/glows, rotate or stretch.
- Other logo variants (lockups etc.) live in `design/brand/source/`; use them only where the owner approves.

## 3. Tokens (dark is the primary and only shipped theme; structure tokens so a light theme can be added later)

### Color
| Token | Value | Use |
|-------|-------|-----|
| `bg` | `#0D0E11` | window background, inputs inside panels |
| `sidebar` | `#101216` | sidebar, tool rail |
| `surface` | `#14161A` | panels, list rows, cards |
| `raised` | `#1B1E23` | buttons, chips, active nav item |
| `border-subtle` | `#1D2025` | dividers |
| `border` | `#262A31` | input/button borders |
| `text` | `#E8E9EC` | primary text |
| `text-muted` | `#8A8F99` | secondary text, labels |
| `accent` | `#A6E56D` | primary button, active/selected, positive state |
| `accent-weak` | accent at 14–20% alpha | range fills, selection |
| `on-accent` | `#0D0E11` | text on accent |
| `danger` | `#F0716B` (proposed) | errors, destructive |
| `warning` | `#E9B44C` (proposed) | warnings |
| `info` | `#6DB3F2` (proposed) | neutral notices |

Approximate contrast (verify with a unit test): `text-muted` on `bg` ≈ 6:1, on `surface` ≈ 5.6:1; `accent` on `bg` and `on-accent` on `accent` ≈ 13:1. All text must be ≥ 4.5:1 (≥ 3:1 for large text and UI borders that carry meaning).

### Typography
Inter (400/500/600) for UI; JetBrains Mono (400/500) for timecodes, sizes, IDs. Scale (px/line-height): 11/16, 12/16, 13/20 (body), 14/20, 16/24, 20/28, 24/32. Titles 600, labels 500. Tabular numbers on for all numeric UI.
**Fonts are bundled** as local woff2 files (OFL; license files shipped). No Google Fonts or any external request (the CSP forbids it and the app must work offline).

### Spacing, shape, elevation, motion
- 4 px grid: 4, 8, 12, 16, 24, 32, 48, 56.
- Radius: 6 (chips, small inputs), 8 (buttons, inputs), 10–12 (panels, list groups), full only for status dots.
- Control heights: 28 compact, 32 default, 38 form input, 44 hero input.
- Elevation: none by default (use borders). Floating layers only: `0 8px 24px rgba(0,0,0,.4)` + 1 px `border`.
- Motion: 120 ms (hover/press), 180 ms (panels, dialogs), `cubic-bezier(.2,.8,.2,1)`. Respect `prefers-reduced-motion` (replace movement with instant/fade).

## 4. Layout & window
- Minimum window 1024×640. App shell: sidebar 216 px (collapsible to 56 px icon rail, state persisted) + main; header 52 px inside the main area where needed.
- Editor: top bar 52 px, left tool rail 72 px, right inspector 300 px, bottom timeline 150 px (resizable 120–280), center preview with the 9:16 frame.
- Content max widths: lists 900 px, forms 640 px.

## 5. Iconography
One stroke icon set, 1.5 px stroke, 16/20 px: **Lucide** (`lucide-react`, ISC license, exact-pinned, tree-shaken). No filled/emoji icons. Every icon-only button has an accessible name and tooltip.

## 6. Components (all states: default, hover, pressed, focus-visible, disabled, loading, error where relevant)
Button (primary/secondary/ghost/danger; 28/32/40/44), IconButton, Input, **TimecodeInput** (mono, accepts `1:02:03`, `62:03`, `3723`, optional `.s`; ↑/↓ nudge; validates range), Select, Slider (accent fill), Switch, Checkbox, Chip/StatusBadge, Tabs/SegmentedControl, ListRow (thumbnail, title, meta, status, actions), Panel, Dialog (focus trap, Esc closes), Popover/Menu, Tooltip, Toast, **Banner** (error/warning/info with title, plain message, actions, "Salin detail", collapsible "Detail teknis"), **OperationPanel** (stage list ✓/●/○, overall bar, percent, ETA range, rate, Batal), EmptyState, Skeleton, Kbd, **CommandPalette** (`Ctrl K`), Timeline (playhead, in/out handles, handle regions, filmstrip), Player frame, Toolbar.

## 7. Screens
Mocked and approved (see `design/mockups/`): **Beranda** (paste bar + recent projects), **Pilih rentang** (player, range bar, timecode inputs, estimate), **Editor** (tool rail, 9:16 preview with live captions, inspector, timeline, Ekspor). To be mocked before implementation (ask the owner): operation/progress panel, **Hasil klip** (library of exported clips with open/play/delete), template manager and template editor, **Checklist & Ekspor** (rules with ✓/✗/⚠, post-text copy, export dialog), Pembaruan komponen, Diagnostik, Pengaturan, Tentang, first-run notice, empty and error states.
Navigation (sidebar): Proyek, Hasil klip, Template, Pengaturan; system items (Pembaruan komponen, Diagnostik, Tentang) live under Pengaturan. Bottom of the sidebar: component/health dot.

## 8. Interaction & keyboard
Central shortcut registry with conflict detection; each shortcut also appears in the command palette and tooltips. Global: `Ctrl K` palette, `Ctrl N` new project, `Ctrl ,` settings. Editor (contextual): Space, ←/→ frame, Shift+←/→ 1 s, I/O set in/out, Ctrl+Z / Ctrl+Shift+Z, Home/End. Focus ring: 2 px accent outline, 2 px offset; visible on keyboard focus only.

## 9. States
- **Empty:** one sentence of what this is, one primary action, no illustration.
- **Loading:** skeletons that match the final layout; never layout-shift; spinners only for < 1 s waits.
- **Long operations:** OperationPanel with stage, percent, ETA range (rounding rules in PROGRESS_AND_ETA §5), cancel; also a compact activity chip in the header.
- **Errors:** Banner with plain Indonesian, next action, "Salin detail", link to Diagnostik. Network problems are neutral (not red) with Retry.

## 10. Copy & tone (Indonesian)
Use "kamu". Sentence case. Short verbs ("Cek link", "Lanjut ke unduh", "Ekspor"). No exclamation marks, no jargon ("hash", "capability") in the main text. Numbers: `1,2 GB`, `00:05:39,6` style decided by locale formatter; timecodes always `HH:MM:SS.s`. Keep English only for proper names and codes.

## 11. Accessibility
WCAG 2.1 AA contrast, full keyboard operation, visible focus, ARIA roles/labels for custom controls (timeline, sliders, dialogs), `prefers-reduced-motion`, no information by color alone (status chips also carry text/icon), minimum hit target 28 px.

## 12. Implementation notes (M2.0 implemented)

- **Tokens (`apps/desktop/src/styles/tokens.css` & `src/ui/tokens.ts`):** CSS variables defined on `:root` / `[data-theme='dark']` and mapped into Tailwind 3.4 `theme.extend` (`kw-*` classes). Raw hex literals are forbidden inside `apps/desktop/src/{ui,shell,commands}/**/*.{ts,tsx}` via ESLint (`eslint.config.mjs`) and unit tests (`designFoundations.test.tsx`).
  - Color variables: `--kw-bg`, `--kw-sidebar`, `--kw-surface`, `--kw-raised`, `--kw-border-subtle`, `--kw-border`, `--kw-text`, `--kw-text-muted`, `--kw-accent`, `--kw-accent-hover`, `--kw-accent-weak`, `--kw-on-accent`, `--kw-danger`, `--kw-danger-weak`, `--kw-warning`, `--kw-warning-weak`, `--kw-info`, `--kw-info-weak`, `--kw-backdrop`.
  - Reserved light theme: `[data-theme='light']` (and `TOKENS_LIGHT_RESERVED`) is verified by WCAG contrast tests (`≥ 4.5:1`) and held in `ThemeProvider` unshipped for M2.0.
  - Shape, layout, focus & motion variables: `--kw-radius-{sm,md,lg,full}`, `--kw-sidebar-width` (`216px`), `--kw-sidebar-collapsed-width` (`56px`), `--kw-header-height` (`52px`), `--kw-shadow-floating`, `--kw-focus-width` (`2px`), `--kw-focus-offset` (`2px`), `--kw-duration-fast` (`120ms`), `--kw-duration-panel` (`180ms`), `--kw-ease`, `--kw-font-sans`, `--kw-font-mono`, plus `@media (prefers-reduced-motion: reduce)` overrides.
- **Documented deviations from initial notes:**
  - `--kw-accent` uses brand `#A6E56D` (`design/brand/tokens.json`) rather than the Token mockup swatch's `#A6E86E` 3-hex-unit variance.
  - Control sizes standardize `Button` (`28 / 32 / 40 / 44`), `IconButton` (`28 / 32`), and inputs/selects (`28 / 32 / 38`).
- **Fonts & zero external network requests:** `Inter` (400/500/600) and `JetBrains Mono` (400/500) `.woff2` files + OFL license texts + `SHA256SUMS.txt` live in `apps/desktop/src/assets/fonts/` (`@font-face` with `font-display: swap` in `src/index.css`; tabular figures via `.kw-tnum`). Verified both on built `dist/` and at runtime in Playwright (zero external `http(s)` requests).
- **Primitives, shell & command palette:**
  - UI primitives live in `apps/desktop/src/ui/`; `Logo`, `ErrorBanner` (re-exporting `Banner`), and `OperationPanel` keep backwards-compatible wrappers in `src/components/`.
  - `apps/desktop/src/shell/` provides `AppShell`, collapsible `Sidebar` (`216px` ↔ `56px` persisted in `localStorage`), activity header chip, `PlaceholderEmptyView` (`Hasil klip`, `Template`), and `SettingsShellView` (`Umum`, `Pembaruan komponen`, `Diagnostik`, `Tentang`).
  - `apps/desktop/src/commands/` provides `CommandRegistry` (contextual scopes `modal > editor > global`, `allowInInput`, `detectShortcutConflicts`), `CommandPalette` (`Ctrl K`), and migrated `EditorView` shortcuts.
- **Debug-only gallery & tests (`apps/desktop/src/components/GalleryView.tsx`):** lazy-loaded strictly behind `import.meta.env.DEV`; asserted absent from production `dist/` and release `klypwise-desktop.exe` in `tools/security-guard.test.ts` and CI. Automated checks include WCAG contrast (`designFoundations.test.tsx`), Testing Library keyboard/focus tests (`uiBatch1.test.tsx`, `uiBatch2.test.tsx`, `AppShell.test.tsx`, `commandPalette.test.tsx`), `editorI18nLint.test.ts`, and Playwright screenshot tests on `windows-latest` (`apps/desktop/tests/e2e/gallery.spec.ts` split into 8 named per-primitive/state baselines, `maxDiffPixelRatio: 0.02` documented for ClearType variance).

## 13. Implementation notes (M2.1 implemented)

- **Beranda (`apps/desktop/src/components/HomeView.tsx`):** Implements `Beranda@2x.png` with 44 px URL paste `Input` (`Ctrl+N` focus, trim-on-paste, Enter submit), inline probe loading with elapsed time & `Batal`, inline probe result `Panel` (`thumbnail`, title, channel, duration, `Rekaman livestream`/`Video VOD` & `Pratinjau tersedia`/`Hanya timecode` chips, `Pilih rentang`), error `Banner` with retry for network/rate-limit codes, and restyled M1.9 component gate `Banner` (`Pasang komponen dulu` → `Perbaiki`). `Proyek terakhir` uses `ListRow` with `thumbnailClassName="w-24 h-[54px]"`, status chips (`Siap diedit`, `Pilih rentang`, `Mengunduh`, `Terputus`), primary action (`Buka`/`Lanjut`/`Ulangi`), sort toggle (`terbaru` ↔ `nama`), keyboard navigation (`↑`/`↓`, `Enter`, `Delete`), overflow `Menu` (`Hapus data unduhan` / `Hapus proyek`) with confirm `Dialog` showing freed size, and 40-row pagination for >100 projects.
- **Hasil klip (`apps/desktop/src/components/ClipsLibraryView.tsx`):** Implements `Hasil klip.png` with responsive card grid (`minmax(204px, 1fr)`, aligned bottom action rows via `mt-auto`), header count chip, debounced search, filter chips (`Semua`, `Minggu ini`, `1080×1920`), 9:16 thumbnails with duration badge, `Putar` / `Buka folder`, missing-file state (`File tidak ditemukan` chip replacing the placeholder icon, hiding Play/Open, offering `Hapus dari daftar`), overflow `Menu` (`Hapus dari daftar` / `Hapus file` to Windows Recycle Bin with confirm `Dialog`), cursor pagination (`Muat lebih banyak`), lazy thumbnail backfill, post-export `Toast` (`"Klip diekspor"` with `"Buka folder"` and `"Lihat di Hasil klip"`), and unseen sidebar badge count.
- **First-run notice (`apps/desktop/src/components/FirstRunNoticeModal.tsx`):** Restyled with the `Dialog` and `Button` primitives and tightened Indonesian copy covering allowed content, local YouTube download behavior, and Diagnostik privacy.
- **Minor deviations & states built without dedicated mockups (for owner review):**
  - `Cek link` button is disabled/dimmed while the URL input is empty (prevents accidental empty submits).
  - States synthesized from existing primitives without dedicated mockups: Beranda probe loading panel, inline probe result panel, probe error banner, empty single-sentence state, component-readiness gate banner, delete-download/delete-project confirmation dialogs, Hasil klip empty/no-match states, missing-file card state, remove/Recycle Bin confirmation dialogs, post-export toast, and sidebar `Menyiapkan komponen…` health notice.
- **Visual baselines:** `apps/desktop/tests/e2e/m21-screens.spec.ts` covers `beranda-empty`, `beranda-projects`, `beranda-delete-dialog`, `beranda-probe-success`, `beranda-probe-error`, `hasil-klip-empty`, `hasil-klip-populated`, and `hasil-klip-missing`.

## 14. Implementation notes (M2.2 implemented)

- **Pilih rentang (`apps/desktop/src/components/RangePickerView.tsx` & `BridgePlayer.tsx`):** Implements `Pilih rentang@2x.png` with breadcrumb `Proyek / <judul> / Pilih rentang`, two columns (player + range bars left, `300 px` inspector panel right), token-bordered 16:9 `BridgePlayer` with loading `Skeleton` and zero overlays on the iframe, calm timecode-only info `Panel` (owner restriction vs. timeout/load failure with **Coba lagi** for load failures + **Buka video di browser**), `E_PREVIEW_CONFIG` kept as a `Banner`, calm ad-detected notice disabling `Set di sini`, and `TimecodeInput` for **Mulai** / **Akhir** with `−1 dtk`, `+1 dtk`, `Set di sini`, `Putar rentang`, live `Durasi klip`, and `Perkiraan unduh` (`PROGRESS_AND_ETA §5` rounding + `±handle` seconds).
  - **Command registry `range` scope (`shortcutRegistry.ts`):** `modal > range > editor > global`; adds `I`, `O`, `[`, `]`, `Shift+[`, `Shift+]`, `Space`, and `L` (all visible in `Ctrl K` under the **Pilih rentang** group). Normalizes `BracketLeft`/`BracketRight` codes so `Shift+[` (`{`) and `Shift+]` (`}`) trigger reliably.
  - **Unmocked detail bar (flagged for owner review):** Shown automatically when video duration > 120 s below the whole-video overview bar. Provides a zoomed window (`1 / 5 / 15 / 60 mnt` via `SegmentedControl` + **Ikuti pilihan** auto-follow `Switch`), click-to-seek on the overview, and pointer-capture `0.1 s`-snapping `role="slider"` handles with timecode `aria-valuetext` (`←`/`→` = 1 s, `Shift` = 5 s) in both bars.
- **Progres unduhan (`apps/desktop/src/components/DownloadProgressView.tsx`):** Implements `Progres unduhan.png` as a full screen (`Proyek / <judul> / Mengunduh`, header chip `Mengunduh NN%`, centered `620 px` column) with stage chips (done = accent text, active = filled accent, upcoming = muted; 4th chip `Menyiapkan pratinjau` only when proxy applies), big mono percent, right-aligned §5 ETA, 6 px progress bar (`motion-reduce:` safe), `Tahap X dari Y`, rate, **Batal** confirmation `Dialog` + calm hint, collapsible **Detail proses** (range + handles, estimated size, phase, cache-key presence; never raw stderr), throttled polite `aria-live` (`≈ 1/s`), indeterminate startup, cache hit, stall warnings, error `Banner`, interrupted (`Ulangi`), cancelled, and **Klip siap diedit** success card (**Buka editor** / **Pilih rentang lain**).
- **States synthesized without dedicated mockups (for owner review):** detail zoomed range bar, timecode-only info panel, ad-detected notice, calm max-range warning, indeterminate startup, cache-hit notice, stall warning/retry, error/interrupted/cancelled download states, **Klip siap diedit** success card, cancel confirmation dialog, completion toast, and close-requested confirmation dialog.
- **Visual baselines:** `apps/desktop/tests/e2e/m22-screens.spec.ts` (offline fake bridge via `page.route`) covers `range-ready`, `range-limit-exceeded`, `range-timecode-only`, `range-ad-notice`, `range-long-vod-detail-bar`, `progress-indeterminate`, `progress-42pct`, `progress-cache-hit`, `progress-stall`, `progress-error`, and `progress-success`.

## 15. Implementation notes (M2.3 implemented)

- **Editor shell (`apps/desktop/src/components/EditorView.tsx`, `AppShell.tsx` `fullBleed`):** Implements `Editor@2x.png` as a full-bleed workspace (hides outer sidebar/header to avoid double top bars and preserve height at `1024×640`). Contains: `52 px` top bar (mark, back breadcrumb with unsaved guard `Dialog`, title, range link, save-state `Chip` with retry on error, `Urungkan`/`Ulangi`, primary `Ekspor`), `72 px` left tool rail (`Bingkai`, `Caption`, disabled `Template`/`Audio` `Segera`), centered 9:16 preview scaled to available height + compact transport bar (`play/pause`, `loop`, `mute`, `0.5/1/2×`, mono timecodes), single-mount `300 px` right inspector (persistent `>= 1100 px`, overlay drawer `< 1100 px` via `matchMedia`), and bottom resizable timeline (`120–280 px`, persisted in `localStorage` under `klypwise.editor.timelineHeightPx`).
- **Bingkai inspector:** Layout selector (`Fill` active; `Split`/`Blur-fit` disabled `Segera`), zoom slider + numeric input, `Tengah`/`Reset`, moved full-source overview canvas (`requestVideoFrameCallback`/throttled draws), and pinned `Kualitas: baik/sedang/buram` `Chip` + sharpness hint. Preview drag/wheel crop stays intact.
- **Caption inspector (`EditorCaptionPanel.tsx`):** Restyled with `Switch`, `Banner`, `OperationPanel`, `Dialog`, and `Button` tokens for `none`, `running` (non-blocking), `failed`, `ready`, and `stale` states, dismissible lighter-model info `Banner`, `Pratinjau akurat` result `Dialog`, and window-virtualized cue list (`cues.length > 25`, `ESTIMATED_CUE_HEIGHT_PX = 96`, `VIRTUAL_OVERSCAN_CUES = 4`).
- **Timeline (`EditorTimeline.tsx`):** Mono time ruler, filmstrip placeholders/thumbs, `kw-warning-weak` handle regions, focusable `role="slider"` in/out handles (`aria-valuetext`, `←`/`→` frame, `Shift` = 1 s), draggable playhead scrub, zoom (`Ctrl+wheel`, `+/−`, `1–8×`), `Pas pilihan`, mono `In/Out/Terpilih/Total`, calm max-clip warning `Chip`, and top-edge drag resize (`120–280 px`).
- **Export dialog (`ExportPanel.tsx`):** Rebuilt with `Dialog`/`Panel`/`Banner`/`Button`/`Chip` matching `Periksa dan ekspor.png` (summary, calm *"Aturan campaign: belum ada template"* placeholder row, progress stages `render/verify/finalize`, fallback/stall notices, cancel confirm `Dialog`, success card with `Lihat di Hasil klip`, history list).
- **Editor command registry scope (`editor`):** Registers undo/redo, play/pause, frame/1 s step, `I`/`O`, `Home`/`End`, `L` loop, `C` toggle captions, `Ctrl+Shift+C` generate captions, `Ctrl+E` export, `=`/`−` timeline zoom, and `0` fit selection with zero conflicts (`detectShortcutConflicts`).
- **States synthesized without dedicated mockups (for owner review):** responsive `< 1100 px` inspector drawer, `Bingkai` disabled `Split`/`Blur-fit` tiles, `Caption` `none`/`running`/`stale`/lighter-model banner states, timeline top-edge resize handle + zoom buttons, export cancel confirm & success card, and unsaved guard `Dialog`.
- **Visual baselines:** `apps/desktop/tests/e2e/m23-screens.spec.ts` (offline `34 KB` FFmpeg `testsrc` MP4 via HTTP `206` route handler) covers `editor-default`, `editor-1024x640`, `editor-frame-quality-warning`, `editor-caption-none`, `editor-caption-running`, `editor-caption-ready`, `editor-caption-stale`, `editor-timeline-zoomed`, `editor-export-confirm`, `editor-export-fallback`, and `editor-export-success`.
