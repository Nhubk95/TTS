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

/// D-16 first-audio latency probe (plan 02-13).
///
/// **What this measures, precisely:** wall-clock from calling
/// [`synthesize_streaming_audio`] to the moment the first `ChunkEvent::Audio`
/// has been *serialized and handed to the channel handler*. That covers
/// `normalize_numbers`, `split_into_sentences`, the `spawn_blocking` hop,
/// `generate_with_config` on the leading sentence, `pcm_to_wav_bytes`, the
/// base64 encode and the JSON serialization of the payload — i.e. every
/// Rust-side cost the real Play path pays before audio leaves the backend.
///
/// **What it does NOT measure:** the webview hop (`Webview::eval` or the
/// fetch-channel round trip for large payloads), the JS base64 decode,
/// `decodeAudioData`, and `AudioContext` scheduling. Those are real and are
/// re-checked in the running app by plan 02-14. Treat the numbers here as a
/// **lower bound on user-perceived** time-to-first-audio, and as an exact
/// measure of the backend term that dominates it.
///
/// It also does not include the one-time lazy engine load: D-10 puts that behind
/// the existing Play "loading" state, and it is paid once per engine selection,
/// not once per Play. The probe loads the engine and then discards a warm-up
/// synthesis before recording anything, so every reported figure is a warm call
/// — the common case. The cold penalty is measured separately and printed.
///
/// Lives inside the crate rather than in `tests/` for the same reason
/// `engine.rs::rss_probe` does: it needs the private `SentenceChunk` fields and
/// `commands::tts::gen_config_for`, and widening the `spike` facade for a
/// measurement harness is not worth the public surface.
///
/// Run:
/// ```bash
/// cd src-tauri && cargo test --lib latency_probe -- --ignored --nocapture --test-threads=1
/// ```
#[cfg(test)]
mod latency_probe {
    use super::*;
    use crate::commands::tts::gen_config_for;
    use crate::tts::engine::{EngineId, LoadedEngine, OfflineEngineSlot};
    use std::path::PathBuf;
    use std::sync::Mutex;
    use tauri::ipc::InvokeResponseBody;

    /// sid 0 ("Female 1" after 02-04's listen check). Phase 1 measured latency as
    /// flat across sids (mean spread under 5% over all ten), so one sid is
    /// representative; the threshold is not a per-voice quantity.
    const PROBE_SID: i32 = 0;

    /// Repetitions for the headline rows. The median is reported so a single
    /// scheduler hiccup cannot move the threshold.
    const REPS: usize = 3;

    fn supertonic_slot() -> Arc<OfflineEngineSlot> {
        let home = std::env::var("HOME").expect("HOME must be set");
        let dir = crate::tts::supertonic::supertonic_model_dir_from_app_data(
            PathBuf::from(home)
                .join("Library")
                .join("Application Support")
                .join("com.tts.app"),
        );
        assert!(
            dir.is_dir(),
            "Supertonic model dir missing at {}. Install the model before running this probe.",
            dir.display(),
        );
        let state = crate::tts::supertonic::init_engine_from_dir(dir)
            .unwrap_or_else(|e| panic!("Supertonic init_engine_from_dir failed: {e}"));
        let tts = state
            .engine
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .take()
            .expect("engine present after init");
        let sample_rate = tts.sample_rate() as u32;
        let slot = Arc::new(OfflineEngineSlot::empty());
        slot.install(LoadedEngine {
            id: EngineId::Supertonic,
            tts,
            sample_rate,
        });
        slot
    }

    struct Measurement {
        first_chunk_ms: u128,
        first_sentence_chars: usize,
        total_chunks: usize,
        total_ms: u128,
    }

