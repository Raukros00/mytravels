import {
  groupWith, moveProposalClock, proposeApi, resetProposalClock, runProposalCloser, voteApi,
} from '../support/proposals';

/**
 * Schermata «Votazione in corso» (#203, design F_Voto): voto per opzione e cambio di voto, conteggi che si
 * aggiornano da soli, chi manca e «Ricordaglielo», chiusura alla scadenza, offline, collegamenti da home,
 * gruppo e dettaglio del viaggio. L'orologio delle votazioni si sposta con l'endpoint di test (afterEach lo azzera).
 */

const voteUrl = (p: any) => `/trips/${p.tripId}/vote`;
/** Riga di un'opzione nella sezione «Dove» o «Quando». */
const row = (section: 'Dove' | 'Quando', label: string) =>
  cy.contains('h2', new RegExp(`^${section}$`)).closest('app-vote-options').contains('li', label);
/** Riga delle date `i` della proposta: «10 – 12 gennaio» inizia con il giorno di partenza. */
const datesRow = (p: any, i: number) => row('Quando', `${Number(p.dates[i].startDate.slice(8, 10))} –`);
const voteButton = () => cy.contains('button', /^\s*(Vota|Salva il mio voto)\s*$/);
/** La pagina torna visibile: la schermata ricarica i conteggi (come allo scadere dei 20 secondi). */
const refresh = () => cy.document().trigger('visibilitychange');

let offline = false;
function visitVote(p: any) {
  offline = false;
  cy.visit(voteUrl(p), {
    onBeforeLoad: win => Object.defineProperty(win.navigator, 'onLine', { configurable: true, get: () => !offline }),
  });
  cy.contains('h1', p.title).should('be.visible');
}

