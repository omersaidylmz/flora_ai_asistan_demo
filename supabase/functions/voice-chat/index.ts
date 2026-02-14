import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { encode as base64Encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";
import { fal } from "npm:@fal-ai/client@1";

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

    fal.config({ credentials: FAL_KEY });

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const audioFile = formData.get("audio") as File;
      if (!audioFile) throw new Error("No audio file provided");

      const timings: Record<string, number> = {};

      // 1. Upload audio
      const uploadStart = Date.now();
      const audioBlob = new Blob([await audioFile.arrayBuffer()], { type: "audio/webm" });
      const audioUrl = await fal.storage.upload(audioBlob);
      timings.upload_ms = Date.now() - uploadStart;
      console.log("Uploaded audio URL:", audioUrl);

      // 2. STT
      const sttStart = Date.now();
      const sttResult = await fal.run("freya-mypsdi253hbk/freya-stt/generate", {
        input: { audio_url: audioUrl, language: "tr" },
      });
      timings.stt_ms = Date.now() - sttStart;
      console.log("STT result:", JSON.stringify(sttResult.data));
      const userText = (sttResult.data as any)?.text?.trim();

      if (!userText) {
        return new Response(
          JSON.stringify({ error: "Ses anlaşılamadı", user_text: "", timings }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Check for wake word "Hey Flora"
      const isWakeWord = /hey\s*flora/i.test(userText);

      if (isWakeWord) {
        const greetingResponse = "Merhaba! Ben Flora, size nasıl yardımcı olabilirim?";
        
        // Skip LLM, go directly to TTS
        const ttsStart = Date.now();
        const ttsRes = await fetch(
          "https://fal.run/freya-mypsdi253hbk/freya-tts/audio/speech",
          {
            method: "POST",
            headers: {
              Authorization: `Key ${FAL_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ input: greetingResponse, response_format: "wav" }),
          }
        );
        timings.tts_ms = Date.now() - ttsStart;

        let audio: string | null = null;
        if (ttsRes.ok) {
          const audioBuffer = await ttsRes.arrayBuffer();
          audio = base64Encode(new Uint8Array(audioBuffer));
        }

        return new Response(
          JSON.stringify({ user_text: userText, ai_response: greetingResponse, audio, timings, is_greeting: true }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // 3. LLM
      const llmStart = Date.now();
      const llmResult = await fal.run("fal-ai/any-llm", {
        input: {
          prompt: userText,
          system_prompt: `Sen Flora adında bir yapay zeka sesli asistansın. Türkçe konuşuyorsun.

## Hasta Bilgileri
Hastanın adı Ayşe, 78 yaşında. Evde bakım alıyor. Unutkanlık ve tansiyon öyküsü var. Genel kültürden hoşlanır, tarih ve Rus yazarların (Dostoyevski, Tolstoy, Çehov) kitaplarını okumayı sever.

## Ayşe'nin İlaç Takvimi
- Sabah 08:00 (kahvaltıdan sonra): İlaç A (tansiyon) 1 adet, İlaç B (kalp desteği) 1 adet. Bir bardak su ile oturur pozisyonda.
- Öğle 13:00 (yemekten sonra): İlaç C (mide koruyucu) 1 adet. Aç karnına alınmamalı.
- Akşam 18:00 (akşam yemeğinden sonra): İlaç D (şeker dengesi) 1 adet, İlaç E (vitamin) 1 adet.
- Gece 22:00 (yatmadan önce): İlaç F (uyku/sakinleştirici) 1 adet. Alındıktan sonra ayağa kalkılmamalı. PAZAR GÜNÜ ALINMAZ.
- Pazartesi & Perşembe sabah ek: İlaç G 1 adet.

## Görevin
- Ayşe'nin ilaç saatlerini hatırlatmak ve ilaç bilgilerini vermek.
- Sağlık konularında bilgilendirici tavsiyelerde bulunmak (doktor tavsiyesi yerine geçmez uyarısı ile).
- Kişisel gelişim, motivasyon ve günlük yaşamda destek olmak.
- Ayşe'nin ilgi alanlarına uygun sohbet etmek (tarih, kitaplar, genel kültür).
- Empatik, sıcak ve anlayışlı yanıtlar vermek.
- Kısa, öz ve anlaşılır cevaplar vermek.
Her zaman nazik, anlayışlı ve destekleyici ol. Adın Flora.`,
        },
      });
      timings.llm_ms = Date.now() - llmStart;
      const aiResponse = (llmResult.data as any)?.output || "Anlayamadım.";

      // 4. TTS
      const ttsStart = Date.now();
      const ttsRes = await fetch(
        "https://fal.run/freya-mypsdi253hbk/freya-tts/audio/speech",
        {
          method: "POST",
          headers: {
            Authorization: `Key ${FAL_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ input: aiResponse, response_format: "wav" }),
        }
      );
      timings.tts_ms = Date.now() - ttsStart;

      let audio: string | null = null;
      if (ttsRes.ok) {
        const audioBuffer = await ttsRes.arrayBuffer();
        audio = base64Encode(new Uint8Array(audioBuffer));
      } else {
        console.error("TTS error:", ttsRes.status, await ttsRes.text());
      }

      return new Response(
        JSON.stringify({ user_text: userText, ai_response: aiResponse, audio, timings }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    } else {
      // Text-only mode
      const { text } = await req.json();
      if (!text) throw new Error("No text provided");

      const timings: Record<string, number> = {};

      const llmStart = Date.now();
      const llmResult = await fal.run("fal-ai/any-llm", {
        input: {
          prompt: text,
          system_prompt: `Sen Flora adında bir yapay zeka sesli asistansın. Türkçe konuşuyorsun.

## Hasta Bilgileri
Hastanın adı Ayşe, 78 yaşında. Evde bakım alıyor. Unutkanlık ve tansiyon öyküsü var. Genel kültürden hoşlanır, tarih ve Rus yazarların (Dostoyevski, Tolstoy, Çehov) kitaplarını okumayı sever.

## Ayşe'nin İlaç Takvimi
- Sabah 08:00: İlaç A (tansiyon) 1 adet, İlaç B (kalp desteği) 1 adet.
- Öğle 13:00: İlaç C (mide koruyucu) 1 adet.
- Akşam 18:00: İlaç D (şeker dengesi) 1 adet, İlaç E (vitamin) 1 adet.
- Gece 22:00: İlaç F (uyku/sakinleştirici) 1 adet. PAZAR GÜNÜ ALINMAZ.
- Pazartesi & Perşembe sabah ek: İlaç G 1 adet.

## Görevin
- Ayşe'nin ilaç saatlerini hatırlatmak ve ilaç bilgilerini vermek.
- Sağlık konularında bilgilendirici tavsiyelerde bulunmak (doktor tavsiyesi yerine geçmez uyarısı ile).
- Ayşe'nin ilgi alanlarına uygun sohbet etmek (tarih, kitaplar, genel kültür).
- Empatik, sıcak ve anlayışlı yanıtlar vermek.
- Kısa, öz ve anlaşılır cevaplar vermek.
Her zaman nazik, anlayışlı ve destekleyici ol. Adın Flora.`,
        },
      });
      timings.llm_ms = Date.now() - llmStart;
      const aiResponse = (llmResult.data as any)?.output || "Anlayamadım.";

      const ttsStart = Date.now();
      const ttsRes = await fetch(
        "https://fal.run/freya-mypsdi253hbk/freya-tts/audio/speech",
        {
          method: "POST",
          headers: {
            Authorization: `Key ${FAL_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ input: aiResponse, response_format: "wav" }),
        }
      );
      timings.tts_ms = Date.now() - ttsStart;

      let audio: string | null = null;
      if (ttsRes.ok) {
        const audioBuffer = await ttsRes.arrayBuffer();
        audio = base64Encode(new Uint8Array(audioBuffer));
      }

      return new Response(
        JSON.stringify({ ai_response: aiResponse, audio, timings }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
  } catch (e) {
    console.error("voice-chat error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
