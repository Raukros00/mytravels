import { uniq } from '../support/e2e';
import { GROUPS } from '../support/users';
import { flowDay, flowMeta, flowNext, flowPickCity, flowPickDates, flowPickGroup, flowStep } from '../support/trip-flow';

/**
 * Riepilogo (passo 4) e schermata «Si parte per…!» del flusso «Crea da zero» (#198).
 * Oggi è il 20 aprile 2027: Lisbona dal 1° al 4 maggio parte tra 11 giorni.
 */

function toSummary() {
  cy.clock(new Date('2027-04-20T10:00:00'), ['Date']);
  cy.visit('/trips/new');
  flowPickCity('Lis', 'Lisbona');
  flowNext();
  cy.get('button[aria-label="Mese successivo"]').click();
  flowPickDates('2027-05-01', '2027-05-04');
  flowNext();
  flowPickGroup(GROUPS.esploratori);
  cy.get('input[aria-label="Cerca persone per nome o email"]').type('Giulia');
  cy.contains('.us-row', 'Giulia').contains('button', 'Aggiungi').click();
  flowNext();
  flowStep(4);
}

const summary = () => cy.get('section[aria-label="Riepilogo del viaggio"]');

describe('Crea viaggio – riepilogo e «Si parte per…» (#198)', () => {
  beforeEach(() => {
    cy.login('admin');
  });

  it('il riepilogo mostra meta, date e persone; «Modifica» torna al passo senza perdere nulla', () => {
    toSummary();
    cy.contains('h1', 'Come lo chiamiamo?').should('be.visible');
    cy.get('#title').should('have.value', 'Lisbona');
    cy.contains('7 / 40').should('be.visible');
    summary().within(() => {
      cy.contains('button', 'Lisbona, Portogallo').should('contain.text', '1 meta').and('contain.text', 'Modifica');
      cy.contains('button', 'Sab 1 – mar 4 maggio').should('contain.text', '4 giorni, 3 notti');
      cy.contains('button', `Tu, ${GROUPS.esploratori} e Giulia`).should('contain.text', '1 invito alla creazione');
    });
    cy.contains('Chi inviti riceve una notifica appena crei il viaggio.').should('be.visible');

    // «Modifica» sulle date: si torna al calendario con le date scelte, e avanti fino al riepilogo.
    cy.get('#title').clear().type('Lisbona con calma');
    summary().contains('button', 'Sab 1 – mar 4 maggio').click();
    flowStep(2);
    flowDay('2027-05-04').should('have.attr', 'aria-pressed', 'true');
    flowNext();
    flowNext();
    cy.get('#title').should('have.value', 'Lisbona con calma');
    summary().contains('button', 'Lisbona, Portogallo').click();
    flowStep(1);
    flowMeta('Lisbona').should('be.visible');
  });

  it('crea il viaggio e mostra «Si parte per…» con i dati reali e i giorni alla partenza calcolati', () => {
    const title = uniq('E2E Fatto');
    cy.intercept('POST', '/api/v1/trips').as('create');
    toSummary();
    cy.get('#title').clear().type(title);
    // Invio nel nome crea il viaggio.
    cy.get('#title').type('{enter}');
    cy.wait('@create').its('response.body.id').as('tripId');

    cy.contains('h1', 'Si parte per Lisbona!').should('be.visible');
    cy.contains(`lo trovano già in ${GROUPS.esploratori} e abbiamo mandato l'invito a Giulia`).should('be.visible');
    cy.get('article').should('contain.text', title)
      .and('contain.text', 'sab 1').and('contain.text', 'mar 4').and('contain.text', 'maggio');
    cy.contains('article', /11\s*giorni alla partenza/).should('be.visible');
    // Gli altri membri del gruppo più Giulia, il cui invito è in attesa.
    cy.contains('article', /\d+ invitati · 1 in attesa/).should('be.visible');
    cy.get('nav[aria-label="Navigazione"]').should('not.exist');

    // Primi passi: aprono il viaggio nella sezione giusta (#227; le cose da vedere sono in Piano).
    cy.get('@tripId').then(id => {
      cy.contains('a', 'Aggiungi la prima tappa').should('have.attr', 'href', `/trips/${id}/piano`);
      cy.contains('a', 'Decidete il budget').should('have.attr', 'href', `/trips/${id}/spese`);
      cy.contains('a', 'Chiedi dove mangiare').should('have.attr', 'href', `/trips/${id}/food`).click();
      cy.location('pathname').should('eq', `/trips/${id}/food`);
      cy.location('search').should('eq', '');
      cy.get('nav[aria-label="Sezioni del viaggio"] a[aria-current="page"]:visible').should('contain.text', 'Food');
    });
  });

  it('«Apri il viaggio» apre il dettaglio; la condivisione copia il link del gruppo; «Chiudi» torna ai viaggi', () => {
    const title = uniq('E2E Apri');
    cy.intercept('POST', '/api/v1/trips').as('create');
    toSummary();
    cy.get('#title').clear().type(title);
    flowNext('Crea il viaggio');
    cy.wait('@create');

    cy.window().then(win => { cy.stub(win.navigator.clipboard, 'writeText').as('copy').resolves(); });
    cy.get('button[aria-label="Condividi il link per entrare nel gruppo del viaggio"]').click();
    cy.groupByName('admin', GROUPS.esploratori).then(g => cy.window().then(win =>
      cy.get('@copy').should('have.been.calledWith', `${win.location.origin}/join/${g.inviteCode}`)));
    cy.toast('Link copiato negli appunti.').should('be.visible');

    cy.contains('a', 'Apri il viaggio').click();
    cy.location('pathname').should('match', /^\/trips\/[0-9a-f-]{36}(\/[a-z]+)?$/);
    cy.contains('h1', title).should('be.visible');
  });

  it('«Chiudi» sulla schermata finale porta a «I tuoi viaggi», dove c\'è il viaggio nuovo', () => {
    const title = uniq('E2E Chiudi');
    cy.intercept('POST', '/api/v1/trips').as('create');
    toSummary();
    cy.get('#title').clear().type(title);
    flowNext('Crea il viaggio');
    cy.wait('@create');
    cy.contains('h1', 'Si parte per Lisbona!').should('be.visible');
    cy.get('button[aria-label="Chiudi"]').click();
    cy.location('pathname').should('eq', '/trips');
    cy.contains(title).should('exist');
  });
});
