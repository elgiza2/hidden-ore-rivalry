/** Factory copy rule: generated posts, proof captions, and buttons stay emoji-free. */
export const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/u;

export function containsEmoji(text: string): boolean {
  return EMOJI_RE.test(text);
}

export function assertNoEmoji(text: string, label = "text"): void {
  if (containsEmoji(text)) throw new Error(`${label} must not contain emoji`);
}
