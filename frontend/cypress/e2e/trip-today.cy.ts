import { TestTrip, addPlace, inDays, tripWith } from '../support/trip-api';

/**
 * #230 Sezione Oggi in stile Mercato durante il viaggio: hero «Adesso», «Le tappe di oggi · 1 di 3 fatte» con le
 * fatte spuntate, orari e note («prenotato per 4», «Tram 28 · 20 min»), la tappa «Cena · da decidere» del voto del
 * pasto (#235) con il voto dalla riga, e il riepilogo: spesi oggi e quota a testa, voti che aspettano l'utente,
 * giorni al ritorno (desktop). Le funzioni della guida (#103 e seguenti) restano in trip-live, trip-directions…
 * La logica ha gli unit test in trip-poll.utils.spec.ts e today-summary.utils.spec.ts.
 *
 * Viaggio di 5 giorni che inizia tra 10 giorni (date vere: le scadenze dei voti le controlla il server con l'ora
 * vera); nel browser l'ora è simulata con cy.clock al giorno 2 alle 13:10.
 */

interface TodayTrip extends TestTrip { day2: string }

function activity(name: string, extra: Record<string, unknown> = {}) {
  return { name, category: 'monument', address: 'Lisbona', ticketsRequired: false, bookingRequired: false, assignedDay: 2, ...extra };
}

function createTodayTrip(): Cypress.Chainable<TodayTrip> {
  return tripWith(['sofia', 'marco']).then(t => {
    const base = `/api/v1/trips/${t.tripId}`;
    const day2 = inDays(11);
    cy.api<any>('admin', 'POST', `${base}/activities`, activity('Torre di Belém', { startTime: '09:00', endTime: '10:00' }))
      .then(a => cy.api('admin', 'PUT', `${base}/activities/${a.id}`, { ...a, isCompleted: true }));
    cy.api('admin', 'POST', `${base}/activities`, activity('Miradouro', { startTime: '17:00', endTime: '18:00', notes: 'Tram 28 · 20 min' }));
    addPlace('admin', t.tripId, 'Taberna do Largo', { category: 'lunch', assignedDay: 2, assignedMeal: 'lunch', startTime: '13:30', endTime: '15:00' })
      .then(p => cy.api('admin', 'PUT', `${base}/places-to-eat/${p.id}/booking`, { people: 4 }));
    addPlace('admin', t.tripId, 'Time Out Market').then(market => {
      addPlace('sofia', t.tripId, 'Cervejaria Ramiro').then(ramiro => {
        cy.api('marco', 'POST', `${base}/polls`, {
          kind: 'meal', day: 2, meal: 'dinner', startTime: '20:30', options: [{ placeId: market.id }, { placeId: ramiro.id }],
        });
      });
    });
    const [y, m, d] = inDays(12).split('-').map(Number);
    cy.api('sofia', 'POST', `${base}/polls`, {
      kind: 'poll', title: 'Sintra o Cascais?', day: 3, deadline: new Date(y, m - 1, d, 12, 0).toISOString(),
      options: [{ label: 'Sintra' }, { label: 'Cascais' }],
    });
    const everyone = [t.ids.admin, t.ids.sofia, t.ids.marco];
    const expense = (title: string, amount: number, date: string) => cy.api('admin', 'POST', `${base}/expenses`, {
      title, amount, paidBy: t.ids.admin, splitAmong: everyone,
      shares: Object.fromEntries(everyone.map(id => [id, amount / 3])), type: 'expense', category: 'food', date,
    });
    expense('Pranzo', 60, day2);
    expense('Tram', 30, day2);
    expense('Ieri', 300, inDays(10));
    return cy.wrap<TodayTrip>({ ...t, day2 });
  });
}

function openToday(trip: TodayTrip, time = '13:10', lang?: 'en') {
  const [y, m, d] = trip.day2.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  cy.clock(new Date(y, m - 1, d, h, mi), ['Date']);
  cy.visit(`/trips/${trip.tripId}/oggi`, lang ? { onBeforeLoad: win => win.localStorage.setItem('wb_lang', lang) } : undefined);
  cy.get('[data-cy="live-now"]').should('be.visible');
}

