import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const FAL_KEY = Deno.env.get("FAL_KEY");
    if (!FAL_KEY) throw new Error("FAL_KEY is not configured");

    const contentType = req.headers.get("content-type") || "";

    // Check if it's a multipart form (audio upload) or JSON
    if (contentType.includes("multipart/form-data")) {
      // --- FULL PIPELINE: audio in -> text + ai_response + audio out ---
      const formData = await req.formData();
      const audioFile = formData.get("audio") as File;
      if (!audioFile) throw new Error("No audio file provided");

      // 1. Upload audio to fal
      const audioBytes = await audioFile.arrayBuffer();
      const uploadRes = await fetch("https://fal.run/fal-ai/upload", {
        method: "POST",
        headers: {
          Authorization: `Key ${FAL_KEY}`,
          "Content-Type": "application/octet-stream",
        },
        body: audioBytes,
      });

      let audioUrl: string;
      if (uploadRes.ok) {
        const uploadData = await uploadRes.json();
        audioUrl = uploadData.url || uploadData.file_url;
      } else {
        // Fallback: use fal queue upload
        const blob = new Blob([audioBytes], { type: "audio/webm" });
        const uploadForm = new FormData();
        uploadForm.append("file", blob, "audio.webm");

        const fallbackRes = await fetch(
          "https://rest.alpha.fal.ai/storage/upload",
          {
            method: "POST",
            headers: { Authorization: `Key ${FAL_KEY}` },
            body: uploadForm,
          }
        );
        const fallbackData = await fallbackRes.json();
        audioUrl = fallbackData.url || fallbackData.file_url;
      }

      if (!audioUrl) throw new Error("Failed to upload audio");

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
      const sttData = await sttRes.json();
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

      if (!ttsRes.ok) {
        // Return text response without audio
        return new Response(
          JSON.stringify({
            user_text: userText,
            ai_response: aiResponse,
            audio: null,
          }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      const audioBuffer = await ttsRes.arrayBuffer();
      const base64Audio = btoa(
        String.fromCharCode(...new Uint8Array(audioBuffer))
      );

      return new Response(
        JSON.stringify({
          user_text: userText,
          ai_response: aiResponse,
          audio: base64Audio,
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    } else {
      // JSON request - text-only mode
      const { text } = await req.json();
      if (!text) throw new Error("No text provided");

      // LLM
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

      // TTS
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

      let audio = null;
      if (ttsRes.ok) {
        const audioBuffer = await ttsRes.arrayBuffer();
        audio = btoa(String.fromCharCode(...new Uint8Array(audioBuffer)));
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
