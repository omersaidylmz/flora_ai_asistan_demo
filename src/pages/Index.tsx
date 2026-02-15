import { useState, useRef, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import VoiceOrb from "@/components/VoiceOrb";
import ChatTranscript, { type Message } from "@/components/ChatTranscript";
import PipelineTimings from "@/components/PipelineTimings";
import { useAudioRecorder } from "@/hooks/useAudioRecorder";
import {
  sendVoiceToAIStream,
  warmVoiceEndpoint,
  type VoiceTimings,
  type VoiceStreamEvent,
} from "@/lib/voice-api";
import { useToast } from "@/hooks/use-toast";
import { useMedicationReminder } from "@/hooks/useMedicationReminder";

type AgentStatus = "idle" | "listening" | "thinking" | "speaking";

class PcmStreamPlayer {
  private ctx: AudioContext | null = null;
  private nextTime = 0;
  private sampleRate = 16000;

  enqueue(pcmBytes: Uint8Array, sampleRate: number) {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: "interactive" });
      this.nextTime = this.ctx.currentTime + 0.05;
    }

    this.sampleRate = sampleRate || this.sampleRate;
    const pcm = new Int16Array(
      pcmBytes.buffer,
      pcmBytes.byteOffset,
      Math.floor(pcmBytes.byteLength / 2)
    );
    const floatData = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i += 1) {
      floatData[i] = pcm[i] / 32768;
    }

    const buffer = this.ctx.createBuffer(1, floatData.length, this.sampleRate);
    buffer.copyToChannel(floatData, 0);

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.ctx.destination);

    const startAt = Math.max(this.nextTime, this.ctx.currentTime + 0.02);
    source.start(startAt);
    this.nextTime = startAt + buffer.duration;
  }

  getRemainingMs() {
    if (!this.ctx) return 0;
    return Math.max(0, (this.nextTime - this.ctx.currentTime) * 1000);
  }

  stop() {
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
      this.nextTime = 0;
    }
  }
}

