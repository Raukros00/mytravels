import { uniq } from '../support/e2e';
import { GROUPS } from '../support/users';
import { flowAddTextMeta, flowDay, flowNext, flowPickDates, flowPickGroup, flowStep } from '../support/trip-flow';

const END_BEFORE_START = 'La data di fine non può precedere la data di inizio.';

/** Richiesta autenticata che non fallisce sugli status di errore, per verificarli. */
function rawApi(method: string, url: string, body?: unknown) {
  return cy.apiToken('admin').then(token =>
    cy.request({ method, url, body, failOnStatusCode: false, headers: { Authorization: `Bearer ${token}` } }),
  );
}

function newTripBody(groupId: string, overrides: Record<string, unknown> = {}) {
  return {
    groupId,
    title: uniq('E2E Date'),
    destination: 'Torino',
    country: 'Italia',
    startDate: '2027-06-10',
    endDate: '2027-06-13',
    decision: 'confirmed',
    ...overrides,
  };
}

describe('Date del viaggio – passo «Quando» della creazione (#196)', () => {
  beforeEach(() => {
    cy.login('admin');
    // Oggi è il 10 dicembre 2026: il calendario si apre su dicembre e i giorni dall'1 al 9 sono passati.
    cy.clock(new Date('2026-12-10T10:00:00'), ['Date']);
    cy.visit('/trips/new');
    flowAddTextMeta('Bari');
    flowNext();
    flowStep(2);
  });

  it('un ritorno prima della partenza è un errore spiegato; correggendolo si può andare avanti', () => {
    cy.intercept('POST', '/api/v1/trips', cy.spy().as('create'));
    flowDay('2026-12-14').click();
    flowDay('2026-12-11').click();

    cy.contains('[role="alert"]', 'Hai scelto il ritorno prima della partenza (14 dicembre). Tocca la data di ritorno, dopo il 14.')
      .should('be.visible');
    flowDay('2026-12-11').should('have.attr', 'aria-label').and('contain', 'data non valida');
    cy.contains('Correggi la data di ritorno per continuare').should('be.visible');
    cy.contains('button', 'Continua').should('have.attr', 'aria-disabled', 'true').click();
    flowStep(2);

    // Correggendo il ritorno l'errore sparisce e si va avanti.
    flowDay('2026-12-16').click();
    cy.get('[role="alert"]').should('not.exist');
    cy.contains('[role="status"]', 'Lun 14 – mer 16 dicembre · 3 giorni, 2 notti').should('be.visible');
    flowNext();
    flowStep(3);
    cy.get('@create').should('not.have.been.called');
  });

  it('i giorni passati non si possono scegliere e il mese prima di quello corrente non si apre', () => {
    flowDay('2026-12-09').should('be.disabled');
    flowDay('2026-12-01').should('be.disabled');
    flowDay('2026-12-10').should('be.enabled').and('have.attr', 'aria-current', 'date');
    cy.get('button[aria-label="Mese precedente"]').should('be.disabled');
    cy.get('button[aria-label="Mese successivo"]').click();
    cy.contains('h2', 'Gennaio 2027').should('be.visible');
    flowDay('2027-01-01').should('be.enabled');
  });

  it('«Più o meno» e «Non so ancora» restano spenti finché l\'app non gestisce i viaggi senza date', () => {
    cy.contains('button', 'Date precise').should('have.attr', 'aria-pressed', 'true');
    cy.contains('button', 'Più o meno').should('be.disabled');
    cy.contains('button', 'Non so ancora').should('be.disabled');
    cy.contains('In arrivo').should('be.visible');
  });

  it('inizio e fine nello stesso giorno sono validi', () => {
    cy.intercept('POST', '/api/v1/trips').as('create');
    flowPickDates('2026-12-12', '2026-12-12');
    cy.contains('[role="status"]', 'Sab 12 dicembre · 1 giorno').should('be.visible');
    flowNext();
    flowPickGroup(GROUPS.esploratori);
    flowNext();
    cy.get('#title').clear().type(uniq('E2E Date stesso giorno'));
    flowNext('Crea il viaggio');
    cy.wait('@create').then(({ request, response }) => {
      expect(response?.statusCode).to.eq(201);
      expect(request.body).to.include({ startDate: '2026-12-12', endDate: '2026-12-12' });
    });
    cy.contains('h1', 'Si parte per Bari!').should('be.visible');
    // Il conto alla rovescia è calcolato da oggi (10 dicembre).
    cy.contains('article', /2\s*giorni alla partenza/).should('be.visible');
  });
});

