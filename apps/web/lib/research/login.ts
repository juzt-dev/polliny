/** Sponsor sign-in rules shared by the browser and the server. */

/** How long a signed login message stays acceptable. */
export const LOGIN_MESSAGE_TTL_SECONDS = 5 * 60;

/** The exact UTF-8 message a sponsor wallet signs to open a console session. */
export function sponsorLoginMessage(wallet: string, issuedAtUnix: number): string {
  return `Polliny sponsor sign-in: ${wallet}:${issuedAtUnix}`;
}
