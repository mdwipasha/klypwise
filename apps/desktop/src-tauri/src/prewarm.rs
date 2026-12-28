//! Silent background component pre-warm (M2.1 Part 0b).
//!
//! Runs `yt-dlp --version` and `whisper-cli --help` through the production `SidecarSupervisor`
//! on a low-priority background task after first-run notice acceptance and at every app start.
//! Triggers PyInstaller extraction and antivirus scanning ahead of the user's first probe,
//! records cold vs warm durations in SQLite (`settings` allowlist -> Diagnostik `### Pre-warm`),
//! cancels cleanly on exit, and never blocks the UI.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use specta::Type;
use tokio_util::sync::CancellationToken;

use crate::installer::InUseRegistry;
use crate::resolver::ComponentResolver;
use crate::sidecars::{SidecarEnv, SidecarSpec, SidecarSupervisor};
use crate::store::LocalStore;

pub const PREWARM_COLD_TIMEOUT: Duration = Duration::from_secs(60);
pub const PREWARM_WARM_TIMEOUT: Duration = Duration::from_secs(15);
pub const PREWARM_SLOW_NOTICE_THRESHOLD: Duration = Duration::from_secs(3);

pub const SETTING_PREWARM_LAST_AT: &str = "prewarm_last_at";
pub const SETTING_PREWARM_YTDLP_COLD_MS: &str = "prewarm_yt_dlp_cold_ms";
pub const SETTING_PREWARM_YTDLP_WARM_MS: &str = "prewarm_yt_dlp_warm_ms";
pub const SETTING_PREWARM_WHISPER_COLD_MS: &str = "prewarm_whisper_cold_ms";
pub const SETTING_PREWARM_WHISPER_WARM_MS: &str = "prewarm_whisper_warm_ms";

#[derive(Debug, Clone, Serialize, Deserialize, Type, tauri_specta::Event, PartialEq, Eq)]
pub struct PrewarmStatusEvent {
    /// `"running"` (emitted only once elapsed > 3 s), `"done"`, or `"cancelled"`.
    pub state: String,
    pub elapsed_ms: u32,
    pub yt_dlp_cold_ms: Option<u32>,
    pub yt_dlp_warm_ms: Option<u32>,
    pub whisper_cold_ms: Option<u32>,
    pub whisper_warm_ms: Option<u32>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PrewarmTimings {
    pub yt_dlp_cold_ms: Option<u32>,
    pub yt_dlp_warm_ms: Option<u32>,
    pub whisper_cold_ms: Option<u32>,
    pub whisper_warm_ms: Option<u32>,
}

#[derive(Default)]
pub struct PrewarmCoordinator {
    started: AtomicBool,
    cancel: Mutex<Option<CancellationToken>>,
}

impl PrewarmCoordinator {
    pub fn cancel_active(&self) {
        if let Ok(guard) = self.cancel.lock() {
            if let Some(tok) = guard.as_ref() {
                tok.cancel();
            }
        }
    }

    pub fn claim_token(&self) -> Option<CancellationToken> {
        if self.started.swap(true, Ordering::SeqCst) {
            return None;
        }
        let tok = CancellationToken::new();
        if let Ok(mut guard) = self.cancel.lock() {
            *guard = Some(tok.clone());
        }
        Some(tok)
    }

