import { tripWith } from '../support/trip-api';
import { DemoUser } from '../support/users';

/**
 * #233 Sezione Spese del viaggio (Mercato): saldo personale («Ti devono € X da N persone» / «Devi…»), «Chiedi i
 * soldi» e «Ricorda» (#237), totali (in tutto, a testa, quota del cibo), «Chi deve a chi» con «è in pari» e
 * «Segna come pagato», «Tutte le spese». Gli importi devono coincidere con quelli del server (stesso calcolo).
 */

const expense = (user: DemoUser, tripId: string, body: Record<string, unknown>) =>
  cy.api<any>(user, 'POST', `/api/v1/trips/${tripId}/expenses`, { type: 'expense', category: 'food', date: '2027-06-10', ...body });

const debt = (text: RegExp) => cy.contains('[data-cy="debt-row"]', text);

describe('Spese del viaggio (#233)', () => {
  it('importi uguali al server: saldo, totali, chi deve a chi ed è in pari', () => {
    tripWith(['sofia', 'marco']).then(t => {
      const { admin, sofia, marco } = t.ids;
      expense('admin', t.tripId, { title: 'Cena', amount: 90, paidBy: admin, splitAmong: [admin, sofia, marco], shares: { [admin]: 30, [sofia]: 30, [marco]: 30 } });
      expense('sofia', t.tripId, { title: 'Tram', amount: 12, category: 'transport', paidBy: sofia, splitAmong: [admin, sofia], shares: { [admin]: 6, [sofia]: 6 } });
      expense('marco', t.tripId, { title: 'Pastéis', amount: 30, paidBy: marco, splitAmong: [admin, sofia], shares: { [admin]: 15, [sofia]: 15 } });
      cy.login('admin');
      cy.visit(`/trips/${t.tripId}/spese`);

      cy.api<any>('admin', 'GET', `/api/v1/trips/${t.tripId}/balances`).then(b => {
        // admin +90 −51 = +39; sofia +12 −51 = −39; marco +30 −30 = 0
        expect(b).to.include({ totalSpent: 132, perPerson: 44, owedToMe: 39, owedToMeBy: 1, iOwe: 0 });
        cy.get('[data-cy="expenses-hero"]').invoke('text').should('match', /Ti devono\s*39\s€\s*da 1 persona/);
        cy.get('[data-cy="tile-total"]').invoke('text').should('match', /132\s€\s*spesi in tutto/);
        cy.get('[data-cy="tile-per-person"]').invoke('text').should('match', /44\s€\s*a testa finora/);
        // Cibo: 90 + 30 su 132 = 91%
        cy.get('[data-cy="tile-food"]').invoke('text').should('match', /120\s€\s*di cibo, il 91%/);
      });
      debt(/Sofia ti deve 39\s€/).should('contain.text', 'Cena');
      debt(/Marco è in pari/).should('contain.text', 'Nessun conto aperto');
      cy.get('[data-cy="expense-row"]').should('have.length', 3);
      cy.get('[data-cy="expenses-count"]').invoke('text').should('match', /3 spese\s+·\s+divise in parti uguali/);
      cy.contains('[data-cy="expense-row"]', 'Tram').should('contain.text', 'pagato da Sofia').and('contain.text', 'Spostamenti').and('contain.text', 'tu devi');
    });
  });

  it('«Ricorda» un debito e «Chiedi i soldi» a chi resta, una volta al giorno', () => {
    tripWith(['sofia', 'marco']).then(t => {
      const { admin, sofia, marco } = t.ids;
      expense('admin', t.tripId, { title: 'Cena', amount: 90, paidBy: admin, splitAmong: [admin, sofia, marco], shares: { [admin]: 30, [sofia]: 30, [marco]: 30 } });
      cy.login('admin');
      cy.visit(`/trips/${t.tripId}/spese`);

      debt(/Sofia ti deve 30\s€/).find('button[aria-label="Ricorda: Sofia"]').click();
      cy.toast('Promemoria inviato a Sofia').should('be.visible');
      debt(/Sofia ti deve/).should('contain.text', 'Ricordato').find('button[aria-label="Ricorda: Sofia"]').should('not.exist');
      cy.api<any>('admin', 'GET', `/api/v1/trips/${t.tripId}/balances`).then(b => {
        const d = b.debts.find((x: any) => x.from === sofia);
        expect(d.canRemind).to.eq(false);
        expect(d.lastReminderAt).to.be.a('string');
      });

      // «Chiedi i soldi»: parte solo per Marco (Sofia è già stata avvisata oggi).
      cy.get('[data-cy="ask-money"]').should('be.enabled').click();
      cy.toast('Promemoria inviato a 1 persona').should('be.visible');
      debt(/Marco ti deve/).should('contain.text', 'Ricordato');
      cy.get('[data-cy="ask-money"]').should('be.disabled');
      cy.reload();
      cy.get('[data-cy="ask-money"]').should('be.disabled');
      debt(/Marco ti deve/).find('button[aria-label="Ricorda: Marco"]').should('not.exist');
    });
  });

  it('chi deve: «Devi…» e «Segna come pagato» pareggia i conti', () => {
    tripWith(['sofia']).then(t => {
      const { admin, sofia } = t.ids;
      expense('admin', t.tripId, { title: 'Appartamento', amount: 300, category: 'accommodation', paidBy: admin, splitAmong: [admin, sofia], shares: { [admin]: 150, [sofia]: 150 } });
      cy.login('sofia');
      cy.visit(`/trips/${t.tripId}/spese`);

      cy.get('[data-cy="expenses-hero"]').invoke('text').should('match', /Devi\s*150\s€\s*a 1 persona/);
      cy.get('[data-cy="ask-money"]').should('not.exist');
      debt(/Devi 150\s€ a Alessandro/).within(() => {
        cy.contains('button', 'Ricorda').should('not.exist');
        cy.contains('button', 'Segna come pagato').click();
      });
      cy.get('[data-cy="expenses-hero"]').should('contain.text', 'Sei in pari');
      debt(/Sei in pari/).should('be.visible');
      cy.contains('[data-cy="expense-row"]', 'Pagamento a Alessandro').should('be.visible');
      cy.apiUntil<any>('sofia', `/api/v1/trips/${t.tripId}/balances`, b => {
        expect(b).to.include({ iOwe: 0, myBalance: 0 });
        expect(b.debts).to.have.length(0);
      });
    });
  });

  it('in inglese', () => {
    tripWith(['sofia']).then(t => {
      const { admin, sofia } = t.ids;
      expense('admin', t.tripId, { title: 'Dinner', amount: 50, paidBy: admin, splitAmong: [admin, sofia], shares: { [admin]: 25, [sofia]: 25 } });
      cy.login('admin');
      cy.visit(`/trips/${t.tripId}/spese`, { onBeforeLoad: win => win.localStorage.setItem('wb_lang', 'en') });
      cy.get('[data-cy="expenses-hero"]').invoke('text').should('match', /You're owed\s*€25\s*by 1 person/);
      debt(/Sofia owes you €25/).contains('button', 'Remind').should('be.visible');
      cy.get('[data-cy="ask-money"]').should('contain.text', 'Ask for the money');
      cy.contains('[data-cy="expense-row"]', 'Dinner').should('contain.text', 'paid by you');
    });
  });
});
