/**
 * Invite links: studies are invite-only, so a participant arrives with `/s/<study id>`.
 * Browser-safe (no server imports): the landing's "Got an invite link?" field uses it.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The study id in a pasted invite: a full link (any host), a `/s/<id>` path, or the bare id. Null otherwise. */
export function studyIdFromInvite(input: string): string | null {
  const text = input.trim();
  const fromPath = text.match(/\/s\/([^/?#\s]+)/);
  const id = fromPath ? fromPath[1] : text;
  return UUID.test(id) ? id.toLowerCase() : null;
}
