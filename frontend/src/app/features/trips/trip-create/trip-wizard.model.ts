import { Place } from '../../../core/services/place.service';

/** Una meta del viaggio: la città scelta dai suggerimenti (con coordinate) o il testo scritto a mano (`place` null). */
export interface WizardMeta {
  name: string;
  place: Place | null;
}

/** Passi del flusso «Crea da zero»: dove, quando, chi viene, riepilogo. */
export type WizardStep = 1 | 2 | 3 | 4;

export const WIZARD_STEPS = 4;

/** Lunghezza massima del nome del viaggio (contatore del riepilogo). */
export const TITLE_MAX = 40;
