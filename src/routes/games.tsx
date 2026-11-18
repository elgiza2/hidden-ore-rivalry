import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import ZroPage, { Section } from "@/components/zro/ZroPage";
import { act, initData, showAd, useZro } from "@/hooks/use-zro";
import { zroGameEnd, zroGameStart } from "@/lib/zro.functions";
import { PLAY_DAILY_MAX_MINUTES, PLAY_REWARD_PER_MINUTE, PLAY_SESSION_MAX_MINUTES } from "@/lib/zro-play";
import { hasTgBack, setBackOverride } from "@/lib/tg-back";
import { useT } from "@/lib/i18n";
import { GAMES, GAME_CATS, gameThumb, gameUrl, type Game, type GameCat } from "@/lib/zro-games";

export const Route = createFileRoute("/games")({
  component: GamesPage,
  head: () => ({
    meta: [
      { title: "ألعاب — ZRO" },
      { name: "description", content: "ألعاب مجانية من غير إعلانات تلعبها جوه ZRO." },
      { property: "og:title", content: "ألعاب — ZRO" },
      { property: "og:description", content: "ألعاب مجانية من غير إعلانات تلعبها جوه ZRO." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Thumb({ g, big }: { g: Game; big?: boolean }) {
  return (
    <div className={`shrink-0 overflow-hidden bg-muted ${big ? "h-full w-full" : "h-14 w-[74px] rounded-2xl"}`}>
      <img src={gameThumb(g)} alt="" loading="lazy" className="h-full w-full object-cover" />
    </div>
  );
}

function GamesPage() {
  const t = useT();
  const [cat, setCat] = useState<GameCat | "">("");
  const [searching, setSearching] = useState(false);
  const [term, setTerm] = useState("");
  const [playing, setPlaying] = useState<Game | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const list = GAMES.filter((g) => (!cat || g.cat === cat) && g.title.toLowerCase().includes(term.toLowerCase()));
  const groups = GAME_CATS.filter((c) => c.key && (!cat || c.key === cat));
  const featured = GAMES.slice(0, 6);

  const { set } = useZro();
  const [earned, setEarned] = useState<{ minutes: number; zro: number; xp: number; capped: boolean } | null>(null);
  const [inTg, setInTg] = useState(true);
  useEffect(() => setInTg(hasTgBack()), []);
  const ending = useRef(false);

  // Leaving the game pays for the full minutes played (the server measures the time).
  const close = useCallback(async () => {
    if (ending.current) return;
    ending.current = true;
    setBackOverride(null);
    setPlaying(null);
    const r = await act(() => zroGameEnd({ data: { initData: initData() } }));
    ending.current = false;
    if (r) { set(r.me); setEarned({ minutes: r.minutes, zro: r.zro, xp: r.xp, capped: r.capped }); }
  }, [set]);

  // While a game runs, Telegram's Back button closes it instead of leaving the page.
  useEffect(() => {
    if (!playing) return;
    setBackOverride(() => { void close(); });
    const onPop = () => { void close(); };
    window.addEventListener("popstate", onPop);
    return () => { window.removeEventListener("popstate", onPop); setBackOverride(null); };
  }, [playing, close]);

  // Every game opens after an ad; if the ad network isn't available the game still opens.
  const play = async (g: Game) => {
    if (loading) return;
    setLoading(g.id);
    const hasAd = typeof (window as any).show_12288175 === "function";
    if (hasAd) await showAd();
    const ok = await act(() => zroGameStart({ data: { initData: initData(), game: g.id } }));
    setLoading(null);
    if (!ok) return;
    setEarned(null);
    setPlaying(g);
  };
  const PlayBtn = ({ g }: { g: Game }) => (
    <button type="button" onClick={() => play(g)} disabled={!!loading} className="btn-glossy btn-invite pressable shrink-0 rounded-full px-4 py-1.5 font-display text-sm font-bold disabled:opacity-60">
      {loading === g.id ? "…" : t("العب")}
    </button>
  );

  return (
    <ZroPage>
      <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4">
        <button type="button" aria-label={t("بحث")} onClick={() => { setSearching((v) => !v); setTerm(""); }} className={`pressable grid h-9 w-9 shrink-0 place-items-center rounded-full ${searching ? "bg-foreground text-background" : "surface"}`}>
          {searching ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
        </button>
        {searching ? (
          <input autoFocus value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t("دور على لعبة")} className="surface h-9 min-w-0 flex-1 rounded-full px-4 text-sm outline-none" />
        ) : GAME_CATS.map((c) => (
          <button key={c.key} type="button" onClick={() => setCat(c.key)} className={`pressable h-9 shrink-0 rounded-full px-4 font-display text-sm font-bold ${cat === c.key ? "bg-foreground text-background" : "surface"}`}>
            {t(c.label)}
          </button>
        ))}
      </div>

      <div className="surface flex flex-col gap-1 rounded-[22px] p-4">
        <p className="font-display text-sm font-bold">{t("العب واكسب")}</p>
        <p className="text-xs text-muted-foreground">
          {t("كل دقيقة لعب")} = {PLAY_REWARD_PER_MINUTE.zro} ZRO + {PLAY_REWARD_PER_MINUTE.xp} XP · {t("لحد")} {PLAY_SESSION_MAX_MINUTES} {t("دقايق في اللعبة")} · {PLAY_DAILY_MAX_MINUTES} {t("دقيقة في اليوم")}
        </p>
        {earned && (
          <p className="font-display text-sm font-bold text-primary">
            {earned.minutes > 0
              ? <>{t("كسبت")} +{earned.zro} ZRO · +{earned.xp} XP ({earned.minutes} {t("دقيقة")})</>
              : earned.capped ? t("خلصت دقايق اللعب المدفوعة النهارده") : t("العب دقيقة كاملة على الأقل علشان تكسب")}
          </p>
        )}
      </div>

      {!term && !cat && (
        <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4">
          {featured.map((g) => (
            <div key={g.id} className="relative h-44 w-[85%] shrink-0 snap-center overflow-hidden rounded-[26px]">
              <Thumb g={g} big />
              <div className="surface-strong absolute inset-x-2 bottom-2 flex items-center gap-2 rounded-[20px] p-2">
                <p dir="ltr" className="min-w-0 flex-1 truncate text-start font-display text-sm font-bold">{g.title}</p>
                <PlayBtn g={g} />
              </div>
            </div>
          ))}
        </div>
      )}

      {term ? (
        <Section title={t("النتائج")}><GameList games={list} Btn={PlayBtn} /></Section>
      ) : groups.map((c) => {
        const gs = list.filter((g) => g.cat === c.key);
        return gs.length ? <Section key={c.key} title={t(c.label)}><GameList games={gs} Btn={PlayBtn} /></Section> : null;
      })}
      {term && list.length === 0 && <p className="text-center text-sm text-muted-foreground">{t("مفيش لعبة بالاسم ده")}</p>}
      <p className="text-center text-[11px] text-muted-foreground">Games by <a href="https://mentogames.com" target="_blank" rel="noreferrer" className="underline">Mentogames</a></p>

      {playing && (
        <div className="fixed inset-0 z-[600000] bg-background">
          <iframe title={playing.title} src={gameUrl(playing)} className="pt-tg-game h-full w-full border-0" allow="autoplay; fullscreen; gamepad; pointer-lock" allowFullScreen />
          {!inTg && (
            <button type="button" aria-label={t("رجوع")} onClick={() => void close()} className="surface pressable absolute start-3 top-3 grid h-9 w-9 place-items-center rounded-full">
              <ArrowRight className="h-5 w-5 rtl:rotate-0 ltr:rotate-180" />
            </button>
          )}
        </div>
      )}
    </ZroPage>
  );
}

function GameList({ games, Btn }: { games: Game[]; Btn: (p: { g: Game }) => React.ReactElement }) {
  return (
    <div className="flex flex-col gap-3">
      {games.map((g) => (
        <div key={g.id} className="flex items-center gap-3">
          <Thumb g={g} />
          <p dir="ltr" className="min-w-0 flex-1 truncate text-start font-display text-sm font-bold">{g.title}</p>
          <Btn g={g} />
        </div>
      ))}
    </div>
  );
}
