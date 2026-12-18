import { uniq } from '../support/e2e';
import { groupWith, nextMonthDay } from '../support/proposals';

/**
 * «Proponi al gruppo» (#202, design F_Proponi): mete e date in gara, il gruppo che vota, la scadenza.
 * La proposta parte solo con «Invia la proposta», apre la votazione e compare nella home in «Da decidere».
 */

const pad = (n: number) => String(n).padStart(2, '0');
/** Valore di `datetime-local` tra `days` giorni alle `hh:mm`, ora locale. */
function localInput(days: number, hh: number, mm = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hh)}:${pad(mm)}`;
}

function addTextMeta(name: string) {
  cy.get('button[aria-label="Aggiungi una meta"]').click();
  cy.dialog('Aggiungi una meta').within(() => {
    cy.get('#proposal-destination').type(name);
    cy.contains('[role="option"]', `Aggiungi “${name}” come meta`).click();
  });
  cy.get('[role="dialog"]').should('not.exist');
  cy.get(`button[aria-label="Togli ${name}"]`).should('be.visible');
}

/** Sceglie un intervallo nel mese prossimo dal foglio «Aggiungi delle date». */
function addDates(startDay: number, endDay: number) {
  cy.get('button[aria-label="Aggiungi delle date"]').click();
  cy.dialog('Aggiungi delle date').within(() => {
    cy.get('button[aria-label="Mese successivo"]').click();
    cy.get(`button[data-date="${nextMonthDay(startDay)}"]`).click();
    cy.get(`button[data-date="${nextMonthDay(endDay)}"]`).click();
    cy.contains('button', 'Aggiungi queste date').should('not.be.disabled').click();
  });
  cy.get('[role="dialog"]').should('not.exist');
}

const send = () => cy.contains('button', /^\s*Invia la proposta\s*$/).click();
const why = (text: string) => cy.get('#pc-why').should('contain.text', text);

describe('Proponi al gruppo (#202)', () => {
  beforeEach(() => cy.login('admin'));

  it('mete e date in gara, scadenza e invio: la proposta arriva al gruppo e compare in «Da decidere»', () => {
    const title = uniq('E2E Proposta');
    groupWith(['sofia']).then(group => {
      cy.intercept('POST', `/api/v1/groups/${group.id}/proposals`).as('create');
      cy.visit(`/trips/propose?groupId=${group.id}`);
      cy.contains('h1', 'Fate decidere al gruppo').should('be.visible');
      // Flusso a schermo intero: niente barra in basso.
      cy.get('nav[aria-label="Navigazione"]').should('not.exist');

      // Chi vota: il gruppo da cui si arriva.
      cy.contains('button', 'Cambia').should('contain.text', group.name).and('contain.text', '2 persone con te');

      // Serve almeno un'opzione per tipo.
      why('Aggiungi almeno una meta');
      send();
      cy.get('@create.all').should('have.length', 0);

      addTextMeta('Matera');
      addTextMeta('Bari');
      // La stessa meta non entra due volte.
      cy.get('button[aria-label="Aggiungi una meta"]').click();
      cy.get('#proposal-destination').type('matera');
      cy.contains('[role="option"]', 'Aggiungi “matera” come meta').click();
      cy.toast('Matera è già tra le mete in gara').should('be.visible');
      // Togli e rimetti.
      cy.get('button[aria-label="Togli Bari"]').click();
      cy.get('button[aria-label="Togli Bari"]').should('not.exist');
      addTextMeta('Bari');

      why('Aggiungi almeno delle date');
      addDates(10, 12);
      addDates(17, 19);
      cy.get('ul[aria-labelledby="pc-date"] li').should('have.length', 3); // 2 date + «Aggiungi»

      cy.contains('label', 'Nome della proposta').invoke('attr', 'for').then(id => cy.get(`#${id}`).type(title));
      cy.get('input[type="datetime-local"]').type(localInput(3, 20, 30));
      cy.get('#pc-why').should('not.exist');

      send();
      cy.wait('@create').then(({ request, response }) => {
        expect(response?.statusCode).to.eq(201);
        expect(request.body.title).to.eq(title);
        expect(request.body.destinations.map((d: any) => d.destination)).to.deep.eq(['Matera', 'Bari']);
        expect(request.body.dates).to.deep.eq([
          { startDate: nextMonthDay(10), endDate: nextMonthDay(12) },
          { startDate: nextMonthDay(17), endDate: nextMonthDay(19) },
        ]);
        // Scadenza con il fuso del dispositivo, all'ora scelta.
        expect(request.body.deadline).to.match(/T20:30:00[+-]\d{2}:\d{2}$/);
        expect(response?.body.memberCount).to.eq(2);
        expect(response?.body.status).to.eq('open');
      });
      cy.toast(`Proposta inviata a ${group.name}`).should('be.visible');
      // Si apre la votazione (#203): chi ha proposto vota per primo.
      cy.get('@create').its('response.body.tripId').then(tripId => {
        cy.location('pathname').should('eq', `/trips/${tripId}/vote`);
      });
      cy.contains('h1', title).should('be.visible');
      cy.visit('/trips');
      cy.get('section[aria-labelledby="th-da-decidere"]').should('contain.text', title);
    });
  });

  it('«Cambia» sceglie un altro gruppo; la scadenza passata o troppo lontana blocca l\'invio', () => {
    groupWith(['sofia'], uniq('E2E Proposte A')).then(first => {
      groupWith(['marco'], uniq('E2E Proposte B')).then(second => {
        cy.intercept('POST', '/api/v1/groups/*/proposals').as('create');
        cy.visit(`/trips/propose?groupId=${first.id}`);
        addTextMeta('Lecce');
        addDates(5, 6);

        cy.contains('button', 'Cambia').click();
        cy.dialog('Chi vota').within(() => {
          cy.contains('button[aria-pressed="true"]', first.name).should('exist');
          cy.contains('button[aria-pressed]', second.name).click();
        });
        cy.contains('button', 'Cambia').should('contain.text', second.name);
        cy.contains('h1 + p', second.name).should('be.visible');

        // Scadenza già passata: errore sotto il campo e invio bloccato.
        cy.get('input[type="datetime-local"]').type(localInput(-1, 9));
        cy.contains('[role="alert"]', 'La scadenza deve essere tra qualche minuto').should('be.visible');
        why('Controlla fino a quando si vota');
        send();
        cy.get('@create.all').should('have.length', 0);

        // Oltre 90 giorni.
        cy.get('input[type="datetime-local"]').type(localInput(120, 9));
        cy.contains('[role="alert"]', '90 giorni').should('be.visible');

        cy.get('input[type="datetime-local"]').type(localInput(1, 21));
        cy.get('#pc-why').should('not.exist');
        send();
        cy.wait('@create').its('request.url').should('contain', `/api/v1/groups/${second.id}/proposals`);
        // Senza nome: vale quello proposto dalle mete.
        cy.get('@create').its('request.body.title').should('eq', 'Lecce');
      });
    });
  });

  it('errore del server: resta sulla schermata con i dati, toast d\'errore', () => {
    groupWith(['sofia']).then(group => {
      cy.intercept('POST', `/api/v1/groups/${group.id}/proposals`, {
        statusCode: 400, body: { code: 'PROPOSAL_INVALID', field: 'dates', message: 'Le date non sono valide.' },
      }).as('create');
      cy.visit(`/trips/propose?groupId=${group.id}`);
      addTextMeta('Lecce');
      addDates(5, 6);
      send();
      cy.wait('@create');
      cy.toast('Le date non sono valide.').should('be.visible');
      cy.location('pathname').should('eq', '/trips/propose');
      cy.get('button[aria-label="Togli Lecce"]').should('be.visible');
    });
  });

  describe('su telefono', () => {
    beforeEach(() => cy.viewport('iphone-x'));

    it('niente scorrimento orizzontale, campi a 16px, «Invia» sempre visibile', () => {
      groupWith(['sofia']).then(group => {
        cy.visit(`/trips/propose?groupId=${group.id}`);
        addTextMeta('Polignano a Mare');
        addDates(10, 12);
        cy.document().then(doc => {
          expect(doc.documentElement.scrollWidth, 'larghezza della pagina').to.be.at.most(doc.documentElement.clientWidth);
        });
        cy.get('input').each($input => {
          expect(parseFloat(getComputedStyle($input[0]).fontSize), 'testo dei campi').to.be.at.least(16);
        });
        cy.contains('button', /^\s*Invia la proposta\s*$/).should('be.visible');
      });
    });
  });
});
