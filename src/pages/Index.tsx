import { useState, useRef, useEffect } from "react";
import VoiceOrb from "@/components/VoiceOrb";
import ChatTranscript, { type Message } from "@/components/ChatTranscript";

type AgentStatus = "idle" | "listening" | "thinking" | "speaking";

const Index = () => {
  const [status, setStatus] = useState<AgentStatus>("idle");
  const [messages, setMessages] = useState<Message[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const simulateConversation = async () => {
    if (status !== "idle") {
      setStatus("idle");
      return;
    }

    // Listening
    setStatus("listening");
    await wait(2500);

    const userMsg = "Bugün hava nasıl olacak?";
    setMessages((prev) => [
      ...prev,
      { role: "user", text: userMsg, timestamp: new Date() },
    ]);

    // Thinking
    setStatus("thinking");
    await wait(1800);

    // Speaking
    setStatus("speaking");
    const aiMsg =
      "Bugün hava genel olarak güneşli olacak. Sıcaklık 22 derece civarında seyredecek.";
    setMessages((prev) => [
      ...prev,
      { role: "ai", text: aiMsg, timestamp: new Date() },
    ]);

    await wait(3000);
    setStatus("idle");
  };

  return (
    <div className="flex flex-col min-h-screen bg-background">
      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-border/50">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary/20 flex items-center justify-center">
            <svg
              className="w-4 h-4 text-primary"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z" />
            </svg>
          </div>
          <div>
            <h1 className="text-sm font-semibold text-foreground">
              Freya Voice AI
            </h1>
            <p className="text-xs text-muted-foreground">Sesli Asistan</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            className={`w-2 h-2 rounded-full ${status !== "idle" ? "bg-primary animate-pulse" : "bg-muted-foreground/40"}`}
          />
          <span className="text-xs text-muted-foreground">
            {status !== "idle" ? "Aktif" : "Hazır"}
          </span>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 flex flex-col items-center justify-center relative overflow-hidden">
        {/* Background gradient */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,hsl(174_72%_52%/0.04)_0%,transparent_70%)]" />

        {/* Orb section */}
        <div className="relative z-10 flex flex-col items-center gap-16">
          <VoiceOrb status={status} onClick={simulateConversation} />
        </div>

        {/* Transcript */}
        <div
          ref={scrollRef}
          className="relative z-10 w-full max-h-[35vh] overflow-y-auto mt-16 px-4 pb-6 scrollbar-thin"
        >
          <ChatTranscript messages={messages} />
        </div>

        {/* Empty state hint */}
        {messages.length === 0 && status === "idle" && (
          <p className="relative z-10 text-muted-foreground/60 text-sm mt-8 animate-fade-in-up">
            Sormak istediğiniz bir şey var mı?
          </p>
        )}
      </main>

      {/* Footer */}
      <footer className="px-6 py-3 border-t border-border/30 flex items-center justify-center">
        <p className="text-[10px] text-muted-foreground/40 tracking-wide">
          STT → LLM → TTS · Powered by Fal.ai
        </p>
      </footer>
    </div>
  );
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default Index;
