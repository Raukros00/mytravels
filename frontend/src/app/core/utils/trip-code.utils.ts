/**
 * Codici di viaggio (#206, #207): 6 caratteri senza caratteri ambigui (niente 0, O, 1, I).
 * Il link `/join/<codice>` serve sia ai gruppi (`GRP-…`) sia ai viaggi: queste funzioni decidono quale flusso aprire.
 */

/** Alfabeto dei codici, uguale a quello del backend (TripCodeService.ALPHABET). */
export const TRIP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TRIP_CODE_LENGTH = 6;

const TRIP_CODE_FORMAT = new RegExp(`^[${TRIP_CODE_ALPHABET}]{${TRIP_CODE_LENGTH}}$`);
const GROUP_CODE_PREFIX = /^\s*GRP-/i;

/**
 * Codice come lo vuole il backend: maiuscolo, senza spazi né trattini («abc-def» → «ABCDEF»).
 * Gli altri caratteri restano, così un codice sbagliato resta riconoscibile come tale.
 */
export function normalizeTripCode(raw: string | null | undefined): string {
  return (raw ?? '').replace(/[\s-]/g, '').toUpperCase();
}

/** Vero se `raw`, normalizzato, è un codice di viaggio ben formato (i codici dei gruppi iniziano con `GRP-`). */
export function isTripCode(raw: string | null | undefined): boolean {
  if (!raw || GROUP_CODE_PREFIX.test(raw)) return false;
  return TRIP_CODE_FORMAT.test(normalizeTripCode(raw));
}

/**
 * Testo digitato nelle caselle: solo lettere e cifre, in maiuscolo, al massimo 6.
 * Spazi, trattini e punteggiatura (anche incollati) spariscono.
 */
export function cleanTripCodeInput(raw: string | null | undefined): string {
  return (raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, TRIP_CODE_LENGTH);
}

/** Caratteri digitati che non possono stare in un codice (0, O, 1, I), senza ripetizioni. */
export function invalidTripCodeChars(code: string): string[] {
  const wrong = Array.from(code).filter(c => !TRIP_CODE_ALPHABET.includes(c));
  return [...new Set(wrong)];
}

/** Le 6 caselle: un carattere per casella, vuote quelle ancora da riempire. */
export function tripCodeSlots(code: string): string[] {
  return Array.from({ length: TRIP_CODE_LENGTH }, (_, i) => code.charAt(i));
}
