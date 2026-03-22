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

/// A sentence chunk with text and its trailing punctuation silence duration.
struct SentenceChunk {
    text: String,
    silence_ms: u32,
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
/// Instead of relying on sherpa-onnx's progress callback (which has unreliable
/// buffer behavior), we split the text ourselves and call generate_with_config
/// for each sentence individually. Each complete sentence is sent to the frontend
/// as a separate chunk for immediate playback.
pub async fn synthesize_streaming_audio(
    text: String,
    voice: String,
    channel: Channel<ChunkEvent>,
    engine_state: Arc<Mutex<Option<OfflineTts>>>,
    abort_flag: Arc<AtomicBool>,
) -> Result<(), String> {
    let sid: i32 = voice.parse().unwrap_or(0);

    // Split text into sentences at punctuation marks
    let sentences = split_into_sentences(&text);
    let total_sentences = sentences.len() as u32;

    spawn_blocking(move || {
        let guard = engine_state
            .lock()
            .map_err(|_| "Engine lock poisoned".to_string())?;

        let engine = guard.as_ref().ok_or_else(|| {
            "The offline speech model could not be loaded. Try restarting the app.".to_string()
        })?;

        let sample_rate = engine.sample_rate() as u32;
        let mut chunk_index: u32 = 0;

        let gen_config = GenerationConfig {
            sid,
            speed: 1.0,
            ..Default::default()
        };

        for (i, sentence) in sentences.iter().enumerate() {
            // Check abort flag before each sentence
            if abort_flag.load(Ordering::Relaxed) {
                break;
            }

            // Generate audio for this single sentence
            let audio = match engine.generate_with_config(
                &sentence.text,
                &gen_config,
                None::<fn(&[f32], f32) -> bool>,
            ) {
                Some(a) => a,
                None => continue, // Skip sentences that fail to generate
            };

            let samples = audio.samples();
            if samples.is_empty() {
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
