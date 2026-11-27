// The words the small form answers with, as a pure function, so they are held by a unit test and the page's script
// only puts them on the page. Without it the empty case would be whatever the script happened to do.

export const EMPTY_REPLY = 'Type a name first.';

/** The reply to a name typed into the form: trimmed, and a prompt where there is nothing but spaces. */
export function reply(name: string): string {
  const who = name.trim();
  if (who === '') return EMPTY_REPLY;
  return `Hello, ${who}. Nothing was sent: this page has no server.`;
}
