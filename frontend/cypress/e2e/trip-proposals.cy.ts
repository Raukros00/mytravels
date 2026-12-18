import { uniq } from '../support/e2e';
import { PushDevice, receivedPushes, rawPushes, resetPushPreferences, subscribeDevice } from '../support/push';
import { DemoUser, USERS } from '../support/users';

/**
 * Proposte con più mete e date in gara, voto per opzione e scadenza (#201), verificate via API.
 *
 * Regole decise dal proprietario: alla scadenza la votazione si chiude da sola e vince l'opzione più votata; con un
 * pareggio sceglie chi ha creato la proposta; chi non vota è astenuto (nessun quorum); push a tutti i membri.
 * La scadenza si raggiunge spostando in avanti l'orologio delle votazioni con l'endpoint di test (solo con
 * PROPOSALS_TEST_ENDPOINT=true, come nello stack e2e, dove il job automatico è spento): `afterEach` lo riporta a zero.
 */

type Proposal = any;

const HOUR = 3600;
/** Scadenza tra `hours` ore, in ISO-8601 (UTC). */
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR * 1000).toISOString();

/** Richiesta autenticata che non fa fallire il test sugli errori: per verificare status e codici. */
function raw(user: DemoUser, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: Cypress.RequestBody) {
  return cy.apiToken(user).then(token => cy.request({
    method, url, body, failOnStatusCode: false, headers: { Authorization: `Bearer ${token}` },
  }));
}

/** Errore atteso: status e codice stabile. */
function expectError(user: DemoUser, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body: Cypress.RequestBody | undefined,
                     status: number, code?: string) {
  return raw(user, method, url, body).then(res => {
    expect(res.status, `${method} ${url}`).to.eq(status);
    if (code) expect(res.body.code).to.eq(code);
    return res;
  });
}

function moveClock(seconds: number) {
  cy.api('admin', 'PUT', '/api/v1/test/proposals/clock', { offsetSeconds: seconds });
}

function resetClock() {
  cy.api('admin', 'DELETE', '/api/v1/test/proposals/clock');
}

/** Esegue subito il job di chiusura delle votazioni scadute. */
function runCloser() {
  return cy.api<{ closed: number }>('admin', 'POST', '/api/v1/test/proposals/close-due');
}

/** Gruppo di Alessandro (admin) con i membri indicati. */
function groupWith(members: DemoUser[]): Cypress.Chainable<{ id: string; inviteCode: string }> {
  return cy.createGroup('admin', uniq('E2E Proposte')).then(group => {
    members.forEach(m => cy.joinGroup(m, group.inviteCode));
    return cy.wrap({ id: group.id as string, inviteCode: group.inviteCode as string });
  });
}

/** Proposta «Weekend in Puglia» di `author`: 3 mete, 2 intervalli di date, scadenza tra 2 ore. */
function propose(author: DemoUser, groupId: string, overrides: Record<string, unknown> = {}) {
  return cy.api<Proposal>(author, 'POST', `/api/v1/groups/${groupId}/proposals`, {
    title: uniq('Weekend in Puglia'),
    destinations: [
      { destination: 'Lecce', country: 'Italia', countryCode: 'IT', destinationLat: 40.35, destinationLng: 18.17 },
      { destination: 'Polignano a Mare', country: 'Italia' },
      { destination: 'Ostuni', country: 'Italia' },
    ],
    dates: [
      { startDate: '2027-04-24', endDate: '2027-04-26' },
      { startDate: '2027-05-01', endDate: '2027-05-03' },
    ],
    deadline: inHours(2),
    ...overrides,
  });
}

const proposalUrl = (p: Proposal) => `/api/v1/trips/${p.tripId}/proposal`;
const dest = (p: Proposal, i: number): string => p.destinations[i].id;
const dates = (p: Proposal, i: number): string => p.dates[i].id;
const vote = (user: DemoUser, p: Proposal, ...optionIds: string[]) =>
  cy.api<Proposal>(user, 'PUT', `${proposalUrl(p)}/vote`, { optionIds });
const view = (user: DemoUser, p: Proposal) => cy.api<Proposal>(user, 'GET', proposalUrl(p));
const votesOf = (options: any[]) => options.map(o => o.votes);