const Index = () => {
  const [status, setStatus] = useState<AgentStatus>("idle");
  const [messages, setMessages] = useState<Message[]>([]);
  const [timings, setTimings] = useState<VoiceTimings | null>(null);
  const [activeStage, setActiveStage] = useState<string | null>(null);
  const [stageStartTime, setStageStartTime] = useState<number>(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { isRecording, startRecording, stopRecording } = useAudioRecorder();
  const { toast } = useToast();
  useMedicationReminder();
  const streamPlayerRef = useRef<PcmStreamPlayer | null>(null);
  const hasStreamAudioRef = useRef(false);

  // Live elapsed timer
  useEffect(() => {
    if (!activeStage || !stageStartTime) {
      setElapsedMs(0);
      return;
    }
    const interval = setInterval(() => {
      setElapsedMs(Date.now() - stageStartTime);
    }, 50);
    return () => clearInterval(interval);
  }, [activeStage, stageStartTime]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    // Keep the edge function warm to reduce cold-start latency.
    warmVoiceEndpoint();
    const interval = setInterval(warmVoiceEndpoint, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    return () => {
      streamPlayerRef.current?.stop();
    };
  }, []);

  const startStage = (stage: string) => {
    setActiveStage(stage);
    setStageStartTime(Date.now());
  };

  const handleOrbClick = useCallback(async () => {
    if (status === "listening") {
      const audioBlob = await stopRecording();
      if (!audioBlob) {
        setStatus("idle");
        return;
      }

      setStatus("thinking");
      setTimings(null);
      hasStreamAudioRef.current = false;
      streamPlayerRef.current?.stop();

      // Show STT stage while request processes
      startStage("stt");

      try {
        await sendVoiceToAIStream(audioBlob, {
          onEvent: (event: VoiceStreamEvent) => {
            if (event.type === "stage") {
              startStage(event.stage);
              return;
            }

            if (event.type === "meta") {
              if (event.timings) setTimings(event.timings);
              if (event.user_text) {
                setMessages((prev) => [
                  ...prev,
                  { role: "user", text: event.user_text || "", timestamp: new Date() },
                ]);
              }
              return;
            }

            if (event.type === "text") {
              if (event.timings) setTimings(event.timings);
              if (event.ai_response) {
                setMessages((prev) => [
                  ...prev,
                  { role: "ai", text: event.ai_response, timestamp: new Date() },
                ]);
              }
              return;
            }

            if (event.type === "audio") {
              if (!streamPlayerRef.current) {
                streamPlayerRef.current = new PcmStreamPlayer();
              }
              if (!hasStreamAudioRef.current) {
                hasStreamAudioRef.current = true;
                setStatus("speaking");
                startStage("tts");
              }
              streamPlayerRef.current.enqueue(event.pcm, event.sample_rate);
              return;
            }

            if (event.type === "done") {
              if (event.timings) setTimings(event.timings);
              setActiveStage(null);
              const remainingMs = streamPlayerRef.current?.getRemainingMs() ?? 0;
              setTimeout(() => {
                streamPlayerRef.current?.stop();
                setStatus("idle");
              }, remainingMs + 50);
              return;
            }

            if (event.type === "error") {
              setActiveStage(null);
              streamPlayerRef.current?.stop();
              setStatus("idle");
              toast({
                variant: "destructive",
                title: "Hata",
                description: event.message || "Bir hata oluÅŸtu",
              });
            }
          },
        });
      } catch (e) {
        console.error("Voice chat error:", e);
        setActiveStage(null);
        streamPlayerRef.current?.stop();
        setStatus("idle");
        toast({
          variant: "destructive",
          title: "Hata",
          description: e instanceof Error ? e.message : "Bir hata oluştu",
        });
      }

    } else if (status === "idle") {
      try {
        await startRecording();
        setTimings(null);
        setStatus("listening");
      } catch (e) {
        toast({
          variant: "destructive",
          title: "Mikrofon Hatası",
          description: "Mikrofon erişimi gerekli. Lütfen izin verin.",
        });
      }
    }
  }, [status, stopRecording, startRecording, toast]);

  return (
    <div className="flex flex-col min-h-screen bg-background">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-border/50">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center">
            <svg className="w-4 h-4 text-primary" fill="currentColor" viewBox="0 0 20 20">
              <path d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z" />
            </svg>
          </div>
          <div>
            <h1 className="text-sm font-semibold text-foreground">Flora AI</h1>
            <p className="text-xs text-muted-foreground">Kişisel Sesli Asistan</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/ilac-takvimi"
            className="text-xs text-primary/70 hover:text-primary transition-colors px-2 py-1 rounded-md hover:bg-primary/10"
          >
            💊 İlaç Takvimi
          </Link>
          <div className={`w-2 h-2 rounded-full ${status !== "idle" ? "bg-primary animate-pulse" : "bg-muted-foreground/40"}`} />
          <span className="text-xs text-muted-foreground">
            {status !== "idle" ? "Aktif" : "Hazır"}
          </span>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 flex flex-col items-center justify-center relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,hsl(174_72%_52%/0.04)_0%,transparent_70%)]" />

        <div className="relative z-10 flex flex-col items-center gap-8">
          <VoiceOrb status={status} onClick={handleOrbClick} />

          {/* Pipeline timings display */}
          <PipelineTimings
            timings={timings}
            activeStage={activeStage}
            elapsedMs={elapsedMs}
          />
        </div>

        <div
          ref={scrollRef}
          className="relative z-10 w-full max-h-[35vh] overflow-y-auto mt-12 px-4 pb-6"
        >
          <ChatTranscript messages={messages} />
        </div>

        {messages.length === 0 && status === "idle" && !timings && (
          <p className="relative z-10 text-muted-foreground/60 text-sm mt-8 animate-fade-in-up">
            "Hey Flora" diyerek başlayın
          </p>
        )}
      </main>

      <footer className="px-6 py-3 border-t border-border/30 flex items-center justify-center">
        <p className="text-[10px] text-muted-foreground/40 tracking-wide">
          Flora AI · Sağlık & Kişisel Destek Asistanı
        </p>
      </footer>
    </div>
  );
};

export default Index;
