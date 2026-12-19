import { isTripCode } from '../../../core/utils/trip-code.utils';

/**
 * Funzioni pure della navbar (#193).
 */

/** Percorsi dei flussi di creazione: lì la barra in basso sparisce e restano solo i comandi del flusso. */
const FLOW_PATHS: readonly RegExp[] = [
  /^\/trips\/new(?:[/?#]|$)/,
  // «Proponilo al gruppo» (#202).
  /^\/trips\/propose(?:[/?#]|$)/,
  // Votazione di una proposta (#203).
  /^\/trips\/[^/?#]+\/vote(?:[/?#]|$)/,
  // «Unisciti con un codice» (#207): inserimento del codice.
  /^\/join\/?(?:[?#]|$)/,
];

/** Anteprima di un viaggio dal codice (`/join/<codice>`); i link dei gruppi (`/join/GRP-…`) tengono la barra. */
const JOIN_CODE_PATH = /^\/join\/([^/?#]+)\/?(?:[?#]|$)/;

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** Vero se l'URL è dentro un flusso di creazione o di ingresso (la barra mobile non va mostrata). */
export function hidesTabBar(url: string | null | undefined): boolean {
  const path = url ?? '';
  if (FLOW_PATHS.some(re => re.test(path))) return true;
  const code = JOIN_CODE_PATH.exec(path)?.[1];
  return !!code && isTripCode(decode(code));
}
