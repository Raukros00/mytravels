import { moveProposalClock, resetProposalClock } from '../support/proposals';
import { expectNoPush, receivedPushes, resetPushPreferences, subscribeDevice } from '../support/push';
import { addPlace, expectError, expectHidden, inDays, parallel, rawApi, tripWith } from '../support/trip-api';
import { USERS } from '../support/users';

/**
 * Voti dentro il viaggio (#235): posti del pasto («Cena di stasera», si chiude alle 18) e sondaggi («Sintra o
 * Cascais? 2 voti su 4»). Stesse regole delle proposte (#201): voto per opzione, scadenza e chiusura automatica,
 * pareggio che sceglie chi ha creato il voto; il posto vincente diventa la tappa. Orologio spostato con l'endpoint
 * di test delle proposte; il job si esegue con POST /api/v1/test/polls/run.
 */

const polls = (tripId: string) => `/api/v1/trips/${tripId}/polls`;
const DAY = 86400;
const inHoursIso = (h: number) => new Date(Date.now() + h * 3600 * 1000).toISOString();
const runPollJob = () => cy.api<{ closed: number; warned: number }>('admin', 'POST', '/api/v1/test/polls/run');

describe('API – voti sui posti del pasto e sondaggi del viaggio (#235)', () => {
  afterEach(() => resetProposalClock());

  it('voto del pasto: due ore prima della tappa, posti proposti, voti, chiusura alla scadenza e tappa decisa', () => {
    tripWith(['sofia', 'marco']).then(t => {
      addPlace('admin', t.tripId, 'Cervejaria Ramiro').then(ramiro => {
        addPlace('sofia', t.tripId, 'Tasca do Chico', { startTime: '19:00', endTime: '20:00' }).then(tasca => {
          cy.api('admin', 'POST', polls(t.tripId), {
            kind: 'meal', title: 'Cena di stasera', day: 2, meal: 'dinner', startTime: '20:30', options: [{ placeId: ramiro.id }],
          }).then(poll => {
            expect(poll).to.include({ kind: 'meal', title: 'Cena di stasera', day: 2, date: inDays(11), meal: 'dinner', startTime: '20:30', status: 'open' });
            expect(poll.createdBy).to.eq(t.ids.admin);
            // 20:30 ora italiana meno due ore.
            const stop = new Date(new Date(poll.deadline).getTime() + 2 * 3600 * 1000);
            expect(stop.toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' })).to.eq('20:30');
            expect(poll.canManage).to.eq(true);
            expect(poll.options[0]).to.include({ placeId: ramiro.id, placeName: 'Cervejaria Ramiro', proposedBy: t.ids.admin, votes: 0 });

            // Un solo voto aperto per pasto e giorno.
            rawApi('sofia', 'POST', polls(t.tripId), { kind: 'meal', day: 2, meal: 'dinner', startTime: '21:00' })
              .then(res => expectError(res, 409, 'POLL_MEAL_ALREADY_OPEN'));

            // Marco propone un altro posto; non si propone due volte.
            cy.api('marco', 'POST', `${polls(t.tripId)}/${poll.id}/options`, { placeId: tasca.id }).then(v => {
              expect(v.options).to.have.length(2);
              expect(v.options[1]).to.include({ placeId: tasca.id, placeName: 'Tasca do Chico', proposedBy: t.ids.marco });
              rawApi('sofia', 'POST', `${polls(t.tripId)}/${poll.id}/options`, { placeId: tasca.id })
                .then(res => expectError(res, 409, 'POLL_OPTION_DUPLICATE'));

              const tascaOpt = v.options[1].id;
              cy.api('sofia', 'PUT', `${polls(t.tripId)}/${poll.id}/vote`, { optionId: v.options[0].id });
              // Sofia cambia idea: il voto si sostituisce, non si somma.
              cy.api('sofia', 'PUT', `${polls(t.tripId)}/${poll.id}/vote`, { optionId: tascaOpt });
              cy.api('marco', 'PUT', `${polls(t.tripId)}/${poll.id}/vote`, { optionId: tascaOpt }).then(after => {
                expect(after).to.include({ eligibleVoters: 3, votedCount: 2, myOptionId: tascaOpt, tied: false });
                expect(after.pendingVoters).to.deep.equal([t.ids.admin]); // «manca 1 voto»
                expect(after.options[1]).to.include({ votes: 2, mine: true, leading: true, winner: false });
                expect(after.options[1].voters).to.have.members([t.ids.sofia, t.ids.marco]);
              });
              cy.api('admin', 'GET', polls(t.tripId)).its('waitingForMe').should('eq', 1);
              cy.api('sofia', 'GET', polls(t.tripId)).its('waitingForMe').should('eq', 0);

              // Dopo la scadenza il job chiude il voto e il posto vincente diventa la tappa.
              moveProposalClock(12 * DAY);
              runPollJob().its('closed').should('be.gte', 1);
              cy.api('admin', 'GET', `${polls(t.tripId)}/${poll.id}`).then(closed => {
                expect(closed).to.include({ status: 'decided', closedReason: 'deadline', winnerOptionId: tascaOpt, tied: false });
                expect(closed.options[1].winner).to.eq(true);
              });
              cy.api('admin', 'GET', `/api/v1/trips/${t.tripId}`).then(trip => {
                const p = trip.placesToEat.find((x: any) => x.id === tasca.id);
                // La fine (20:00) non è più dopo l'inizio: si toglie.
                expect(p).to.include({ assignedDay: 2, assignedMeal: 'dinner', startTime: '20:30', endTime: null, isSkipped: false });
                expect(trip.placesToEat.find((x: any) => x.id === ramiro.id).assignedDay).to.eq(null);
              });

              // A voto chiuso non si vota, non si propone; un voto deciso non si riapre.
              rawApi('admin', 'PUT', `${polls(t.tripId)}/${poll.id}/vote`, { optionId: tascaOpt }).then(res => expectError(res, 409, 'POLL_CLOSED'));
              rawApi('admin', 'POST', `${polls(t.tripId)}/${poll.id}/options`, { placeId: ramiro.id }).then(res => expectError(res, 409, 'POLL_CLOSED'));
              rawApi('admin', 'POST', `${polls(t.tripId)}/${poll.id}/reopen`, {}).then(res => expectError(res, 409, 'POLL_ALREADY_DECIDED'));
            });
          });
        });
      });
    });
  });

  it('sondaggio: «2 voti su 4», pareggio alla chiusura, sceglie chi l\'ha creato; riapertura', () => {
    tripWith(['sofia', 'marco', 'luca']).then(t => {
      cy.api('sofia', 'POST', polls(t.tripId), {
        kind: 'poll', title: 'Gita di domenica: Sintra o Cascais?', day: 4, deadline: inHoursIso(5),
        options: [{ label: 'Sintra' }, { label: 'Cascais' }],
      }).then(poll => {
        expect(poll).to.include({ kind: 'poll', day: 4, date: inDays(13), meal: null, startTime: null });
        const [sintra, cascais] = poll.options.map((o: any) => o.id);
        cy.api('admin', 'PUT', `${polls(t.tripId)}/${poll.id}/vote`, { optionId: sintra });
        cy.api('marco', 'PUT', `${polls(t.tripId)}/${poll.id}/vote`, { optionId: cascais }).then(v => {
          expect(v).to.include({ eligibleVoters: 4, votedCount: 2, tied: true }); // «2 voti su 4»
        });

        // Solo chi l'ha creato chiude, sceglie, riapre ed elimina.
        rawApi('marco', 'POST', `${polls(t.tripId)}/${poll.id}/close`).then(res => expectError(res, 403, 'POLL_AUTHOR_ONLY'));
        cy.api('marco', 'GET', `${polls(t.tripId)}/${poll.id}`).its('canManage').should('eq', false);
        rawApi('sofia', 'POST', `${polls(t.tripId)}/${poll.id}/choose`, { optionId: sintra }).then(res => expectError(res, 409, 'POLL_STILL_OPEN'));

        cy.api('sofia', 'POST', `${polls(t.tripId)}/${poll.id}/close`).then(closed => {
          expect(closed).to.include({ status: 'closed', closedReason: 'manual', tied: true, winnerOptionId: null });
        });
        rawApi('sofia', 'POST', `${polls(t.tripId)}/${poll.id}/choose`, { optionId: 'pollopt_altro' }).then(res => expectError(res, 400, 'POLL_CHOICE_INVALID', 'optionId'));
        rawApi('admin', 'POST', `${polls(t.tripId)}/${poll.id}/choose`, { optionId: sintra }).then(res => expectError(res, 403, 'POLL_AUTHOR_ONLY'));

        // Riaperta (senza scadenza per un sondaggio: 400), poi Luca rompe il pareggio e alla scadenza vince Cascais.
        rawApi('sofia', 'POST', `${polls(t.tripId)}/${poll.id}/reopen`, {}).then(res => expectError(res, 400, 'POLL_INVALID', 'deadline'));
        cy.api('sofia', 'POST', `${polls(t.tripId)}/${poll.id}/reopen`, { deadline: inHoursIso(2) }).then(open => {
          expect(open).to.include({ status: 'open', closedAt: null, winnerOptionId: null, votedCount: 2 });
        });
        cy.api('luca', 'PUT', `${polls(t.tripId)}/${poll.id}/vote`, { optionId: cascais });
        moveProposalClock(3 * 3600);
        // Chiusura anche senza job: alla prima richiesta dopo la scadenza.
        cy.api('luca', 'GET', `${polls(t.tripId)}/${poll.id}`).then(done => {
          expect(done).to.include({ status: 'decided', closedReason: 'deadline', winnerOptionId: cascais });
        });

        cy.api('sofia', 'DELETE', `${polls(t.tripId)}/${poll.id}`);
        rawApi('sofia', 'GET', `${polls(t.tripId)}/${poll.id}`).then(res => expectError(res, 404, 'POLL_NOT_FOUND'));
      });
    });
  });

  it('pareggio risolto con la scelta: per il pasto il posto scelto diventa la tappa', () => {
    tripWith(['sofia']).then(t => {
      addPlace('admin', t.tripId, 'A Cevicheria').then(a => {
        addPlace('admin', t.tripId, 'Zé da Mouraria').then(b => {
          cy.api('sofia', 'POST', polls(t.tripId), {
            kind: 'meal', day: 1, meal: 'lunch', deadline: inHoursIso(1), options: [{ placeId: a.id }, { placeId: b.id }],
          }).then(poll => {
            expect(poll.title).to.eq('Pranzo');
            // Nessun voto: alla scadenza è un pareggio (anche a zero voti), come per le proposte.
            moveProposalClock(2 * 3600);
            runPollJob();
            cy.api('sofia', 'GET', `${polls(t.tripId)}/${poll.id}`).its('status').should('eq', 'closed');
            cy.api('sofia', 'POST', `${polls(t.tripId)}/${poll.id}/choose`, { optionId: poll.options[1].id }).its('status').should('eq', 'decided');
            rawApi('sofia', 'POST', `${polls(t.tripId)}/${poll.id}/choose`, { optionId: poll.options[1].id }).then(res => expectError(res, 409, 'POLL_NOT_TIED'));
            cy.api('admin', 'GET', `/api/v1/trips/${t.tripId}`).then(trip => {
              expect(trip.placesToEat.find((x: any) => x.id === b.id)).to.include({ assignedDay: 1, assignedMeal: 'lunch' });
            });
          });
        });
      });
    });
  });

  it('opzioni: le toglie chi le ha proposte o chi ha creato il voto, con i loro voti', () => {
    tripWith(['sofia', 'marco']).then(t => {
      cy.api('admin', 'POST', polls(t.tripId), {
        kind: 'poll', title: 'Dove si va stasera?', deadline: inHoursIso(4), options: [{ label: 'Bairro Alto' }, { label: 'Alfama' }],
      }).then(poll => {
        cy.api('sofia', 'POST', `${polls(t.tripId)}/${poll.id}/options`, { label: 'LX Factory' }).then(v => {
          const lx = v.options[2].id;
          rawApi('marco', 'POST', `${polls(t.tripId)}/${poll.id}/options`, { label: 'lx factory' }).then(res => expectError(res, 409, 'POLL_OPTION_DUPLICATE'));
          cy.api('marco', 'PUT', `${polls(t.tripId)}/${poll.id}/vote`, { optionId: lx });
          rawApi('marco', 'DELETE', `${polls(t.tripId)}/${poll.id}/options/${lx}`).then(res => expectError(res, 403, 'POLL_OPTION_FORBIDDEN'));
          cy.api('sofia', 'DELETE', `${polls(t.tripId)}/${poll.id}/options/${lx}`).then(after => {
            expect(after.options).to.have.length(2);
            expect(after.votedCount).to.eq(0); // il voto di Marco era su LX Factory
          });
          rawApi('admin', 'DELETE', `${polls(t.tripId)}/${poll.id}/options/${lx}`).then(res => expectError(res, 404, 'POLL_OPTION_NOT_FOUND'));
          cy.api('admin', 'DELETE', `${polls(t.tripId)}/${poll.id}/options/${poll.options[0].id}`).its('options').should('have.length', 1);
          // Ritirare il voto è idempotente.
          cy.api('marco', 'DELETE', `${polls(t.tripId)}/${poll.id}/vote`).its('myOptionId').should('eq', null);
        });
      });
    });
  });

  it('dati non validi: 400 POLL_INVALID con il campo; posto di un altro viaggio; opzione sconosciuta', () => {
    tripWith([]).then(t => {
      tripWith([]).then(other => {
        addPlace('admin', other.tripId, 'Altrove').then(foreign => {
          const bad: [Record<string, unknown> | undefined, string | undefined][] = [
            [undefined, undefined],
            [{ kind: 'altro' }, 'kind'],
            [{ kind: 'meal', meal: 'dinner', startTime: '20:00' }, 'day'],
            [{ kind: 'meal', day: 9, meal: 'dinner', startTime: '20:00' }, 'day'],
            [{ kind: 'meal', day: 1, meal: 'brunch', startTime: '20:00' }, 'meal'],
            [{ kind: 'meal', day: 1, meal: 'dinner', startTime: '25:00' }, 'startTime'],
            [{ kind: 'meal', day: 1, meal: 'dinner' }, 'deadline'],
            [{ kind: 'meal', day: 1, meal: 'dinner', deadline: 'domani' }, 'deadline'],
            [{ kind: 'meal', day: 1, meal: 'dinner', deadline: inHoursIso(-1) }, 'deadline'],
            [{ kind: 'meal', day: 1, meal: 'dinner', deadline: inHoursIso(24 * 200) }, 'deadline'],
            [{ kind: 'poll', deadline: inHoursIso(2), options: [{ label: 'A' }, { label: 'B' }] }, 'title'],
            [{ kind: 'poll', title: 'Una sola?', deadline: inHoursIso(2), options: [{ label: 'A' }] }, 'options'],
            [{ kind: 'poll', title: 'Ripetute', deadline: inHoursIso(2), options: [{ label: 'A' }, { label: 'a' }] }, 'options'],
            [{ kind: 'poll', title: 'Vuota', deadline: inHoursIso(2), options: [{ label: 'A' }, { label: ' ' }] }, 'label'],
          ];
          bad.forEach(([body, field]) => rawApi('admin', 'POST', polls(t.tripId), body).then(res => expectError(res, 400, 'POLL_INVALID', field)));
          rawApi('admin', 'POST', polls(t.tripId), { kind: 'meal', day: 1, meal: 'dinner', deadline: inHoursIso(2), options: [{ placeId: foreign.id }] })
            .then(res => expectError(res, 400, 'POLL_PLACE_NOT_FOUND', 'placeId'));
          rawApi('admin', 'GET', `${polls(t.tripId)}?status=boh`).then(res => expectError(res, 400, 'POLL_INVALID', 'status'));

          cy.api('admin', 'POST', polls(t.tripId), { kind: 'poll', title: 'Ok', deadline: inHoursIso(2), options: [{ label: 'A' }, { label: 'B' }] }).then(poll => {
            rawApi('admin', 'PUT', `${polls(t.tripId)}/${poll.id}/vote`, { optionId: 'pollopt_nessuna' }).then(res => expectError(res, 400, 'POLL_OPTION_NOT_FOUND', 'optionId'));
            rawApi('admin', 'PUT', `${polls(t.tripId)}/${poll.id}/vote`, {}).then(res => expectError(res, 400, 'POLL_INVALID', 'optionId'));
            // Un voto di un viaggio non si raggiunge dal percorso di un altro viaggio.
            rawApi('admin', 'GET', `${polls(other.tripId)}/${poll.id}`).then(res => expectError(res, 404, 'POLL_NOT_FOUND'));
            cy.api('admin', 'GET', `${polls(t.tripId)}?status=closed`).its('polls').should('have.length', 0);
            cy.api('admin', 'GET', `${polls(t.tripId)}?status=open`).its('polls').should('have.length', 1);
          });
        });
      });
    });
  });

  it('sicurezza: chi non è nel gruppo riceve 404 su ogni endpoint; contano solo i membri attuali', () => {
    tripWith(['sofia', 'luca']).then(t => {
      cy.api('admin', 'POST', polls(t.tripId), { kind: 'poll', title: 'Fado?', deadline: inHoursIso(3), options: [{ label: 'Sì' }, { label: 'No' }] }).then(poll => {
        const p = `${polls(t.tripId)}/${poll.id}`;
        const calls: [string, string, unknown?][] = [
          ['GET', polls(t.tripId)], ['POST', polls(t.tripId), { kind: 'poll', title: 'x', deadline: inHoursIso(2), options: [{ label: 'a' }, { label: 'b' }] }],
          ['GET', p], ['PUT', `${p}/vote`, { optionId: poll.options[0].id }], ['DELETE', `${p}/vote`],
          ['POST', `${p}/options`, { label: 'Forse' }], ['DELETE', `${p}/options/${poll.options[0].id}`],
          ['POST', `${p}/close`], ['POST', `${p}/reopen`, {}], ['POST', `${p}/choose`, {}], ['POST', `${p}/remind`], ['DELETE', p],
        ];
        calls.forEach(([method, url, body]) => rawApi('giulia', method as any, url, body).then(expectHidden));

        // Luca vota ed esce dal gruppo: il suo voto non conta più.
        cy.api('luca', 'PUT', `${p}/vote`, { optionId: poll.options[1].id });
        cy.api('luca', 'DELETE', `/api/v1/groups/${t.groupId}/members/${t.ids.luca}`);
        cy.api('admin', 'GET', p).then(v => {
          expect(v).to.include({ eligibleVoters: 2, votedCount: 0 });
          expect(v.options[1].votes).to.eq(0);
        });
        rawApi('luca', 'GET', p).then(expectHidden);

        // Se chi ha creato il voto esce dal gruppo, lo gestiscono gli admin.
        cy.api('sofia', 'POST', polls(t.tripId), { kind: 'poll', title: 'Museo?', deadline: inHoursIso(3), options: [{ label: 'Sì' }, { label: 'No' }] }).then(sp => {
          cy.api('sofia', 'DELETE', `/api/v1/groups/${t.groupId}/members/${t.ids.sofia}`);
          cy.api('admin', 'GET', `${polls(t.tripId)}/${sp.id}`).its('canManage').should('eq', true);
          cy.api('admin', 'POST', `${polls(t.tripId)}/${sp.id}/close`).its('status').should('eq', 'closed');
        });
      });
    });
  });

  it('concorrenza: voti simultanei contano tutti; chiusura e voto insieme non perdono nulla', () => {
    tripWith(['sofia', 'marco', 'luca']).then(t => {
      cy.api('admin', 'POST', polls(t.tripId), { kind: 'poll', title: 'Tram 28?', deadline: inHoursIso(3), options: [{ label: 'Sì' }, { label: 'No' }] }).then(poll => {
        const vote = (user: 'sofia' | 'marco' | 'luca') => ({ user, method: 'PUT' as const, url: `${polls(t.tripId)}/${poll.id}/vote`, body: { optionId: poll.options[0].id } });
        parallel([vote('sofia'), vote('marco'), vote('luca')]).should('deep.equal', [200, 200, 200]);
        cy.api('admin', 'GET', `${polls(t.tripId)}/${poll.id}`).then(v => {
          expect(v.votedCount).to.eq(3);
          expect(v.options[0].votes).to.eq(3);
        });
      });
      // Due membri creano insieme il voto per lo stesso pasto: ne nasce uno solo.
      parallel([
        { user: 'sofia', method: 'POST', url: polls(t.tripId), body: { kind: 'meal', day: 3, meal: 'dinner', deadline: inHoursIso(3) } },
        { user: 'marco', method: 'POST', url: polls(t.tripId), body: { kind: 'meal', day: 3, meal: 'dinner', deadline: inHoursIso(3) } },
      ]).then(statuses => expect([...statuses].sort()).to.deep.equal([201, 409]));
      cy.api('admin', 'GET', polls(t.tripId)).its('polls').should('have.length', 2);
    });
  });

  describe('notifiche push', () => {
    beforeEach(() => resetPushPreferences('admin', 'sofia', 'marco'));
    after(() => resetPushPreferences('admin', 'sofia', 'marco'));

    it('nuovo voto, nuova proposta, promemoria (una volta l\'ora), avviso di scadenza e chiusura', () => {
      tripWith(['sofia', 'marco']).then(t => {
        addPlace('admin', t.tripId, 'Taberna da Rua das Flores').then(place => {
          subscribeDevice('admin', { prefix: 'poll-admin' }).then(admin => {
            subscribeDevice('sofia', { prefix: 'poll-sofia' }).then(sofia => {
              subscribeDevice('marco', { prefix: 'poll-marco', lang: 'en' }).then(marco => {
                cy.api('admin', 'POST', polls(t.tripId), { kind: 'meal', title: 'Cena di stasera', day: 1, meal: 'dinner', deadline: inHoursIso(3) }).then(poll => {
                  const tag = `poll:${poll.id}`;
                  receivedPushes(sofia, 1).then(list => {
                    const n = list[0].payload.notification;
                    expect(n.title).to.eq('Nuovo voto');
                    expect(n.body).to.match(new RegExp(`^${USERS.admin.name} chiede di votare «Cena di stasera» entro `));
                    expect(n.tag).to.eq(tag);
                    expect(n.data.url).to.eq(`/trips/${t.tripId}`);
                  });
                  receivedPushes(marco, 1).then(list => expect(list[0].payload.notification.title).to.eq('New vote'));
                  expectNoPush(admin);

                  cy.api('sofia', 'POST', `${polls(t.tripId)}/${poll.id}/options`, { placeId: place.id });
                  receivedPushes(admin, 1).then(list => {
                    expect(list[0].payload.notification.body).to.eq(`${USERS.sofia.name} propone Taberna da Rua das Flores per «Cena di stasera»`);
                  });

                  // «Ricordaglielo»: a chi non ha votato, non a chi lo chiede; poi 429 per un'ora.
                  cy.api('sofia', 'GET', `${polls(t.tripId)}/${poll.id}`).then(v => cy.api('sofia', 'PUT', `${polls(t.tripId)}/${poll.id}/vote`, { optionId: v.options[0].id }));
                  cy.api('sofia', 'POST', `${polls(t.tripId)}/${poll.id}/remind`).then(r => expect(r.sent).to.eq(2));
                  receivedPushes(marco, 3).then(list => expect(list[2].payload.notification.title).to.eq('Your vote is missing'));
                  rawApi('marco', 'POST', `${polls(t.tripId)}/${poll.id}/remind`).then(res => {
                    expectError(res, 429, 'POLL_REMINDER_TOO_SOON');
                    expect(Number(res.headers['retry-after'])).to.be.greaterThan(0);
                  });

                  // Un'ora prima della scadenza: avviso automatico una volta sola, a chi non ha votato.
                  moveProposalClock(2 * 3600 + 600);
                  runPollJob().its('warned').should('eq', 1);
                  runPollJob().its('warned').should('eq', 0);
                  receivedPushes(admin, 3).then(list => {
                    expect(list[2].payload.notification.body).to.match(/^«Cena di stasera» si chiude .*: vota adesso$/);
                  });

                  // Alla scadenza: «ha vinto …» a tutti.
                  moveProposalClock(4 * 3600);
                  // Il job chiude anche i voti scaduti lasciati da altre spec: conta che ci sia questo.
                  runPollJob().its('closed').should('be.gte', 1);
                  cy.api('admin', 'GET', `${polls(t.tripId)}/${poll.id}`).its('status').should('eq', 'decided');
                  // Sofia è anche in viaggi di altre spec: lo stesso passaggio del job chiude i loro voti scaduti,
                  // quindi si guardano solo i messaggi di questo voto.
                  const won = '«Cena di stasera»: ha vinto Taberna da Rua das Flores 🎉';
                  const waitWon = (attempt = 0): void => {
                    receivedPushes(sofia, 2).then(list => {
                      const bodies = list.filter(p => p.payload.notification.tag === tag).map(p => p.payload.notification.body);
                      if (!bodies.includes(won) && attempt < 40) cy.wait(250).then(() => waitWon(attempt + 1));
                      else expect(bodies).to.include(won);
                    });
                  };
                  waitWon();
                  cy.wait(1000);
                  receivedPushes(sofia, 2).then(list =>
                    expect(list.filter(p => p.payload.notification.tag === tag), 'nuovo voto e chiusura, una volta sola').to.have.length(2));
                });
              });
            });
          });
        });
      });
    });
  });
});
