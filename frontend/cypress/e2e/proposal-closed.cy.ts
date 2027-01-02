import {
  groupWith, moveProposalClock, proposeApi, resetProposalClock, runProposalCloser, voteApi,
} from '../support/proposals';

/**
 * Votazione chiusa (#204, design F_Voto_Pareggio e F_Voto_Deciso): pareggio con il testo calcolato dai dati, scelta
 * e creazione del viaggio solo per chi ha creato la proposta (o un admin se ha lasciato il gruppo), riapertura con
 * i voti che restano, votazione decisa con «Crea il viaggio a …», chiusura anticipata.
 * L'orologio delle votazioni si sposta con l'endpoint di test (afterEach lo azzera).
 */

const voteUrl = (p: any) => `/trips/${p.tripId}/vote`;
const row = (section: 'Dove' | 'Quando', label: string) =>
  cy.contains('h2', new RegExp(`^${section}$`)).closest('app-vote-options').contains('li', label);
const section = (name: 'Dove' | 'Quando') => cy.contains('h2', new RegExp(`^${name}$`)).closest('app-vote-options');
const pad = (n: number) => String(n).padStart(2, '0');
function localInput(days: number, hh: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hh)}:00`;
}

/** Scadenza passata e job di chiusura eseguito. */
function expire() {
  moveProposalClock(3 * 3600);
  runProposalCloser();
}

/**
 * Proposta di Sofia nel gruppo di Alessandro con Sofia, Marco e Luca: pareggio Lecce–Polignano (2 a 2), date decise
 * (le prime, 3 voti a 1). Votazione scaduta.
 */
function tiedProposal(): Cypress.Chainable<{ p: any; group: { id: string; name: string; inviteCode: string } }> {
  return groupWith(['sofia', 'marco', 'luca']).then(group =>
    proposeApi('sofia', group.id).then(p => {
      voteApi('admin', p.tripId, p.destinations[0].id, p.dates[0].id);
      voteApi('luca', p.tripId, p.destinations[0].id, p.dates[1].id);
      voteApi('sofia', p.tripId, p.destinations[1].id, p.dates[0].id);
      voteApi('marco', p.tripId, p.destinations[1].id, p.dates[0].id);
      expire();
      return cy.wrap({ p, group });
    }));
}

describe('Votazione chiusa: pareggio e scelta (#204)', () => {
  afterEach(() => resetProposalClock());

  it('pareggio: gli altri vedono chi decide; chi ha proposto sceglie e crea il viaggio', () => {
    tiedProposal().then(({ p }) => {
      // Alessandro non ha creato la proposta: sola lettura.
      cy.login('admin');
      cy.visit(voteUrl(p));
      cy.contains('Votazione chiusa').should('be.visible');
      cy.contains('[role="status"]', 'Pareggio sulla meta: Lecce e Polignano hanno 2 voti.')
        .should('contain.text', 'Sceglie Sofia, che ha creato la proposta, o riapre il voto.');
      section('Dove').should('contain.text', 'Pareggio');
      section('Quando').should('contain.text', 'Deciso insieme');
      cy.contains('button', /Scegli/).should('not.exist');
      cy.contains('button', 'Riapri il voto').should('not.exist');
      section('Dove').find('button').should('not.exist');

      // Sofia sceglie Polignano: si crea il viaggio con la meta scelta e le date decise.
      cy.login('sofia');
      cy.intercept('POST', `/api/v1/trips/${p.tripId}/proposal/choose`).as('choose');
      cy.intercept('POST', `/api/v1/trips/${p.tripId}/proposal/confirm`).as('confirm');
      cy.visit(voteUrl(p));
      cy.contains('Scegli tu tra le opzioni a pari merito').should('be.visible');
      cy.contains('button', 'Scegli Lecce e crea il viaggio').should('be.visible');
      cy.contains('button', 'Riapri il voto').should('be.visible');
      cy.get('button[aria-label="Scegli Polignano e crea il viaggio"]').should('contain.text', 'Scegli Polignano').click();
      cy.wait('@choose').its('request.body').should('deep.eq', { destinationOptionId: p.destinations[1].id });
      cy.wait('@confirm').its('response.statusCode').should('eq', 200);
      cy.toast('Viaggio creato: si va a Polignano').should('be.visible');
      cy.contains('Il viaggio è stato creato').should('be.visible');
      cy.api('sofia', 'GET', `/api/v1/trips/${p.tripId}`).then(trip => {
        expect(trip.decision).to.eq('confirmed');
        expect(trip.destination).to.eq('Polignano');
        expect(trip.startDate).to.eq(p.dates[0].startDate);
      });
      cy.contains('a', 'Apri il viaggio').click();
      cy.location('pathname').should('match', new RegExp(`^/trips/${p.tripId}(/[a-z]+)?$`));
      cy.contains('È una proposta').should('not.exist');
    });
  });

  it('«Riapri il voto»: nuova scadenza, i voti già dati restano', () => {
    tiedProposal().then(({ p }) => {
      cy.login('sofia');
      cy.intercept('POST', `/api/v1/trips/${p.tripId}/proposal/reopen`).as('reopen');
      cy.visit(voteUrl(p));
      cy.contains('button', 'Riapri il voto').click();
      cy.dialog('Riapri il voto').within(() => {
        cy.contains('I voti già dati restano').should('be.visible');
        cy.get('input[type="datetime-local"]').type(localInput(-1, 9));
        cy.contains('[role="alert"]', 'La scadenza deve essere tra qualche minuto').should('be.visible');
        cy.contains('button', /^\s*Riapri il voto\s*$/).should('be.disabled');
        cy.get('input[type="datetime-local"]').type(localInput(2, 21));
        cy.contains('button', /^\s*Riapri il voto\s*$/).should('not.be.disabled').click();
      });
      cy.wait('@reopen').its('request.body.deadline').should('match', /T21:00:00[+-]\d{2}:\d{2}$/);
      cy.toast('Voto riaperto').should('be.visible');
      cy.contains('Si vota fino a').should('be.visible');
      cy.contains('Hanno votato tutti').should('be.visible');
      row('Dove', 'Polignano').should('contain.text', 'il tuo voto').and('contain.text', '2');
      cy.contains('button', 'Cambia il mio voto').should('be.visible');
      cy.api('sofia', 'GET', `/api/v1/trips/${p.tripId}/proposal`).then(view => {
        expect(view.status).to.eq('open');
        expect(view.votedCount).to.eq(4);
      });
    });
  });

  it('pareggio tra più di due mete: si tocca l\'opzione scelta tra quelle a pari merito', () => {
    groupWith(['sofia', 'marco']).then(group => {
      proposeApi('sofia', group.id).then(p => {
        voteApi('admin', p.tripId, p.destinations[0].id, p.dates[0].id);
        voteApi('sofia', p.tripId, p.destinations[1].id, p.dates[0].id);
        voteApi('marco', p.tripId, p.destinations[2].id, p.dates[0].id);
        expire();
        cy.login('sofia');
        cy.intercept('POST', `/api/v1/trips/${p.tripId}/proposal/choose`).as('choose');
        cy.visit(voteUrl(p));
        cy.contains('Lecce, Polignano e Ostuni hanno 1 voto').should('be.visible');
        cy.get('#pv-choose-why').should('contain.text', 'Tocca una delle mete a pari merito');
        row('Dove', 'Ostuni').find('button').click().should('have.attr', 'aria-pressed', 'true');
        cy.get('#pv-choose-why').should('not.exist');
        cy.contains('button', 'Scegli e crea il viaggio').click();
        cy.wait('@choose').its('request.body.destinationOptionId').should('eq', p.destinations[2].id);
        cy.toast('Viaggio creato: si va a Ostuni').should('be.visible');
      });
    });
  });

  it('chiusura anticipata e votazione decisa: «Crea il viaggio a …» solo per chi ha proposto', () => {
    groupWith(['sofia', 'marco']).then(group => {
      proposeApi('sofia', group.id).then(p => {
        voteApi('sofia', p.tripId, p.destinations[0].id, p.dates[1].id);
        voteApi('marco', p.tripId, p.destinations[0].id, p.dates[1].id);

        // Gli altri non chiudono la votazione.
        cy.login('admin');
        cy.visit(voteUrl(p));
        cy.contains('h1', p.title).should('be.visible');
        cy.contains('button', 'Chiudi ora la votazione').should('not.exist');

        cy.login('sofia');
        cy.visit(voteUrl(p));
        cy.contains('button', 'Chiudi ora la votazione').click();
        cy.dialog('Chiudere la votazione adesso?').within(() => cy.contains('button', 'Chiudi la votazione').click());
        cy.toast('Votazione chiusa').should('be.visible');
        cy.contains('Deciso insieme').should('be.visible');
        cy.contains('Lecce').should('be.visible');
        cy.contains('hanno votato 2 su 3').should('be.visible');
        row('Dove', 'Lecce').should('contain.text', 'scelta');

        // Alessandro (non ha votato) vede l'esito: il viaggio lo crea Sofia.
        cy.login('admin');
        cy.visit(voteUrl(p));
        cy.contains('Il viaggio lo crea Sofia').should('be.visible');
        cy.contains('button', /Crea il viaggio/).should('not.exist');

        cy.login('sofia');
        cy.visit(voteUrl(p));
        cy.contains('button', 'Crea il viaggio a Lecce').click();
        cy.toast('Viaggio creato: si va a Lecce').should('be.visible');
        cy.api('marco', 'GET', `/api/v1/trips/${p.tripId}`).then(trip => {
          expect(trip.decision).to.eq('confirmed');
          expect(trip.startDate).to.eq(p.dates[1].startDate);
        });
      });
    });
  });

  it('chi ha proposto ha lasciato il gruppo: decide un admin', () => {
    tiedProposal().then(({ p, group }) => {
      cy.me('sofia').then(sofia => cy.api('admin', 'DELETE', `/api/v1/groups/${group.id}/members/${sofia.id}`));
      cy.login('marco');
      cy.visit(voteUrl(p));
      cy.contains('Sceglie un admin del gruppo').should('be.visible');
      cy.contains('button', /Scegli/).should('not.exist');
      cy.login('admin');
      cy.visit(voteUrl(p));
      cy.contains('Scegli tu tra le opzioni a pari merito').should('be.visible');
      cy.contains('button', 'Riapri il voto').should('be.visible');
    });
  });

  describe('su telefono', () => {
    beforeEach(() => cy.viewport('iphone-x'));

    it('pareggio: i tre bottoni stanno nel piè senza scorrimento orizzontale', () => {
      tiedProposal().then(({ p }) => {
        cy.login('sofia');
        cy.visit(voteUrl(p));
        cy.contains('button', 'Scegli Lecce e crea il viaggio').should('be.visible');
        cy.contains('button', 'Scegli Polignano').should('be.visible');
        cy.contains('button', 'Riapri il voto').should('be.visible');
        cy.document().then(doc => {
          expect(doc.documentElement.scrollWidth, 'larghezza della pagina').to.be.at.most(doc.documentElement.clientWidth);
        });
      });
    });
  });
});
