# Manual E2E Acceptance Checklist (M1.1 – M1.8)

Use this manual checklist to validate the full desktop application on a clean or developer Windows 10/11 machine alongside the automated CI suite.

---

## 1. Startup, Storage & Components (M1.1d-lite)

1. Launch the desktop app for the first time on a clean workspace.
   - **Expected:** Workspace directory initializes cleanly (`klypwise.db`, `bin/`, `models/`, `cache/`, `projects/`), hardware defaults show RAM-selected speech model (`small-q5_1` for `>= 8 GB` RAM, `base` otherwise), and DataRoot can be moved in **Komponen / Pengaturan** if `C:` is low.
2. Open **Komponen** and install `ffmpeg`, `yt-dlp`, `qjs`, `whisper-cli`, and the active Whisper model.
   - **Expected:** Progress percentages, speed, and ETA display continuously; status flips to **Terpasang** after SHA-256 + capability verification.
3. Delete one sidecar file (e.g. `whisper-cli.exe`) and retry an operation using it.
   - **Expected:** Explicit `E_COMPONENT_MISSING` banner with antivirus hint and **Perbaiki (Repair)** action (no raw stack traces).

## 2. URL Intake & Probe Classification (M1.2)

1. Paste a valid YouTube VOD URL (`youtube.com/watch?v=...`, `youtu.be/...`, `m.youtube.com/...`) -> click **Periksa**.
   - **Expected:** Metadata card displays title, channel, duration, and preview availability cleanly (`Control` / HTML escaped).
2. Test malformed URL, private/members-only/deleted video, and an ongoing livestream.
   - **Expected:** Distinct Indonesian error banners (`E_YT_URL_INVALID`, `E_YT_UNAVAILABLE.<reason>`, `E_YT_LIVE_NOT_ENDED`) without proceeding to range picker.

## 3. Preview Bridge & Range Picker (M1.3)

1. Open **Pilih Rentang** on an embeddable VOD.
   - **Expected:** YouTube player loads inside hosted bridge (`clipper-bridge.vercel.app`), scrubs smoothly, playhead timer updates continuously, and `Tetapkan Mulai` / `Tetapkan Selesai` + `±1s / ±5s` nudges work.
2. Test loop playback on the selected range and exceed `max_range_seconds` (`300 s`).
   - **Expected:** Loop restarts at range start; over-limit disables **Lanjut ke Unduh** with duration warning.
3. Toggle **Force timecode-only** (Dev Panel) or load an `embed_disabled` video.
   - **Expected:** Clean switch to *"Pratinjau tidak tersedia untuk video ini"* with manual timecode inputs, **Buka video di browser**, and download time estimate.

## 4. Generate Pipeline & Crash Recovery (M1.4)

1. Click **Lanjut ke Unduh** (`generate`).
   - **Expected:** Operation panel renders `probe -> download -> (prepare_preview if VP9/AV1) -> build`, speed/ETA updates, and editor opens automatically upon completion.
2. Cancel mid-download on another clip -> confirm **Lanjut berhenti**.
   - **Expected:** Child processes terminate immediately; no stray `yt-dlp`/`ffmpeg` processes remain in Task Manager; Retry restarts cleanly.
3. Force-close the app during a job -> relaunch.
   - **Expected:** Crashed job shows **Terhenti / Ulangi** (`interrupted`), leftover `cache/tmp/<job_id>` folder is cleaned, and crash notice appears in **Diagnostik**.

## 5. Editor Trim & 9:16 Fill Crop (M1.5)

1. Scrub the timeline, step frames (`←` / `→`), set `I` / `O` handles, drag the crop box, and zoom.
   - **Expected:** 9:16 crop overlay stays clamped inside bounds, undo (`Ctrl+Z`) / redo (`Ctrl+Y`) restore exact trim & crop states across ≥ 10 steps, and status switches `Menyimpan...` -> `Tersimpan` within ~1 s.
2. Reload the app and reopen the project.
   - **Expected:** Saved trim, crop rect, and filmstrip thumbnails load identically.

## 6. Local Captions (M1.6)

1. After trimming to a ~20–30 s spoken clip, open the **Caption** tab.
   - **Expected:** Pre-start time estimate range shows (e.g. `~35–65 dtk`); clicking **Buat caption otomatis** runs `extract_audio -> transcribe -> map` with ETA & **Batal**.
2. Start captions and click **Batal** mid-transcribe.
   - **Expected:** Whisper terminates immediately; trim handles, crop controls, and playback remain responsive (never blocked).
3. Re-run captions to completion -> verify words list & one-time explicit-words editing hint.
   - **Expected:** Clicking any word seeks video; inline text edit, `±50 ms` nudge, split (`+`/`|`), delete, and preset switches (`Bersih`, `Tebal`, `Kotak`, fonts `Montserrat`/`Poppins`/`Inter`/`Anton`, uppercase toggle, `word_highlight` / `phrase` / `none`) update the live 9:16 CSS overlay immediately.
