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

export function playBase64Audio(base64: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const audioUrl = `data:audio/wav;base64,${base64}`;
    const audio = new Audio(audioUrl);
    audio.onended = () => resolve();
    audio.onerror = (e) => reject(e);
    audio.play().catch(reject);
  });
}
