import { uniq } from '../support/e2e';
import { GROUPS } from '../support/users';

/**
 * #181 Punto di partenza di ogni giornata (casa, aeroporto, hotel…), condiviso dal gruppo, con il mezzo per
 * arrivare alla prima tappa. Esempio: viaggio a Marsala in auto da Palermo.
 * I permessi (non membro → 404) sono in security-trips.cy.ts; gli URL delle indicazioni hanno gli unit test.
 */
const MARSALA = { lat: 37.79823, lng: 12.43601 };
const CASA = { lat: 38.13, lng: 13.35 };
const CANTINE = { lat: 37.7987, lng: 12.4342 };
const HOTEL = { lat: 37.7975, lng: 12.4370 };
const DAY1 = '2030-11-04';

interface StartTrip { id: string; title: string }

function rawApi(method: string, url: string, body?: Cypress.RequestBody) {
  return cy.apiToken('admin').then(token =>
    cy.request({ method, url, body, failOnStatusCode: false, headers: { Authorization: `Bearer ${token}` } }),
  );
}

function createTrip(): Cypress.Chainable<StartTrip> {
  const title = uniq('E2E Partenza');
  return cy.createTrip('admin', GROUPS.esploratori, {
    title, destination: 'Marsala', country: 'Italia', destinationLat: MARSALA.lat, destinationLng: MARSALA.lng,
    startDate: DAY1, endDate: '2030-11-06',
  }).then(trip => {
    const base = `/api/v1/trips/${trip.id}`;
    cy.api('admin', 'POST', `${base}/activities`, {
      name: 'Cantine Fina', category: 'experience', address: 'Contrada Bausa, Marsala', ticketsRequired: false,
      bookingRequired: false, assignedDay: 1, startTime: '10:00', coordinates: CANTINE,
    });
    cy.api('admin', 'PUT', `${base}/accommodation`, { name: 'Baglio Marsala', address: 'Via Mazzini 1, Marsala', coordinates: HOTEL });
    return cy.wrap({ id: trip.id as string, title });
  });
}

function openItinerary(trip: StartTrip) {
  cy.visit(`/trips/${trip.id}/itinerario`);
  cy.contains('h1', trip.title).should('be.visible');
}

const coord = (p: { lat: number; lng: number }) => `${p.lat},${p.lng}`;

describe('Punto di partenza – API', () => {
  it('valida giorno, luogo, mezzo e coordinate; l\'id è del server; un solo punto per giorno', () => {
    createTrip().then(trip => {
      const url = (day: number | string) => `/api/v1/trips/${trip.id}/days/${day}/start`;
      rawApi('PUT', url(0), { name: 'Casa' }).its('status').should('eq', 400);
      rawApi('PUT', url(4), { name: 'Casa' }).its('status').should('eq', 400);
      rawApi('PUT', url(1), { name: '  ', address: '' }).its('status').should('eq', 400);
      rawApi('PUT', url(1), { name: 'Casa', travelMode: 'teletrasporto' }).its('status').should('eq', 400);
      rawApi('PUT', url(1), { name: 'Casa', coordinates: { lat: 38.1 } }).its('status').should('eq', 400);
      rawApi('PUT', url(1), { name: 'Casa', coordinates: { lat: 95, lng: 13 } }).its('status').should('eq', 400);

      rawApi('PUT', url(1), { id: 'start_rubato', name: ' Casa ', address: 'Via Libertà 1, Palermo', coordinates: CASA })
        .then(res => {
          expect(res.status).to.eq(200);
          expect(res.body.id).to.match(/^start_/).and.not.eq('start_rubato');
          // Senza mezzo: in auto.
          expect(res.body).to.include({ day: 1, name: 'Casa', address: 'Via Libertà 1, Palermo', travelMode: 'driving' });
          const firstId = res.body.id;
          rawApi('PUT', url(1), { name: 'Aeroporto di Palermo', travelMode: 'transit' }).then(again => {
            expect(again.status).to.eq(200);
            expect(again.body).to.include({ id: firstId, name: 'Aeroporto di Palermo', travelMode: 'transit' });
            expect(again.body.coordinates ?? null).to.eq(null);
          });
        });
      cy.api('admin', 'GET', `/api/v1/trips/${trip.id}`).its('dayStarts').should('have.length', 1);

      rawApi('DELETE', url(1)).its('status').should('eq', 200);
      rawApi('DELETE', url(1)).its('status').should('eq', 404);
      cy.api('admin', 'GET', `/api/v1/trips/${trip.id}`).its('dayStarts').should('have.length', 0);
    });
  });
});

