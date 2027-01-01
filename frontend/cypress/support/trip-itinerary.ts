/**
 * Tappe dell'Itinerario (#248, Mercato): righe compatte con il segno «Fatta» nel cerchio; un tocco sulla riga
 * apre i dettagli (orario, indirizzo, note) e il menu delle azioni (ordine, Indicazioni, Orario, Sposta, Modifica,
 * Rimetti tra le idee). Sovrapposizioni e posizione mancante restano sempre visibili.
 */

/** La tappa per nome (nel titolo: l'avviso di sovrapposizione cita anche il nome delle altre tappe). */
export function itineraryStop(name: string) {
  return cy.contains('.timeline-entry .timeline-name', name).closest('.timeline-entry');
}

/** Apre la riga della tappa (se chiusa) con dettagli e azioni, e restituisce la tappa. */
export function openStop(name: string) {
  itineraryStop(name).find('[data-cy="stop-menu"]').then($b => {
    if ($b.attr('aria-expanded') !== 'true') cy.wrap($b).click();
  });
  itineraryStop(name).find('[data-cy="stop-menu"]').should('have.attr', 'aria-expanded', 'true');
  return itineraryStop(name);
}

/** Il segno «Fatta» della tappa (il cerchio). */
export const stopDone = (name: string) => itineraryStop(name).find('[data-cy="stop-done"]');
