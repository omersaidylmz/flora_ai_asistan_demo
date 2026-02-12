import type { VoiceTimings } from "@/lib/voice-api";

interface PipelineTimingsProps {
  timings: VoiceTimings | null;
  activeStage: string | null; // "stt" | "llm" | "tts" | "playing" | null
  elapsedMs: number;
}

const stages = [
  { key: "stt", label: "STT", icon: "🎙️" },
  { key: "llm", label: "LLM", icon: "🧠" },
  { key: "tts", label: "TTS", icon: "🔊" },
] as const;

const PipelineTimings = ({ timings, activeStage, elapsedMs }: PipelineTimingsProps) => {
  const hasAny = activeStage || timings;
  if (!hasAny) return null;

  const formatMs = (ms: number) => {
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  return (
    <div className="flex items-center gap-3 px-4 py-2 rounded-xl bg-card/60 border border-border/40 backdrop-blur-sm animate-fade-in-up">
      {stages.map((stage, i) => {
        const isActive = activeStage === stage.key;
        const completedMs = timings?.[`${stage.key}_ms` as keyof VoiceTimings];
        const isDone = completedMs !== undefined;

        return (
          <div key={stage.key} className="flex items-center gap-1.5">
            {i > 0 && (
              <svg className="w-3 h-3 text-muted-foreground/30 mx-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            )}
            <span className="text-xs">{stage.icon}</span>
            <span className={`text-xs font-medium tracking-wide ${
              isActive ? "text-primary" : isDone ? "text-foreground" : "text-muted-foreground/50"
            }`}>
              {stage.label}
            </span>
            <span className={`text-[10px] font-mono tabular-nums ${
              isActive ? "text-primary animate-pulse" : isDone ? "text-muted-foreground" : "text-muted-foreground/30"
            }`}>
              {isActive ? formatMs(elapsedMs) : isDone ? formatMs(completedMs) : "—"}
            </span>
          </div>
        );
      })}

      {/* Total */}
      {timings && (timings.stt_ms || timings.llm_ms || timings.tts_ms) && (
        <>
          <div className="w-px h-4 bg-border/40 mx-1" />
          <span className="text-[10px] font-mono text-muted-foreground">
            Σ {formatMs((timings.upload_ms || 0) + (timings.stt_ms || 0) + (timings.llm_ms || 0) + (timings.tts_ms || 0))}
          </span>
        </>
      )}
    </div>
  );
};

export default PipelineTimings;
