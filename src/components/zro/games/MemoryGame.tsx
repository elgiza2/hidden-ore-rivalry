import { useMemo, useState } from "react";

const FACES = ["A", "B", "C", "D"];

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export default function MemoryGame({
  onDone,
  onExit,
}: {
  onDone: (score: number) => void;
  onExit: () => void;
}) {
  const deck = useMemo(() => shuffle([...FACES, ...FACES]).map((face, i) => ({ id: i, face })), []);
  const [open, setOpen] = useState<number[]>([]);
  const [matched, setMatched] = useState<string[]>([]);

  const flip = (id: number) => {
    if (open.length === 2 || open.includes(id) || matched.includes(deck[id]!.face)) return;
    const next = [...open, id];
    setOpen(next);
    if (next.length === 2) {
      const [a, b] = next;
      if (deck[a!]!.face === deck[b!]!.face) {
        const faces = [...matched, deck[a!]!.face];
        setMatched(faces);
        setOpen([]);
        if (faces.length === FACES.length) onDone(1);
      } else {
        window.setTimeout(() => setOpen([]), 650);
      }
    }
  };

  return (
    <div className="surface flex flex-col gap-3 rounded-[28px] p-4">
      <p className="font-display text-lg font-extrabold">Memory match</p>
      <div className="grid grid-cols-4 gap-2">
        {deck.map((card) => {
          const shown = open.includes(card.id) || matched.includes(card.face);
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => flip(card.id)}
              className={`grid h-16 place-items-center rounded-2xl font-display text-xl font-extrabold ${shown ? "bg-accent text-accent-foreground" : "bg-foreground/10"}`}
            >
              {shown ? card.face : ""}
            </button>
          );
        })}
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