    /// One end-to-end run of the real streaming function against a real channel.
    async fn measure(text: &str, lang: &str, slot: &Arc<OfflineEngineSlot>) -> Measurement {
        // Count what the ENGINE sees, after number normalization — not the raw input.
        let normalized = crate::tts::normalize::normalize_numbers(text);
        let first_sentence_chars = split_into_sentences(&normalized)
            .first()
            .map(|c| c.text.chars().count())
            .expect("probe corpus must be non-empty");

        let events: Arc<Mutex<Vec<(u128, usize)>>> = Arc::new(Mutex::new(Vec::new()));
        let sink = Arc::clone(&events);
        let t0 = std::time::Instant::now();

        // A real `tauri::ipc::Channel`. `send` runs `IpcResponse::body()` — the
        // full JSON serialization of the base64 payload — before the handler is
        // called, so the timestamp taken here is genuinely "audio is ready to
        // leave the backend", not "audio exists in memory".
        let channel = Channel::new(move |body: InvokeResponseBody| {
            let ms = t0.elapsed().as_millis();
            let bytes = match &body {
                InvokeResponseBody::Json(s) => s.len(),
                InvokeResponseBody::Raw(b) => b.len(),
            };
            sink.lock()
                .unwrap_or_else(|e| e.into_inner())
                .push((ms, bytes));
            Ok(())
        });

        synthesize_streaming_audio(
            text.to_string(),
            gen_config_for(EngineId::Supertonic, PROBE_SID, lang),
            channel,
            Arc::clone(slot),
            Arc::new(AtomicBool::new(false)),
        )
        .await
        .unwrap_or_else(|e| panic!("streaming failed for lang={lang}: {e}"));

        let total_ms = t0.elapsed().as_millis();
        let ev = events.lock().unwrap_or_else(|e| e.into_inner());
        assert!(
            ev.len() >= 2,
            "expected at least one Audio event plus Finished for lang={lang}, got {}",
            ev.len()
        );
        assert!(
            ev[0].1 > 10_000,
            "first event for lang={lang} is only {} bytes — that is an Error/Finished \
             payload, not audio",
            ev[0].1
        );

        Measurement {
            first_chunk_ms: ev[0].0,
            first_sentence_chars,
            total_chunks: ev.len() - 1, // last event is Finished
            total_ms,
        }
    }

    async fn median_first_chunk_ms(
        text: &str,
        lang: &str,
        slot: &Arc<OfflineEngineSlot>,
        reps: usize,
    ) -> (Measurement, Vec<u128>) {
        let mut samples: Vec<u128> = Vec::with_capacity(reps);
        let mut last: Option<Measurement> = None;
        for _ in 0..reps {
            let m = measure(text, lang, slot).await;
            samples.push(m.first_chunk_ms);
            last = Some(m);
        }
        let mut sorted = samples.clone();
        sorted.sort_unstable();
        let median = sorted[sorted.len() / 2];
        let mut m = last.expect("at least one rep");
        m.first_chunk_ms = median;
        (m, samples)
    }

    // -----------------------------------------------------------------------
    // Corpus
    //
    // Every headline paragraph splits into 4 sentences, per the plan. The
    // leading sentence is the only one that can affect time-to-first-audio (the
    // loop is strictly sequential and emits chunk 0 before sentence 1 starts) —
    // the tail exists so the per-chunk `[stream-latency]` lines show the whole
    // paragraph's shape, and so the run resembles a real paste rather than a
    // one-sentence micro-benchmark.
    // -----------------------------------------------------------------------

    /// `(label, lang, paragraph)` — the nine rows plan 02-13 specifies.
    const HEADLINE: &[(&str, &str, &str)] = &[
        ("en", "en", "The old harbour lay quiet at dawn on a cold winter morning. Gulls circled slowly above the grey water. A single fishing boat returned to the pier. Someone in the village was already awake."),
        ("ja", "ja", "今日の午後は、とても暑くて長い一日になりそうですね。窓を開けて風を入れましょう。冷たい飲み物も用意します。夕方には少し涼しくなるでしょう。"),
        ("ko", "ko", "오늘 오후는 정말 덥고 긴 하루가 될 것 같네요. 창문을 열고 바람을 들여봅시다. 차가운 음료도 준비하겠습니다. 저녁에는 조금 시원해질 거예요."),
        ("fr", "fr", "Le vieux port restait calme à l'aube par un matin d'hiver froid. Les mouettes tournaient au-dessus de l'eau grise. Un bateau de pêche est rentré au quai. Quelqu'un était déjà réveillé au village."),
        ("de", "de", "Der alte Hafen lag im Morgengrauen an einem kalten Wintertag still. Möwen kreisten langsam über dem grauen Wasser. Ein einzelnes Fischerboot kehrte zum Steg zurück. Jemand im Dorf war schon wach."),
        ("es", "es", "El viejo puerto estaba tranquilo al amanecer en una fría mañana. Las gaviotas giraban despacio sobre el agua gris. Un solo barco pesquero regresó al muelle. Alguien del pueblo ya estaba despierto."),
        ("vi", "vi", "Bến cảng cũ vẫn yên tĩnh vào lúc bình minh một sáng mùa đông. Đàn mòng biển lượn chậm trên mặt nước xám. Một chiếc thuyền cá quay về bến. Ai đó trong làng đã thức dậy."),
        ("en (short)", "en", "The harbour was quiet at dawn. Gulls circled above the water. A boat returned to the pier. Someone was awake."),
        ("ja (short)", "ja", "今日はとても暑いですね。窓を開けましょう。冷たい飲み物です。夕方は涼しいです。"),
    ];

