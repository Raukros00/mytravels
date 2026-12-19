import { addPlace, expectError, expectHidden, parallel, rawApi, tripWith } from '../support/trip-api';

/**
 * Posti prenotati e provati (#236): prenotazione per N persone, provato a mano o perché la tappa è fatta,
 * conteggi per i filtri del Food e per il Gruppo; accesso solo ai membri (404 agli altri).
 */

const base = (tripId: string, placeId: string) => `/api/v1/trips/${tripId}/places-to-eat/${placeId}`;

describe('API – posti prenotati e provati (#236)', () => {
  it('prenota per 4, cambia, toglie; il posto nuovo ha l\'autore e parte non prenotato', () => {
    tripWith(['marco']).then(t => {
      // Il client non decide autore, prenotazione o provato alla creazione.
      addPlace('marco', t.tripId, 'Cervejaria Ramiro', { addedBy: t.ids.admin, bookedFor: 9, triedManually: true }).then(place => {
        expect(place.addedBy).to.eq(t.ids.marco);
        expect(place.bookedFor).to.be.null;
        expect(place.tried).to.eq(false);

        cy.api('admin', 'PUT', `${base(t.tripId, place.id)}/booking`, { people: 4 }).then(view => {
          expect(view).to.include({ placeId: place.id, tripId: t.tripId, booked: true, bookedFor: 4, bookedBy: t.ids.admin });
          expect(view.bookedAt).to.be.a('string');
        });
        cy.api('marco', 'PUT', `${base(t.tripId, place.id)}/booking`, { people: 6 }).its('bookedFor').should('eq', 6);

        // Il PUT del posto non tocca prenotazione e autore, anche se il corpo li contiene.
        cy.api('admin', 'PUT', base(t.tripId, place.id), { name: 'Cervejaria Ramiro', category: 'dinner', bookedFor: null, addedBy: t.ids.admin })
          .then(saved => {
            expect(saved.bookedFor).to.eq(6);
            expect(saved.addedBy).to.eq(t.ids.marco);
          });
        cy.api('admin', 'GET', `/api/v1/trips/${t.tripId}`).then(trip => {
          const p = trip.placesToEat.find((x: any) => x.id === place.id);
          expect(p.bookedFor).to.eq(6);
          expect(p.tried).to.eq(false);
        });

        cy.api('marco', 'DELETE', `${base(t.tripId, place.id)}/booking`).then(view => {
          expect(view).to.include({ booked: false, bookedFor: null, bookedBy: null, bookedAt: null });
        });
      });
    });
  });

  it('prenotazione non valida: 400 PLACE_INVALID sul campo people', () => {
    tripWith([]).then(t => {
      addPlace('admin', t.tripId, 'Tasca do Chico').then(place => {
        [{}, { people: 0 }, { people: 100 }, { people: -2 }, null].forEach(body =>
          rawApi('admin', 'PUT', `${base(t.tripId, place.id)}/booking`, body ?? undefined).then(res =>
            expectError(res, 400, 'PLACE_INVALID', 'people'),
          ),
        );
        rawApi('admin', 'PUT', `${base(t.tripId, place.id)}/booking`, { people: 'quattro' }).then(res => expectError(res, 400, 'PLACE_INVALID'));
      });
    });
  });

  it('provato a mano e provato perché la tappa è fatta; il secondo si toglie solo togliendo «fatta»', () => {
    tripWith(['luca']).then(t => {
      addPlace('admin', t.tripId, 'Manteigaria').then(place => {
        cy.api('luca', 'PUT', `${base(t.tripId, place.id)}/tried`).then(view => {
          expect(view).to.include({ tried: true, triedManually: true, visited: false });
          expect(view.triedAt).to.be.a('string');
          // Idempotente: la data resta quella della prima volta.
          cy.api('admin', 'PUT', `${base(t.tripId, place.id)}/tried`).its('triedAt').should('eq', view.triedAt);
        });
        cy.api('luca', 'DELETE', `${base(t.tripId, place.id)}/tried`).should('include', { tried: false, triedManually: false });

        // Tappa fatta nell'itinerario (come la guida della giornata): il posto risulta provato.
        cy.api('admin', 'PUT', base(t.tripId, place.id), { name: 'Manteigaria', category: 'snack', isVisited: true }).its('tried').should('eq', true);
        rawApi('luca', 'DELETE', `${base(t.tripId, place.id)}/tried`).then(res => expectError(res, 409, 'PLACE_TRIED_BY_VISIT'));
        cy.api('admin', 'GET', `/api/v1/trips/${t.tripId}/places-to-eat/status`).then(s => {
          expect(s.places[0]).to.include({ visited: true, tried: true });
        });
        // Tolta «fatta», non è più provato.
        cy.api('admin', 'PUT', base(t.tripId, place.id), { name: 'Manteigaria', category: 'snack', isVisited: false }).its('tried').should('eq', false);
      });
    });
  });

  it('conteggi per i filtri del Food e per il Gruppo (solo viaggi confermati)', () => {
    tripWith(['sofia']).then(t => {
      addPlace('admin', t.tripId, 'A Cevicheria').then(a => {
        addPlace('sofia', t.tripId, 'O Trevo').then(b => {
          addPlace('sofia', t.tripId, 'Park Bar').then(c => {
            cy.api('admin', 'PUT', `${base(t.tripId, a.id)}/booking`, { people: 4 });
            cy.api('admin', 'PUT', `${base(t.tripId, b.id)}/booking`, { people: 2 });
            cy.api('admin', 'PUT', `${base(t.tripId, b.id)}/tried`);
            cy.api('admin', 'PUT', base(t.tripId, c.id), { name: 'Park Bar', category: 'aperitivo', isVisited: true });
            cy.api('sofia', 'GET', `/api/v1/trips/${t.tripId}/places-to-eat/status`).then(s => {
              expect(s).to.include({ tripId: t.tripId, total: 3, booked: 2, tried: 2 });
              expect(s.places.map((p: any) => p.placeId)).to.have.members([a.id, b.id, c.id]);
            });

            // Una proposta (non confermata) con un posto provato non conta.
            cy.api('admin', 'POST', '/api/v1/trips', {
              groupId: t.groupId, title: 'Proposta', destination: 'Porto', startDate: '2027-10-01', endDate: '2027-10-03', decision: 'proposal',
            }).then(proposal => addPlace('admin', proposal.id, 'Francesinha').then(p => cy.api('admin', 'PUT', `${base(proposal.id, p.id)}/tried`)));

            cy.api('sofia', 'GET', `/api/v1/groups/${t.groupId}/food-stats`).then(stats => {
              expect(stats).to.deep.equal({ groupId: t.groupId, trips: 1, triedPlaces: 2, bookedPlaces: 2 });
            });
          });
        });
      });
    });
  });

  it('sicurezza: chi non è nel gruppo riceve 404; un posto di un altro viaggio è PLACE_NOT_FOUND', () => {
    tripWith(['luca']).then(t => {
      tripWith([]).then(other => {
        addPlace('admin', t.tripId, 'Zé da Mouraria').then(place => {
          addPlace('admin', other.tripId, 'Altrove').then(foreign => {
            const urls: [string, string, unknown?][] = [
              ['PUT', `${base(t.tripId, place.id)}/booking`, { people: 2 }],
              ['DELETE', `${base(t.tripId, place.id)}/booking`],
              ['PUT', `${base(t.tripId, place.id)}/tried`],
              ['DELETE', `${base(t.tripId, place.id)}/tried`],
              ['GET', `/api/v1/trips/${t.tripId}/places-to-eat/status`],
              ['GET', `/api/v1/groups/${t.groupId}/food-stats`],
            ];
            urls.forEach(([method, url, body]) => rawApi('giulia', method as any, url, body).then(expectHidden));

            // Membro del viaggio ma posto di un altro viaggio: non si tocca.
            rawApi('luca', 'PUT', `${base(t.tripId, foreign.id)}/booking`, { people: 2 }).then(res => expectError(res, 404, 'PLACE_NOT_FOUND'));
            rawApi('luca', 'PUT', `${base(t.tripId, 'eat_inesistente')}/tried`).then(res => expectError(res, 404, 'PLACE_NOT_FOUND'));
            cy.api('admin', 'GET', `/api/v1/trips/${other.tripId}/places-to-eat/status`).its('booked').should('eq', 0);
          });
        });
      });
    });
  });

  it('concorrenza: prenotazioni e modifiche del posto quasi simultanee non si perdono', () => {
    tripWith(['marco', 'sofia']).then(t => {
      addPlace('admin', t.tripId, 'Time Out Market').then(place => {
        // Marco prenota mentre Sofia modifica il posto (PUT completo, come fa il frontend): la prenotazione resta.
        parallel([
          { user: 'marco', method: 'PUT', url: `${base(t.tripId, place.id)}/booking`, body: { people: 5 } },
          { user: 'sofia', method: 'PUT', url: base(t.tripId, place.id), body: { name: 'Time Out Market', category: 'lunch', notes: 'Banco 12', bookedFor: null } },
          { user: 'sofia', method: 'PUT', url: `${base(t.tripId, place.id)}/tried` },
        ]).should('deep.equal', [200, 200, 200]);
        cy.api('admin', 'GET', `/api/v1/trips/${t.tripId}`).then(trip => {
          const p = trip.placesToEat.find((x: any) => x.id === place.id);
          expect(p).to.include({ bookedFor: 5, notes: 'Banco 12', triedManually: true, tried: true });
        });
      });
    });
  });
});
