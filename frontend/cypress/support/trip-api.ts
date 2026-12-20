import { uniq } from './e2e';
import { DemoUser, USERS } from './users';

/**
 * Supporto agli spec delle API del viaggio (#235, #236, #237): richieste che non falliscono sugli status
 * d'errore (per verificarli), gruppi e viaggi di prova creati via API.
 */

export type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** Richiesta autenticata che non fallisce sugli status di errore: restituisce l'intera risposta. */
export function rawApi(user: DemoUser, method: Method, url: string, body?: unknown) {
  return cy.apiToken(user).then(token =>
    cy.request({
      method, url, body: body as Cypress.RequestBody, failOnStatusCode: false,
      headers: { Authorization: `Bearer ${token}` },
    }),
  );
}

/** Verifica status e codice d'errore stabile (`{code, message, field?}`). */
export function expectError(res: Cypress.Response<any>, status: number, code: string, field?: string) {
  expect(res.status, `status (${JSON.stringify(res.body)})`).to.eq(status);
  expect(res.body.code).to.eq(code);
  expect(res.body.message).to.be.a('string').and.not.be.empty;
  if (field) expect(res.body.field).to.eq(field);
}

/** 404 senza rivelare nulla (utente non membro del gruppo del viaggio). */
export function expectHidden(res: Cypress.Response<any>) {
  expect(res.status, `status (${JSON.stringify(res.body)})`).to.eq(404);
  expect(JSON.stringify(res.body ?? '')).to.not.contain('code');
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Data `yyyy-mm-dd` tra `days` giorni (ora locale del browser di test). */
export function inDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface TestTrip {
  groupId: string;
  groupName: string;
  inviteCode: string;
  tripId: string;
  /** Id utente per nome demo (solo i membri del gruppo). */
  ids: Record<string, string>;
}

/**
 * Gruppo di Alessandro (admin) con i membri indicati e un viaggio confermato di 5 giorni che inizia tra
 * `startInDays` giorni (default 10). giulia resta fuori dal gruppo se non elencata.
 */
export function tripWith(members: DemoUser[], opts: { startInDays?: number; days?: number; name?: string } = {}): Cypress.Chainable<TestTrip> {
  const groupName = opts.name ?? uniq('E2E Viaggio Mercato');
  const start = opts.startInDays ?? 10;
  const days = opts.days ?? 5;
  return cy.createGroup('admin', groupName).then(group => {
    members.forEach(m => cy.joinGroup(m, group.inviteCode));
    return cy.api<any>('admin', 'POST', '/api/v1/trips', {
      groupId: group.id, title: uniq('Lisbona'), destination: 'Lisbona', country: 'Portogallo',
      startDate: inDays(start), endDate: inDays(start + days - 1), decision: 'confirmed', notes: '',
    }).then(trip => {
      const ids: Record<string, string> = {};
      return cy.api<any>('admin', 'GET', `/api/v1/groups/${group.id}`).then(g => {
        const byName = new Map<string, string>((g.members as any[]).map(m => [m.name, m.id]));
        (['admin', ...members] as DemoUser[]).forEach(u => (ids[u] = byName.get(USERS[u].name)!));
        return cy.wrap<TestTrip>({ groupId: group.id, groupName, inviteCode: group.inviteCode, tripId: trip.id, ids });
      });
    });
  });
}

/** Nuovo posto del Food via API. */
export function addPlace(user: DemoUser, tripId: string, name: string, extra: Record<string, unknown> = {}): Cypress.Chainable<any> {
  return cy.api<any>(user, 'POST', `/api/v1/trips/${tripId}/places-to-eat`, { name, category: 'dinner', ...extra });
}

export interface ParallelCall {
  user: DemoUser;
  method: Method;
  url: string;
  body?: unknown;
}

/**
 * Richieste inviate insieme dal browser (non una dopo l'altra come cy.request), per i controlli di concorrenza
 * (#79). Apre l'app (stessa origine del backend tramite il proxy) e restituisce gli status nell'ordine delle chiamate.
 */
export function parallel(calls: ParallelCall[]): Cypress.Chainable<number[]> {
  cy.login('admin');
  cy.visit('/groups');
  const tokens: Record<string, string> = {};
  [...new Set(calls.map(c => c.user))].forEach(u => cy.apiToken(u).then(t => (tokens[u] = t)));
  return cy.window().then(win =>
    Promise.all(calls.map(c => win.fetch(c.url, {
      method: c.method,
      headers: { Authorization: `Bearer ${tokens[c.user]}`, 'Content-Type': 'application/json' },
      body: c.body === undefined ? undefined : JSON.stringify(c.body),
    }).then(r => r.status))),
  );
}
