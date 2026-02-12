import { cn } from "@/lib/utils";

type AgentStatus = "idle" | "listening" | "thinking" | "speaking";

interface VoiceOrbProps {
  status: AgentStatus;
  onClick: () => void;
}

const VoiceOrb = ({ status, onClick }: VoiceOrbProps) => {
  const isActive = status !== "idle";

  return (
    <button
      onClick={onClick}
      className="relative group focus:outline-none"
      aria-label={isActive ? "Konuşmayı durdur" : "Konuşmayı başlat"}
    >
      {/* Outer ring */}
      <div
        className={cn(
          "absolute inset-0 rounded-full transition-all duration-700",
          status === "listening" && "animate-listening",
          status === "speaking" && "animate-pulse-glow",
          status === "idle" &&
            "group-hover:shadow-[0_0_30px_hsl(174_72%_52%/0.3)]"
        )}
        style={{ width: 180, height: 180 }}
      />

      {/* Main orb */}
      <div
        className={cn(
          "relative flex items-center justify-center rounded-full transition-all duration-500",
          "bg-gradient-to-br from-primary/20 to-primary/5 border border-primary/30",
          status === "idle" &&
            "group-hover:border-primary/60 group-hover:from-primary/30",
          status === "listening" &&
            "border-primary/80 from-primary/40 to-primary/10 animate-listening",
          status === "thinking" && "border-primary/50 from-primary/25",
          status === "speaking" &&
            "border-primary/70 from-primary/35 animate-pulse-glow"
        )}
        style={{ width: 180, height: 180 }}
      >
        {/* Inner glow */}
        <div
          className={cn(
            "absolute inset-4 rounded-full transition-all duration-500",
            "bg-gradient-to-br from-primary/10 to-transparent",
            isActive && "from-primary/25"
          )}
        />

        {/* Icon / Wave bars */}
        {status === "idle" && (
          <svg
            className="w-12 h-12 text-primary transition-transform group-hover:scale-110"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
            />
          </svg>
        )}

        {status === "listening" && (
          <div className="flex items-center gap-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="w-1.5 rounded-full bg-primary"
                style={{
                  animation: `wave-bar 0.8s ease-in-out ${i * 0.1}s infinite`,
                  height: 8,
                }}
              />
            ))}
          </div>
        )}

        {status === "thinking" && (
          <div className="relative w-10 h-10">
            <div
              className="absolute inset-0 rounded-full border-2 border-primary/20 border-t-primary"
              style={{ animation: "thinking-spin 1s linear infinite" }}
            />
          </div>
        )}

        {status === "speaking" && (
          <div className="flex items-center gap-1.5">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="w-1 rounded-full bg-primary"
                style={{
                  animation: `wave-bar 0.6s ease-in-out ${i * 0.08}s infinite`,
                  height: 8,
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Status label */}
      <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 whitespace-nowrap">
        <span className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
          {status === "idle" && "Başlamak için tıkla"}
          {status === "listening" && "Dinliyorum..."}
          {status === "thinking" && "Düşünüyorum..."}
          {status === "speaking" && "Konuşuyorum..."}
        </span>
      </div>
    </button>
  );
};

export default VoiceOrb;