describe('Proposte – più mete e date, voto per opzione e scadenza (#201)', () => {
  afterEach(() => resetClock());

  it('crea la proposta: opzioni con id del server, autore dal JWT, viaggio-proposta compatibile', () => {
    groupWith(['sofia', 'marco']).then(group => {
      cy.me('sofia').then(sofia => {
        propose('sofia', group.id, { proposedBy: 'qualcun-altro' }).then(p => {
          expect(p.status).to.eq('open');
          expect(p.tripConfirmed).to.eq(false);
          expect(p.proposedBy).to.eq(sofia.id);
          expect(p.canManage).to.eq(true);
          expect(p.memberCount).to.eq(3);
          expect(p.votedCount).to.eq(0);
          expect(p.pendingMemberIds).to.have.length(3);
          expect(p.destinations.map((o: any) => o.destination)).to.deep.eq(['Lecce', 'Polignano a Mare', 'Ostuni']);
          expect(p.dates.map((o: any) => o.startDate)).to.deep.eq(['2027-04-24', '2027-05-01']);
          [...p.destinations, ...p.dates].forEach((o: any) => expect(o.id).to.match(/^opt_/));
          expect(new Date(p.deadline).getTime()).to.be.greaterThan(Date.now());

          // Il viaggio-proposta esiste per le schermate attuali: prima meta e prime date, decision = proposal.
          cy.api('marco', 'GET', `/api/v1/trips/${p.tripId}`).then(trip => {
            expect(trip.decision).to.eq('proposal');
            expect(trip.proposedBy).to.eq(sofia.id);
            expect(trip.destination).to.eq('Lecce');
            expect(trip.startDate).to.eq('2027-04-24');
          });
          // Per gli altri membri canManage è falso.
          view('marco', p).its('canManage').should('eq', false);
        });
      });

      // Dati non validi: 400 con codice e campo.
      const url = `/api/v1/groups/${group.id}/proposals`;
      const base = {
        title: 'X', destinations: [{ destination: 'Bari' }],
        dates: [{ startDate: '2027-06-01', endDate: '2027-06-03' }], deadline: inHours(2),
      };
      expectError('sofia', 'POST', url, { ...base, title: ' ' }, 400, 'PROPOSAL_INVALID').its('body.field').should('eq', 'title');
      expectError('sofia', 'POST', url, { ...base, destinations: [] }, 400, 'PROPOSAL_INVALID').its('body.field').should('eq', 'destinations');
      expectError('sofia', 'POST', url, { ...base, destinations: Array(7).fill(0).map((_, i) => ({ destination: `M${i}` })) }, 400, 'PROPOSAL_INVALID');
      expectError('sofia', 'POST', url, { ...base, destinations: [{ destination: 'Bari' }, { destination: 'bari' }] }, 400, 'PROPOSAL_INVALID');
      expectError('sofia', 'POST', url, { ...base, dates: [{ startDate: '2027-06-03', endDate: '2027-06-01' }] }, 400, 'PROPOSAL_INVALID').its('body.field').should('eq', 'dates');
      expectError('sofia', 'POST', url, { ...base, dates: [{ startDate: '2027-06-03' }] }, 400, 'PROPOSAL_INVALID');
      expectError('sofia', 'POST', url, { ...base, deadline: undefined }, 400, 'PROPOSAL_INVALID').its('body.field').should('eq', 'deadline');
      expectError('sofia', 'POST', url, { ...base, deadline: '2020-01-01T10:00:00Z' }, 400, 'PROPOSAL_INVALID').its('body.field').should('eq', 'deadline');
      expectError('sofia', 'POST', url, { ...base, deadline: inHours(24 * 91) }, 400, 'PROPOSAL_INVALID');
      expectError('sofia', 'POST', url, { ...base, deadline: 'domenica sera' }, 400, 'PROPOSAL_INVALID');
    });
  });

  it('controllo accessi: chi non è nel gruppo riceve 404, chi non ha creato la proposta 403', () => {
    groupWith(['sofia', 'marco']).then(group => {
      // Non membro: non crea proposte nel gruppo.
      expectError('giulia', 'POST', `/api/v1/groups/${group.id}/proposals`, {}, 404);

      propose('sofia', group.id).then(p => {
        const url = proposalUrl(p);
        // Non membro: la proposta "non esiste" su ogni endpoint (#76).
        expectError('giulia', 'GET', url, undefined, 404);
        expectError('giulia', 'PUT', `${url}/vote`, { optionIds: [dest(p, 0)] }, 404);
        expectError('giulia', 'DELETE', `${url}/vote/destination`, undefined, 404);
        expectError('giulia', 'POST', `${url}/close`, undefined, 404);
        expectError('giulia', 'POST', `${url}/reopen`, { deadline: inHours(3) }, 404);
        expectError('giulia', 'POST', `${url}/choose`, {}, 404);
        expectError('giulia', 'POST', `${url}/confirm`, undefined, 404);
        expectError('giulia', 'POST', `${url}/remind`, undefined, 404);
        expectError('giulia', 'POST', `/api/v1/trips/${p.tripId}/vote`, { voted: true }, 404);

        // Membro che non ha creato la proposta (anche se admin del gruppo): 403 su chiudi, riapri, scegli, crea.
        (['admin', 'marco'] as DemoUser[]).forEach(user => {
          expectError(user, 'POST', `${url}/close`, undefined, 403, 'PROPOSAL_AUTHOR_ONLY');
          expectError(user, 'POST', `${url}/reopen`, { deadline: inHours(3) }, 403, 'PROPOSAL_AUTHOR_ONLY');
          expectError(user, 'POST', `${url}/choose`, {}, 403, 'PROPOSAL_AUTHOR_ONLY');
          expectError(user, 'POST', `${url}/confirm`, undefined, 403, 'PROPOSAL_AUTHOR_ONLY');
        });

        // Voti: solo opzioni della proposta, al massimo una per tipo.
        expectError('marco', 'PUT', `${url}/vote`, { optionIds: ['opt_di-un-altro-viaggio'] }, 400, 'PROPOSAL_OPTION_NOT_FOUND');
        expectError('marco', 'PUT', `${url}/vote`, { optionIds: [dest(p, 0), dest(p, 1)] }, 400, 'PROPOSAL_INVALID');
        expectError('marco', 'PUT', `${url}/vote`, { optionIds: [] }, 400, 'PROPOSAL_INVALID');
        expectError('marco', 'DELETE', `${url}/vote/qualcosa`, undefined, 400, 'PROPOSAL_INVALID');

        // Un'opzione di un'altra proposta non vale qui.
        propose('marco', group.id).then(other => {
          expectError('marco', 'PUT', `${url}/vote`, { optionIds: [dest(other, 0)] }, 400, 'PROPOSAL_OPTION_NOT_FOUND');
        });
      });

      // Un viaggio confermato non ha una votazione.
      cy.api('admin', 'POST', '/api/v1/trips', {
        groupId: group.id, title: 'Confermato', destination: 'Roma', startDate: '2027-02-01', endDate: '2027-02-02',
      }).then(trip => expectError('admin', 'GET', `/api/v1/trips/${trip.id}/proposal`, undefined, 404, 'PROPOSAL_NOT_FOUND'));
    });
  });

  it('voto per opzione: un voto per tipo, modificabile e ritirabile finché è aperta; chi non vota è astenuto', () => {
    groupWith(['sofia', 'marco', 'luca']).then(group => {
      cy.me('marco').then(marco => cy.me('luca').then(luca => cy.me('admin').then(admin => {
        propose('sofia', group.id).then(p => {
          // Marco vota Lecce e le prime date.
          vote('marco', p, dest(p, 0), dates(p, 0)).then(v => {
            expect(v.myDestinationOptionId).to.eq(dest(p, 0));
            expect(v.myDatesOptionId).to.eq(dates(p, 0));
            expect(votesOf(v.destinations)).to.deep.eq([1, 0, 0]);
            expect(v.destinations[0].voterIds).to.deep.eq([marco.id]);
            expect(v.destinations[0].mine).to.eq(true);
          });
          // Cambia idea sulla meta: il voto si sposta, non se ne aggiunge un altro; le date restano.
          vote('marco', p, dest(p, 1)).then(v => {
            expect(votesOf(v.destinations)).to.deep.eq([0, 1, 0]);
            expect(votesOf(v.dates)).to.deep.eq([1, 0]);
          });
          // Ritira il voto sulle date.
          cy.api<Proposal>('marco', 'DELETE', `${proposalUrl(p)}/vote/dates`).then(v => {
            expect(votesOf(v.dates)).to.deep.eq([0, 0]);
            expect(v.myDatesOptionId).to.eq(null);
            // Senza un voto su ogni tipo in gara Marco non ha ancora votato del tutto.
            expect(v.pendingMemberIds).to.include(marco.id);
          });
          vote('marco', p, dates(p, 1));
          vote('luca', p, dest(p, 1), dates(p, 1)).then(v => {
            expect(v.votedCount).to.eq(2);
            expect(v.pendingMemberIds).to.have.members([admin.id, p.proposedBy]);
            expect(v.pendingMemberIds).not.to.include(luca.id);
          });

          // Il vecchio voto «sì» non vale per una proposta con più opzioni.
          expectError('admin', 'POST', `/api/v1/trips/${p.tripId}/vote`, { voted: true }, 409, 'PROPOSAL_USE_OPTIONS');
          // trip_votes resta allineato per le schermate non migrate: chi ha almeno un voto.
          cy.api('admin', 'GET', `/api/v1/trips/${p.tripId}`).its('votes').should('have.members', [marco.id, luca.id]);

          // Alla scadenza: 2 votanti su 4, gli altri astenuti (nessun quorum): vince Polignano, 1–3 maggio.
          moveClock(3 * HOUR);
          runCloser().its('closed').should('be.gte', 1);
          view('admin', p).then(v => {
            expect(v.status).to.eq('decided');
            expect(v.closedReason).to.eq('deadline');
            expect(v.winnerDestinationId).to.eq(dest(p, 1));
            expect(v.winnerDatesId).to.eq(dates(p, 1));
            expect(v.destinations[1].winner).to.eq(true);
            expect(v.destinationTied).to.eq(false);
          });
          // Chiusa: non si vota né si ritira il voto.
          expectError('admin', 'PUT', `${proposalUrl(p)}/vote`, { optionIds: [dest(p, 0)] }, 409, 'PROPOSAL_CLOSED');
          expectError('marco', 'DELETE', `${proposalUrl(p)}/vote/destination`, undefined, 409, 'PROPOSAL_CLOSED');
          // Il job è idempotente: un secondo giro non la richiude.
          runCloser().its('closed').should('eq', 0);

          // Chi l'ha creata crea il viaggio: meta e date vincenti.
          cy.api<Proposal>('sofia', 'POST', `${proposalUrl(p)}/confirm`).its('tripConfirmed').should('eq', true);
          cy.api('marco', 'GET', `/api/v1/trips/${p.tripId}`).then(trip => {
            expect(trip.decision).to.eq('confirmed');
            expect(trip.destination).to.eq('Polignano a Mare');
            expect(trip.startDate).to.eq('2027-05-01');
            expect(trip.endDate).to.eq('2027-05-03');
          });
          expectError('sofia', 'POST', `${proposalUrl(p)}/confirm`, undefined, 409, 'PROPOSAL_ALREADY_CONFIRMED');
          expectError('sofia', 'POST', `${proposalUrl(p)}/reopen`, { deadline: inHours(5) }, 409, 'PROPOSAL_ALREADY_CONFIRMED');
        });
      })));
    });
  });

  it('scadenza: la votazione si chiude anche alla prima lettura, senza aspettare il job', () => {
    groupWith(['sofia']).then(group => {
      propose('sofia', group.id).then(p => {
        vote('admin', p, dest(p, 2), dates(p, 0));
        moveClock(2 * HOUR + 60);
        view('sofia', p).then(v => {
          expect(v.status).to.eq('decided');
          expect(v.closedReason).to.eq('deadline');
          expect(v.winnerDestinationId).to.eq(dest(p, 2));
          // Il job che passa dopo non la richiude.
          runCloser();
          view('sofia', p).its('closedAt').should('eq', v.closedAt);
        });
      });
    });
  });

  it('pareggio: la votazione resta chiusa e sceglie chi ha creato la proposta, solo tra le opzioni a pari merito', () => {
    groupWith(['sofia', 'marco', 'luca']).then(group => {
      propose('sofia', group.id).then(p => {
        // Mete: Lecce 2, Polignano 2, Ostuni 0 → pareggio. Date: 1–3 maggio 3 → decise.
        vote('sofia', p, dest(p, 0), dates(p, 1));
        vote('admin', p, dest(p, 0), dates(p, 1));
        vote('marco', p, dest(p, 1), dates(p, 1));
        vote('luca', p, dest(p, 1), dates(p, 0)).then(v => expect(v.destinationTied).to.eq(true));

        // Non si sceglie né si crea il viaggio finché è aperta.
        expectError('sofia', 'POST', `${proposalUrl(p)}/choose`, { destinationOptionId: dest(p, 0) }, 409, 'PROPOSAL_STILL_OPEN');
        expectError('sofia', 'POST', `${proposalUrl(p)}/confirm`, undefined, 409, 'PROPOSAL_STILL_OPEN');

        moveClock(3 * HOUR);
        runCloser();
        view('marco', p).then(v => {
          expect(v.status).to.eq('closed');
          expect(v.destinationTied).to.eq(true);
          expect(v.datesTied).to.eq(false);
          expect(v.winnerDestinationId).to.eq(null);
          expect(v.winnerDatesId).to.eq(dates(p, 1));
          expect(v.destinations.filter((o: any) => o.leading).map((o: any) => o.id)).to.deep.eq([dest(p, 0), dest(p, 1)]);
        });

        // Con il pareggio non si crea il viaggio.
        expectError('sofia', 'POST', `${proposalUrl(p)}/confirm`, undefined, 409, 'PROPOSAL_NOT_DECIDED');
        // Si sceglie solo tra le opzioni a pari merito, e non si cambiano le date già decise.
        expectError('sofia', 'POST', `${proposalUrl(p)}/choose`, { destinationOptionId: dest(p, 2) }, 400, 'PROPOSAL_CHOICE_INVALID');
        expectError('sofia', 'POST', `${proposalUrl(p)}/choose`, {}, 400, 'PROPOSAL_CHOICE_INVALID');
        expectError('sofia', 'POST', `${proposalUrl(p)}/choose`,
          { destinationOptionId: dest(p, 1), datesOptionId: dates(p, 0) }, 400, 'PROPOSAL_CHOICE_INVALID');
        // La scelta sbagliata non ha lasciato nulla a metà.
        view('sofia', p).its('status').should('eq', 'closed');

        cy.api<Proposal>('sofia', 'POST', `${proposalUrl(p)}/choose`, { destinationOptionId: dest(p, 1) }).then(v => {
          expect(v.status).to.eq('decided');
          expect(v.winnerDestinationId).to.eq(dest(p, 1));
          expect(v.winnerDatesId).to.eq(dates(p, 1));
        });
        expectError('sofia', 'POST', `${proposalUrl(p)}/choose`, { destinationOptionId: dest(p, 0) }, 409, 'PROPOSAL_NOT_TIED');
        cy.api('sofia', 'POST', `${proposalUrl(p)}/confirm`);
        cy.api('admin', 'GET', `/api/v1/trips/${p.tripId}`).then(trip => {
          expect(trip.decision).to.eq('confirmed');
          expect(trip.destination).to.eq('Polignano a Mare');
          expect(trip.startDate).to.eq('2027-05-01');
        });
      });
    });
  });

  it('nessun voto: tutte le opzioni a pari merito a zero, sceglie chi ha creato la proposta', () => {
    groupWith(['sofia']).then(group => {
      propose('sofia', group.id, { dates: [{ startDate: '2027-07-01', endDate: '2027-07-04' }] }).then(p => {
        moveClock(3 * HOUR);
        view('sofia', p).then(v => {
          expect(v.status).to.eq('closed');
          expect(v.destinationTied).to.eq(true);
          // Con una sola opzione di date, quella vince anche senza voti.
          expect(v.winnerDatesId).to.eq(dates(p, 0));
        });
        cy.api('sofia', 'POST', `${proposalUrl(p)}/choose`, { destinationOptionId: dest(p, 2) })
          .its('status').should('eq', 'decided');
      });
    });
  });

  it('chiusura anticipata e riapertura: i voti restano e si possono cambiare fino alla nuova scadenza', () => {
    groupWith(['sofia', 'marco']).then(group => {
      propose('sofia', group.id).then(p => {
        vote('marco', p, dest(p, 0), dates(p, 0));
        expectError('sofia', 'POST', `${proposalUrl(p)}/reopen`, { deadline: inHours(4) }, 409, 'PROPOSAL_STILL_OPEN');
        cy.api<Proposal>('sofia', 'POST', `${proposalUrl(p)}/close`).then(v => {
          expect(v.status).to.eq('decided');
          expect(v.closedReason).to.eq('manual');
          expect(v.winnerDestinationId).to.eq(dest(p, 0));
        });
        expectError('sofia', 'POST', `${proposalUrl(p)}/close`, undefined, 409, 'PROPOSAL_CLOSED');

        // Riapertura: la nuova scadenza deve essere nel futuro.
        expectError('sofia', 'POST', `${proposalUrl(p)}/reopen`, {}, 400, 'PROPOSAL_INVALID');
        expectError('sofia', 'POST', `${proposalUrl(p)}/reopen`, { deadline: '2020-01-01T00:00:00Z' }, 400, 'PROPOSAL_INVALID');
        cy.api<Proposal>('sofia', 'POST', `${proposalUrl(p)}/reopen`, { deadline: inHours(4) }).then(v => {
          expect(v.status).to.eq('open');
          expect(v.winnerDestinationId).to.eq(null);
          expect(v.closedAt).to.eq(null);
          expect(votesOf(v.destinations)).to.deep.eq([1, 0, 0]);
        });
        vote('marco', p, dest(p, 2));
        vote('admin', p, dest(p, 2), dates(p, 1));
        vote('sofia', p, dest(p, 0), dates(p, 1));
        // La vecchia scadenza (2 ore) non chiude più: vale la nuova (4 ore).
        moveClock(3 * HOUR);
        runCloser();
        view('sofia', p).its('status').should('eq', 'open');
        moveClock(5 * HOUR);
        runCloser();
        view('sofia', p).then(v => {
          expect(v.status).to.eq('decided');
          expect(v.winnerDestinationId).to.eq(dest(p, 2));
          expect(v.winnerDatesId).to.eq(dates(p, 1));
        });
      });
    });
  });

  it('se chi ha creato la proposta lascia il gruppo, decidono gli admin del gruppo', () => {
    groupWith(['sofia', 'marco']).then(group => {
      cy.me('marco').then(marco => {
        propose('marco', group.id).then(p => {
          cy.api('admin', 'DELETE', `/api/v1/groups/${group.id}/members/${marco.id}`);
          view('admin', p).its('canManage').should('eq', true);
          view('sofia', p).its('canManage').should('eq', false);
          expectError('sofia', 'POST', `${proposalUrl(p)}/close`, undefined, 403, 'PROPOSAL_AUTHOR_ONLY');
          cy.api('admin', 'POST', `${proposalUrl(p)}/close`).its('status').should('eq', 'closed');
        });
      });
    });
  });

  it('i voti di chi lascia il gruppo non contano più', () => {
    groupWith(['sofia', 'marco', 'luca']).then(group => {
      cy.me('luca').then(luca => {
        propose('sofia', group.id).then(p => {
          vote('luca', p, dest(p, 1), dates(p, 1));
          vote('marco', p, dest(p, 1), dates(p, 1));
          vote('sofia', p, dest(p, 0), dates(p, 0));
          cy.api('admin', 'DELETE', `/api/v1/groups/${group.id}/members/${luca.id}`);
          view('sofia', p).then(v => {
            expect(v.memberCount).to.eq(3);
            expect(votesOf(v.destinations)).to.deep.eq([1, 1, 0]);
            expect(v.destinations[1].voterIds).not.to.include(luca.id);
          });
        });
      });
    });
  });

  it('concorrenza: voti simultanei contano tutti, anche con la chiusura in mezzo (#79)', () => {
    const voters: DemoUser[] = ['admin', 'marco', 'luca', 'giulia'];
    cy.login('admin');
    cy.visit('/groups');
    groupWith(['sofia', 'marco', 'luca', 'giulia']).then(group => {
      propose('sofia', group.id).then(p => {
        const tokens: Record<string, string> = {};
        voters.forEach(u => cy.apiToken(u).then(t => { tokens[u] = t; }));
        cy.apiToken('sofia').then(t => { tokens.sofia = t; });

        // Tutti votano nello stesso momento, due volte di fila (il secondo voto cambia la meta).
        cy.window().then(win => {
          const put = (user: string, optionIds: string[]) => win.fetch(`${proposalUrl(p)}/vote`, {
            method: 'PUT',
            headers: { Authorization: `Bearer ${tokens[user]}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ optionIds }),
          }).then(r => r.status);
          return Promise.all(voters.flatMap((u, i) => [
            put(u, [dest(p, i % 3), dates(p, 0)]),
            put(u, [dest(p, (i + 1) % 3)]),
          ]));
        }).should('deep.eq', Array(8).fill(200));
        view('sofia', p).then(v => {
          expect(v.votedCount).to.eq(4);
          // Ognuno ha un solo voto per tipo: 4 voti sulle mete, 4 sulle prime date.
          expect(votesOf(v.destinations).reduce((a: number, b: number) => a + b, 0)).to.eq(4);
          expect(votesOf(v.dates)).to.deep.eq([4, 0]);
        });
        cy.api('sofia', 'GET', `/api/v1/trips/${p.tripId}`).its('votes').should('have.length', 4);

        // Voti sulle date e chiusura insieme: ogni voto accettato (200) è contato, gli altri sono rifiutati (409).
        cy.window().then(win => {
          const put = (user: string) => win.fetch(`${proposalUrl(p)}/vote`, {
            method: 'PUT',
            headers: { Authorization: `Bearer ${tokens[user]}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ optionIds: [dates(p, 1)] }),
          }).then(r => r.status);
          const close = win.fetch(`${proposalUrl(p)}/close`, {
            method: 'POST', headers: { Authorization: `Bearer ${tokens.sofia}` },
          }).then(r => r.status);
          return Promise.all([close, ...voters.map(put)]);
        }).then(statuses => {
          const [closeStatus, ...voteStatuses] = statuses as unknown as number[];
          expect(closeStatus).to.eq(200);
          voteStatuses.forEach(s => expect(s).to.be.oneOf([200, 409]));
          const moved = voteStatuses.filter(s => s === 200).length;
          view('sofia', p).then(v => {
            expect(v.status).to.be.oneOf(['decided', 'closed']);
            expect(votesOf(v.dates)).to.deep.eq([4 - moved, moved]);
          });
        });
      });
    });
  });

  it('proposte con le vecchie API: il «sì» vale come voto sull\'unica meta e sulle uniche date', () => {
    groupWith(['sofia', 'marco']).then(group => {
      cy.me('admin').then(admin => {
        cy.api('sofia', 'POST', '/api/v1/trips', {
          groupId: group.id, title: uniq('Proposta classica'), destination: 'Cagliari', country: 'Italia',
          startDate: '2027-08-01', endDate: '2027-08-05', decision: 'proposal',
        }).then(trip => {
          cy.api('admin', 'POST', `/api/v1/trips/${trip.id}/vote`, { voted: true }).its('decision').should('eq', 'proposal');
          cy.api<Proposal>('sofia', 'GET', `/api/v1/trips/${trip.id}/proposal`).then(v => {
            expect(v.status).to.eq('open');
            expect(v.deadline).to.eq(null);
            expect(v.destinations).to.have.length(1);
            expect(v.destinations[0].destination).to.eq('Cagliari');
            expect(v.destinations[0].voterIds).to.deep.eq([admin.id]);
            expect(v.dates[0].startDate).to.eq('2027-08-01');
            expect(v.dates[0].voterIds).to.deep.eq([admin.id]);
          });
          // Il «no» toglie entrambi i voti.
          cy.api('admin', 'POST', `/api/v1/trips/${trip.id}/vote`, { voted: false });
          cy.api<Proposal>('sofia', 'GET', `/api/v1/trips/${trip.id}/proposal`).its('votedCount').should('eq', 0);

          // Con il nuovo endpoint vale ancora la maggioranza (2 su 3): il viaggio è confermato.
          cy.api<Proposal>('sofia', 'GET', `/api/v1/trips/${trip.id}/proposal`).then(v => {
            vote('admin', { tripId: trip.id }, v.destinations[0].id);
            vote('marco', { tripId: trip.id }, v.destinations[0].id).then(after => {
              expect(after.status).to.eq('decided');
              expect(after.closedReason).to.eq('majority');
              expect(after.tripConfirmed).to.eq(true);
            });
          });
          cy.api('sofia', 'GET', `/api/v1/trips/${trip.id}`).its('decision').should('eq', 'confirmed');
        });
      });
    });
  });

  describe('notifiche push', () => {
    const everyone: DemoUser[] = ['admin', 'sofia', 'marco'];
    // Le votazioni rimaste aperte dai test precedenti si chiudono prima di abbonare i dispositivi:
    // altrimenti il job le chiuderebbe durante questi test, con push in più agli stessi utenti.
    before(() => {
      moveClock(10 * HOUR);
      runCloser();
      resetClock();
    });
    beforeEach(() => resetPushPreferences(...everyone));
    after(() => resetPushPreferences(...everyone));

    /** Dispositivi abbonati dopo la creazione della proposta (la push «vota!» è asincrona). */
    function devices(prefix: string): Cypress.Chainable<PushDevice[]> {
      cy.wait(1500);
      const list: PushDevice[] = [];
      everyone.forEach(u => subscribeDevice(u, { prefix: `${prefix}-${u}` }).then(d => { list.push(d); }));
      return cy.wrap(list);
    }

    const last = (device: PushDevice, count: number) =>
      receivedPushes(device, count).then(list => list[count - 1].payload.notification);

    it('alla scadenza: push a tutti i membri, autore compreso, con la meta e le date vincenti', () => {
      groupWith(['sofia', 'marco']).then(group => {
        propose('sofia', group.id).then(p => {
          devices('prop-close').then(list => {
            vote('marco', p, dest(p, 0), dates(p, 0));
            moveClock(3 * HOUR);
            runCloser();
            list.forEach(device => last(device, 1).then(n => {
              expect(n.title).to.eq('Votazione chiusa');
              expect(n.body).to.eq(`«${p.title}»: si va a Lecce, 24–26 aprile 🎉`);
              expect(n.tag).to.eq(`proposal:${p.tripId}`);
              expect(n.data.url).to.eq(`/trips/${p.tripId}`);
            }));
            // Una sola push anche se la votazione viene riletta o il job ripassa.
            view('marco', p);
            runCloser();
            cy.wait(1000);
            list.forEach(device => rawPushes(device).should('have.length', 1));
          });
        });
      });
    });

    it('pareggio alla scadenza: la push dice chi sceglie', () => {
      groupWith(['sofia', 'marco']).then(group => {
        propose('sofia', group.id).then(p => {
          devices('prop-tie').then(list => {
            vote('marco', p, dest(p, 0), dates(p, 0));
            vote('admin', p, dest(p, 1), dates(p, 0));
            moveClock(3 * HOUR);
            runCloser();
            list.forEach(device => last(device, 1).then(n => {
              expect(n.title).to.eq('Votazione chiusa');
              expect(n.body).to.eq(`«${p.title}»: pareggio! Sceglie ${USERS.sofia.name}.`);
            }));
          });
        });
      });
    });

    it('«Ricordaglielo»: push solo a chi non ha votato, al massimo una volta l\'ora', () => {
      groupWith(['sofia', 'marco']).then(group => {
        propose('sofia', group.id).then(p => {
          devices('prop-remind').then(([admin, sofia, marco]) => {
            vote('admin', p, dest(p, 0), dates(p, 0));
            cy.api('sofia', 'POST', `${proposalUrl(p)}/remind`).its('recipients').should('eq', 1);
            last(marco, 1).then(n => {
              expect(n.title).to.eq('Manca il tuo voto');
              expect(n.body).to.contain(`${USERS.sofia.name} ti ricorda di votare «${p.title}» entro `);
            });
            expectError('marco', 'POST', `${proposalUrl(p)}/remind`, undefined, 429, 'PROPOSAL_REMINDER_TOO_SOON')
              .then(res => {
                expect(res.body.retryAfterSeconds).to.be.greaterThan(0);
                expect(res.headers['retry-after']).to.exist;
              });
            cy.wait(1000);
            rawPushes(admin).should('have.length', 0);
            rawPushes(sofia).should('have.length', 0);
          });
        });
      });
    });
  });
});
