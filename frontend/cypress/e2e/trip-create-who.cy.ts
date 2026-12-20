import { uniq } from '../support/e2e';
import { GROUPS } from '../support/users';
import { flowAddTextMeta, flowNext, flowPickDates, flowPickGroup, flowStep } from '../support/trip-flow';

/**
 * Passo «Chi viene» del flusso «Crea da zero» (#197): un gruppo, persone singole già iscritte o da soli.
 * Un viaggio appartiene sempre a un gruppo: da soli o con persone singole se ne crea uno con il nome del viaggio.
 */

/** Primi due passi e arrivo su «Chi viene?». */
function toWhoStep() {
  cy.clock(new Date('2027-04-20T10:00:00'), ['Date']);
  cy.visit('/trips/new');
  flowAddTextMeta('Matera');
  flowNext();
  flowPickDates('2027-04-22', '2027-04-24');
  flowNext();
  flowStep(3);
  cy.contains('h1', 'Chi viene?').should('be.visible');
}

/** Aggiunge una persona cercandola nel campo «Nome o email». */
function addPerson(query: string, name: string) {
  cy.get('input[aria-label="Cerca persone per nome o email"]').type(query);
  cy.contains('.us-row', name).contains('button', 'Aggiungi').click();
  cy.get('ul[aria-labelledby="cc-people"]').contains('li', name).should('be.visible');
}

function finish(title: string) {
  flowNext();
  flowStep(4);
  cy.get('#title').clear().type(title);
  flowNext('Crea il viaggio');
}

describe('Crea viaggio – chi viene (#197)', () => {
  beforeEach(() => {
    cy.login('admin');
  });

  it('con un gruppo e una persona in più: il viaggio è nel gruppo e la persona riceve l\'invito', () => {
    const title = uniq('E2E Chi gruppo');
    cy.intercept('POST', '/api/v1/trips').as('create');
    cy.intercept('POST', '/api/v1/groups', cy.spy().as('newGroup'));
    toWhoStep();
    flowPickGroup(GROUPS.esploratori);
    // Chi è già nel gruppo scelto non si propone; Luca no.
    cy.get('input[aria-label="Cerca persone per nome o email"]').type('Sofia');
    cy.contains('Nessun utente trovato').should('be.visible');
    cy.get('input[aria-label="Cerca persone per nome o email"]').clear();
    addPerson('Luca', 'Luca');
    cy.contains('Ricevono l\'invito a').should('contain.text', GROUPS.esploratori);
    finish(title);

    cy.wait('@create').its('response.statusCode').should('eq', 201);
    cy.get('@newGroup').should('not.have.been.called');
    cy.groupByName('admin', GROUPS.esploratori).then(g => {
      cy.get('@create').its('request.body.groupId').should('eq', g.id);
      cy.apiUntil('luca', '/api/v1/notifications', (notifs: any[]) => {
        expect(notifs.some(n => n.type === 'group_invite' && n.groupId === g.id), 'invito a Luca').to.be.true;
      });
    });
    cy.contains('h1', 'Si parte per Matera!').should('be.visible');
    cy.contains('abbiamo mandato l\'invito a Luca').should('be.visible');
  });

  it('da soli: si crea un gruppo con il nome del viaggio, solo con me', () => {
    const title = uniq('E2E Solo');
    cy.intercept('POST', '/api/v1/groups').as('newGroup');
    cy.intercept('POST', '/api/v1/trips').as('create');
    toWhoStep();
    cy.contains('Scegli un gruppo o delle persone, oppure vai da solo').should('be.visible');
    cy.contains('button', 'Per ora vado da solo').click();
    flowStep(4);
    cy.get('#title').clear().type(title);
    flowNext('Crea il viaggio');

    cy.wait('@newGroup').then(({ request, response }) => {
      expect(request.body.name).to.eq(title);
      expect(response?.statusCode).to.eq(201);
      const groupId = response?.body.id;
      cy.wait('@create').its('request.body.groupId').should('eq', groupId);
      cy.api('admin', 'GET', `/api/v1/groups/${groupId}`).then((g: any) => {
        expect(g.members, 'solo chi crea il viaggio').to.have.length(1);
        expect(g.members[0].role).to.eq('admin');
      });
    });
    cy.contains('h1', 'Si parte per Matera!').should('be.visible');
    cy.contains('Quando vuoi, invita qualcuno con il link.').should('be.visible');
    cy.contains('Solo tu').should('be.visible');
  });

  it('solo persone singole: gruppo nuovo e inviti in attesa, senza promesse di inviti via email', () => {
    const title = uniq('E2E Persone');
    cy.intercept('POST', '/api/v1/groups').as('newGroup');
    toWhoStep();
    cy.contains('Solo chi è già su WanderBite').should('be.visible');
    addPerson('Giulia', 'Giulia');
    addPerson('Luca', 'Luca');
    cy.get('button[aria-label="Togli Luca"]').click();
    cy.get('ul[aria-labelledby="cc-people"] li').should('have.length', 1);
    cy.contains('Creiamo un gruppo nuovo per questo viaggio').should('be.visible');
    // Senza gruppo scelto non c'è ancora un link da copiare.
    cy.contains('button', 'Copia').should('not.exist');
    finish(title);

    cy.wait('@newGroup').its('response.body.id').then(groupId => {
      cy.apiUntil('giulia', '/api/v1/notifications', (notifs: any[]) => {
        expect(notifs.some(n => n.type === 'group_invite' && n.groupId === groupId), 'invito a Giulia').to.be.true;
      });
      cy.apiUntil('luca', '/api/v1/notifications', (notifs: any[]) => {
        expect(notifs.some(n => n.groupId === groupId), 'Luca è stato tolto: nessun invito').to.be.false;
      });
    });
  });

  it('se il viaggio non si salva, il gruppo creato per lui non resta', () => {
    const title = uniq('E2E Gruppo orfano');
    cy.intercept('POST', '/api/v1/groups').as('newGroup');
    cy.intercept('DELETE', '/api/v1/groups/*').as('dropGroup');
    cy.intercept('POST', '/api/v1/trips', { statusCode: 500, body: { message: 'Errore simulato' } }).as('create');
    toWhoStep();
    cy.contains('button', 'Per ora vado da solo').click();
    cy.get('#title').clear().type(title);
    flowNext('Crea il viaggio');

    cy.wait('@create');
    cy.wait('@dropGroup').its('response.statusCode').should('be.oneOf', [200, 204]);
    cy.toast('Non è stato possibile creare il viaggio').should('be.visible');
    flowStep(4);
    cy.get('#title').should('have.value', title);
    cy.api('admin', 'GET', '/api/v1/groups').then((groups: any[]) =>
      expect(groups.map(g => g.name)).not.to.include(title));
  });

  it('con un gruppo scelto «Copia» copia il link per entrare nel gruppo', () => {
    toWhoStep();
    cy.window().then(win => { cy.stub(win.navigator.clipboard, 'writeText').as('copy').resolves(); });
    flowPickGroup(GROUPS.esploratori);
    cy.contains('Oppure condividi il link per entrare in').should('contain.text', GROUPS.esploratori);
    cy.contains('button', 'Copia').click();
    cy.groupByName('admin', GROUPS.esploratori).then(g => cy.window().then(win =>
      cy.get('@copy').should('have.been.calledWith', `${win.location.origin}/join/${g.inviteCode}`)));
    cy.toast('Link copiato negli appunti.').should('be.visible');
  });
});
