import { addPlace, inDays, tripWith } from '../support/trip-api';
import { USERS } from '../support/users';
import { foodFilter, foodNames, foodRow, mealPoll, openFoodRow } from '../support/trip-food';

/**
 * #232 Sezione Food del viaggio (Mercato): voto del pasto (#235) con Vota / Ritira il voto e chi ha proposto,
 * «Proponi al gruppo» dalla lista (nuovo voto o posto aggiunto a quello aperto, scadenza quando serve),
 * pareggio deciso da chi ha aperto il voto, filtri con i conteggi, ordine per distanza con la posizione del
 * telefono (#108) o per pasto. Prenotati e provati sono in trip-detail.cy.ts.
 */

const polls = (tripId: string) => `/api/v1/trips/${tripId}/polls`;
const inHoursIso = (h: number) => new Date(Date.now() + h * 3600 * 1000).toISOString();

/** Apre il Food del viaggio, con un `navigator.geolocation` finto (posizione spinta dal test con `fakeGeo`). */
function visitFood(tripId: string) {
  cy.visit(`/trips/${tripId}/food`, {
    onBeforeLoad(win) {
      let success: PositionCallback | null = null;
      const geo = {
        watchPosition(ok: PositionCallback) {
          success = ok;
          return 1;
        },
        clearWatch() {
          success = null;
        },
        getCurrentPosition() {
          return undefined;
        },
      };
      Object.defineProperty(win.navigator, 'geolocation', { configurable: true, get: () => geo });
      if (win.navigator.permissions) cy.stub(win.navigator.permissions, 'query').resolves({ state: 'prompt', onchange: null });
      (win as unknown as { pushPosition: (lat: number, lng: number) => void }).pushPosition = (lat, lng) =>
        success?.({ coords: { latitude: lat, longitude: lng, accuracy: 10 }, timestamp: Date.now() } as GeolocationPosition);
    },
  });
  cy.get('[data-cy="trip-food"]').should('be.visible');
}

