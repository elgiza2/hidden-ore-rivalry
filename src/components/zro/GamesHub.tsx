import { useMemo, useState } from "react";
import ZroPage, { Section } from "./ZroPage";
import VerifyGate from "./VerifyGate";
import { GAMES_NAV, GRAM_ICON } from "@/lib/zro-assets";
import {
  GAME_CATCH_MIN_SCORE,
  GAME_REWARD_GRAM,
  GAME_TAP_MIN_SCORE,
  type GameId,
} from "@/factory/games";
import { act, initData, useZro } from "@/hooks/use-zro";
import { zroGameComplete } from "@/lib/zro.functions";
import { toast } from "@/lib/notify";
import TapGame from "./games/TapGame";
import MemoryGame from "./games/MemoryGame";
import CatchGame from "./games/CatchGame";

const GAMES: { id: GameId; title: string; body: string }[] = [
  {
    id: "tap",
    title: "Tap race",
    body: `Tap the target ${GAME_TAP_MIN_SCORE} times before time runs out.`,
  },
  { id: "memory", title: "Memory match", body: "Flip the cards and match every pair." },
  {
    id: "catch",
    title: "Ore catch",
    body: `Tap the ore as it falls. Collect ${GAME_CATCH_MIN_SCORE} pieces.`,
  },
];

export default function GamesHub() {
  const { me, set } = useZro();
  const [active, setActive] = useState<GameId | null>(null);
  const blocked = !!me?.verification?.miningBlocked;
  const current = useMemo(() => GAMES.find((g) => g.id === active) ?? null, [active]);

  const finish = async (game: GameId, score: number) => {
    const r = await act(() => zroGameComplete({ data: { initData: initData(), game, score } }));
    if (r) {
      set(r.me);
      toast(`Added ${r.reward} GRAM`);
    }
    setActive(null);
  };

  return (
    <ZroPage>
      <VerifyGate />
      {!active && (
        <Section title="Games">
          <p className="text-sm text-muted-foreground">
            Three light games. Each game pays a small reward once a day.
          </p>
          <div className="mt-3 flex flex-col gap-3">
            {GAMES.map((g) => (
              <button
                key={g.id}
                type="button"
                disabled={blocked}
                onClick={() => setActive(g.id)}
                className="surface pressable flex items-center gap-3 rounded-[24px] p-4 text-start disabled:opacity-60"
              >
                <img src={GAMES_NAV.icon} alt="" className="h-10 w-10 object-contain" />
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-base font-extrabold">{g.title}</span>
                  <span className="block text-xs text-muted-foreground">{g.body}</span>
                </span>
                <span className="surface-strong flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-display text-xs font-bold">
                  <span dir="ltr">+{GAME_REWARD_GRAM}</span>
                  <img src={GRAM_ICON} alt="GRAM" className="h-4 w-4 rounded-full" />
                </span>
              </button>
            ))}
          </div>
        </Section>
      )}
      {current?.id === "tap" && (
        <TapGame onDone={(score) => finish("tap", score)} onExit={() => setActive(null)} />
      )}
      {current?.id === "memory" && (
        <MemoryGame onDone={(score) => finish("memory", score)} onExit={() => setActive(null)} />
      )}
      {current?.id === "catch" && (
        <CatchGame onDone={(score) => finish("catch", score)} onExit={() => setActive(null)} />
      )}
    </ZroPage>
  );
}
