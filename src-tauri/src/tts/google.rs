use base64::engine::general_purpose::STANDARD;
use base64::Engine;

use super::types::{AudioConfig, SynthesisRequest, SynthesisResponse, TextInput, VoiceSelection};

const API_URL: &str = "https://texttospeech.googleapis.com/v1/text:synthesize";

pub async fn synthesize_speech(
    client: &reqwest::Client,
    api_key: &str,
    text: &str,
    language_code: &str,
    voice_name: &str,
) -> Result<Vec<u8>, String> {
    let request_body = SynthesisRequest {
        input: TextInput {
            text: text.to_string(),
        },
        voice: VoiceSelection {
            language_code: language_code.to_string(),
            name: voice_name.to_string(),
        },
        audio_config: AudioConfig {
            audio_encoding: "MP3".to_string(),
        },
    };

    let resp = client
        .post(API_URL)
        .header("X-Goog-Api-Key", api_key)
        .json(&request_body)
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("API error ({}): {}", status, body));
    }

    let tts_resp: SynthesisResponse = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    let audio_bytes = STANDARD
        .decode(&tts_resp.audio_content)
        .map_err(|e| format!("Base64 decode error: {}", e))?;

    Ok(audio_bytes)
}

pub async fn test_key(client: &reqwest::Client, api_key: &str) -> Result<bool, String> {
    let request_body = SynthesisRequest {
        input: TextInput {
            text: "test".to_string(),
        },
        voice: VoiceSelection {
            language_code: "en-US".to_string(),
            name: "en-US-Neural2-A".to_string(),
        },
        audio_config: AudioConfig {
            audio_encoding: "MP3".to_string(),
        },
    };

    let resp = client
        .post(API_URL)
        .header("X-Goog-Api-Key", api_key)
        .json(&request_body)
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    if resp.status().is_success() {
        Ok(true)
    } else if resp.status() == 401 || resp.status() == 403 {
        Ok(false)
    } else {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        Err(format!("Unexpected API error ({}): {}", status, body))
    }
}

pub async fn get_voices(
    client: &reqwest::Client,
    api_key: &str,
) -> Result<Vec<crate::tts::types::Voice>, String> {
    let url = "https://texttospeech.googleapis.com/v1/voices";
    let resp = client
        .get(url)
        .header("X-Goog-Api-Key", api_key)
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("API error ({}): {}", status, body));
    }

    let voices_resp: crate::tts::types::VoicesResponse = resp
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    Ok(voices_resp.voices)
}