    pub fn is_started(&self) -> bool {
        self.started.load(Ordering::SeqCst)
    }
}

fn elapsed_u32(d: Duration) -> u32 {
    d.as_millis().min(u32::MAX as u128) as u32
}

fn unix_now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

pub fn persist_prewarm_timings(store: &LocalStore, timings: &PrewarmTimings) {
    let _ = store.set_setting(SETTING_PREWARM_LAST_AT, &unix_now_secs().to_string());
    if let Some(v) = timings.yt_dlp_cold_ms {
        let _ = store.set_setting(SETTING_PREWARM_YTDLP_COLD_MS, &v.to_string());
    }
    if let Some(v) = timings.yt_dlp_warm_ms {
        let _ = store.set_setting(SETTING_PREWARM_YTDLP_WARM_MS, &v.to_string());
    }
    if let Some(v) = timings.whisper_cold_ms {
        let _ = store.set_setting(SETTING_PREWARM_WHISPER_COLD_MS, &v.to_string());
    }
    if let Some(v) = timings.whisper_warm_ms {
        let _ = store.set_setting(SETTING_PREWARM_WHISPER_WARM_MS, &v.to_string());
    }
}

async fn run_one_probe(
    supervisor: &SidecarSupervisor,
    component: &str,
    binary: &Path,
    args: &[&str],
    ws_root: &Path,
    timeout: Duration,
    cancel: &CancellationToken,
) -> Result<u32, ()> {
    if cancel.is_cancelled() {
        return Err(());
    }
    let env = SidecarEnv::for_component(component, ws_root);
    let spec = SidecarSpec::new(binary, args.iter().copied())
        .with_component_env(&env)
        .map_err(|_| ())?
        .timeout(timeout);
    let start = Instant::now();
    let res = supervisor.run_to_completion(&spec, Some(cancel)).await;
    if cancel.is_cancelled() {
        return Err(());
    }
    match res {
        Ok(_) => Ok(elapsed_u32(start.elapsed())),
        Err(err) => {
            tracing::debug!("Pre-warm probe for {} did not succeed: {}", component, err);
            Err(())
        }
    }
}

/// Runs cold + warm silent probes for each `(component, binary, args)` target.
/// Emits `"running"` ONLY if total elapsed crosses `slow_threshold`.
pub async fn run_prewarm_targets<F>(
    ws_root: &Path,
    store: &LocalStore,
    targets: Vec<(&'static str, PathBuf, &'static [&'static str])>,
    slow_threshold: Duration,
    cancel: CancellationToken,
    on_event: F,
) -> PrewarmTimings
where
    F: Fn(PrewarmStatusEvent) + Send + Sync + 'static,
{
    let supervisor = SidecarSupervisor::new();
    let started_all = Instant::now();
    let on_event = Arc::new(on_event);
    let emitted_running = Arc::new(AtomicBool::new(false));
    let done_flag = Arc::new(AtomicBool::new(false));

    // Only notify UI if warm-up stays active past `slow_threshold` (3 s in production).
    let timer_cancel = cancel.clone();
    let timer_done = done_flag.clone();
    let timer_emitted = emitted_running.clone();
    let timer_cb = on_event.clone();
    let timer_task = tokio::spawn(async move {
        tokio::select! {
            _ = tokio::time::sleep(slow_threshold) => {
                if !timer_done.load(Ordering::SeqCst) && !timer_cancel.is_cancelled() {
                    timer_emitted.store(true, Ordering::SeqCst);
                    timer_cb(PrewarmStatusEvent {
                        state: "running".to_string(),
                        elapsed_ms: elapsed_u32(started_all.elapsed()),
                        yt_dlp_cold_ms: None,
                        yt_dlp_warm_ms: None,
                        whisper_cold_ms: None,
                        whisper_warm_ms: None,
                    });
                }
            }
            _ = timer_cancel.cancelled() => {}
        }
    });

    let mut timings = PrewarmTimings::default();
    for (component, bin, args) in targets {
        if cancel.is_cancelled() {
            break;
        }
        let cold = run_one_probe(
            &supervisor,
            component,
            &bin,
            args,
            ws_root,
            PREWARM_COLD_TIMEOUT,
            &cancel,
        )
        .await
        .ok();
        let warm = if cold.is_some() && !cancel.is_cancelled() {
            run_one_probe(
                &supervisor,
                component,
                &bin,
                args,
                ws_root,
                PREWARM_WARM_TIMEOUT,
                &cancel,
            )
            .await
            .ok()
        } else {
            None
        };

        match component {
            "yt-dlp" => {
                timings.yt_dlp_cold_ms = cold;
                timings.yt_dlp_warm_ms = warm;
            }
            "whisper-cli" => {
                timings.whisper_cold_ms = cold;
                timings.whisper_warm_ms = warm;
            }
            _ => {}
        }
    }

    done_flag.store(true, Ordering::SeqCst);
    timer_task.abort();

    if cancel.is_cancelled() {
        if emitted_running.load(Ordering::SeqCst) {
            on_event(PrewarmStatusEvent {
                state: "cancelled".to_string(),
                elapsed_ms: elapsed_u32(started_all.elapsed()),
                yt_dlp_cold_ms: timings.yt_dlp_cold_ms,
                yt_dlp_warm_ms: timings.yt_dlp_warm_ms,
                whisper_cold_ms: timings.whisper_cold_ms,
                whisper_warm_ms: timings.whisper_warm_ms,
            });
        }
        return timings;
    }

    persist_prewarm_timings(store, &timings);
    tracing::info!(
        "Component pre-warm finished in {}ms (yt-dlp cold={:?}ms warm={:?}ms; whisper-cli cold={:?}ms warm={:?}ms)",
        started_all.elapsed().as_millis(),
        timings.yt_dlp_cold_ms,
        timings.yt_dlp_warm_ms,
        timings.whisper_cold_ms,
        timings.whisper_warm_ms,
    );

    if emitted_running.load(Ordering::SeqCst) {
        on_event(PrewarmStatusEvent {
            state: "done".to_string(),
            elapsed_ms: elapsed_u32(started_all.elapsed()),
            yt_dlp_cold_ms: timings.yt_dlp_cold_ms,
            yt_dlp_warm_ms: timings.yt_dlp_warm_ms,
            whisper_cold_ms: timings.whisper_cold_ms,
            whisper_warm_ms: timings.whisper_warm_ms,
        });
    }

    timings
}

/// Resolves installed/bundled `yt-dlp` and `whisper-cli` binaries and runs background pre-warm.
pub async fn run_component_prewarm<F>(
    ws_root: &Path,
    store: &LocalStore,
    in_use: &InUseRegistry,
    cancel: CancellationToken,
    on_event: F,
) -> PrewarmTimings
where
    F: Fn(PrewarmStatusEvent) + Send + Sync + 'static,
{
    let resolver = ComponentResolver::new(ws_root.to_path_buf(), store.clone(), in_use.clone());
    let mut targets: Vec<(&'static str, PathBuf, &'static [&'static str])> = Vec::new();
    let mut _leases: Vec<crate::installer::VersionLease> = Vec::new();

    if let Ok(resolved) = resolver.resolve_executable("yt-dlp", "yt-dlp.exe") {
        targets.push(("yt-dlp", resolved.path, &["--version"]));
        if let Some(lease) = resolved._lease {
            _leases.push(lease);
        }
    }
    if let Ok(resolved) = resolver.resolve_executable("whisper-cli", "whisper-cli.exe") {
        targets.push(("whisper-cli", resolved.path, &["--help"]));
        if let Some(lease) = resolved._lease {
            _leases.push(lease);
        }
    }

    if targets.is_empty() {
        return PrewarmTimings::default();
    }

    run_prewarm_targets(
        ws_root,
        store,
        targets,
        PREWARM_SLOW_NOTICE_THRESHOLD,
        cancel,
        on_event,
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex as StdMutex;

    fn fake_sidecar_bin() -> PathBuf {
        let exe = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join("debug")
            .join(if cfg!(windows) {
                "fake-sidecar.exe"
            } else {
                "fake-sidecar"
            });
        assert!(
            exe.is_file(),
            "fake-sidecar binary must be built before running prewarm tests: {}",
            exe.display()
        );
        exe
    }

    #[tokio::test]
    async fn test_prewarm_records_cold_and_warm_timings_without_noisy_event_when_fast() {
        let tmp = tempfile::tempdir().unwrap();
        let ws = tmp.path().to_path_buf();
        let store = LocalStore::open(&ws.join("app.db")).unwrap();
        let bin = fake_sidecar_bin();
        let events: Arc<StdMutex<Vec<PrewarmStatusEvent>>> = Arc::new(StdMutex::new(Vec::new()));
        let events_cb = events.clone();

        let timings = run_prewarm_targets(
            &ws,
            &store,
            vec![
                ("yt-dlp", bin.clone(), &["--mode", "normal"]),
                ("whisper-cli", bin, &["--mode", "normal"]),
            ],
            Duration::from_secs(3),
            CancellationToken::new(),
            move |ev| {
                events_cb.lock().unwrap().push(ev);
            },
        )
        .await;

        assert!(timings.yt_dlp_cold_ms.is_some());
        assert!(timings.yt_dlp_warm_ms.is_some());
        assert!(timings.whisper_cold_ms.is_some());
        assert!(timings.whisper_warm_ms.is_some());

        // Fast completion under 3s emits NO UI status event.
        assert!(events.lock().unwrap().is_empty());

        let safe = store.export_safe_settings_allowlist().unwrap();
        assert!(safe.contains_key(SETTING_PREWARM_YTDLP_COLD_MS));
        assert!(safe.contains_key(SETTING_PREWARM_YTDLP_WARM_MS));
        assert!(safe.contains_key(SETTING_PREWARM_WHISPER_COLD_MS));
        assert!(safe.contains_key(SETTING_PREWARM_WHISPER_WARM_MS));
    }

    #[tokio::test]
    async fn test_prewarm_emits_running_then_done_when_exceeding_threshold_and_supports_cancel() {
        let tmp = tempfile::tempdir().unwrap();
        let ws = tmp.path().to_path_buf();
        let store = LocalStore::open(&ws.join("app.db")).unwrap();
        let bin = fake_sidecar_bin();

        let events: Arc<StdMutex<Vec<PrewarmStatusEvent>>> = Arc::new(StdMutex::new(Vec::new()));
        let events_cb = events.clone();

        let _ = run_prewarm_targets(
            &ws,
            &store,
            vec![("yt-dlp", bin.clone(), &["--mode", "sleep", "--ms", "150"])],
            Duration::from_millis(20),
            CancellationToken::new(),
            move |ev| {
                events_cb.lock().unwrap().push(ev);
            },
        )
        .await;

        let captured = events.lock().unwrap().clone();
        assert!(captured.iter().any(|e| e.state == "running"));
        assert!(captured.iter().any(|e| e.state == "done"));

        // Cancellation exits early and skips persisting timings.
        let store2 = LocalStore::open(&ws.join("app2.db")).unwrap();
        let cancel = CancellationToken::new();
        cancel.cancel();
        let cancelled = run_prewarm_targets(
            &ws,
            &store2,
            vec![("yt-dlp", bin, &["--mode", "sleep", "--ms", "500"])],
            Duration::from_millis(20),
            cancel,
            |_| {},
        )
        .await;
        assert!(cancelled.yt_dlp_cold_ms.is_none());
        let safe2 = store2.export_safe_settings_allowlist().unwrap();
        assert!(!safe2.contains_key(SETTING_PREWARM_YTDLP_COLD_MS));
    }
}