describe('Food del viaggio (#232)', () => {
  beforeEach(() => cy.login('admin'));

  it('voto del pasto: chi ha proposto, mancano N voti, Vota e Ritira il voto', () => {
    tripWith(['sofia', 'marco']).then(t => {
      addPlace('sofia', t.tripId, 'Cervejaria Ramiro').then(ramiro => {
        addPlace('admin', t.tripId, 'Tasca do Chico').then(tasca => {
          cy.api<any>('sofia', 'POST', polls(t.tripId), {
            kind: 'meal', day: 2, meal: 'dinner', startTime: '20:30', options: [{ placeId: ramiro.id }],
          }).then(poll => {
            cy.api('marco', 'POST', `${polls(t.tripId)}/${poll.id}/options`, { placeId: tasca.id });
            visitFood(t.tripId);

            mealPoll('Cena · giorno 2').within(() => {
              cy.contains(/Si chiude .* · mancano 3 voti/).should('be.visible');
              cy.contains('[data-cy="poll-option"]', 'Cervejaria Ramiro').should('contain.text', `Proposta da ${USERS.sofia.name}`).and('contain.text', '0 voti');
              cy.contains('[data-cy="poll-option"]', 'Tasca do Chico').should('contain.text', `Proposta da ${USERS.marco.name}`);
              // Chi ha aperto il voto è sofia: niente «Chiudi il voto» per Alessandro.
              cy.contains('button', 'Chiudi il voto').should('not.exist');
              cy.contains('button', 'Ricordaglielo').should('be.visible');
              cy.get('button[aria-label="Vota: Cervejaria Ramiro"]').click();
            });
            cy.toast('Voto registrato').should('be.visible');
            mealPoll('Cena · giorno 2').within(() => {
              cy.contains('[data-cy="poll-option"]', 'Cervejaria Ramiro').should('contain.text', 'Hai votato').and('contain.text', '1 voto');
              cy.contains('mancano 2 voti').should('be.visible');
            });
            cy.api<any>('admin', 'GET', `${polls(t.tripId)}/${poll.id}`).then(v => {
              expect(v.myOptionId).to.eq(v.options.find((o: any) => o.placeId === ramiro.id).id);
            });

            // I posti proposti sono «Da votare»; in lista con chi li ha aggiunti.
            foodFilter('vote').should('contain.text', 'Da votare · 2').click();
            foodNames().should('have.length', 2);
            foodRow('Cervejaria Ramiro').should('contain.text', 'Da votare').and('contain.text', USERS.sofia.name);
            foodRow('Tasca do Chico').should('contain.text', 'tu');
            foodFilter('all').click();

            mealPoll('Cena · giorno 2').find('button[aria-label="Ritira il voto: Cervejaria Ramiro"]').click();
            cy.toast('Voto ritirato').should('be.visible');
            mealPoll('Cena · giorno 2').contains('mancano 3 voti').should('be.visible');
            cy.api<any>('admin', 'GET', `${polls(t.tripId)}/${poll.id}`).its('myOptionId').should('eq', null);
          });
        });
      });
    });
  });

  it('«Proponi al gruppo»: apre il voto del pasto, poi aggiunge un altro posto allo stesso voto', () => {
    tripWith(['sofia']).then(t => {
      addPlace('admin', t.tripId, 'Time Out Market', { category: 'lunch' });
      addPlace('admin', t.tripId, 'A Cevicheria', { category: 'lunch' });
      visitFood(t.tripId);

      openFoodRow('Time Out Market').contains('button', 'Proponi al gruppo').click();
      cy.dialog('Proponi al gruppo').within(() => {
        cy.get('#propose_day').select('2');
        cy.get('#propose_meal').should('have.value', 'lunch');
        cy.get('#propose_time').should('have.value', '12:30');
        cy.contains('button', 'Apri il voto').click();
      });
      cy.toast('Voto aperto: il gruppo può votare').should('be.visible');
      cy.get('[role="dialog"]').should('not.exist');
      mealPoll('Pranzo · giorno 2').should('contain.text', 'Time Out Market').and('contain.text', 'Proposta da te');
      cy.apiUntil<any>('admin', polls(t.tripId), list => {
        expect(list.polls).to.have.length(1);
        expect(list.polls[0]).to.include({ kind: 'meal', day: 2, meal: 'lunch', startTime: '12:30', date: inDays(11) });
        // Chiusura automatica: due ore prima del pranzo (regola predefinita del viaggio).
        const stop = new Date(new Date(list.polls[0].deadline).getTime() + 2 * 3600 * 1000);
        expect(stop.toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' })).to.eq('12:30');
      });

      openFoodRow('A Cevicheria').contains('button', 'Proponi al gruppo').click();
      cy.dialog('Proponi al gruppo').within(() => {
        cy.get('#propose_day').select('2');
        cy.get('[data-cy="propose-joins"]').should('be.visible');
        cy.get('#propose_time').should('not.exist');
        cy.contains('button', 'Aggiungi la proposta').click();
      });
      cy.toast('Proposta aggiunta al voto').should('be.visible');
      mealPoll('Pranzo · giorno 2').find('[data-cy="poll-option"]').should('have.length', 2);
      cy.apiUntil<any>('admin', polls(t.tripId), list => {
        expect(list.polls).to.have.length(1);
        expect(list.polls[0].options.map((o: any) => o.placeName)).to.deep.eq(['Time Out Market', 'A Cevicheria']);
      });
    });
  });

  it('senza chiusura automatica la proposta chiede fino a quando si vota', () => {
    tripWith(['sofia']).then(t => {
      cy.api('admin', 'PUT', `/api/v1/trips/${t.tripId}/rules`, { autoCloseVotes: false });
      addPlace('admin', t.tripId, 'Taberna da Rua das Flores');
      visitFood(t.tripId);

      openFoodRow('Taberna da Rua das Flores').contains('button', 'Proponi al gruppo').click();
      cy.dialog('Proponi al gruppo').within(() => {
        cy.contains('button', 'Apri il voto').click();
        cy.get('[role="alert"]').should('contain.text', 'Indica fino a quando si vota');
        cy.contains('button', 'Apri il voto').should('be.disabled');
        cy.get('#propose_deadline').type(`${inDays(3)}T18:00`);
        cy.contains('button', 'Apri il voto').should('be.enabled').click();
      });
      cy.toast('Voto aperto: il gruppo può votare').should('be.visible');
      cy.apiUntil<any>('admin', polls(t.tripId), list => {
        expect(list.polls).to.have.length(1);
        const d = new Date(list.polls[0].deadline);
        expect(d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })).to.eq('18:00');
      });
    });
  });

  it('pareggio: chi ha aperto il voto sceglie il posto, che entra nell\'itinerario', () => {
    tripWith(['sofia']).then(t => {
      addPlace('admin', t.tripId, 'Cervejaria Ramiro').then(ramiro => {
        addPlace('admin', t.tripId, 'Tasca do Chico').then(tasca => {
          cy.api<any>('admin', 'POST', polls(t.tripId), {
            kind: 'meal', day: 3, meal: 'dinner', deadline: inHoursIso(4), options: [{ placeId: ramiro.id }, { placeId: tasca.id }],
          }).then(poll => {
            cy.api('admin', 'POST', `${polls(t.tripId)}/${poll.id}/close`).its('status').should('eq', 'closed');
            visitFood(t.tripId);
            mealPoll('Cena · giorno 3').within(() => {
              cy.contains('Pareggio: scegli tu').should('be.visible');
              cy.contains('button', 'Vota').should('not.exist');
              cy.get('button[aria-label="Scegli questo: Tasca do Chico"]').click();
            });
            cy.toast('Posto scelto: è nell\'itinerario').should('be.visible');
            cy.get('[data-cy="meal-poll"]').should('not.exist');
            cy.apiUntil<any>('admin', `/api/v1/trips/${t.tripId}`, trip => {
              expect(trip.placesToEat.find((p: any) => p.id === tasca.id)).to.include({ assignedDay: 3, assignedMeal: 'dinner' });
            });
            foodRow('Tasca do Chico').should('contain.text', 'Giorno 3');
          });
        });
      });
    });
  });

  it('In lista: per pasto senza posizione, per distanza dopo «Ordina per distanza da te»', () => {
    tripWith([]).then(t => {
      addPlace('admin', t.tripId, 'Pastéis de Belém', { category: 'breakfast', coordinates: { lat: 38.6975, lng: -9.2033 } });
      addPlace('admin', t.tripId, 'Cervejaria Ramiro', { category: 'dinner', coordinates: { lat: 38.7206, lng: -9.1356 } });
      addPlace('admin', t.tripId, 'Senza posizione', { category: 'lunch' });
      visitFood(t.tripId);

      cy.get('[data-cy="food-order"]').should('contain.text', 'Per pasto');
      foodNames().then($n => expect([...$n].map(n => n.textContent)).to.deep.eq(['Pastéis de Belém', 'Senza posizione', 'Cervejaria Ramiro']));

      cy.get('[data-cy="food-near-me"]').click();
      cy.window().then(win => (win as unknown as { pushPosition: (lat: number, lng: number) => void }).pushPosition(38.7210, -9.1360));
      cy.get('[data-cy="food-order"]').should('contain.text', 'Vicino a te');
      foodNames().then($n => expect([...$n].map(n => n.textContent)).to.deep.eq(['Cervejaria Ramiro', 'Pastéis de Belém', 'Senza posizione']));
      foodRow('Cervejaria Ramiro').should('contain.text', ' m');
      foodRow('Pastéis de Belém').should('contain.text', 'km');
    });
  });

  it('in inglese', () => {
    tripWith([]).then(t => {
      addPlace('admin', t.tripId, 'Bar Mut', { category: 'aperitivo' });
      cy.visit(`/trips/${t.tripId}/food`, { onBeforeLoad: win => win.localStorage.setItem('wb_lang', 'en') });
      cy.get('[data-cy="food-count"]').should('contain.text', '1 place on the list');
      foodFilter('all').should('contain.text', 'All · 1');
      foodFilter('tried').should('contain.text', 'Tried · 0');
      foodRow('Bar Mut').should('contain.text', 'Aperitivo');
      openFoodRow('Bar Mut').contains('button', 'Propose to the group').should('be.visible');
    });
  });
});
