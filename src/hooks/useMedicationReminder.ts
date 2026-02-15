import { useEffect, useRef } from "react";
import { toast } from "@/hooks/use-toast";

interface MedicationSlot {
  time: string; // "HH:MM"
  label: string;
  emoji: string;
  meds: string[];
  note?: string;
  skipDay?: number; // 0=Sunday
  onlyDays?: number[]; // 1=Monday, 4=Thursday
}

const SCHEDULE: MedicationSlot[] = [
  {
    time: "08:00",
    label: "Sabah İlaçları",
    emoji: "🌅",
    meds: ["Amlodipin (Tansiyon) – 1 adet", "Metoprolol (Kalp desteği) – 1 adet"],
    note: "Bir bardak su ile, oturur pozisyonda alınız.",
  },
  {
    time: "13:00",
    label: "Öğle İlacı",
    emoji: "☀️",
    meds: ["Pantoprazol (Mide koruyucu) – 1 adet"],
    note: "Aç karnına almayınız.",
  },
  {
    time: "18:00",
    label: "Akşam İlaçları",
    emoji: "🌇",
    meds: ["Metformin (Şeker dengesi) – 1 adet", "Vitamin D3K2 (Vitamin) – 1 adet"],
  },
  {
    time: "22:00",
    label: "Gece İlacı",
    emoji: "🌙",
    meds: ["Melatonin (Uyku desteği) – 1 adet"],
    note: "Alındıktan sonra ayağa kalkılmamalı.",
    skipDay: 0, // Pazar günü alınmaz
  },
  {
    time: "08:00",
    label: "Ek Sabah İlacı",
    emoji: "🟡",
    meds: ["İlaç G – 1 adet"],
    onlyDays: [1, 4], // Pazartesi & Perşembe
  },
];

const REMINDER_WINDOW_MS = 2 * 60 * 1000; // 2 dakika tolerans

export function useMedicationReminder() {
  const shownRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const check = () => {
      const now = new Date();
      const day = now.getDay();
      const currentMinutes = now.getHours() * 60 + now.getMinutes();

      SCHEDULE.forEach((slot) => {
        // Pazar günü atlama
        if (slot.skipDay !== undefined && day === slot.skipDay) return;
        // Sadece belirli günlerde
        if (slot.onlyDays && !slot.onlyDays.includes(day)) return;

        const [h, m] = slot.time.split(":").map(Number);
        const slotMinutes = h * 60 + m;
        const diffMs = (currentMinutes - slotMinutes) * 60 * 1000;

        // İlaç saatinin ±2 dakika içindeyse hatırlat
        if (Math.abs(diffMs) <= REMINDER_WINDOW_MS) {
          const key = `${slot.label}-${slot.time}-${now.toDateString()}`;
          if (!shownRef.current.has(key)) {
            shownRef.current.add(key);
            toast({
              title: `${slot.emoji} ${slot.label} – ${slot.time}`,
              description: slot.meds.join(", ") + (slot.note ? `\n📌 ${slot.note}` : ""),
              duration: 15000,
            });
          }
        }
      });
    };

    check();
    const interval = setInterval(check, 30_000); // her 30 saniyede kontrol
    return () => clearInterval(interval);
  }, []);
}
