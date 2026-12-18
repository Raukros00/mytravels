import { Place } from '../../../core/services/place.service';

/** Una meta del viaggio: la città scelta dai suggerimenti (con coordinate) o il testo scritto a mano (`place` null). */
export interface WizardMeta {
  name: string;
  place: Place | null;
}

/** Passi del flusso «Crea da zero»: dove, quando, chi viene, riepilogo. */
export type WizardStep = 1 | 2 | 3 | 4;

export const WIZARD_STEPS = 4;

/** Persona da invitare salvata nella bozza (gli stessi campi della ricerca utenti). */
export interface DraftPerson {
  id: string;
  name: string;
  avatar?: string;
  color?: string;
  profileImage?: string | null;
}

/**
 * Bozza di un viaggio lasciato a metà (#199): tutto lo stato del flusso e il passo a cui si era arrivati.
 * Per ora resta solo su questo dispositivo, per l'utente che l'ha salvata.
 */
export interface TripDraft {
  id: string;
  /** Ultimo salvataggio, ISO. */
  savedAt: string;
  step: WizardStep;
  mete: WizardMeta[];
  start: string | null;
  end: string | null;
  groupId: string | null;
  people: DraftPerson[];
  /** Nome scritto dall'utente (null = quello proposto dalle mete). */
  title: string | null;
}

/** Lunghezza massima del nome del viaggio (contatore del riepilogo). */
export const TITLE_MAX = 40;
