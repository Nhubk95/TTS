use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use base64::Engine as _;
use serde::Serialize;
use sherpa_onnx::{GenerationConfig, OfflineTts};
use tauri::ipc::Channel;
use tokio::task::spawn_blocking;

use super::offline::pcm_to_wav_bytes;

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
    #[allow(dead_code)]
    Error {
        message: String,
    },
}

/// Managed Tauri state for the stop/abort mechanism.
pub struct PlaybackAbortState {
    pub abort_flag: Arc<AtomicBool>,
}

/// Pre-scan text for sentence-ending punctuation and return silence_ms per chunk.
///
/// Maps sentence boundaries to silence durations per D-05:
/// - Period (`.` or `。`) = 300ms
/// - Question mark (`?` or `？`) = 250ms  
/// - Exclamation mark (`!` or `！`) = 300ms
/// - Comma used as split point = 150ms (artificial boundaries from pre_split)
/// - Default (no recognized punctuation) = 300ms
pub fn pre_scan_punctuation(text: &str) -> Vec<u32> {
    if text.is_empty() {
        return vec![];
    }

    let mut silences: Vec<u32> = Vec::new();
    let mut found_boundary = false;

    for ch in text.chars() {
        match ch {
            '.' | '\u{3002}' => {
                silences.push(300);
                found_boundary = true;
            }
            '?' | '\u{FF1F}' => {
                silences.push(250);
                found_boundary = true;
            }
            '!' | '\u{FF01}' => {
                silences.push(300);
                found_boundary = true;
            }
            _ => {}
        }
    }

    // If no sentence boundaries found, the whole text is one sentence
    if !found_boundary {
        silences.push(300); // default silence
    }

    silences
}

/// For sentences >500 chars, split at the nearest comma.
///
/// Before passing text to sherpa-onnx, scan for sentences exceeding 500 characters.
/// For those, replace the chosen comma with ". " so sherpa-onnx treats
/// comma-split segments as separate sentences.
///
/// Per D-02: If a single sentence exceeds 500 characters, split further at
/// the nearest comma (`,` or CJK `，`).
pub fn pre_split_long_sentences(text: &str) -> String {
    // Split by existing sentence boundaries to find individual sentences
    let mut result = String::new();
    let mut current_sentence = String::new();

    for ch in text.chars() {
        current_sentence.push(ch);

        // Check if we hit a sentence boundary
        let is_boundary = matches!(ch, '.' | '?' | '!' | '\u{3002}' | '\u{FF1F}' | '\u{FF01}');

        if is_boundary {
            // Process this sentence
            if current_sentence.len() > 500 {
                // Find the nearest comma to the middle and split there
                result.push_str(&split_at_comma(&current_sentence));
            } else {
                result.push_str(&current_sentence);
            }
            current_sentence.clear();
        }
    }

    // Handle remaining text (no trailing punctuation)
    if !current_sentence.is_empty() {
        if current_sentence.len() > 500 {
            result.push_str(&split_at_comma(&current_sentence));
        } else {
            result.push_str(&current_sentence);
        }
    }

    result
}

/// Split a long sentence at the comma nearest to the middle.
/// Replaces the comma with ". " to force a sentence boundary.
fn split_at_comma(sentence: &str) -> String {
    let _mid = sentence.len() / 2;
    let chars: Vec<char> = sentence.chars().collect();
    let char_mid = chars.len() / 2;

    // Find the comma position nearest to the middle
    let mut best_pos: Option<usize> = None;
    let mut best_dist = usize::MAX;

    for (i, &ch) in chars.iter().enumerate() {
        if ch == ',' || ch == '\u{FF0C}' {
            let dist = if i > char_mid { i - char_mid } else { char_mid - i };
            if dist < best_dist {
                best_dist = dist;
                best_pos = Some(i);
            }
        }
    }

    match best_pos {
        Some(pos) => {
            // Replace comma with ". " to create sentence boundary
            let mut result = String::new();
            for (i, &ch) in chars.iter().enumerate() {
                if i == pos {
                    result.push_str(". ");
                } else {
                    result.push(ch);
                }
            }
            result
        }
        None => {
            // No comma found — return as-is
            sentence.to_string()
        }
    }
}

