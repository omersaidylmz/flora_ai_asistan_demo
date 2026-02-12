interface Message {
  role: "user" | "ai";
  text: string;
  timestamp: Date;
}

interface ChatTranscriptProps {
  messages: Message[];
}

const ChatTranscript = ({ messages }: ChatTranscriptProps) => {
  if (messages.length === 0) return null;

  return (
    <div className="w-full max-w-lg mx-auto space-y-3">
      {messages.map((msg, i) => (
        <div
          key={i}
          className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"} animate-fade-in-up`}
          style={{ animationDelay: `${i * 0.05}s` }}
        >
          <div
            className={`max-w-[80%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
              msg.role === "user"
                ? "bg-primary/15 text-foreground border border-primary/20 rounded-br-md"
                : "bg-secondary text-secondary-foreground border border-border rounded-bl-md"
            }`}
          >
            <p>{msg.text}</p>
            <span className="block mt-1 text-[10px] text-muted-foreground">
              {msg.timestamp.toLocaleTimeString("tr-TR", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};

export default ChatTranscript;
export type { Message };
