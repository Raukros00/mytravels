/**
 * Sezioni del viaggio (#227): `/trips/:id/oggi|itinerario|food|spese|gruppo|piano`.
 * Su desktop sono schede nella testata, su telefono la barra in basso (Oggi · Itinerario · + · Food · Spese)
 * e il menu della testata (Gruppo, Piano). Logistica e Attività del vecchio dettaglio sono in Piano.
 */
export type TripSectionLabel = 'Oggi' | 'Itinerario' | 'Food' | 'Spese' | 'Gruppo' | 'Piano';

export const SECTION_PATHS: Record<TripSectionLabel, string> = {
  Oggi: 'oggi',
  Itinerario: 'itinerario',
  Food: 'food',
  Spese: 'spese',
  Gruppo: 'gruppo',
  Piano: 'piano',
};

/** Le schede visibili delle sezioni (desktop: schede della testata; telefono: barra in basso). */
export const SECTIONS_NAV = 'nav[aria-label="Sezioni del viaggio"]';

/** Controlla di essere nella sezione: URL e voce con `aria-current="page"`. */
export function shouldBeInSection(label: TripSectionLabel) {
  cy.location('pathname').should('match', new RegExp(`^/trips/[^/]+/${SECTION_PATHS[label]}$`));
  cy.get(`${SECTIONS_NAV} a[aria-current="page"]:visible`).should('have.length', 1).and('contain.text', label);
}

/** Apre una sezione dalle schede del desktop (viewport predefinito dei test). */
export function openSection(label: TripSectionLabel) {
  cy.contains(`${SECTIONS_NAV} a:visible`, new RegExp(`^\\s*${label}\\s*$`)).click();
  shouldBeInSection(label);
}

/** Su telefono: Gruppo e Piano dal menu della testata. */
export function openSectionFromMenu(label: 'Gruppo' | 'Piano') {
  cy.get('button[aria-label="Menu del viaggio"]').click();
  cy.get('[role="dialog"]').contains('a', label).click();
  cy.location('pathname').should('match', new RegExp(`^/trips/[^/]+/${SECTION_PATHS[label]}$`));
  cy.get('[role="dialog"]').should('not.exist');
}