describe('Votazione in corso (#203)', () => {
  beforeEach(() => cy.login('admin'));
  afterEach(() => resetProposalClock());

  it('si vota una meta e le date, poi si cambia il voto; i conteggi seguono il server', () => {
    groupWith(['sofia', 'marco']).then(group => {
      proposeApi('sofia', group.id).then(p => {
        cy.intercept('PUT', `/api/v1/trips/${p.tripId}/proposal/vote`).as('vote');
        visitVote(p);
        cy.get('nav[aria-label="Navigazione"]').should('not.exist');
        cy.contains('Si vota fino a').should('be.visible');
        cy.contains('Nessuno ha ancora votato').should('be.visible');
        cy.get('#pv-why').should('contain.text', 'Scegli una meta e le date');

        row('Dove', 'Lecce').find('button').click().should('have.attr', 'aria-pressed', 'true');
        cy.get('#pv-why').should('contain.text', 'Scegli le date');
        datesRow(p, 0).find('button').click();
        voteButton().should('contain.text', 'Vota').click();
        cy.wait('@vote').its('request.body.optionIds').should('deep.eq', [p.destinations[0].id, p.dates[0].id]);
        cy.toast('Voto registrato').should('be.visible');
        row('Dove', 'Lecce').should('contain.text', 'il tuo voto').and('contain.text', '1');
        cy.contains('1 su 3 ha votato').should('be.visible');
        cy.contains('h2', /^Dove$/).closest('app-vote-options').find('button').should('not.exist');

        // Sofia vota Ostuni: al ritorno sulla pagina i conteggi sono aggiornati, senza ricaricare.
        voteApi('sofia', p.tripId, p.destinations[2].id, p.dates[1].id);
        refresh();
        cy.contains('2 su 3 hanno votato').should('be.visible');
        row('Dove', 'Ostuni').should('contain.text', '1');

        // Cambio di voto.
        cy.contains('button', 'Cambia il mio voto').click();
        row('Dove', 'Lecce').find('button').should('have.attr', 'aria-pressed', 'true');
        row('Dove', 'Ostuni').find('button').click();
        voteButton().should('contain.text', 'Salva il mio voto').click();
        cy.wait('@vote').its('request.body.optionIds').should('deep.eq', [p.destinations[2].id, p.dates[0].id]);
        cy.toast('Voto cambiato').should('be.visible');
        row('Dove', 'Ostuni').should('contain.text', 'il tuo voto').and('contain.text', '2');
        row('Dove', 'Lecce').should('not.contain.text', 'il tuo voto');
        cy.api('admin', 'GET', `/api/v1/trips/${p.tripId}/proposal`).its('myDestinationOptionId').should('eq', p.destinations[2].id);

        // «Annulla» lascia il voto com'era.
        cy.contains('button', 'Cambia il mio voto').click();
        row('Dove', 'Polignano').find('button').click();
        cy.contains('button', /^\s*Annulla\s*$/).click();
        row('Dove', 'Ostuni').should('contain.text', 'il tuo voto');

        // «Vedi chi ha votato cosa».
        cy.contains('button', 'Vedi chi ha votato cosa').click();
        row('Dove', 'Ostuni').should('contain.text', 'Tu').and('contain.text', 'Sofia');
        row('Dove', 'Polignano').should('contain.text', 'Nessun voto');
      });
    });
  });

  it('chi non ha votato e «Ricordaglielo» (una volta l\'ora)', () => {
    groupWith(['sofia', 'marco']).then(group => {
      proposeApi('admin', group.id).then(p => {
        voteApi('admin', p.tripId, p.destinations[0].id, p.dates[0].id);
        cy.intercept('POST', `/api/v1/trips/${p.tripId}/proposal/remind`).as('remind');
        visitVote(p);
        cy.contains('Mancano Sofia e Marco.').should('be.visible');
        cy.contains('button', 'Ricordaglielo').click();
        cy.wait('@remind').its('response.body.recipients').should('eq', 2);
        cy.toast('Promemoria inviato a 2 persone').should('be.visible');
        cy.contains('Promemoria inviato alle').should('be.visible');
        cy.contains('button', 'Ricordaglielo').should('not.exist');

        // Marco vota: resta solo Sofia. Un'ora dopo si può ricordare di nuovo.
        voteApi('marco', p.tripId, p.destinations[1].id, p.dates[1].id);
        moveProposalClock(3700);
        refresh();
        cy.contains('Manca Sofia.').should('be.visible');
        cy.contains('button', 'Ricordaglielo').click();
        cy.toast('Promemoria inviato a Sofia').should('be.visible');
      });
    });
  });

  it('alla scadenza la votazione si chiude da sola e non si vota più', () => {
    groupWith(['sofia']).then(group => {
      proposeApi('sofia', group.id).then(p => {
        voteApi('sofia', p.tripId, p.destinations[0].id, p.dates[0].id);
        visitVote(p);
        row('Dove', 'Lecce').find('button').should('exist');
        moveProposalClock(3 * 3600);
        runProposalCloser();
        refresh();
        cy.contains('Si vota fino a').should('not.exist');
        cy.contains('h2', /^Dove$/).closest('app-vote-options').find('button').should('not.exist');
        voteButton().should('not.exist');
        cy.contains('button', 'Cambia il mio voto').should('not.exist');
      });
    });
  });

  it('votazione chiusa nel frattempo: il voto viene rifiutato e la schermata si aggiorna', () => {
    groupWith(['sofia']).then(group => {
      proposeApi('sofia', group.id).then(p => {
        visitVote(p);
        row('Dove', 'Lecce').find('button').click();
        datesRow(p, 0).find('button').click();
        moveProposalClock(3 * 3600);
        voteButton().click();
        cy.toast('La votazione si è chiusa nel frattempo').should('be.visible');
        voteButton().should('not.exist');
      });
    });
  });

  it('offline si vedono i dati ma il voto richiede la connessione', () => {
    groupWith(['sofia']).then(group => {
      proposeApi('sofia', group.id).then(p => {
        cy.intercept('PUT', `/api/v1/trips/${p.tripId}/proposal/vote`, cy.spy().as('vote'));
        visitVote(p);
        cy.then(() => (offline = true));
        cy.window().then(win => win.dispatchEvent(new Event('offline')));
        cy.contains('Sei offline').should('be.visible');
        cy.get('#pv-why').should('contain.text', 'Serve la connessione per votare');
        voteButton().click();
        cy.get('@vote').should('not.have.been.called');
        cy.contains('button', 'Ricordaglielo').should('not.exist');
        cy.then(() => (offline = false));
        cy.window().then(win => win.dispatchEvent(new Event('online')));
        cy.contains('Sei offline').should('not.exist');
      });
    });
  });

  it('la proposta si apre dalla home («Da decidere») e dal dettaglio del viaggio', () => {
    groupWith(['sofia']).then(group => {
      proposeApi('sofia', group.id).then(p => {
        cy.visit('/trips');
        cy.get('section[aria-labelledby="th-da-decidere"]').contains('a', p.title)
          .should('have.attr', 'href', voteUrl(p)).click();
        cy.location('pathname').should('eq', voteUrl(p));

        cy.visit(`/trips/${p.tripId}`);
        cy.contains('a', 'È una proposta').should('have.attr', 'href', voteUrl(p)).click();
        cy.location('pathname').should('eq', voteUrl(p));
      });
    });
  });

  it('una proposta che non esiste (o di un altro gruppo) mostra «Votazione non trovata»', () => {
    groupWith(['marco']).then(group => {
      proposeApi('marco', group.id).then(p => {
        cy.login('giulia');
        cy.visit(voteUrl(p));
        cy.contains('Votazione non trovata').should('be.visible');
        cy.contains('button', 'Torna ai viaggi').click();
        cy.location('pathname').should('eq', '/trips');
      });
    });
  });

  describe('su telefono', () => {
    beforeEach(() => cy.viewport('iphone-x'));

    it('niente scorrimento orizzontale, «Vota» sempre visibile sopra l\'area sicura', () => {
      groupWith(['sofia', 'marco']).then(group => {
        proposeApi('sofia', group.id).then(p => {
          visitVote(p);
          cy.document().then(doc => {
            expect(doc.documentElement.scrollWidth, 'larghezza della pagina').to.be.at.most(doc.documentElement.clientWidth);
          });
          voteButton().should('be.visible');
          cy.get('.pv-foot').then($foot => {
            const rect = $foot[0].getBoundingClientRect();
            // Altezza reale della finestra: cy.viewport non aggiorna Cypress.config('viewportHeight').
            expect(rect.bottom).to.be.at.most($foot[0].ownerDocument.defaultView!.innerHeight + 1);
          });
        });
      });
    });
  });
});
