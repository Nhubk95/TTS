use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use base64::Engine as _;
use serde::Serialize;
use sherpa_onnx::GenerationConfig;
use tauri::ipc::Channel;
use tokio::task::spawn_blocking;

use super::offline::pcm_to_wav_bytes;
use super::normalize::normalize_numbers;

/// Events sent to the frontend via Tauri Channel during streaming synthesis.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "event", content = "data")]
pub enum ChunkEvent {
    #[serde(rename_all = "camelCase")]
    Audio {
        audio_base64: String,
        chunk_index: u32,
        progress: f32,
        silence_ms: u32,
    },
    Finished {
        total_chunks: u32,
    },
    /// Emitted when synthesis produced no audio at all (see the total-failure
    /// guard in [`synthesize_streaming_audio`]). Previously unused — and that was
    /// precisely the bug.
    Error {
        message: String,
    },
}

/// Managed Tauri state for the stop/abort mechanism.
pub struct PlaybackAbortState {
    pub abort_flag: Arc<AtomicBool>,
}

/// A sentence chunk with text and its trailing punctuation silence duration.
///
/// Fields stay private; the harness reads them through [`sentence_text`] /
/// [`sentence_silence_ms`] so widening field visibility is never necessary.
pub struct SentenceChunk {
    text: String,
    silence_ms: u32,
}

/// Read accessor for [`SentenceChunk::text`] (used by the `spike` facade).
pub fn sentence_text(c: &SentenceChunk) -> &str {
    &c.text
}

/// Read accessor for [`SentenceChunk::silence_ms`] (used by the `spike` facade).
pub fn sentence_silence_ms(c: &SentenceChunk) -> u32 {
    c.silence_ms
}

/// Split text into sentence chunks at defined punctuation marks.
///
/// Recognized sentence-ending punctuation (per D-05):
/// - Period (`.` or `。`) → 300ms silence
/// - Question mark (`?` or `？`) → 250ms silence
/// - Exclamation mark (`!` or `！`) → 300ms silence
///
/// If no punctuation is found, the entire text is returned as one chunk.
/// Does NOT split mid-sentence — only splits at recognized punctuation.
pub fn split_into_sentences(text: &str) -> Vec<SentenceChunk> {
    if text.trim().is_empty() {
        return vec![];
    }

    let mut chunks: Vec<SentenceChunk> = Vec::new();
    let mut current = String::new();

    for ch in text.chars() {
        current.push(ch);

        let silence_ms = match ch {
            '.' | '\u{3002}' => Some(300),  // Period
            '?' | '\u{FF1F}' => Some(250),  // Question mark
            '!' | '\u{FF01}' => Some(300),  // Exclamation mark
            _ => None,
        };

        if let Some(ms) = silence_ms {
            let trimmed = current.trim().to_string();
            if !trimmed.is_empty() {
                chunks.push(SentenceChunk {
                    text: trimmed,
                    silence_ms: ms,
                });
            }
            current.clear();
        }
    }

    // Handle remaining text (no trailing punctuation)
    let remaining = current.trim().to_string();
    if !remaining.is_empty() {
        chunks.push(SentenceChunk {
            text: remaining,
            silence_ms: 300, // default silence
        });
    }

    // If input had no punctuation at all, we already have the full text as one chunk
    chunks
}

