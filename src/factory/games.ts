export const GAME_IDS = ["tap", "memory", "catch"] as const;
export type GameId = (typeof GAME_IDS)[number];

export const GAME_REWARD_GRAM = 0.0001;
export const GAME_TAP_MIN_SCORE = 8;
export const GAME_CATCH_MIN_SCORE = 10;

export function isGameId(id: string): id is GameId {
  return (GAME_IDS as readonly string[]).includes(id);
}

/** Client-reported score must clear the same bar the hub shows. */
export function gameScorePasses(game: GameId, score: number): boolean {
  const n = Math.trunc(Number(score) || 0);
  if (game === "tap") return n >= GAME_TAP_MIN_SCORE;
  if (game === "catch") return n >= GAME_CATCH_MIN_SCORE;
  return n >= 1;
}

export function gameRewardMemo(tgId: number, game: GameId, day = new Date().toISOString().slice(0, 10)): string {
  return `game:${tgId}:${game}:${day}`;
}
