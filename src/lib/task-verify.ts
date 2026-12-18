// Task verification rules for the server claim. There is no wait time
// between tasks: every claim is instant once its check passes. Join tasks
// (chat_id set) are verified server-side with Telegram getChatMember; the
// FIGGO open task is verified against FIGGO's user table. Everything else
// (Product Hunt/X/site, open-bot tasks) has no public API to check, so it
// claims instantly on open+return. A join task whose chat the Bo bot
// cannot inspect (bot not admin/member there) falls back to that same
// instant claim instead of blocking the user forever.

/** Cross-promo join chats (FIGGO/VEIN/PawMine/Frost communities and the
 *  Frost withdrawals channel): the Bo bot is
 *  not an admin there, so an unverifiable getChatMember falls back to
 *  instant open+return. Bo's own community (@oraien) and user-listed
 *  tasks stay strict — unverifiable there means retry, as before. */
export const CROSS_PROMO_JOIN_CHATS = ["@adeyiio", "@noveoi", "@ggrmini", "@frosteso", "@frostwith"] as const;
export const isCrossPromoJoinChat = (chatId: string | null | undefined): boolean =>
  !!chatId && (CROSS_PROMO_JOIN_CHATS as readonly string[]).includes(chatId.toLowerCase());

export type ChatMemberVerdict = "joined" | "not-joined" | "unverifiable" | "retry";

type ChatMemberResponse = {
  ok: boolean;
  error_code?: number;
  description?: string;
  result?: { status?: string; is_member?: boolean };
};

/** Errors meaning the bot cannot inspect this chat's members (not an
 *  admin/member there, or the chat is gone): the join cannot be verified
 *  server-side, so the claim falls back to instant open+return. */
const UNVERIFIABLE = /chat not found|member list is inaccessible|bot is not a member|chat_admin_required|admin.*required|not enough rights|have no rights|bot was kicked/i;
/** Errors meaning this user is simply not in the chat. */
const NOT_JOINED = /user not found|participant_id_invalid|user_id_invalid/i;

/** Classify a Telegram getChatMember response for a join task.
 *  "retry" = transient/unknown failure (rate limit, 5xx, …): do not pay
 *  out and do not block permanently — ask the user to try again. */
export function classifyChatMember(j: ChatMemberResponse): ChatMemberVerdict {
  if (j.ok) {
    const status = j.result?.status ?? "";
    if (status === "left" || status === "kicked") return "not-joined";
    if (status === "restricted" && j.result?.is_member === false) return "not-joined";
    return status ? "joined" : "retry";
  }
  const desc = j.description ?? "";
  if (NOT_JOINED.test(desc)) return "not-joined";
  if ((j.error_code === 400 || j.error_code === 403) && UNVERIFIABLE.test(desc)) return "unverifiable";
  return "retry";
}
