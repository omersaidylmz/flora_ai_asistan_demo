const VOICE_CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/voice-chat`;

export interface VoiceTimings {
  upload_ms?: number;
  stt_ms?: number;
  llm_ms?: number;
  tts_ms?: number;
}

export async function sendVoiceToAI(audioBlob: Blob): Promise<{
  user_text: string;
  ai_response: string;
  audio: string | null;
  timings?: VoiceTimings;
}> {
  const formData = new FormData();
  formData.append("audio", audioBlob, "audio.webm");

  const res = await fetch(VOICE_CHAT_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
    },
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Request failed" }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }

  return res.json();
}

export type VoiceStreamEvent =
  | { type: "stage"; stage: "stt" | "llm" | "tts" }
  | { type: "meta"; user_text?: string; timings?: VoiceTimings }
  | { type: "text"; ai_response: string; timings?: VoiceTimings }
  | { type: "audio"; pcm: Uint8Array; sample_rate: number }
  | { type: "done"; user_text?: string; ai_response?: string; timings?: VoiceTimings }
  | { type: "error"; message: string; recoverable?: boolean };

export interface VoiceStreamHandlers {
  onEvent?: (event: VoiceStreamEvent) => void;
}

const decodeBase64 = (b64: string): Uint8Array => {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

export async function sendVoiceToAIStream(
  audioBlob: Blob,
  handlers: VoiceStreamHandlers
): Promise<void> {
  const formData = new FormData();
  formData.append("audio", audioBlob, "audio.webm");

  const res = await fetch(`${VOICE_CHAT_URL}?stream=1`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
      Accept: "text/event-stream",
    },
    body: formData,
  });

  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({ error: "Request failed" }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r/g, "");

    let idx = buffer.indexOf("\n\n");
    while (idx !== -1) {
      const chunk = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);

      let eventName = "message";
      let dataPayload = "";

      for (const line of chunk.split("\n")) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataPayload += line.slice(5).trim();
        }
      }

      if (dataPayload) {
        try {
          const data = JSON.parse(dataPayload);
          switch (eventName) {
            case "stage":
              handlers.onEvent?.({ type: "stage", stage: data.stage });
              break;
            case "meta":
              handlers.onEvent?.({ type: "meta", user_text: data.user_text, timings: data.timings });
              break;
            case "text":
              handlers.onEvent?.({ type: "text", ai_response: data.ai_response, timings: data.timings });
              break;
            case "audio":
              handlers.onEvent?.({
                type: "audio",
                pcm: decodeBase64(data.audio_b64),
                sample_rate: data.sample_rate || 16000,
              });
              break;
            case "done":
              handlers.onEvent?.({
                type: "done",
                user_text: data.user_text,
                ai_response: data.ai_response,
                timings: data.timings,
              });
              break;
            case "error":
              handlers.onEvent?.({
                type: "error",
                message: data.message || "Stream error",
                recoverable: data.recoverable,
              });
              break;
            default:
              break;
          }
        } catch {
          // ignore malformed payloads
        }
      }

      idx = buffer.indexOf("\n\n");
    }
  }
}

export async function warmVoiceEndpoint(): Promise<void> {
  try {
    await fetch(`${VOICE_CHAT_URL}?ping=1`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
      },
    });
  } catch {
    // Ignore warm-up failures; voice flow handles errors explicitly
  }
}

export function playBase64Audio(base64: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const audioUrl = `data:audio/wav;base64,${base64}`;
    const audio = new Audio(audioUrl);
    audio.onended = () => resolve();
    audio.onerror = (e) => reject(e);
    audio.play().catch(reject);
  });
}