/// Streaming synthesis: splits text into sentences and generates audio per-sentence.
///
/// Engine-agnostic (ENG-04). The `gen_config` is built by the caller via
/// `commands::tts::gen_config_for`, because the correct config is per-engine:
/// Supertonic needs `extra.lang` and `num_steps: 8`, Kokoro needs neither. This
/// function used to construct the config itself from `sid` plus
/// `..Default::default()`, which meant Supertonic received no language at all and
/// silently phonemized every sentence as English (MEASURED — see
/// `tests/supertonic_spike.rs::supertonic_missing_lang_silently_renders_as_english`).
/// Nothing in this file constructs a config any more — that is deliberate.
pub async fn synthesize_streaming_audio(
    text: String,
    gen_config: GenerationConfig,
    channel: Channel<ChunkEvent>,
    slot: Arc<crate::tts::engine::OfflineEngineSlot>,
    abort_flag: Arc<AtomicBool>,
) -> Result<(), String> {
    // Normalize numbers to words before splitting
    let normalized = normalize_numbers(&text);

    // Split text into sentences at punctuation marks
    let sentences = split_into_sentences(&normalized);
    let total_sentences = sentences.len() as u32;

    // D-16 instrumentation. Started BEFORE `spawn_blocking` so the reported
    // `first_chunk_ms` includes the blocking-pool hop the real Play path pays,
    // not just the generate call. Shipped deliberately: it is `eprintln!` to
    // stderr, matching the diagnostic style already used across `offline.rs` /
    // `supertonic.rs`, and the `[stream-latency]` prefix makes it filterable.
    let t_start = std::time::Instant::now();

    spawn_blocking(move || {
        // A poisoned lock must not strand the engine — recover the guard rather
        // than failing (matches every other lock site on the slot).
        let guard = slot.current.lock().unwrap_or_else(|e| e.into_inner());
        let loaded = guard.as_ref().ok_or_else(|| {
            "The offline speech model could not be loaded. Try restarting the app.".to_string()
        })?;

        // Read off the engine at load time, never hardcoded (Pitfall #6:
        // Kokoro 24 kHz, Supertonic 44.1 kHz).
        let sample_rate = loaded.sample_rate;
        let engine = &loaded.tts;

        let mut chunk_index: u32 = 0;
        let mut failed: u32 = 0;

        for (i, sentence) in sentences.iter().enumerate() {
            // Check abort flag before each sentence
            if abort_flag.load(Ordering::Relaxed) {
                break;
            }

            // Counted in `chars()`, not bytes — the threshold D-16 sets is a
            // character count and CJK is 3 bytes per character.
            let chars = sentence.text.chars().count();

            // Generate audio for this single sentence
            let t_gen = std::time::Instant::now();
            let audio = match engine.generate_with_config(
                &sentence.text,
                &gen_config,
                None::<fn(&[f32], f32) -> bool>,
            ) {
                Some(a) => a,
                None => {
                    failed += 1;
                    continue;
                }
            };
            let gen_ms = t_gen.elapsed().as_millis();

            let samples = audio.samples();
            if samples.is_empty() {
                failed += 1;
                continue;
            }

            // Convert to WAV and base64
            let wav = pcm_to_wav_bytes(samples, sample_rate)?;
            let b64 = base64::engine::general_purpose::STANDARD.encode(&wav);
            let progress = (i + 1) as f32 / total_sentences as f32;

            let _ = channel.send(ChunkEvent::Audio {
                audio_base64: b64,
                chunk_index,
                progress,
                silence_ms: sentence.silence_ms,
            });
            chunk_index += 1;

            // D-16: time-to-first-audio is the number the streaming threshold is
            // chosen against, so it gets its own line with the inputs that
            // explain it. `chunk_index` was incremented just above, so `== 1`
            // is "the first chunk has just been sent".
            if chunk_index == 1 {
                eprintln!(
                    "[stream-latency] first_chunk_ms={} sentence_chars={} total_sentences={} sid={} num_steps={}",
                    t_start.elapsed().as_millis(),
                    chars,
                    total_sentences,
                    gen_config.sid,
                    gen_config.num_steps,
                );
            }

            // One line per chunk so the whole paragraph's shape is visible, not
            // just its opening.
            eprintln!(
                "[stream-latency] chunk={} chars={} gen_ms={} cumulative_ms={}",
                chunk_index - 1,
                chars,
                gen_ms,
                t_start.elapsed().as_millis(),
            );
        }

        // Total failure must not look like success. Without this guard, every
        // sentence returning `None` emitted `Finished { total_chunks: 0 }`: a
        // successful-looking result with no audio and no error anywhere.
        //
        // Reachable whenever Supertonic gets an unsupported or unknown `extra.lang`
        // VALUE — MEASURED for "zh", "th", "xx" and "" in
        // `tests/supertonic_spike.rs::supertonic_unsupported_lang_value_errors`.
        // That is the ZH/TH path UI-04 covers in the frontend and
        // `validate_language` covers in the backend; this is the last line of defence
        // if both are bypassed.
        if chunk_index == 0 && failed > 0 {
            eprintln!("Streaming synthesis produced no audio: {failed} sentence(s) failed");
            let _ = channel.send(ChunkEvent::Error {
                message: "Offline speech generation failed. Try again or switch to Google Cloud."
                    .to_string(),
            });
            return Ok(());
        }

        // Send finished event
        let _ = channel.send(ChunkEvent::Finished {
            total_chunks: chunk_index,
        });

        Ok(())
    })
    .await
    .map_err(|e| format!("Streaming TTS task failed: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_split_into_sentences_basic() {
        let chunks = split_into_sentences("Hello world. How are you? Great!");
        assert_eq!(chunks.len(), 3);
        assert_eq!(chunks[0].text, "Hello world.");
        assert_eq!(chunks[0].silence_ms, 300);
        assert_eq!(chunks[1].text, "How are you?");
        assert_eq!(chunks[1].silence_ms, 250);
        assert_eq!(chunks[2].text, "Great!");
        assert_eq!(chunks[2].silence_ms, 300);
    }

    #[test]
    fn test_split_into_sentences_cjk() {
        let chunks = split_into_sentences("你好。世界？对！");
        assert_eq!(chunks.len(), 3);
        assert_eq!(chunks[0].text, "你好。");
        assert_eq!(chunks[0].silence_ms, 300);
        assert_eq!(chunks[1].text, "世界？");
        assert_eq!(chunks[1].silence_ms, 250);
        assert_eq!(chunks[2].text, "对！");
        assert_eq!(chunks[2].silence_ms, 300);
    }

    #[test]
    fn test_split_into_sentences_no_punctuation() {
        let chunks = split_into_sentences("Hello world without punctuation");
        assert_eq!(chunks.len(), 1);
        assert_eq!(chunks[0].text, "Hello world without punctuation");
        assert_eq!(chunks[0].silence_ms, 300);
    }

    #[test]
    fn test_split_into_sentences_empty() {
        let chunks = split_into_sentences("");
        assert!(chunks.is_empty());
        let chunks2 = split_into_sentences("   ");
        assert!(chunks2.is_empty());
    }

    #[test]
    fn test_split_into_sentences_no_mid_sentence_cut() {
        // Commas should NOT cause splits — only sentence-ending punctuation
        let chunks = split_into_sentences("Hello, world, this is a long sentence with commas.");
        assert_eq!(chunks.len(), 1);
        assert_eq!(chunks[0].text, "Hello, world, this is a long sentence with commas.");
    }

    #[test]
    fn test_split_into_sentences_trailing_text() {
        // Text after last punctuation should be its own chunk
        let chunks = split_into_sentences("First sentence. Second part without ending");
        assert_eq!(chunks.len(), 2);
        assert_eq!(chunks[0].text, "First sentence.");
        assert_eq!(chunks[1].text, "Second part without ending");
    }

    #[test]
    fn test_split_into_sentences_mixed() {
        let chunks = split_into_sentences("English text. 中文句子。Another one? 最后！");
        assert_eq!(chunks.len(), 4);
        assert_eq!(chunks[0].silence_ms, 300); // period
        assert_eq!(chunks[1].silence_ms, 300); // CJK period
        assert_eq!(chunks[2].silence_ms, 250); // question
        assert_eq!(chunks[3].silence_ms, 300); // CJK exclamation
    }
}
