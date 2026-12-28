//! Safe project thumbnail downloader & re-encoder (M2.1 Part 1; SECURITY §9).
//!
//! Security & privacy invariants:
//! - HTTPS only, strict YouTube image host allowlist (no userinfo, no custom port, no unsafe redirects).
//! - Timeout (8 s) and streaming byte cap (500 KB).
//! - Checks both `Content-Type` header and JPEG/WebP magic bytes.
//! - Decodes with pixel-dimension limits (decompression bomb protection), resizes to 320 px wide,
//!   and re-encodes strictly to RGB JPEG to strip EXIF/metadata and neutralize malformed images.
//! - Writes atomically via `cache/tmp/` into `cache/thumbs/<project_id>.jpg` using
//!   `security::resolve_workspace_path_with_root`. Failures are non-fatal.

use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::time::Duration;

use futures_util::StreamExt;
use image::imageops::FilterType;
use image::{ImageFormat, ImageReader};
use thiserror::Error;
use url::Url;

use crate::security;

pub const PROJECT_THUMB_MAX_BYTES: usize = 500 * 1024;
pub const PROJECT_THUMB_WIDTH_PX: u32 = 320;
pub const PROJECT_THUMB_TIMEOUT: Duration = Duration::from_secs(8);
pub const MAX_DECODE_DIMENSION_PX: u32 = 4096;
pub const MAX_DECODE_PIXELS: u64 = 16_777_216;
pub const MAX_REDIRECTS: usize = 3;

const ALLOWED_EXACT_HOSTS: &[&str] = &[
    "i.ytimg.com",
    "i1.ytimg.com",
    "i2.ytimg.com",
    "i3.ytimg.com",
    "i4.ytimg.com",
    "i9.ytimg.com",
    "img.youtube.com",
    "yt3.ggpht.com",
    "yt4.ggpht.com",
];

#[derive(Debug, Error, PartialEq, Eq)]
pub enum ThumbnailFetchError {
    #[error("Thumbnail URL rejected: {0}")]
    InvalidUrl(String),

    #[error("Thumbnail host not allowlisted: {0}")]
    HostNotAllowed(String),

    #[error("Thumbnail exceeds maximum size ({0} bytes)")]
    Oversize(usize),

    #[error("Unsupported thumbnail content-type: {0}")]
    UnsupportedContentType(String),

    #[error("Thumbnail magic bytes do not match JPEG or WebP")]
    InvalidMagicBytes,

    #[error("Thumbnail decode/re-encode failed: {0}")]
    DecodeFailed(String),

    #[error("Thumbnail network error: {0}")]
    Network(String),

    #[error("Invalid thumbnail path: {0}")]
    PathSafety(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AllowedImageFormat {
    Jpeg,
    WebP,
}

pub fn validate_thumbnail_url(raw: &str) -> Result<Url, ThumbnailFetchError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 {
        return Err(ThumbnailFetchError::InvalidUrl("empty or too long".into()));
    }
    let url = Url::parse(trimmed).map_err(|e| ThumbnailFetchError::InvalidUrl(e.to_string()))?;
    if url.scheme() != "https" {
        return Err(ThumbnailFetchError::InvalidUrl("HTTPS required".into()));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(ThumbnailFetchError::InvalidUrl("userinfo forbidden".into()));
    }
    if let Some(port) = url.port() {
        if port != 443 {
            return Err(ThumbnailFetchError::InvalidUrl(format!(
                "non-standard port {} forbidden",
                port
            )));
        }
    }
    let host = url
        .host_str()
        .ok_or_else(|| ThumbnailFetchError::InvalidUrl("missing host".into()))?
        .to_ascii_lowercase();

    let allowed = ALLOWED_EXACT_HOSTS.contains(&host.as_str())
        || (host.ends_with(".ggpht.com")
            && host.len() > ".ggpht.com".len()
            && !host.contains(".."))
        || (host.ends_with(".ytimg.com")
            && host.len() > ".ytimg.com".len()
            && !host.contains(".."));
    if !allowed {
        return Err(ThumbnailFetchError::HostNotAllowed(host));
    }
    Ok(url)
}

pub fn check_content_type(
    content_type: Option<&str>,
) -> Result<AllowedImageFormat, ThumbnailFetchError> {
    let raw = content_type.unwrap_or("").trim().to_ascii_lowercase();
    let mime = raw.split(';').next().unwrap_or("").trim();
    match mime {
        "image/jpeg" | "image/jpg" => Ok(AllowedImageFormat::Jpeg),
        "image/webp" => Ok(AllowedImageFormat::WebP),
        other => Err(ThumbnailFetchError::UnsupportedContentType(
            other.to_string(),
        )),
    }
}

pub fn detect_magic_format(bytes: &[u8]) -> Result<AllowedImageFormat, ThumbnailFetchError> {
    if bytes.len() >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        return Ok(AllowedImageFormat::Jpeg);
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Ok(AllowedImageFormat::WebP);
    }
    Err(ThumbnailFetchError::InvalidMagicBytes)
}

