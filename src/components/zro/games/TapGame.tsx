import { useEffect, useRef, useState } from "react";

export default function TapGame({
  onDone,
  onExit,
}: {
  onDone: (score: number) => void;
  onExit: () => void;
}) {
  const [left, setLeft] = useState(15);
  const [score, setScore] = useState(0);
  const [pos, setPos] = useState({ x: 40, y: 40 });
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

  const hit = () => {
    setScore((n) => n + 1);
    setPos({ x: 8 + Math.random() * 70, y: 8 + Math.random() * 62 });
  };

  return (
    <div className="surface flex flex-col gap-3 rounded-[28px] p-4">
      <div className="flex items-center justify-between">
        <p className="font-display text-lg font-extrabold">Tap race</p>
        <p className="text-sm text-muted-foreground">
          <span dir="ltr">{left}</span> s · <span dir="ltr">{score}</span>
        </p>
      </div>
      <div className="relative h-64 overflow-hidden rounded-[22px] bg-background/50">
        <button
          type="button"
          onClick={hit}
          className="btn-glossy btn-accent absolute h-14 w-14 rounded-full"
          style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
          aria-label="Tap"
        />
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