    /// Length sweep. The threshold is the largest character count whose measured
    /// first-chunk time is still inside the ~1000 ms budget, so it has to be read
    /// off a curve — a single point per language can only be interpolated from,
    /// and D-16 forbids exactly that kind of inference. Two sentences each to
    /// keep the sweep affordable; only the first one is timed.
    ///
    /// All seven languages are swept, not just the CJK/Latin extremes: the first
    /// run showed `fr`/`de`/`es`/`vi` are materially slower per character than
    /// `en` at the same length (1137-1217 ms where `en` is 976), so an English
    /// slope applied to the others would have produced a threshold nobody
    /// measured.
    const SWEEP: &[(&str, &str)] = &[
        ("en", "The harbour was quiet. Gulls circled above."),
        ("en", "The harbour was quiet at dawn. Gulls circled above."),
        ("en", "The old harbour was quiet at dawn today. Gulls circled above."),
        ("en", "The old harbour was quiet at dawn on a cold day. Gulls circled above."),
        ("en", "The old harbour lay quiet at dawn on a cold winter morning. Gulls circled above."),
        ("en", "The old stone harbour lay very quiet at dawn on a cold winter morning. Gulls circled above."),
        ("en", "The old stone harbour lay very quiet at dawn on a cold and windy winter morning. Gulls circled above."),
        ("en", "The old stone harbour lay completely quiet at dawn on a cold and windy winter morning beside the sea. Gulls circled above."),
        ("ja", "今日は暑いですね。窓を開けましょう。"),
        ("ja", "今日はとても暑いですね。窓を開けましょう。"),
        ("ja", "今日はとても暑い一日になりそうです。窓を開けましょう。"),
        ("ja", "今日はとても暑くて長い一日になりそうです。窓を開けましょう。"),
        ("ja", "今日の午後は、とても暑くて長い一日になりそうですね。窓を開けましょう。"),
        ("ja", "今日の午後から夜にかけては、とても暑くて長い一日になりそうですね。窓を開けましょう。"),
        ("ja", "今日の午後から夜にかけては、湿度が高くてとても暑くて長い一日になりそうな天気ですね。窓を開けましょう。"),
        ("ko", "오늘은 덥네요. 창문을 열어요."),
        ("ko", "오늘은 정말 덥네요. 창문을 열어요."),
        ("ko", "오늘 오후는 정말 덥네요. 창문을 열어요."),
        ("ko", "오늘 오후는 정말 덥고 긴 하루가 될 것 같아요. 창문을 열어요."),
        ("ko", "오늘 오후는 정말 덥고 긴 하루가 될 것 같습니다. 창문을 열어요."),
        ("ko", "오늘 오후부터 저녁까지는 정말 덥고 긴 하루가 될 것 같네요. 창문을 열어요."),
        ("fr", "Le vieux port restait calme à l'aube. Les mouettes tournaient."),
        ("fr", "Le vieux port restait calme à l'aube ce matin. Les mouettes tournaient."),
        ("fr", "Le vieux port restait calme à l'aube ce matin d'hiver. Les mouettes tournaient."),
        ("fr", "Le vieux port restait calme à l'aube par un matin d'hiver froid. Les mouettes tournaient."),
        ("de", "Der alte Hafen lag im Morgengrauen still. Möwen kreisten langsam."),
        ("de", "Der alte Hafen lag am Morgen an einem kalten Tag still. Möwen kreisten langsam."),
        ("de", "Der alte Hafen lag im Morgengrauen an einem kalten Wintertag still. Möwen kreisten langsam."),
        ("es", "El viejo puerto estaba tranquilo al alba. Las gaviotas giraban."),
        ("es", "El viejo puerto estaba tranquilo al alba de hoy. Las gaviotas giraban."),
        ("es", "El viejo puerto estaba tranquilo al alba de un día frío. Las gaviotas giraban."),
        ("es", "El viejo puerto estaba tranquilo al amanecer en una fría mañana. Las gaviotas giraban."),
        ("vi", "Bến cảng cũ vẫn yên tĩnh vào lúc bình minh. Đàn mòng biển lượn chậm."),
        ("vi", "Bến cảng cũ vẫn yên tĩnh vào lúc bình minh hôm nay. Đàn mòng biển lượn chậm."),
        ("vi", "Bến cảng cũ vẫn yên tĩnh vào lúc bình minh một sáng mùa đông. Đàn mòng biển lượn chậm."),
    ];