pub fn validate_and_reencode_thumbnail(
    raw_bytes: &[u8],
    content_type: Option<&str>,
    target_width: u32,
) -> Result<Vec<u8>, ThumbnailFetchError> {
    if raw_bytes.len() > PROJECT_THUMB_MAX_BYTES {
        return Err(ThumbnailFetchError::Oversize(raw_bytes.len()));
    }
    let header_fmt = check_content_type(content_type)?;
    let magic_fmt = detect_magic_format(raw_bytes)?;
    if header_fmt != magic_fmt {
        return Err(ThumbnailFetchError::InvalidMagicBytes);
    }

    let img_fmt = match magic_fmt {
        AllowedImageFormat::Jpeg => ImageFormat::Jpeg,
        AllowedImageFormat::WebP => ImageFormat::WebP,
    };

    let mut reader = ImageReader::with_format(Cursor::new(raw_bytes), img_fmt);
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(MAX_DECODE_DIMENSION_PX);
    limits.max_image_height = Some(MAX_DECODE_DIMENSION_PX);
    limits.max_alloc = Some(MAX_DECODE_PIXELS.saturating_mul(4));
    reader.limits(limits);

    let decoded = reader
        .decode()
        .map_err(|e| ThumbnailFetchError::DecodeFailed(e.to_string()))?;

    let w = decoded.width();
    let h = decoded.height();
    if w == 0 || h == 0 || (w as u64) * (h as u64) > MAX_DECODE_PIXELS {
        return Err(ThumbnailFetchError::DecodeFailed(
            "invalid dimensions".into(),
        ));
    }

    let resized = if w > target_width {
        let new_h = ((h as f64) * (target_width as f64) / (w as f64))
            .round()
            .max(1.0) as u32;
        decoded.resize_exact(target_width, new_h, FilterType::Triangle)
    } else {
        decoded
    };

    let rgb = resized.to_rgb8();
    let mut out = Vec::new();
    let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 82);
    encoder
        .encode_image(&rgb)
        .map_err(|e| ThumbnailFetchError::DecodeFailed(e.to_string()))?;

    Ok(out)
}

pub fn project_thumbnail_rel_path(project_id: &str) -> Result<String, ThumbnailFetchError> {
    if project_id.is_empty()
        || project_id.len() > 80
        || !project_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err(ThumbnailFetchError::PathSafety(format!(
            "unsafe project_id '{}'",
            project_id
        )));
    }
    security::validate_path_segment(project_id)
        .map_err(|e| ThumbnailFetchError::PathSafety(e.to_string()))?;
    Ok(format!("cache/thumbs/{}.jpg", project_id))
}

pub fn resolve_project_thumbnail_if_exists(ws_root: &Path, project_id: &str) -> Option<String> {
    let rel = project_thumbnail_rel_path(project_id).ok()?;
    let abs = security::resolve_workspace_path_with_root(ws_root, &rel).ok()?;
    if abs.is_file() {
        Some(rel)
    } else {
        None
    }
}

pub fn remove_project_thumbnail(ws_root: &Path, project_id: &str) -> u64 {
    let Ok(rel) = project_thumbnail_rel_path(project_id) else {
        return 0;
    };
    let Ok(abs) = security::resolve_workspace_path_with_root(ws_root, &rel) else {
        return 0;
    };
    if !abs.is_file() {
        return 0;
    }
    let size = std::fs::metadata(&abs).map(|m| m.len()).unwrap_or(0);
    let _ = std::fs::remove_file(&abs);
    size
}