/// Streaming synthesis: generates audio per-sentence and sends chunks via Channel.
///
/// Uses sherpa-onnx's progress callback to intercept per-sentence audio.
/// The callback receives cumulative samples — we slice to extract only new samples.
pub async fn synthesize_streaming_audio(
    text: String,
    voice: String,
    channel: Channel<ChunkEvent>,
    engine_state: Arc<Mutex<Option<OfflineTts>>>,
    abort_flag: Arc<AtomicBool>,
) -> Result<(), String> {
    let sid: i32 = voice.parse().unwrap_or(0);

    // Pre-process text: split long sentences at commas (D-02)
    let processed_text = pre_split_long_sentences(&text);

    // Pre-scan for punctuation-based silence durations (D-05)
    let silence_map = pre_scan_punctuation(&processed_text);

    spawn_blocking(move || {
        let guard = engine_state
            .lock()
            .map_err(|_| "Engine lock poisoned".to_string())?;

        let engine = guard.as_ref().ok_or_else(|| {
            "The offline speech model could not be loaded. Try restarting the app.".to_string()
        })?;

        let sample_rate = engine.sample_rate() as u32;

        // Shared state between callback and post-loop flush
        let shared_state = Arc::new(Mutex::new((
            Vec::<f32>::new(),  // accumulated_samples
            0u32,               // chunk_index
            0usize,             // prev_len
        )));

        let channel_clone = channel.clone();
        let abort_clone = abort_flag.clone();
        let state_clone = Arc::clone(&shared_state);
        let silence_map_clone = silence_map.clone();

        let gen_config = GenerationConfig {
            sid,
            speed: 1.0,
            ..Default::default()
        };

        let _audio = engine.generate_with_config(
            &processed_text,
            &gen_config,
            Some(move |samples: &[f32], progress: f32| -> bool {
                // Check abort flag
                if abort_clone.load(Ordering::Relaxed) {
                    return false;
                }

                let mut state = state_clone.lock().unwrap();
                let (ref mut accumulated, ref mut chunk_idx, ref mut prev_len) = *state;

                if samples.len() < *prev_len {
                    // Buffer reset — sentence boundary detected.
                    // Flush accumulated samples as a complete sentence chunk.
                    if !accumulated.is_empty() {
                        if let Ok(wav) = pcm_to_wav_bytes(accumulated, sample_rate) {
                            let b64 = base64::engine::general_purpose::STANDARD.encode(&wav);
                            let silence_ms = silence_map
                                .get(*chunk_idx as usize)
                                .copied()
                                .unwrap_or(300);

                            let _ = channel_clone.send(ChunkEvent::Audio {
                                audio_base64: b64,
                                chunk_index: *chunk_idx,
                                progress,
                                silence_ms,
                            });
                            *chunk_idx += 1;
                        }
                        accumulated.clear();
                    }
                    // Start accumulating new sentence
                    accumulated.extend_from_slice(samples);
                    *prev_len = samples.len();
                } else {
                    // Within same sentence — accumulate new samples only
                    let new_samples = &samples[*prev_len..];
                    accumulated.extend_from_slice(new_samples);
                    *prev_len = samples.len();
                }
                true
            }),
        );

        // Flush final accumulated sentence (last sentence has no buffer reset after it)
        {
            let mut state = shared_state.lock().unwrap();
            let (ref accumulated, ref mut chunk_idx, _) = *state;

            if !accumulated.is_empty() {
                if let Ok(wav) = pcm_to_wav_bytes(accumulated, sample_rate) {
                    let b64 = base64::engine::general_purpose::STANDARD.encode(&wav);
                    let silence_ms = silence_map_clone
                        .get(*chunk_idx as usize)
                        .copied()
                        .unwrap_or(300);

                    let _ = channel.send(ChunkEvent::Audio {
                        audio_base64: b64,
                        chunk_index: *chunk_idx,
                        progress: 1.0,
                        silence_ms,
                    });
                    *chunk_idx += 1;
                }
            }

            // Send finished event
            let _ = channel.send(ChunkEvent::Finished {
                total_chunks: *chunk_idx,
            });
        }

        Ok(())
    })
    .await
    .map_err(|e| format!("Streaming TTS task failed: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_pre_scan_punctuation_basic_sentences() {
        // "Hello. World? Yes!" -> 3 sentence boundaries
        let silences = pre_scan_punctuation("Hello. World? Yes!");
        assert_eq!(silences.len(), 3);
        assert_eq!(silences[0], 300); // period = 300ms
        assert_eq!(silences[1], 250); // question = 250ms
        assert_eq!(silences[2], 300); // exclamation = 300ms
    }

    #[test]
    fn test_pre_scan_punctuation_cjk() {
        // CJK sentence-ending punctuation: 。？！
        let silences = pre_scan_punctuation("你好。世界？对！");
        assert_eq!(silences.len(), 3);
        assert_eq!(silences[0], 300); // CJK period 。 = 300ms
        assert_eq!(silences[1], 250); // CJK question ？ = 250ms
        assert_eq!(silences[2], 300); // CJK exclamation ！ = 300ms
    }

    #[test]
    fn test_pre_scan_punctuation_single_sentence() {
        // Single sentence with no trailing punctuation
        let silences = pre_scan_punctuation("Hello world");
        assert_eq!(silences.len(), 1);
        assert_eq!(silences[0], 300); // default = 300ms
    }

    #[test]
    fn test_pre_scan_punctuation_empty() {
        let silences = pre_scan_punctuation("");
        assert!(silences.is_empty());
    }

    #[test]
    fn test_pre_split_long_sentences_no_split_needed() {
        let text = "This is a short sentence.";
        let result = pre_split_long_sentences(text);
        assert_eq!(result, text); // No change — under 500 chars
    }

    #[test]
    fn test_pre_split_long_sentences_splits_at_comma() {
        // Create a sentence > 500 chars with a comma in the middle
        let long_part_a = "A".repeat(300);
        let long_part_b = "B".repeat(250);
        let text = format!("{}, {}.", long_part_a, long_part_b);
        let result = pre_split_long_sentences(&text);
        // The comma should be replaced with ". " to force a sentence boundary
        assert!(
            result.contains(". "),
            "Should contain forced sentence boundary, got: {}",
            &result[..50]
        );
        assert_ne!(result, text, "Should differ from original");
    }

    #[test]
    fn test_pre_split_long_sentences_no_comma() {
        // Sentence > 500 chars but no comma — cannot split, returned as-is
        let text = format!("{}.", "A".repeat(600));
        let result = pre_split_long_sentences(&text);
        assert_eq!(result, text); // No comma to split at
    }
}