4. Click **Pratinjau akurat** at a timestamp with words.
   - **Expected:** Renders a real 5 s FFmpeg + libass clip showing exact visual parity (position inside safe zone, font, highlight/fade timing).
5. Shrink the trim range inward -> check Caption status.
   - **Expected:** Captions stay **`ready`** without re-transcribing; trimmed-out words disappear and existing word edits survive.
6. Extend the trim range outside transcribed coverage.
   - **Expected:** **`stale`** banner appears with **Buat ulang** action.

## 7. Render, Export & Sync Visual Spot-Check (M1.7 & M1.8)

1. Click **Ekspor** -> inspect confirmation dialog (`folder`, estimated size, estimated time, active encoder, beta notice) -> click **Mulai Ekspor**.
   - **Expected:** Editor controls lock cleanly while `render -> verify -> finalize` runs; file saves atomically in `%USERPROFILE%\Videos\Klypwise\` with sanitized name and appears in Export History (**Buka Folder**, **Putar**).
2. Spot-check the exported `.mp4` in a player (`VLC` / `Movies & TV`):
   - **Visual caption check:** Inspect 5 words near the start, middle, and end — text matches your edits, stays inside safe margins, and tracks speech timing without drift.
   - **Fixture sync check:** Inspect `docs/benchmarks/M1.8-sync.md` and step frames on a rendered `fixture_a_avsync` clip in a media player: white/yellow 2-frame flashes align directly with beep onsets.
3. Re-export immediately without changes or after caption style tweak.
   - **Expected:** Output preserves every caption edit identically.

## 8. Offline Diagnostics (M1.1d-lite & M1.8)

1. Open **Diagnostik**, add a brief note (include a fake path like `C:\Users\NamaAsli\secret.txt` to test redaction), and click **Salin laporan** or **Simpan laporan (.txt)**.
   - **Expected:** Report contains hardware/OS, WebView2 version, components, `### Preview`, `### Pre-warm` (cold vs warm ms for `yt-dlp` and `whisper-cli`), `### Caption` (showing `runs`, `words_total`, `edited/deleted/inserted/nudges`, `edit_rate%`, `model`, `rtf`, `dtw_ratio`, `timingSource` mix — **zero** transcript words or video URLs!), redacts `NamaAsli` to `%USERPROFILE%`, and makes zero network requests.

## 9. Beranda, Hasil Klip & Thumbnails (M2.1)

1. Launch on a clean `Klypwise-Dev` workspace and accept the restyled **Pemberitahuan Awal** dialog (`Saya mengerti`).
   - **Expected:** Sidebar health row briefly shows **Menyiapkan komponen…** only if silent pre-warm exceeds `3 s`; UI never blocks. After completing once, **Diagnostik** `### Pre-warm` records cold vs warm start times for `yt-dlp` and `whisper-cli`.
2. Inspect **Beranda** empty state, then paste a YouTube URL with leading/trailing whitespace and press Enter (`Ctrl+N` focuses the paste field).
   - **Expected:** Paste trims whitespace; inline loading shows elapsed time + **Batal**; success panel displays local cached thumbnail (`cache/thumbs/<id>.jpg`, no remote CSP host), title, channel, duration, status chips (**Rekaman livestream** / **Video VOD**, **Pratinjau tersedia** / **Hanya timecode**), and **Pilih rentang**.
3. Open the overflow menu (`⋮`) on a downloaded project in **Proyek terakhir** -> choose **Hapus data unduhan**, then confirm.
   - **Expected:** Confirmation dialog shows estimated freed size; confirming resets status to **Pilih rentang**, frees cache, and keeps the project row. Test keyboard navigation (`↑`/`↓`, `Enter`, `Delete`).
4. Export a clip from the Editor.
   - **Expected:** Toast **"Klip diekspor"** appears with **Buka folder** and **Lihat di Hasil klip** actions; sidebar **Hasil klip** nav item displays an unseen count badge that clears on visit.
5. Open **Hasil klip**, test filter chips (**Semua**, **Minggu ini**, **1080×1920**), debounced search, **Putar**, and **Buka folder**.
   - **Expected:** Export card shows extracted 9:16 thumbnail (`cache/exports-thumbs/<id>.jpg`), title, duration, size, resolution/fps/encoder, and date.
