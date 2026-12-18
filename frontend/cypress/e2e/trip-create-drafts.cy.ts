import { uniq } from '../support/e2e';
import { GROUPS } from '../support/users';
import { flowDay, flowMeta, flowNext, flowPickCity, flowPickDates, flowPickGroup, flowStep } from '../support/trip-flow';

/**
 * Uscire dal flusso «Crea da zero» a metà e bozze (#199). Scelta prudente: le bozze restano solo su questo dispositivo,
 * per l'utente che le ha salvate (in localStorage, chiave `wb_trip_drafts`), e si cancellano al logout.
 */

const exitDialog = () => cy.get('[role="alertdialog"]');

/** Meta e date, poi «Chiudi». */
function startAndClose() {
  cy.clock(new Date('2027-04-20T10:00:00'), ['Date']);
  cy.visit('/trips/new');
  flowPickCity('Lis', 'Lisbona');
  flowNext();
  flowPickDates('2027-04-23', '2027-04-26');
  flowNext();
  flowStep(3);
  cy.get('button[aria-label="Chiudi"]').click();
}

describe('Crea viaggio – uscire a metà e bozze (#199)', () => {
  beforeEach(() => {
    cy.login('admin');
  });

  it('«Chiudi» a metà chiede cosa fare; «Continua a modificare» resta dove si era', () => {
    startAndClose();
    exitDialog().should('be.visible').within(() => {
      cy.contains('Lasci il viaggio a metà?').should('be.visible');
      cy.contains('Salviamo Lisbona, 23 – 26 apr come bozza: la ritrovi in cima a I tuoi viaggi.').should('be.visible');
      cy.contains('button', 'Salva come bozza').should('be.visible');
      cy.contains('button', 'Elimina e chiudi').should('be.visible');
      cy.contains('button', 'Continua a modificare').click();
    });
    exitDialog().should('not.exist');
    flowStep(3);
    cy.location('pathname').should('eq', '/trips/new');

    // Anche «Indietro» dal primo passo, con una meta scelta, chiede prima di uscire.
    cy.get('button[aria-label="Indietro"]').click();
    cy.get('button[aria-label="Indietro"]').click();
    flowStep(1);
    cy.get('button[aria-label="Indietro"]').click();
    exitDialog().should('be.visible');
    cy.get('body').type('{esc}');
    exitDialog().should('not.exist');
    flowMeta('Lisbona').should('be.visible');
  });

  it('«Elimina e chiudi» esce senza salvare nulla', () => {
    cy.intercept('POST', '/api/v1/trips', cy.spy().as('create'));
    startAndClose();
    exitDialog().contains('button', 'Elimina e chiudi').click();
    cy.location('pathname').should('eq', '/trips');
    cy.contains('h2', /^Bozz/).should('not.exist');
    cy.window().then(win => expect(win.localStorage.getItem('wb_trip_drafts') ?? '').not.to.contain('Lisbona'));
    cy.get('@create').should('not.have.been.called');
  });

  it('una bozza salvata compare in cima a «I tuoi viaggi», si riprende dal passo e si completa', () => {
    const title = uniq('E2E Bozza');
    cy.intercept('POST', '/api/v1/trips').as('create');
    startAndClose();
    exitDialog().contains('button', 'Salva come bozza').click();
    cy.toast('Bozza salvata').should('be.visible');
    cy.location('pathname').should('eq', '/trips');

    // In cima alla home, salvata per l'utente collegato.
    cy.contains('h2', 'Bozza').should('be.visible');
    cy.get('a[href^="/trips/new?draft="]').should('have.length', 1)
      .and('contain.text', 'Lisbona').and('contain.text', 'Bozza · passo 3 di 4 · 23 – 26 apr');
    cy.me('admin').then((me: any) => cy.window().then(win => {
      const all = JSON.parse(win.localStorage.getItem('wb_trip_drafts') ?? '{}');
      expect(Object.keys(all)).to.deep.eq([me.id]);
    }));

    // Ripresa: stesso passo, stessi dati.
    cy.get('a[href^="/trips/new?draft="]').click();
    cy.location('pathname').should('eq', '/trips/new');
    cy.location('search').should('match', /^\?draft=/);
    flowStep(3);
    cy.contains('header', 'Lisbona · 23 – 26 apr').should('be.visible');
    cy.get('button[aria-label="Indietro"]').click();
    flowDay('2027-04-26').should('have.attr', 'aria-pressed', 'true');
    flowNext();
    flowPickGroup(GROUPS.esploratori);
    flowNext();
    cy.get('#title').clear().type(title);
    flowNext('Crea il viaggio');
    cy.wait('@create').its('request.body').should('include', { destination: 'Lisbona', startDate: '2027-04-23', endDate: '2027-04-26' });
    cy.contains('h1', 'Si parte per Lisbona!').should('be.visible');

    // Il viaggio c'è: la bozza non serve più.
    cy.get('button[aria-label="Chiudi"]').click();
    cy.location('pathname').should('eq', '/trips');
    cy.contains('h2', /^Bozz/).should('not.exist');
  });

  it('salvando di nuovo una bozza ripresa la si aggiorna, senza doppioni; dalla home la si può eliminare', () => {
    startAndClose();
    exitDialog().contains('button', 'Salva come bozza').click();
    cy.get('a[href^="/trips/new?draft="]').click();
    flowStep(3);
    flowPickGroup(GROUPS.esploratori);
    flowNext();
    cy.get('button[aria-label="Chiudi"]').click();
    exitDialog().contains('button', 'Salva come bozza').click();
    cy.location('pathname').should('eq', '/trips');
    cy.get('a[href^="/trips/new?draft="]').should('have.length', 1).and('contain.text', 'passo 4 di 4');

    cy.get('button[aria-label="Elimina la bozza Lisbona"]').click();
    cy.toast('Bozza «Lisbona» eliminata.').should('be.visible');
    cy.get('a[href^="/trips/new?draft="]').should('not.exist');
  });

  it('le bozze di un altro utente sullo stesso dispositivo non si vedono né si riaprono', () => {
    const other = {
      id: 'draft_altro', savedAt: '2027-04-19T10:00:00.000Z', step: 2, mete: [{ name: 'Bozza di Sofia', place: null }],
      start: null, end: null, groupId: null, people: [], title: null,
    };
    cy.visit('/trips', {
      onBeforeLoad(win) {
        win.localStorage.setItem('wb_trip_drafts', JSON.stringify({ 'utente-sofia': [other] }));
      },
    });
    cy.contains('h1', 'I tuoi viaggi').should('be.visible');
    cy.contains('Bozza di Sofia').should('not.exist');
    // Una bozza aperta per id da un altro utente non si carica.
    cy.visit('/trips/new?draft=draft_altro');
    flowStep(1);
    cy.get('ul[aria-label="Mete scelte"]').should('not.exist');
  });
});