fn write_bytes_atomically(
    ws_root: &Path,
    rel_target: &str,
    bytes: &[u8],
) -> Result<PathBuf, ThumbnailFetchError> {
    let target = security::resolve_workspace_path_with_root(ws_root, rel_target)
        .map_err(|e| ThumbnailFetchError::PathSafety(e.to_string()))?;
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| ThumbnailFetchError::PathSafety(e.to_string()))?;
    }
    let tmp_rel = format!("cache/tmp/thumb_{}.jpg.part", uuid::Uuid::new_v4().simple());
    let tmp_abs = security::resolve_workspace_path_with_root(ws_root, &tmp_rel)
        .map_err(|e| ThumbnailFetchError::PathSafety(e.to_string()))?;
    if let Some(parent) = tmp_abs.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| ThumbnailFetchError::PathSafety(e.to_string()))?;
    }
    std::fs::write(&tmp_abs, bytes).map_err(|e| ThumbnailFetchError::PathSafety(e.to_string()))?;
    if let Err(e) = std::fs::rename(&tmp_abs, &target) {
        let _ = std::fs::copy(&tmp_abs, &target)
            .map_err(|ce| ThumbnailFetchError::PathSafety(format!("{} / {}", e, ce)))?;
        let _ = std::fs::remove_file(&tmp_abs);
    }
    Ok(target)
}

/// Fetches, validates, resizes (320 px), re-encodes as metadata-free JPEG, and stores at
/// `cache/thumbs/<project_id>.jpg`. Never fails callers fatally; logs warnings on skip.
pub async fn fetch_and_store_project_thumbnail(
    ws_root: &Path,
    project_id: &str,
    raw_url: &str,
) -> Result<String, ThumbnailFetchError> {
    let url = validate_thumbnail_url(raw_url)?;
    let rel = project_thumbnail_rel_path(project_id)?;

    let client = reqwest::Client::builder()
        .timeout(PROJECT_THUMB_TIMEOUT)
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= MAX_REDIRECTS {
                return attempt.stop();
            }
            if validate_thumbnail_url(attempt.url().as_str()).is_ok() {
                attempt.follow()
            } else {
                attempt.stop()
            }
        }))
        .build()
        .map_err(|e| ThumbnailFetchError::Network(e.to_string()))?;

    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| ThumbnailFetchError::Network(e.to_string()))?;

    if !resp.status().is_success() {
        return Err(ThumbnailFetchError::Network(format!(
            "HTTP {}",
            resp.status().as_u16()
        )));
    }

    if let Some(len) = resp.content_length() {
        if len > PROJECT_THUMB_MAX_BYTES as u64 {
            return Err(ThumbnailFetchError::Oversize(len as usize));
        }
    }

    let content_type = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    // Validate Content-Type header up-front before streaming body
    check_content_type(content_type.as_deref())?;

    let mut buf = Vec::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| ThumbnailFetchError::Network(e.to_string()))?;
        if buf.len().saturating_add(bytes.len()) > PROJECT_THUMB_MAX_BYTES {
            return Err(ThumbnailFetchError::Oversize(
                buf.len().saturating_add(bytes.len()),
            ));
        }
        buf.extend_from_slice(&bytes);
    }

    let reencoded =
        validate_and_reencode_thumbnail(&buf, content_type.as_deref(), PROJECT_THUMB_WIDTH_PX)?;
    write_bytes_atomically(ws_root, &rel, &reencoded)?;
    Ok(rel)
}

