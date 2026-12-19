import { uniq } from './e2e';
import { DemoUser } from './users';

/**
 * Supporto agli spec delle schermate delle proposte (#202–#204): gruppi di prova, proposte create via API,
 * orologio delle votazioni (endpoint di test, solo con PROPOSALS_TEST_ENDPOINT=true come nello stack e2e).
 * Le date delle opzioni sono nel mese prossimo, così la scadenza (al massimo 90 giorni) resta valida.
 */

const HOUR = 3600;

/** Scadenza tra `hours` ore, ISO-8601 (UTC). */
export const inHours = (hours: number) => new Date(Date.now() + hours * HOUR * 1000).toISOString();

const pad = (n: number) => String(n).padStart(2, '0');

/** Giorno `day` del mese prossimo, `yyyy-mm-dd` (ora locale del browser di test). */
export function nextMonthDay(day: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() + 1, day);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Gruppo di Alessandro (admin) con i membri indicati. */
export function groupWith(members: DemoUser[], name = uniq('E2E Proposte')): Cypress.Chainable<{ id: string; name: string; inviteCode: string }> {
  return cy.createGroup('admin', name).then(group => {
    members.forEach(m => cy.joinGroup(m, group.inviteCode));
    return cy.wrap({ id: group.id as string, name, inviteCode: group.inviteCode as string });
  });
}

/** Proposta di `author` via API: di default 3 mete e 2 date nel mese prossimo, scadenza tra 2 ore. */
export function proposeApi(author: DemoUser, groupId: string, overrides: Record<string, unknown> = {}): Cypress.Chainable<any> {
  return cy.api<any>(author, 'POST', `/api/v1/groups/${groupId}/proposals`, {
    title: uniq('Weekend in Puglia'),
    destinations: [
      { destination: 'Lecce', country: 'Italia', countryCode: 'IT' },
      { destination: 'Polignano', country: 'Italia' },
      { destination: 'Ostuni', country: 'Italia' },
    ],
    dates: [
      { startDate: nextMonthDay(10), endDate: nextMonthDay(12) },
      { startDate: nextMonthDay(17), endDate: nextMonthDay(19) },
    ],
    deadline: inHours(2),
    ...overrides,
  });
}

/** Voto via API (id delle opzioni). */
export function voteApi(user: DemoUser, tripId: string, ...optionIds: string[]): Cypress.Chainable<any> {
  return cy.api<any>(user, 'PUT', `/api/v1/trips/${tripId}/proposal/vote`, { optionIds });
}

/** Sposta in avanti l'orologio delle votazioni (secondi). */
export function moveProposalClock(seconds: number) {
  cy.api('admin', 'PUT', '/api/v1/test/proposals/clock', { offsetSeconds: seconds });
}

export function resetProposalClock() {
  cy.api('admin', 'DELETE', '/api/v1/test/proposals/clock');
}

/** Esegue subito il job di chiusura delle votazioni scadute. */
export function runProposalCloser() {
  return cy.api<{ closed: number }>('admin', 'POST', '/api/v1/test/proposals/close-due');
}
