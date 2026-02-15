import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { encode as base64Encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";
import { fal } from "npm:@fal-ai/client@1";

const TTS_STREAM_URL =
  Deno.env.get("TTS_STREAM_URL") ??
  "https://fal.run/freya-mypsdi253hbk/freya-tts/stream";
const STREAM_SAMPLE_RATE = 16000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, accept, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const isStream =
      new URL(req.url).searchParams.get("stream") === "1" ||
      (req.headers.get("accept") || "").includes("text/event-stream");

    if (req.method === "GET") {
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const FAL_KEY = Deno.env.get("FAL_KEY");
    if (!FAL_KEY) throw new Error("FAL_KEY is not configured");

    fal.config({ credentials: FAL_KEY });

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      if (isStream) {
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          async start(controller) {
            const send = (event: string, data: Record<string, unknown>) => {
              const payload = `event: ${event}\n` + `data: ${JSON.stringify(data)}\n\n`;
              controller.enqueue(encoder.encode(payload));
            };

            try {
              const formData = await req.formData();
              const audioFile = formData.get("audio") as File;
              if (!audioFile) throw new Error("No audio file provided");

              const timings: Record<string, number> = {};

              // 1. Upload audio
              const uploadStart = Date.now();
              const audioBlob = new Blob([await audioFile.arrayBuffer()], { type: "audio/webm" });
              const audioUrl = await fal.storage.upload(audioBlob);
              timings.upload_ms = Date.now() - uploadStart;

              // 2. STT
              send("stage", { stage: "stt" });
              const sttStart = Date.now();
              const sttResult = await fal.run("freya-mypsdi253hbk/freya-stt/generate", {
                input: { audio_url: audioUrl, language: "tr" },
              });
              timings.stt_ms = Date.now() - sttStart;
              const userText = (sttResult.data as any)?.text?.trim();

              if (!userText) {
                send("error", { message: "Ses anlaşılamadı", recoverable: false });
                controller.close();
                return;
              }

              send("meta", { user_text: userText, timings });

              // Check for wake word "Hey Flora"
              const isWakeWord = /hey\s*flora/i.test(userText);
              const aiResponse = isWakeWord
                ? "Merhaba! Ben Flora, size nasıl yardımcı olabilirim?"
                : await (async () => {
                    send("stage", { stage: "llm" });
                    const llmStart = Date.now();
                    const llmResult = await fal.run("fal-ai/any-llm", {
                      input: {
                        prompt: userText,
                        system_prompt: `Sen Flora adında bir yapay zeka sesli asistansın. Türkçe konuşuyorsun.

## Hasta Bilgileri
Hastanın adı Ahmet, 78 yaşında. Evde bakım alıyor. Unutkanlık ve tansiyon öyküsü var. Genel kültürden hoşlanır, tarih ve Rus yazarların (Dostoyevski, Tolstoy, Çehov) kitaplarını okumayı sever.

## Ahmet'in İlaç Takvimi
- Sabah 08:00 (kahvaltıdan sonra): Amlodipin (tansiyon) 1 adet, Metoprolol (kalp desteği) 1 adet. Bir bardak su ile oturur pozisyonda.
- Öğle 13:00 (yemekten sonra): Pantoprazol (mide koruyucu) 1 adet. Aç karnına alınmamalı.
- Akşam 18:00 (akşam yemeğinden sonra): Metformin (şeker dengesi) 1 adet, Vitamin D3K2 (vitamin) 1 adet.
- Gece 22:00 (yatmadan önce): Melatonin (uyku/sakinleştirici) 1 adet. Alındıktan sonra ayağa kalkılmamalı. PAZAR GÜNÜ ALINMAZ.
- Pazartesi & Perşembe sabah ek: İlaç G 1 adet.

## Görevin
- Ahmet'in ilaç saatlerini hatırlatmak ve ilaç bilgilerini vermek.
- Sağlık konularında bilgilendirici tavsiyelerde bulunmak (doktor tavsiyesi yerine geçmez uyarısı ile).
- Kişisel gelişim, motivasyon ve günlük yaşamda destek olmak.
- Ahmet'in ilgi alanlarına uygun sohbet etmek (tarih, kitaplar, genel kültür).
- Empatik, sıcak ve anlayışlı yanıtlar vermek.
- Kısa, öz ve anlaşılır cevaplar vermek.
Her zaman nazik, anlayışlı ve destekleyici ol. Adın Flora.`,
                      },
                    });
                    timings.llm_ms = Date.now() - llmStart;
                    return (llmResult.data as any)?.output || "Anlayamadım.";
                  })();

              send("text", { ai_response: aiResponse, timings });

              // 3. TTS (stream)
              send("stage", { stage: "tts" });
              const ttsStart = Date.now();
              const ttsRes = await fetch(TTS_STREAM_URL, {
                method: "POST",
                headers: {
                  Authorization: `Key ${FAL_KEY}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({ input: aiResponse, speed: 1.0 }),
              });

              if (!ttsRes.ok || !ttsRes.body) {
                const errorText = ttsRes.ok ? "TTS stream unavailable" : await ttsRes.text();
                throw new Error(errorText || "TTS stream failed");
              }

              const reader = ttsRes.body.getReader();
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

                  let eventData = "";
                  for (const line of chunk.split("\n")) {
                    if (line.startsWith("data:")) {
                      eventData += line.slice(5).trim();
                    }
                  }

                  if (eventData) {
                    try {
                      const event = JSON.parse(eventData);
                      if (event?.audio) {
                        send("audio", {
                          audio_b64: event.audio,
                          sample_rate: event.sample_rate ?? STREAM_SAMPLE_RATE,
                        });
                      }
                      if (event?.error) {
                        send("error", {
                          message: event.error?.message || "TTS stream error",
                          recoverable: event.recoverable ?? false,
                        });
                      }
                      if (event?.done) {
                        // stream complete marker from provider
                      }
                    } catch {
                      // ignore malformed chunks
                    }
                  }

                  idx = buffer.indexOf("\n\n");
                }
              }

              timings.tts_ms = Date.now() - ttsStart;
              send("done", { user_text: userText, ai_response: aiResponse, timings });
            } catch (e) {
              send("error", {
                message: e instanceof Error ? e.message : "Unknown error",
                recoverable: false,
              });
            } finally {
              controller.close();
            }
          },
        });

        return new Response(stream, {
          headers: {
            ...corsHeaders,
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
          },
        });
      }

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
Hastanın adı Ahmet, 78 yaşında. Evde bakım alıyor. Unutkanlık ve tansiyon öyküsü var. Genel kültürden hoşlanır, tarih ve Rus yazarların (Dostoyevski, Tolstoy, Çehov) kitaplarını okumayı sever.

## Ahmet'in İlaç Takvimi
- Sabah 08:00 (kahvaltıdan sonra): Amlodipin (tansiyon) 1 adet, Metoprolol (kalp desteği) 1 adet. Bir bardak su ile oturur pozisyonda.
- Öğle 13:00 (yemekten sonra): Pantoprazol (mide koruyucu) 1 adet. Aç karnına alınmamalı.
- Akşam 18:00 (akşam yemeğinden sonra): Metformin (şeker dengesi) 1 adet, Vitamin D3K2 (vitamin) 1 adet.
- Gece 22:00 (yatmadan önce): Melatonin (uyku/sakinleştirici) 1 adet. Alındıktan sonra ayağa kalkılmamalı. PAZAR GÜNÜ ALINMAZ.
- Pazartesi & Perşembe sabah ek: İlaç G 1 adet.

## Görevin
- Ahmet'in ilaç saatlerini hatırlatmak ve ilaç bilgilerini vermek.
- Sağlık konularında bilgilendirici tavsiyelerde bulunmak (doktor tavsiyesi yerine geçmez uyarısı ile).
- Kişisel gelişim, motivasyon ve günlük yaşamda destek olmak.
- Ahmet'in ilgi alanlarına uygun sohbet etmek (tarih, kitaplar, genel kültür).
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
Hastanın adı Ahmet, 78 yaşında. Evde bakım alıyor. Unutkanlık ve tansiyon öyküsü var. Genel kültürden hoşlanır, tarih ve Rus yazarların (Dostoyevski, Tolstoy, Çehov) kitaplarını okumayı sever.

## Ahmet'in İlaç Takvimi
- Sabah 08:00: Amlodipin (tansiyon) 1 adet, Metoprolol (kalp desteği) 1 adet.
- Öğle 13:00: Pantoprazol (mide koruyucu) 1 adet.
- Akşam 18:00: Metformin (şeker dengesi) 1 adet, Vitamin D3K2 (vitamin) 1 adet.
- Gece 22:00: Melatonin (uyku/sakinleştirici) 1 adet. PAZAR GÜNÜ ALINMAZ.
- Pazartesi & Perşembe sabah ek: İlaç G 1 adet.

## Görevin
- Ahmet'in ilaç saatlerini hatırlatmak ve ilaç bilgilerini vermek.
- Sağlık konularında bilgilendirici tavsiyelerde bulunmak (doktor tavsiyesi yerine geçmez uyarısı ile).
- Ahmet'in ilgi alanlarına uygun sohbet etmek (tarih, kitaplar, genel kültür).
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