    /// D-16 (plan 02-13). Prints the headline table, the length sweep and the
    /// observed fixed per-call floor; writes `/tmp/supertonic-stream-latency.json`.
    ///
    /// **No threshold is asserted.** Same reasoning as `rss_probe`: a latency
    /// gate is machine-dependent and would go red on a slower CI box for reasons
    /// that say nothing about correctness. The assertions here are structural —
    /// audio was produced, and enough of it.
    #[tokio::test]
    #[ignore = "requires the Supertonic 3 model on disk; measures wall-clock latency"]
    async fn supertonic_first_chunk_latency() {
        let t_load = std::time::Instant::now();
        let slot = supertonic_slot();
        let load_ms = t_load.elapsed().as_millis();
        eprintln!("\n[latency] engine load = {load_ms} ms (paid once per selection, behind Play's existing loading state)");

        // Cold vs warm: the very first inference after a load is slower. Recorded
        // so the difference is visible rather than silently folded into row 1.
        let cold = measure(HEADLINE[0].2, HEADLINE[0].1, &slot).await;
        eprintln!(
            "[latency] cold first call (en, {} chars) = {} ms",
            cold.first_sentence_chars, cold.first_chunk_ms
        );

        let mut rows = Vec::new();
        eprintln!("\n[latency] === headline (median of {REPS}) ===");
        eprintln!("lang       | first_sentence_chars | first_chunk_ms | samples");
        for (label, lang, text) in HEADLINE {
            let (m, samples) = median_first_chunk_ms(text, lang, &slot, REPS).await;
            assert!(
                m.total_chunks >= 4,
                "headline paragraph for {label} must chunk into >= 4 sentences, got {}",
                m.total_chunks
            );
            eprintln!(
                "{:<10} | {:<20} | {:<14} | {:?}",
                label, m.first_sentence_chars, m.first_chunk_ms, samples
            );
            rows.push(serde_json::json!({
                "label": label,
                "lang": lang,
                "first_sentence_chars": m.first_sentence_chars,
                "first_chunk_ms": m.first_chunk_ms,
                "samples_ms": samples,
                "total_chunks": m.total_chunks,
                "total_ms": m.total_ms,
            }));
        }

        let mut sweep = Vec::new();
        eprintln!("\n[latency] === length sweep (median of {REPS}) ===");
        eprintln!("lang | first_sentence_chars | first_chunk_ms | ms_per_char | samples");
        for (lang, text) in SWEEP {
            let (m, samples) = median_first_chunk_ms(text, lang, &slot, REPS).await;
            let per_char = m.first_chunk_ms as f64 / m.first_sentence_chars as f64;
            eprintln!(
                "{:<4} | {:<20} | {:<14} | {:<11.1} | {:?}",
                lang, m.first_sentence_chars, m.first_chunk_ms, per_char, samples
            );
            sweep.push(serde_json::json!({
                "lang": lang,
                "first_sentence_chars": m.first_sentence_chars,
                "first_chunk_ms": m.first_chunk_ms,
                "samples_ms": samples,
                "ms_per_char": per_char,
            }));
        }

        let out = serde_json::json!({
            "engine_load_ms": load_ms,
            "cold_first_call_ms": cold.first_chunk_ms,
            "sid": PROBE_SID,
            "num_steps": crate::tts::supertonic::DEFAULT_NUM_STEPS,
            "reps": REPS,
            "headline": rows,
            "sweep": sweep,
        });
        std::fs::write(
            "/tmp/supertonic-stream-latency.json",
            serde_json::to_string_pretty(&out).expect("summary must serialize"),
        )
        .expect("must be able to write /tmp/supertonic-stream-latency.json");
        eprintln!("\n[out] wrote /tmp/supertonic-stream-latency.json");
    }
}