6. Move or delete an exported `.mp4` file in Explorer, then reopen **Hasil klip**.
   - **Expected:** Card shows **File tidak ditemukan** chip, hides **Putar**/**Buka folder**, and offers **Hapus dari daftar**. Test **Hapus file** on another test clip and verify it moves to the Windows Recycle Bin.

## 10. Pilih Rentang & Progres Unduhan (M2.2)

1. Open a multi-hour VOD (e.g. `QOJIILaJKNc`) -> **Pilih rentang** (`Proyek / <judul> / Pilih rentang`).
   - **Expected:** 16:9 player frame has zero overlays inside the iframe, loading skeleton transitions cleanly to the player; overview bar + zoomed detail bar (`1 / 5 / 15 / 60 mnt` presets + **Ikuti pilihan**) let you dial in a range near `01:30:00` in under ~30 s.
2. Test keyboard shortcuts (`I`, `O`, `[`, `]`, `Shift+[`, `Shift+]`, `Space`, `L`), `Ctrl+K` palette commands (`Set mulai di sini`, etc.), and `role="slider"` handle keyboard navigation (`←`/`→` = 1 s, `Shift` = 5 s).
3. Enable **Force timecode-only (DEV)** (or load an embed-disabled video).
   - **Expected:** Calm info panel (*"Pratinjau tidak tersedia untuk video ini"*), owner restriction vs. load-timeout reason (**Coba lagi** shown only for load/timeout failures), and **Buka video di browser**.
4. Exceed `max_range_seconds` (`300 s`).
   - **Expected:** Calm inline amber warning (not red) explains the limit and disables **Lanjut ke unduh**.
5. Start a valid download -> verify the full **Mengunduh klip** screen (`Proyek / <judul> / Mengunduh`, header chip `Mengunduh NN%`, stage chips, 6 px bar, ETA rounding, rate, collapsible **Detail proses**).
6. Switch to **Hasil klip** or **Pengaturan** while downloading.
   - **Expected:** Header activity chip stays visible and clicking it returns to **Mengunduh**; finishing while away triggers a completion Toast with **Lihat**.
7. Test **Batal** -> confirmation dialog explains download restarts from zero. Repeat the exact same range to verify the cache-hit notice (*"Klip sudah ada — melewati unduhan."*).
8. Kill the app mid-download and relaunch -> Beranda shows **Terputus** with **Ulangi** opening **Mengunduh**. Try closing the window via `X` mid-download -> confirmation dialog asks whether to keep open or cancel & close.

## 11. Editor Redesign (M2.3)

1. Open a downloaded project into **Editor** (`1280×800` desktop window).
   - **Expected:** 52 px top bar (mark, breadcrumb back to Beranda, title, save-state chip, **Urungkan**/**Ulangi**, primary **Ekspor**), 72 px left tool rail (**Bingkai**, **Caption**, disabled **Template**/**Audio** `Segera`), centered 9:16 preview scaled to available height with compact transport bar underneath, persistent 300 px right inspector, and resizable bottom timeline (150 px default).
2. In **Bingkai**, verify **Fill** active and **Split**/**Blur-fit** disabled (`Segera`). Adjust zoom via slider and numeric input past `2.5×`, drag the overview crop box, and click **Tengah** / **Reset**.
   - **Expected:** Quality badge updates **baik → sedang → buram** with sharpness hint; crop dragging on the 9:16 preview still works smoothly.
3. Switch to **Caption** with no captions yet (`none`) -> check ETA range and language selector -> click **Buat caption otomatis**.
   - **Expected:** Compact `OperationPanel` shows stage/ETA/**Batal** while editing (trim/timeline/crop) stays usable. After completion, toggle **Tampilkan caption**, test presets (**Bersih**/**Tebal**/**Kotak**), edit/split/merge/delete/nudge words, test click-to-seek, expand trim past transcript coverage to verify stale **Buat ulang** banner, and click **Pratinjau akurat**.
4. Resize the bottom timeline by dragging its top edge (`120–280 px`), reload the app, and verify height persists. Test zoom (`Ctrl+wheel`, `+/−`), **Pas pilihan**, playhead scrubbing, and `role="slider"` in/out handles (`←`/`→` frame, `Shift` = 1 s).
5. Resize window to `1024×640`.
   - **Expected:** Zero overlap; inspector collapses into an overlay drawer toggled by the top-bar inspector icon button.
6. Test keyboard-only flow via `Ctrl+K` (`editor` scope): `Putar/Jeda`, `Set Masuk/Keluar`, `Lompat ke In/Out`, `Loop`, `Urungkan/Ulangi`, `Tampilkan/Sembunyikan caption`, `Buat caption`, `Zoom timeline`, `Pas pilihan`, `Ekspor`.
7. Open **Ekspor** -> verify **Periksa dan ekspor** checklist summary (including *"Aturan campaign: belum ada template"* placeholder row) -> start export -> verify stage chips, progress bar, fallback notice if triggered, editing lock, cancel confirm dialog, and success card (**Buka folder**, **Putar**, **Lihat di Hasil klip**, **Ekspor lagi**).
8. Record CPU usage in Task Manager while playing a `1080p60` clip in the Editor (before vs. after M2.3 refactor).
