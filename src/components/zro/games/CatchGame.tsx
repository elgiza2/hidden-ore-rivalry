import { useEffect, useRef, useState } from "react";

type Drop = { id: number; x: number; y: number };

export default function CatchGame({
  onDone,
  onExit,
}: {
  onDone: (score: number) => void;
  onExit: () => void;
}) {
  const [left, setLeft] = useState(18);
  const [score, setScore] = useState(0);
  const [drops, setDrops] = useState<Drop[]>([]);
  const done = useRef(false);

  useEffect(() => {
    if (left <= 0) {
      if (!done.current) {
        done.current = true;
        onDone(score);
      }
      return;
    }
    const t = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left, onDone, score]);

  useEffect(() => {
    const spawn = window.setInterval(() => {
      setDrops((d) => [
        ...d.slice(-8),
        { id: Date.now() + Math.random(), x: 8 + Math.random() * 78, y: 0 },
      ]);
    }, 700);
    const fall = window.setInterval(() => {
      setDrops((d) => d.map((x) => ({ ...x, y: x.y + 8 })).filter((x) => x.y < 92));
    }, 80);
    return () => {
      window.clearInterval(spawn);
      window.clearInterval(fall);
    };
  }, []);

  return (
    <div className="surface flex flex-col gap-3 rounded-[28px] p-4">
      <div className="flex items-center justify-between">
        <p className="font-display text-lg font-extrabold">Ore catch</p>
        <p className="text-sm text-muted-foreground">
          <span dir="ltr">{left}</span> s · <span dir="ltr">{score}</span>
        </p>
      </div>
      <div className="relative h-64 overflow-hidden rounded-[22px] bg-background/50">
        {drops.map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => {
              setScore((n) => n + 1);
              setDrops((all) => all.filter((x) => x.id !== d.id));
            }}
            className="absolute h-8 w-8 rounded-full bg-accent"
            style={{ left: `${d.x}%`, top: `${d.y}%` }}
            aria-label="Ore"
          />
        ))}
      </div>
      <button
        type="button"
        onClick={onExit}
        className="pressable rounded-full border border-border py-2 font-display text-sm font-bold"
      >
        Back to games
      </button>
    </div>
  );
}