describe('Punto di partenza – itinerario', () => {
  beforeEach(() => cy.login('admin'));

  it('si aggiunge "Casa" con le coordinate incollate e il mezzo; indicazioni in auto verso la prima tappa', () => {
    createTrip().then(trip => {
      openItinerary(trip);
      // Mappa del giorno (#228): l'alloggio e la tappa, ancora senza partenza.
      cy.get('[data-cy="stops-map"]').scrollIntoView().find('.mmap-pin--hotel').should('have.length', 1);
      cy.get('[data-cy="stops-map"] .mmap-pin--start').should('have.length', 0);
      cy.contains('button', 'Aggiungi punto di partenza').click();
      cy.dialog('Aggiungi punto di partenza · Giorno 1').within(() => {
        cy.contains('button', 'Salva partenza').should('be.disabled');
        cy.get('#start_name').type('Casa');
        cy.get('#start_address').type('Via Libertà 1, Palermo').blur();
        cy.contains('Posizione mancante').should('be.visible');
        cy.contains('button', 'Scegli sulla mappa').click();
        cy.get('input[id$="-coords"]').type(`${coord(CASA)}{enter}`);
        cy.contains('button', 'Usa questo punto').click();
        cy.contains('Posizione sulla mappa').should('be.visible');
        // Di default in auto.
        cy.contains('label', 'In auto').find('input[type="radio"]').should('be.checked');
        cy.contains('button', 'Salva partenza').click();
      });
      cy.toast('Punto di partenza del giorno 1 salvato!').should('be.visible');

      cy.get('section[aria-label="Punto di partenza"]').within(() => {
        cy.contains('Partenza');
        cy.contains('h4', 'Casa');
        cy.contains('Via Libertà 1, Palermo');
        cy.contains('In auto fino a Cantine Fina');
        cy.contains('a', 'Indicazioni').should('have.attr', 'href',
          `https://www.google.com/maps/dir/?api=1&origin=${coord(CASA)}&destination=${coord(CANTINE)}&travelmode=driving`);
      });
      // Sulla mappa: partenza, alloggio e la tappa.
      cy.get('[data-cy="stops-map"]').scrollIntoView().find('.mmap-pin--start').should('have.length', 1);
      cy.get('[data-cy="stops-map"] .mmap-pin--hotel').should('have.length', 1);
      cy.apiUntil('admin', `/api/v1/trips/${trip.id}`, t => {
        expect(t.dayStarts).to.have.length(1);
        expect(t.dayStarts[0]).to.include({ day: 1, name: 'Casa', address: 'Via Libertà 1, Palermo', travelMode: 'driving' });
        expect(t.dayStarts[0].coordinates).to.deep.equal(CASA);
      });
    });
  });

  it('scelte rapide negli altri giorni, modifica del mezzo e rimozione', () => {
    createTrip().then(trip => {
      cy.api('admin', 'PUT', `/api/v1/trips/${trip.id}/days/1/start`, { name: 'Casa', address: 'Via Libertà 1, Palermo', coordinates: CASA });
      openItinerary(trip);

      // Giorno 2: "Come il giorno 1" e l'alloggio come scelte rapide.
      cy.contains('.day-chip-btn', 'Giorno 2').click();
      cy.contains('button', 'Aggiungi punto di partenza').click();
      cy.dialog('Aggiungi punto di partenza · Giorno 2').within(() => {
        cy.contains('button', 'Come il giorno 1: Casa').should('be.visible');
        cy.contains('button', 'Alloggio: Baglio Marsala').click();
        cy.get('#start_name').should('have.value', 'Baglio Marsala');
        cy.contains('Posizione sulla mappa').should('be.visible');
        cy.contains('label', 'A piedi').click();
        cy.contains('button', 'Salva partenza').click();
      });
      cy.toast('Punto di partenza del giorno 2 salvato!').should('be.visible');
      cy.get('section[aria-label="Punto di partenza"]').should('contain', 'Baglio Marsala').and('contain', 'A piedi');
      // L'alloggio è anche la partenza: sulla mappa una volta sola.
      cy.get('[data-cy="stops-map"]').scrollIntoView().find('.mmap-pin--start, .mmap-pin--hotel').should('have.length', 1);

      // Giorno 1: si passa ai mezzi pubblici.
      cy.contains('.day-chip-btn', 'Giorno 1').click();
      cy.get('section[aria-label="Punto di partenza"]').contains('button', 'Modifica').click();
      cy.dialog('Modifica punto di partenza · Giorno 1').within(() => {
        cy.get('#start_name').should('have.value', 'Casa');
        cy.contains('label', 'In auto').find('input[type="radio"]').should('be.checked');
        cy.contains('label', 'Mezzi pubblici').click();
        cy.contains('button', 'Salva partenza').click();
      });
      cy.get('section[aria-label="Punto di partenza"]').contains('a', 'Indicazioni')
        .should('have.attr', 'href').and('match', /travelmode=transit$/);

      // Rimozione (conferma accettata in automatico da Cypress).
      cy.get('button[aria-label="Rimuovi il punto di partenza"]').click();
      cy.toast('Punto di partenza del giorno 1 rimosso.').should('be.visible');
      cy.contains('button', 'Aggiungi punto di partenza').should('be.visible');
      cy.apiUntil('admin', `/api/v1/trips/${trip.id}`, t => {
        expect(t.dayStarts.map((d: any) => [d.day, d.name, d.travelMode])).to.deep.equal([[2, 'Baglio Marsala', 'walking']]);
      });
    });
  });

  it('accorciare il viaggio è bloccato se un giorno che sparisce ha una partenza', () => {
    createTrip().then(trip => {
      cy.api('admin', 'PUT', `/api/v1/trips/${trip.id}/days/3/start`, { name: 'Aeroporto di Trapani', travelMode: 'driving' });
      openItinerary(trip);
      // Dal menu della testata (#227): in Itinerario non c'è la foto con «Modifica viaggio» di Oggi.
      cy.get('button[aria-label="Menu del viaggio"]').click();
      cy.get('[role="dialog"]').contains('button', 'Modifica il viaggio').click();
      cy.dialog('Modifica viaggio').within(() => {
        cy.get('#edit_end').clear().type('2030-11-05');
        cy.get('[data-cy="edit-stops-outside"]').should('contain', 'Partenza: Aeroporto di Trapani');
        cy.contains('button', 'Salva modifiche').should('be.disabled');
      });
    });
  });

  it('su mobile il blocco della partenza e la modale stanno nello schermo', () => {
    cy.viewport('iphone-x');
    createTrip().then(trip => {
      cy.api('admin', 'PUT', `/api/v1/trips/${trip.id}/days/1/start`, {
        name: 'Casa della nonna con un nome molto lungo', address: 'Via della Libertà 123, 90143 Palermo PA, Italia', coordinates: CASA,
      });
      openItinerary(trip);
      cy.get('section[aria-label="Punto di partenza"]').should('be.visible');
      cy.get('section[aria-label="Punto di partenza"]').contains('button', 'Modifica').click();
      cy.get('#start_name').should('have.css', 'font-size', '16px');
      cy.document().then(doc => {
        expect(doc.documentElement.scrollWidth, 'nessuno scorrimento orizzontale').to.be.at.most(doc.documentElement.clientWidth);
      });
    });
  });
});

