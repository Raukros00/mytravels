import { addPlace, tripWith } from '../support/trip-api';
import { USERS } from '../support/users';

/**
 * #234 Sezione Gruppo del viaggio (Mercato): il gruppo con i dati che esistono, chi c'è con il ruolo nel viaggio
 * (#237: organizza, tiene i conti, ha proposto N posti), «Invita qualcuno» (codice #207, in trip-join-code.cy.ts),
 * le decisioni aperte (#235: voti del pasto verso il Food, sondaggi votati qui) e le regole del viaggio (#237).
 */

const polls = (tripId: string) => `/api/v1/trips/${tripId}/polls`;
const inHoursIso = (h: number) => new Date(Date.now() + h * 3600 * 1000).toISOString();
const member = (name: string) => cy.contains('[data-cy="crew-member"]', name);
const decision = (title: string) => cy.contains('[data-cy="decision"]', title);

describe('Gruppo del viaggio (#234)', () => {
  it('chi c\'è: organizza il viaggio, tiene i conti, ha proposto N posti; il gruppo con l\'anno', () => {
    tripWith(['sofia', 'marco']).then(t => {
      const { admin, sofia, marco } = t.ids;
      addPlace('sofia', t.tripId, 'Cervejaria Ramiro');
      addPlace('sofia', t.tripId, 'Tasca do Chico');
      cy.api('marco', 'POST', `/api/v1/trips/${t.tripId}/expenses`, {
        title: 'Appartamento', amount: 300, category: 'accommodation', date: '2027-06-10', type: 'expense', paidBy: marco,
        splitAmong: [admin, sofia, marco], shares: { [admin]: 100, [sofia]: 100, [marco]: 100 },
      });
      cy.login('admin');
      cy.visit(`/trips/${t.tripId}/gruppo`);

      cy.get('[data-cy="crew-group"]').should('contain.text', t.groupName);
      cy.get('[data-cy="crew-group-meta"]').should('contain.text', `insieme dal ${new Date().getFullYear()}`);
      cy.contains('h2', 'Chi c\'è').parent().should('contain.text', '3 persone');
      member(`${USERS.admin.name} · tu`).should('contain.text', 'Organizza il viaggio');
      member(USERS.marco.name).should('contain.text', 'Tiene i conti');
      member(USERS.sofia.name).should('contain.text', 'Ha proposto 2 posti');
      cy.get('[data-cy="crew-invite"]').should('contain.text', 'Invita qualcuno');
    });
  });

  it('decisioni aperte: il sondaggio si vota qui, il voto del pasto porta al Food', () => {
    tripWith(['sofia']).then(t => {
      addPlace('sofia', t.tripId, 'Cervejaria Ramiro').then(place => {
        cy.api('sofia', 'POST', polls(t.tripId), { kind: 'meal', day: 2, meal: 'dinner', startTime: '20:30', options: [{ placeId: place.id }] });
        cy.api<any>('sofia', 'POST', polls(t.tripId), {
          kind: 'poll', title: 'Gita di domenica: Sintra o Cascais?', deadline: inHoursIso(24), options: [{ label: 'Sintra' }, { label: 'Cascais' }],
        }).then(poll => {
          cy.login('admin');
          cy.visit(`/trips/${t.tripId}/gruppo`);
          cy.get('[data-cy="decisions-waiting"]').should('contain.text', '2 voti per te');
          decision('Cena · giorno 2').should('contain.text', '1 proposta');
          decision('Sintra o Cascais?').should('contain.text', '0 voti su 2').within(() => {
            cy.contains('button', 'Sintra').should('have.attr', 'aria-pressed', 'false').click();
          });
          cy.toast('Voto registrato').should('be.visible');
          decision('Sintra o Cascais?').should('contain.text', 'hai votato').contains('button', 'Sintra').should('have.attr', 'aria-pressed', 'true');
          cy.get('[data-cy="decisions-waiting"]').should('contain.text', '1 voto per te');
          cy.api<any>('admin', 'GET', `${polls(t.tripId)}/${poll.id}`).then(v => {
            expect(v.myOptionId).to.eq(v.options.find((o: any) => o.label === 'Sintra').id);
          });

          decision('Cena · giorno 2').find('a').click();
          cy.location('pathname').should('eq', `/trips/${t.tripId}/food`);
          cy.contains('[data-cy="meal-poll"]', 'Cena · giorno 2').should('be.visible');
        });
      });
    });
  });

  it('regole del viaggio: le cambia l\'organizzatore, gli altri le vedono soltanto', () => {
    tripWith(['sofia']).then(t => {
      cy.login('admin');
      cy.visit(`/trips/${t.tripId}/gruppo`);
      cy.get('[data-cy="rule-autoCloseVotes"]').should('have.attr', 'aria-checked', 'true').and('be.enabled').click();
      cy.toast('Regole del viaggio aggiornate').should('be.visible');
      cy.get('[data-cy="rule-autoCloseVotes"]').should('have.attr', 'aria-checked', 'false');
      cy.api<any>('admin', 'GET', `/api/v1/trips/${t.tripId}/rules`).its('autoCloseVotes').should('eq', false);

      // «Dividi le spese in parti uguali» spento: una spesa nuova parte con gli importi personalizzati.
      cy.get('[data-cy="rule-splitEqually"]').click();
      cy.toast('Regole del viaggio aggiornate').should('be.visible');
      cy.api<any>('admin', 'GET', `/api/v1/trips/${t.tripId}/rules`).its('splitEqually').should('eq', false);
      cy.visit(`/trips/${t.tripId}/spese`);
      cy.get('[data-cy="expense-add"]').click();
      cy.dialog('Aggiungi spesa').within(() => {
        cy.contains('button', 'Importi personalizzati').should('have.class', 'split-toggle-btn--active');
      });

      // Sofia non è admin né organizzatrice: interruttori disattivati e la spiegazione.
      cy.login('sofia');
      cy.visit(`/trips/${t.tripId}/gruppo`);
      cy.get('[data-cy="rule-notifyOnProposals"]').should('be.disabled');
      cy.get('[data-cy="rules-readonly"]').should('contain.text', 'l\'organizzatore del viaggio e gli admin del gruppo');
      cy.get('[data-cy="crew-invite"]').should('not.exist');
    });
  });

  it('in inglese', () => {
    tripWith(['sofia']).then(t => {
      cy.login('admin');
      cy.visit(`/trips/${t.tripId}/gruppo`, { onBeforeLoad: win => win.localStorage.setItem('wb_lang', 'en') });
      member(USERS.admin.name).should('contain.text', 'Organizes the trip');
      cy.contains('h2', 'Open decisions').should('be.visible');
      cy.get('[data-cy="decisions-empty"]').should('contain.text', 'No open decisions');
      cy.contains('h2', 'Trip rules').should('be.visible');
      cy.get('[data-cy="crew-invite"]').should('contain.text', 'Invite someone');
    });
  });
});
