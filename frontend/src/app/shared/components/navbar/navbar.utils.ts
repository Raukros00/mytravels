/**
 * Funzioni pure della navbar (#193).
 */

/** Percorsi dei flussi di creazione: lì la barra in basso sparisce e restano solo i comandi del flusso. */
const FLOW_PATHS: readonly RegExp[] = [
  /^\/trips\/new(?:[/?#]|$)/,
  /^\/trips\/propose(?:[/?#]|$)/,
  /^\/trips\/[^/?#]+\/vote(?:[/?#]|$)/,
];

/** Vero se l'URL è dentro un flusso di creazione (la barra mobile non va mostrata). */
export function hidesTabBar(url: string | null | undefined): boolean {
  return FLOW_PATHS.some(re => re.test(url ?? ''));
}
