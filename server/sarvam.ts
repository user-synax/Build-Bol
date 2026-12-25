// Sarvam REST wrappers — docs: https://docs.sarvam.ai
// Auth header: api-subscription-key (key kabhi client ko mat bhejo).

export class SarvamError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function headers() {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new SarvamError(500, "SARVAM_API_KEY .env.local mein nahi hai");
  return { "api-subscription-key": key };
}

async function assertOk(res: Response) {
  if (!res.ok) {
    const body = await res.text();
    throw new SarvamError(res.status, `Sarvam API ${res.status}: ${body.slice(0, 300)}`);
  }
}

// Saaras v4 — audio file (max 30s REST) se transcript. mode: transcribe | codemix | translit...
export async function transcribeAudio(
  file: Blob,
  filename = "note.webm",
  opts: { mode?: string; languageCode?: string; keyterms?: string[] } = {}
) {
  const form = new FormData();
  form.append("file", file, filename);
  form.append("model", "saaras:v4");
  form.append("mode", opts.mode ?? "codemix");
  form.append("language_code", opts.languageCode ?? "unknown");
  if (opts.keyterms?.length) form.append("keyterms", JSON.stringify(opts.keyterms));

  const res = await fetch("https://api.sarvam.ai/speech-to-text", {
    method: "POST",
    headers: headers(),
    body: form,
  });
  await assertOk(res);
  const data = (await res.json()) as { transcript: string; language_code: string | null };
  return { transcript: data.transcript, languageCode: data.language_code };
}

// Bulbul v4-flash — text se WAV audio bytes. Default speaker Hinglish (enhi) persona hai.
export async function textToSpeech(
  text: string,
  languageCode = "hi-IN",
  speaker = "shubh_enhi_ads"
) {
  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      language_code: languageCode,
      model: "bulbul:v4-flash",
      speaker,
      output_audio_codec: "wav",
      speech_sample_rate: 48000,
      pace: 0.85,
      enable_preprocessing: true,
    }),
  });
  await assertOk(res);
  const data = (await res.json()) as { request_id: string; audios: string[] };
  return { audio: Buffer.from(data.audios[0], "base64"), requestId: data.request_id };
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

// Sarvam 105B — OpenAI-compatible. reasoning_effort "none" taaki chhota max_tokens
// reasoning mein khatam na ho (PRD warning). Returns visible content string.
export async function chatCompletion(
  messages: ChatMessage[],
  opts: { maxTokens?: number; temperature?: number } = {}
) {
  const res = await fetch("https://api.sarvam.ai/v2/chat/completions", {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "sarvam-105b",
      messages,
      reasoning_effort: "none",
      temperature: opts.temperature ?? 0.6,
      max_tokens: opts.maxTokens ?? 2048,
    }),
  });
  await assertOk(res);
  const data = (await res.json()) as {
    choices: { message: { content: string | null } }[];
  };
  return data.choices[0]?.message?.content ?? "";
}
