export const IDENTITY_REVEAL_WINDOW_MINUTES = 10;
export const IDENTITY_REVEAL_MAX_SUCCESSES = 5;

export function isIdentityRevealRateLimited(successfulReveals) {
  return Number(successfulReveals) >= IDENTITY_REVEAL_MAX_SUCCESSES;
}
