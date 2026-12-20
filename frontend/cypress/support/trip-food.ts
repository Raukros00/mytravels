/**
 * Sezione Food del viaggio (#232, Mercato): righe dei posti «In lista» che si aprono con dettagli e azioni,
 * filtri Tutto · Da votare · Prenotati · Provati, ricerca e voto del pasto.
 */

/** Nomi dei posti visibili nella lista, nell'ordine. */
export const foodNames = () => cy.get('[data-cy="food-name"]');

/** La riga di un posto. */
export const foodRow = (name: string) => cy.contains('[data-cy="food-row"]', name);

/** Apre la riga del posto (se chiusa) e restituisce la riga. */
export function openFoodRow(name: string) {
  foodRow(name).find('button[aria-expanded]').first().then($b => {
    if ($b.attr('aria-expanded') !== 'true') cy.wrap($b).click();
  });
  foodRow(name).find('button[aria-expanded]').first().should('have.attr', 'aria-expanded', 'true');
  return foodRow(name);
}

/** Filtro della lista: «Tutto · 5», «Prenotati · 1»… */
export const foodFilter = (id: 'all' | 'vote' | 'booked' | 'tried') => cy.get(`[data-cy="food-filter-${id}"]`);

/** Il voto del pasto con quel titolo («Cena di stasera»). */
export const mealPoll = (title: string) => cy.contains('[data-cy="meal-poll"]', title);
