use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize)]
pub struct SynthesisRequest {
    pub input: TextInput,
    pub voice: VoiceSelection,
    #[serde(rename = "audioConfig")]
    pub audio_config: AudioConfig,
}

#[derive(Debug, Serialize)]
pub struct TextInput {
    pub text: String,
}

#[derive(Debug, Serialize)]
pub struct VoiceSelection {
    #[serde(rename = "languageCode")]
    pub language_code: String,
    pub name: String,
}

#[derive(Debug, Serialize)]
pub struct AudioConfig {
    #[serde(rename = "audioEncoding")]
    pub audio_encoding: String,
}

#[derive(Debug, Deserialize)]
pub struct SynthesisResponse {
    #[serde(rename = "audioContent")]
    pub audio_content: String,
}

#[derive(serde::Deserialize, serde::Serialize, Debug)]
pub struct Voice {
    #[serde(rename = "languageCodes")]
    pub language_codes: Vec<String>,
    pub name: String,
    #[serde(rename = "ssmlGender")]
    pub ssml_gender: String,
}

#[derive(serde::Deserialize, Debug)]
pub struct VoicesResponse {
    pub voices: Vec<Voice>,
}