describe('Date del viaggio – API', () => {
  let groupId: string;

  before(() => {
    cy.groupByName('admin', GROUPS.esploratori).then(g => (groupId = g.id));
  });

  it('la creazione rifiuta date invertite con 400 e un messaggio', () => {
    rawApi('POST', '/api/v1/trips', newTripBody(groupId, { startDate: '2027-06-10', endDate: '2027-06-09' })).then(res => {
      expect(res.status).to.eq(400);
      expect(res.body.message).to.eq(END_BEFORE_START);
    });
  });

  it('la creazione rifiuta date in formato non valido', () => {
    const invalid: Array<[string, string, string]> = [
      ['10/06/2027', '2027-06-13', 'Data di inizio non valida'],
      ['2027-06-10', '2027-6-13', 'Data di fine non valida'],
      ['2027-02-30', '2027-03-02', 'Data di inizio non valida'],
      ['2027-06-10', '', 'Data di fine non valida'],
    ];
    invalid.forEach(([startDate, endDate, message]) => {
      rawApi('POST', '/api/v1/trips', newTripBody(groupId, { startDate, endDate })).then(res => {
        expect(res.status, `${startDate} → ${endDate}`).to.eq(400);
        expect(res.body.message).to.contain(message).and.contain('yyyy-MM-dd');
      });
    });
  });

  it('la creazione accetta inizio e fine nello stesso giorno', () => {
    rawApi('POST', '/api/v1/trips', newTripBody(groupId, { startDate: '2027-06-10', endDate: '2027-06-10' })).then(res => {
      expect(res.status).to.eq(201);
      expect(res.body).to.include({ startDate: '2027-06-10', endDate: '2027-06-10' });
    });
  });

  it('la modifica rifiuta date invertite o non valide e lascia il viaggio com\'era', () => {
    cy.createTrip('admin', GROUPS.esploratori, { startDate: '2027-06-10', endDate: '2027-06-13' }).then(trip => {
      const url = `/api/v1/trips/${trip.id}`;
      // Solo la fine, prima dell'inizio salvato.
      rawApi('PUT', url, { endDate: '2027-06-01' }).then(res => {
        expect(res.status).to.eq(400);
        expect(res.body.message).to.eq(END_BEFORE_START);
      });
      // Solo l'inizio, dopo la fine salvata.
      rawApi('PUT', url, { startDate: '2027-06-20' }).then(res => {
        expect(res.status).to.eq(400);
        expect(res.body.message).to.eq(END_BEFORE_START);
      });
      // Formato non valido.
      rawApi('PUT', url, { startDate: '2027/06/11' }).then(res => {
        expect(res.status).to.eq(400);
        expect(res.body.message).to.contain('Data di inizio non valida');
      });
      cy.api('admin', 'GET', url).should('include', { startDate: '2027-06-10', endDate: '2027-06-13' });

      // Spostare entrambe le date in un colpo solo, in ordine, è valido.
      cy.api('admin', 'PUT', url, { startDate: '2027-07-01', endDate: '2027-07-03' })
        .should('include', { startDate: '2027-07-01', endDate: '2027-07-03' });
      // Le modifiche che non toccano le date continuano a funzionare.
      cy.api('admin', 'PUT', url, { ...trip, startDate: '2027-07-01', endDate: '2027-07-03', notes: 'Note aggiornate' })
        .should('include', { notes: 'Note aggiornate' });
    });
  });
});
