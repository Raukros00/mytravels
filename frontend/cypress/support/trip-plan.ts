/**
 * Sezione «Piano» del viaggio (#238, Mercato): logistica (voli, alloggio, spostamenti) e cose da vedere,
 * prima quelle da pianificare e poi quelle già nei giorni. Le righe si aprono con dettagli e azioni.
 */

/** Nomi delle cose da vedere visibili (da pianificare, poi già nei giorni). */
export const activityNames = () => cy.get('[data-cy="activity-name"]');

/** La riga di una cosa da vedere. */
export const activityRow = (name: string) => cy.contains('[data-cy="activity-row"]', name);

/** Apre la riga (se chiusa) e restituisce la riga. */
export function openActivityRow(name: string) {
  activityRow(name).find('button[aria-expanded]').first().then($b => {
    if ($b.attr('aria-expanded') !== 'true') cy.wrap($b).click();
  });
  activityRow(name).find('button[aria-expanded]').first().should('have.attr', 'aria-expanded', 'true');
  return activityRow(name);
}

/** «Aggiungi una cosa da vedere» in fondo all'elenco. */
export const addActivityButton = () => cy.get('[data-cy="plan-add"]');

/** Le schede della logistica. */
export const planFlights = () => cy.get('[data-cy="plan-flights"]');
export const planHotel = () => cy.get('[data-cy="plan-hotel"]');
export const planTransfers = () => cy.get('[data-cy="plan-transfers"]');

/** Apre la modale di modifica di voli, alloggio o spostamenti. */
export const editLogistics = (what: 'flights' | 'hotel' | 'transfers') => cy.get(`[data-cy="plan-edit-${what}"]`).click();
