/** Rules shared by the browser and the server for shop dashboard actions. */

/** How long a signed login message stays acceptable. */
export const LOGIN_MESSAGE_TTL_SECONDS = 5 * 60;

/** The exact UTF-8 message a shop wallet signs to open a dashboard session. */
export function shopLoginMessage(authority: string, issuedAtUnix: number): string {
  return `Polliny shop login: ${authority}:${issuedAtUnix}`;
}

/** Highest buyer discount the dashboard accepts (whole percent). */
export const MAX_BUYER_DISCOUNT_PCT = 50;

/** Demo defaults for `create_shop`: 15% commission, 2-minute hold. */
export const DEFAULT_COMMISSION_BPS = 1500;
export const DEFAULT_HOLD_SECONDS = 120;