const pollRow = () => cy.get('[data-cy="live-day"] [data-cy="poll-stop"]');

describe('Oggi – il viaggio in corso (#230)', () => {
  let trip: TodayTrip;

  before(() => {
    cy.login('admin');
    createTodayTrip().then(t => (trip = t));
  });

  beforeEach(() => cy.login('admin'));

  it('Adesso, le tappe di oggi con le fatte, i dettagli e la cena da decidere al suo orario', () => {
    openToday(trip);
    cy.get('[data-cy="live-now"]').within(() => {
      cy.contains('Adesso');
      cy.get('.live-now-label').should('have.text', 'Prossima tappa tra 20 min');
      cy.get('.live-now-name').should('have.text', 'Taberna do Largo');
      cy.contains('13:30').should('be.visible');
      cy.contains('prenotato per 4');
      cy.contains('a', 'Indicazioni').should('have.attr', 'href').and('contain', 'google.com/maps');
    });

    cy.get('[data-cy="live-day"]').within(() => {
      cy.contains('h2', 'Le tappe di oggi');
      cy.get('[data-cy="live-day-count"]').should('have.text', '1 di 3 fatte');
      cy.get('[role="progressbar"]').should('have.attr', 'aria-valuenow', '33');
      cy.contains('.live-timeline-item', 'Torre di Belém').should('have.attr', 'data-status', 'done').and('contain.text', 'Fatta');
      cy.contains('.live-timeline-item', 'Taberna do Largo').should('contain.text', 'Pranzo').and('contain.text', 'prenotato per 4');
      cy.contains('.live-timeline-item', 'Miradouro').should('contain.text', '17:00–18:00').and('contain.text', 'Tram 28 · 20 min');
    });

    // La cena da decidere sta dopo il Miradouro (20:30) e mostra proposte e scadenza.
    pollRow().should('have.length', 1).and('contain.text', 'Cena · da decidere').and('contain.text', '2 proposte')
      .and('contain.text', 'votate entro le').and('contain.text', '20:30');
    cy.get('[data-cy="live-day"] ol > li').last().should('have.attr', 'data-cy', 'poll-stop');
  });

  it('si vota dalla riga «da decidere»: voto salvato, «voti che aspettano te» scende, si ritira', () => {
    openToday(trip);
    cy.get('[data-cy="today-waiting"]').should('contain.text', '2').and('contain.text', 'voti che aspettano te');

    pollRow().find('button[aria-expanded="false"]').click();
    pollRow().find('button[aria-expanded="true"]').should('exist');
    pollRow().should('contain.text', '0 voti su 3');
    pollRow().find('button[aria-label="Vota Time Out Market"]').click();
    cy.toast('Voto registrato.').should('be.visible');
    pollRow().should('contain.text', 'Hai votato Time Out Market');
    cy.get('[data-cy="today-waiting"]').should('contain.text', '1').and('contain.text', 'voto che aspetta te');
    cy.apiUntil('admin', `/api/v1/trips/${trip.tripId}/polls`, (list: any) => {
      expect(list.waitingForMe).to.eq(1);
      expect(list.polls.find((p: any) => p.kind === 'meal').myOptionId).to.be.a('string');
    });

    pollRow().find('button[aria-label="Ritira il voto per Time Out Market"]').click();
    cy.toast('Voto ritirato.').should('be.visible');
    cy.get('[data-cy="today-waiting"]').should('contain.text', '2');
    cy.apiUntil('admin', `/api/v1/trips/${trip.tripId}/polls`, (list: any) => expect(list.waitingForMe).to.eq(2));
  });

  it('un errore del server rimette il voto com\'era e lo dice', () => {
    openToday(trip);
    cy.intercept('PUT', '/api/v1/trips/*/polls/*/vote', { statusCode: 500, body: {} }).as('vote');
    pollRow().find('button[aria-expanded="false"]').click();
    pollRow().find('button[aria-label="Vota Cervejaria Ramiro"]').click();
    cy.wait('@vote');
    cy.toast('Voto non salvato: riprova.').should('be.visible');
    pollRow().should('contain.text', '2 proposte').and('not.contain.text', 'Hai votato');
    cy.get('[data-cy="today-waiting"]').should('contain.text', '2');
  });

  it('riepilogo: spesi oggi e quota a testa, voti che aspettano te (anche il sondaggio), giorni al ritorno', () => {
    openToday(trip);
    cy.get('[data-cy="today-spent"]').should('contain.text', '90').and('contain.text', 'spesi oggi')
      .and('contain.text', '30').and('contain.text', 'a testa')
      .and('have.attr', 'href', `/trips/${trip.tripId}/spese`);
    cy.get('[data-cy="today-return"]').should('be.visible').and('contain.text', '3').and('contain.text', 'giorni al ritorno');

    cy.get('[data-cy="today-waiting"]').should('have.attr', 'aria-expanded', 'false').click();
    cy.get('[data-cy="today-waiting-list"]').within(() => {
      cy.contains('h3', 'Voti che aspettano te');
      cy.get('[data-cy="poll-stop"]').should('have.length', 2);
      cy.contains('[data-cy="poll-stop"]', 'Sintra o Cascais?').find('button[aria-expanded="false"]').click();
      cy.contains('[data-cy="poll-stop"]', 'Sintra o Cascais?').should('contain.text', 'Sintra').and('contain.text', 'Cascais');
    });
  });

  it('in inglese', () => {
    openToday(trip, '13:10', 'en');
    cy.get('[data-cy="live-now"]').should('contain.text', 'Now').find('.live-now-label').should('have.text', 'Next stop in 20 min');
    cy.get('[data-cy="live-day-count"]').should('have.text', '1 of 3 done');
    pollRow().should('contain.text', 'Dinner · to be decided');
    cy.get('[data-cy="today-return"]').should('contain.text', 'days until home');
  });

  it('su telefono: mappa e tappe prima delle tessere, niente giorni al ritorno, nessuno scorrimento orizzontale', () => {
    cy.viewport('iphone-x');
    openToday(trip);
    cy.get('[data-cy="today-return"]').should('not.be.visible');
    cy.get('[data-cy="live-day"]').then($day => cy.get('[data-cy="today-tiles"]').then($tiles => {
      expect($tiles[0].getBoundingClientRect().top, 'tessere sotto le tappe').to.be.greaterThan($day[0].getBoundingClientRect().top);
    }));
    pollRow().find('button[aria-expanded="false"]').click();
    pollRow().find('button[aria-label^="Vota"]').each($b => expect($b[0].getBoundingClientRect().height).to.be.gte(44));
    cy.document().then(doc => expect(doc.documentElement.scrollWidth).to.be.lte(doc.documentElement.clientWidth));
  });

  it('su telefono «Adesso» è una fascia sotto la testata: a tutta larghezza, arrotondata solo in basso', () => {
    cy.viewport('iphone-x');
    openToday(trip);
    cy.get('[data-cy="live-now"] .now-hero').should('be.visible').then($hero => {
      const hero = $hero[0];
      const win = hero.ownerDocument.defaultView!;
      const rect = hero.getBoundingClientRect();
      const css = win.getComputedStyle(hero);
      expect(rect.left, 'bordo sinistro dello schermo').to.be.closeTo(0, 1);
      expect(rect.right, 'bordo destro dello schermo').to.be.closeTo(hero.ownerDocument.documentElement.clientWidth, 1);
      expect(css.borderTopLeftRadius).to.eq('0px');
      expect(css.borderTopRightRadius).to.eq('0px');
      expect(css.borderBottomLeftRadius).to.eq('32px');
      expect(css.borderBottomRightRadius).to.eq('32px');
      // Attaccata alla testata del viaggio: è il primo blocco della sezione.
      cy.get('app-trip-header').then($h => expect(rect.top).to.be.closeTo($h[0].getBoundingClientRect().bottom, 1));
    });
    cy.document().then(doc => expect(doc.documentElement.scrollWidth).to.be.lte(doc.documentElement.clientWidth));
  });
});
