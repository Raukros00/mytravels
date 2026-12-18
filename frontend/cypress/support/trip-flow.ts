/**
 * Passi del flusso «Crea da zero» (#195) usati da più spec. Il calendario del passo «Quando» parte dal mese della
 * partenza scelta o dal mese di oggi: gli spec fissano la data con `cy.clock(…, ['Date'])`.
 */

/** «Continua» / «Crea il viaggio» nel piè fisso del flusso. */
export function flowNext(label: 'Continua' | 'Crea il viaggio' = 'Continua') {
  return cy.contains('button', new RegExp(`^\\s*${label}\\s*$`)).click();
}

/** Passo 1: cerca e sceglie una città dai suggerimenti. */
export function flowPickCity(query: string, city: string) {
  cy.get('#destination').type(query);
  cy.contains('[role="option"]', city).click();
  return flowMeta(city).should('be.visible');
}

/** Passo 1: aggiunge una meta scritta a mano (ultima voce dell'elenco). */
export function flowAddTextMeta(text: string) {
  cy.get('#destination').type(text);
  cy.contains('[role="option"]', `Aggiungi “${text}” come meta`).click();
  return flowMeta(text).should('be.visible');
}

/** Passo 1: una meta scelta, nell'elenco «Mete scelte». */
export function flowMeta(name: string) {
  return cy.get('ul[aria-label="Mete scelte"]').contains('li', name);
}

/** Passo 2: un giorno del calendario visibile (`yyyy-mm-dd`). */
export function flowDay(iso: string) {
  return cy.get(`button[data-date="${iso}"]`);
}

/** Passo 2: partenza e ritorno nel mese visibile. */
export function flowPickDates(start: string, end: string) {
  flowDay(start).click();
  return flowDay(end).click();
}

/** Passo 3: sceglie un gruppo tra «I tuoi gruppi». */
export function flowPickGroup(name: string) {
  return cy.contains('button[aria-pressed]', name).click().should('have.attr', 'aria-pressed', 'true');
}

/** Passo corrente letto dalla testata («Passo 2 di 4»). */
export function flowStep(n: number) {
  return cy.contains('header', `Passo ${n} di 4`).should('be.visible');
}