/// Computes total byte size of a workspace thumbnail directory (for cache hygiene accounting).
pub fn dir_size_bytes(dir: &Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return 0;
    };
    let mut total = 0u64;
    for entry in entries.flatten() {
        let path = entry.path();
        if let Ok(meta) = entry.metadata() {
            if meta.is_file() {
                total = total.saturating_add(meta.len());
            } else if meta.is_dir() {
                total = total.saturating_add(dir_size_bytes(&path));
            }
        }
    }
    total
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_test_jpeg(w: u32, h: u32) -> Vec<u8> {
        let img = image::RgbImage::from_fn(w, h, |x, y| {
            image::Rgb([(x % 256) as u8, (y % 256) as u8, 128])
        });
        let mut out = Vec::new();
        let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 85);
        enc.encode_image(&img).unwrap();
        out
    }

    #[test]
    fn test_allowlist_rejects_non_https_userinfo_ports_and_foreign_hosts() {
        assert!(validate_thumbnail_url("https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg").is_ok());
        assert!(validate_thumbnail_url("https://img.youtube.com/vi/dQw4w9WgXcQ/0.jpg").is_ok());
        assert!(validate_thumbnail_url("https://yt3.ggpht.com/abc=s800").is_ok());

        assert!(validate_thumbnail_url("http://i.ytimg.com/vi/abc/0.jpg").is_err());
        assert!(validate_thumbnail_url("https://evil.example/vi/abc/0.jpg").is_err());
        assert!(validate_thumbnail_url("https://i.ytimg.com.evil.com/x.jpg").is_err());
        assert!(validate_thumbnail_url("https://user:pass@i.ytimg.com/x.jpg").is_err());
        assert!(validate_thumbnail_url("https://i.ytimg.com:8443/x.jpg").is_err());
    }

    #[test]
    fn test_rejects_oversize_wrong_mime_wrong_magic_and_malformed_bytes() {
        let oversize = vec![0xFFu8; PROJECT_THUMB_MAX_BYTES + 1];
        assert!(matches!(
            validate_and_reencode_thumbnail(&oversize, Some("image/jpeg"), 320),
            Err(ThumbnailFetchError::Oversize(_))
        ));

        let valid_jpg = make_test_jpeg(640, 360);
        assert!(matches!(
            validate_and_reencode_thumbnail(&valid_jpg, Some("image/png"), 320),
            Err(ThumbnailFetchError::UnsupportedContentType(_))
        ));

        let fake_png = b"\x89PNG\r\n\x1a\nnot-a-jpeg";
        assert!(matches!(
            validate_and_reencode_thumbnail(fake_png, Some("image/jpeg"), 320),
            Err(ThumbnailFetchError::InvalidMagicBytes)
        ));

        // Magic matches JPEG header, body is corrupted -> decoder failure.
        let mut corrupt_jpg = vec![0xFF, 0xD8, 0xFF, 0xE0];
        corrupt_jpg.extend_from_slice(&[0u8; 64]);
        assert!(matches!(
            validate_and_reencode_thumbnail(&corrupt_jpg, Some("image/jpeg"), 320),
            Err(ThumbnailFetchError::DecodeFailed(_))
        ));
    }

    #[test]
    fn test_reencodes_and_resizes_valid_jpeg_and_cleans_up() {
        let valid_jpg = make_test_jpeg(640, 360);
        let reencoded =
            validate_and_reencode_thumbnail(&valid_jpg, Some("image/jpeg; charset=utf-8"), 320)
                .unwrap();
        let decoded = image::load_from_memory_with_format(&reencoded, ImageFormat::Jpeg).unwrap();
        assert_eq!(decoded.width(), 320);
        assert_eq!(decoded.height(), 180);

        let tmp = tempfile::tempdir().unwrap();
        let rel = project_thumbnail_rel_path("proj-abc_123").unwrap();
        assert_eq!(rel, "cache/thumbs/proj-abc_123.jpg");
        write_bytes_atomically(tmp.path(), &rel, &reencoded).unwrap();
        assert_eq!(
            resolve_project_thumbnail_if_exists(tmp.path(), "proj-abc_123").as_deref(),
            Some("cache/thumbs/proj-abc_123.jpg")
        );
        let freed = remove_project_thumbnail(tmp.path(), "proj-abc_123");
        assert!(freed > 0);
        assert!(resolve_project_thumbnail_if_exists(tmp.path(), "proj-abc_123").is_none());
    }

    #[test]
    fn test_path_safety_rejects_traversal_and_special_chars() {
        assert!(project_thumbnail_rel_path("../evil").is_err());
        assert!(project_thumbnail_rel_path("a/b").is_err());
        assert!(project_thumbnail_rel_path("a\\b").is_err());
        assert!(project_thumbnail_rel_path("").is_err());
    }
}
