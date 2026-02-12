import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { encode as base64Encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

async function uploadToFal(audioBytes: ArrayBuffer, falKey: string): Promise<string> {
  // Use fal.ai REST storage upload (multipart)
  const form = new FormData();
  const blob = new Blob([audioBytes], { type: "audio/webm" });
  form.append("file", blob, "audio.webm");

  const res = await fetch("https://fal.ai/api/storage/upload", {
    method: "POST",
    headers: {
      Authorization: `Key ${falKey}`,
    },
    body: form,
  });

  if (!res.ok) {
    // Try alternative endpoint
    const res2 = await fetch("https://rest.alpha.fal.ai/storage/upload/file", {
      method: "PUT",
      headers: {
        Authorization: `Key ${falKey}`,
        "Content-Type": "audio/webm",
      },
      body: audioBytes,
    });

    if (!res2.ok) {
      const errText = await res2.text();
      console.error("Upload fallback failed:", res2.status, errText);
      throw new Error(`Upload failed: ${res2.status}`);
    }
    const data2 = await res2.json();
    return data2.url || data2.file_url || data2.access_url;
  }

  const data = await res.json();
  return data.url || data.file_url || data.access_url;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const FAL_KEY = Deno.env.get("FAL_KEY");
    if (!FAL_KEY) throw new Error("FAL_KEY is not configured");

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const audioFile = formData.get("audio") as File;
      if (!audioFile) throw new Error("No audio file provided");

      const audioBytes = await audioFile.arrayBuffer();

      // 1. Upload audio
      let audioUrl: string;
      try {
        audioUrl = await uploadToFal(audioBytes, FAL_KEY);
      } catch (uploadErr) {
        console.error("All upload methods failed, trying data URI approach");
        // Last resort: encode as base64 data URI and pass directly
        const b64 = base64Encode(new Uint8Array(audioBytes));
        audioUrl = `data:audio/webm;base64,${b64}`;
      }

      console.log("Audio URL obtained:", audioUrl?.substring(0, 80));

      // 2. STT
      const sttRes = await fetch(
        "https://fal.run/freya-mypsdi253hbk/freya-stt/generate",
        {
          method: "POST",
          headers: {
            Authorization: `Key ${FAL_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ audio_url: audioUrl, language: "tr" }),
        }
      );

      if (!sttRes.ok) {
        const sttErr = await sttRes.text();
        console.error("STT error:", sttRes.status, sttErr);
        throw new Error(`STT failed: ${sttRes.status}`);
      }

      const sttData = await sttRes.json();
      console.log("STT result:", JSON.stringify(sttData));
      const userText = sttData.text?.trim();

      if (!userText) {
        return new Response(
          JSON.stringify({ error: "Ses anlaşılamadı", user_text: "" }),
          {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      // 3. LLM
      const llmRes = await fetch("https://fal.run/fal-ai/any-llm", {
        method: "POST",
        headers: {
          Authorization: `Key ${FAL_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: `Kısa ve öz cevap ver. Soru: ${userText}`,
          system_prompt: "Çok kısa ve öz cevaplar ver.",
        }),
      });
      const llmData = await llmRes.json();
      const aiResponse = llmData.output || "Anlayamadım.";

      // 4. TTS
      const ttsRes = await fetch(
        "https://fal.run/freya-mypsdi253hbk/freya-tts/audio/speech",
        {
          method: "POST",
          headers: {
            Authorization: `Key ${FAL_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            input: aiResponse,
            response_format: "wav",
          }),
        }
      );

      let audio: string | null = null;
      if (ttsRes.ok) {
        const audioBuffer = await ttsRes.arrayBuffer();
        audio = base64Encode(new Uint8Array(audioBuffer));
      } else {
        console.error("TTS error:", ttsRes.status, await ttsRes.text());
      }

      return new Response(
        JSON.stringify({
          user_text: userText,
          ai_response: aiResponse,
          audio,
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    } else {
      const { text } = await req.json();
      if (!text) throw new Error("No text provided");

      const llmRes = await fetch("https://fal.run/fal-ai/any-llm", {
        method: "POST",
        headers: {
          Authorization: `Key ${FAL_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: `Kısa ve öz cevap ver. Soru: ${text}`,
          system_prompt: "Çok kısa ve öz cevaplar ver.",
        }),
      });
      const llmData = await llmRes.json();
      const aiResponse = llmData.output || "Anlayamadım.";

      const ttsRes = await fetch(
        "https://fal.run/freya-mypsdi253hbk/freya-tts/audio/speech",
        {
          method: "POST",
          headers: {
            Authorization: `Key ${FAL_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            input: aiResponse,
            response_format: "wav",
          }),
        }
      );

      let audio: string | null = null;
      if (ttsRes.ok) {
        const audioBuffer = await ttsRes.arrayBuffer();
        audio = base64Encode(new Uint8Array(audioBuffer));
      }

      return new Response(
        JSON.stringify({ ai_response: aiResponse, audio }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }
  } catch (e) {
    console.error("voice-chat error:", e);
    return new Response(
      JSON.stringify({
        error: e instanceof Error ? e.message : "Unknown error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
