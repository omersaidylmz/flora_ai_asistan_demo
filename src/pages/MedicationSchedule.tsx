import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

interface MedItem {
  name: string;
  purpose: string;
  dose: string;
  note?: string;
}

interface TimeSlot {
  emoji: string;
  label: string;
  time: string;
  meds: MedItem[];
  note?: string;
}

const schedule: TimeSlot[] = [
  {
    emoji: "🌅",
    label: "Sabah",
    time: "08:00",
    meds: [
      { name: "İlaç A", purpose: "Tansiyon ilacı", dose: "1 adet" },
      { name: "İlaç B", purpose: "Kalp desteği", dose: "1 adet" },
    ],
    note: "Bir bardak su ile, oturur pozisyonda alınır.",
  },
  {
    emoji: "☀️",
    label: "Öğle",
    time: "13:00",
    meds: [
      { name: "İlaç C", purpose: "Mide koruyucu", dose: "1 adet" },
    ],
    note: "Aç karnına alınmamalı.",
  },
  {
    emoji: "🌇",
    label: "Akşam",
    time: "18:00",
    meds: [
      { name: "İlaç D", purpose: "Şeker dengesi", dose: "1 adet" },
      { name: "İlaç E", purpose: "Vitamin desteği", dose: "1 adet" },
    ],
  },
  {
    emoji: "🌙",
    label: "Gece",
    time: "22:00",
    meds: [
      { name: "İlaç F", purpose: "Uyku / sakinleştirici", dose: "1 adet" },
    ],
    note: "Alındıktan sonra ayağa kalkılmamalı. ❗ Pazar günü alınmaz.",
  },
];

const weeklyNotes = [
  { days: "Pazartesi & Perşembe", note: "İlaç G – Haftada 2 gün (sabah) → 1 adet" },
  { days: "Pazar", note: "İlaç F alınmaz (vücut dinlendirme günü)" },
];

const MedicationSchedule = () => {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="flex items-center gap-3 px-6 py-4 border-b border-border/50">
        <Link to="/" className="p-2 rounded-lg hover:bg-secondary transition-colors">
          <ArrowLeft className="w-4 h-4 text-muted-foreground" />
        </Link>
        <div>
          <h1 className="text-sm font-semibold text-foreground">💊 Ayşe'nin İlaç Takvimi</h1>
          <p className="text-xs text-muted-foreground">78 yaş · Haftalık program</p>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-4 py-6 max-w-lg mx-auto w-full space-y-4">
        {/* Patient card */}
        <div className="rounded-2xl border border-border bg-card p-4 space-y-2">
          <h2 className="text-sm font-semibold text-foreground">👩‍🦳 Hasta Profili</h2>
          <div className="text-xs text-muted-foreground space-y-1 leading-relaxed">
            <p><span className="text-foreground font-medium">Ad:</span> Ayşe</p>
            <p><span className="text-foreground font-medium">Yaş:</span> 78</p>
            <p><span className="text-foreground font-medium">Durum:</span> Evde bakım · Unutkanlık & tansiyon öyküsü</p>
            <p><span className="text-foreground font-medium">İlgi Alanları:</span> Genel kültür, tarih, Rus yazarları (Dostoyevski, Tolstoy, Çehov…)</p>
          </div>
        </div>

        {/* Daily schedule */}
        {schedule.map((slot) => (
          <div key={slot.label} className="rounded-2xl border border-border bg-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">
                {slot.emoji} {slot.label}
              </h3>
              <span className="text-xs font-mono text-primary">{slot.time}</span>
            </div>
            <div className="space-y-1.5">
              {slot.meds.map((med) => (
                <div key={med.name} className="flex items-center justify-between text-xs">
                  <span className="text-foreground">
                    💊 {med.name} – <span className="text-muted-foreground">{med.purpose}</span>
                  </span>
                  <span className="text-primary font-medium">{med.dose}</span>
                </div>
              ))}
            </div>
            {slot.note && (
              <p className="text-[11px] text-muted-foreground/80 border-t border-border/40 pt-2 mt-2">
                📌 {slot.note}
              </p>
            )}
          </div>
        ))}

        {/* Weekly specials */}
        <div className="rounded-2xl border border-border bg-card p-4 space-y-2">
          <h3 className="text-sm font-semibold text-foreground">📆 Haftaya Özel Notlar</h3>
          {weeklyNotes.map((w) => (
            <div key={w.days} className="text-xs text-muted-foreground">
              <span className="text-foreground font-medium">{w.days}:</span> {w.note}
            </div>
          ))}
        </div>

        {/* General reminders */}
        <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 space-y-1.5">
          <h3 className="text-sm font-semibold text-foreground">📝 Genel Hatırlatmalar</h3>
          <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
            <li>İlaçlar bir bardak su ile alınır</li>
            <li>Acele edilmez, oturur pozisyonda alınır</li>
            <li>Alındıktan sonra birkaç dakika dinlenilir</li>
          </ul>
          <p className="text-xs text-primary/80 italic pt-1">
            🔔 "Şimdi ilaç zamanın. Sakince al, acele etme. Yanındayım."
          </p>
        </div>
      </main>
    </div>
  );
};

export default MedicationSchedule;
