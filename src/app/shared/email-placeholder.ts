/**
 * The example address in an email box. Acheva serves many universities, so
 * it never names one: an invite form takes the domain of the signed-in
 * person's own address (a head on `futo.edu.ng` sees `name@futo.edu.ng`,
 * a head elsewhere their own), and a form with nobody signed in, or an
 * address that is not one, shows a neutral example. A hand-kept copy of the
 * staff portal's (`@core/utility/email-placeholder.ts`).
 */
const NEUTRAL_DOMAIN = 'university.edu.ng';

const ADDRESS = /^[^@\s]+@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/i;

export function emailPlaceholder(local: string, ownEmail?: string | null): string {
  const domain = ADDRESS.exec(ownEmail?.trim() ?? '')?.[1]?.toLowerCase();
  return `${local}@${domain ?? NEUTRAL_DOMAIN}`;
}