describe('Punto di partenza – In viaggio', () => {
  beforeEach(() => cy.login('admin'));

  it('la prima tappa ha le indicazioni in auto dal punto di partenza', () => {
    createTrip().then(trip => {
      cy.api('admin', 'PUT', `/api/v1/trips/${trip.id}/days/1/start`, { name: 'Casa', address: 'Via Libertà 1, Palermo', coordinates: CASA, travelMode: 'driving' });
      const [y, m, d] = DAY1.split('-').map(Number);
      cy.clock(new Date(y, m - 1, d, 8, 30), ['Date']);
      cy.visit(`/trips/${trip.id}/oggi`, {
        onBeforeLoad(win) {
          if (win.navigator.permissions) {
            cy.stub(win.navigator.permissions, 'query').resolves({ state: 'prompt', onchange: null });
          }
        }
      });
      cy.contains('h1', trip.title).should('be.visible');
      cy.get('[data-cy="live-now"] [data-cy="live-directions"]').should('have.attr', 'href',
        `https://www.google.com/maps/dir/?api=1&origin=${coord(CASA)}&destination=${coord(CANTINE)}&travelmode=driving`);
      cy.get('[data-cy="live-now"] [data-cy="live-start-leg"]').should('contain.text', 'In auto dal punto di partenza');
      // In auto non c'è la stima a piedi (Palermo → Marsala).
      cy.get('[data-cy="live-now"] [data-cy="live-walk"]').should('not.exist');
    });
  });
});
