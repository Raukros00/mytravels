/**
 * Stato di un caricamento dal server (#194): `idle` = non ancora richiesto, `loading` = in corso,
 * `loaded` = risposta arrivata, `error` = fallito (rete o server).
 */
export type LoadStatus = 'idle' | 'loading' | 'loaded' | 'error';
