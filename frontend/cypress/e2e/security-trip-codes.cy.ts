import { uniq } from '../support/e2e';
import { USERS } from '../support/users';

/**
 * Codice di viaggio (#206): 6 caratteri senza caratteri ambigui, scadenza 7 giorni, anteprima e ingresso,
 * 5 tentativi sbagliati → 10 minuti di blocco per utente e per codice.
 * Scadenza e fine del blocco si verificano spostando in avanti l'orologio dei codici con l'endpoint di test
 * (esiste solo con RATE_LIMIT_TEST_ENDPOINT=true, come nello stack e2e); `beforeEach` lo riporta a zero.
 */
type Creds = { email: string; password: string };
type User = keyof typeof USERS | Creds;

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_FORMAT = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 600;
const TTL_SECONDS = 7 * 24 * 3600;

const uniqueEmail = () => `e2e.tripcode.${Date.now()}${Math.floor(Math.random() * 100000)}@example.com`;
let ipSeq = 0;
/** IP sempre diverso: il limite non deve dipendere da X-Forwarded-For, che il client può falsificare (#158). */
const spoofedIp = () => `172.16.${Math.floor(ipSeq / 250)}.${(ipSeq++ % 250) + 1}`;

function token(user: User) {
  return cy.apiToken(user);
}

/** Richiesta autenticata senza far fallire il test sugli status d'errore. */
function call(user: User, method: string, url: string, headers: Record<string, string> = {}) {
  return token(user).then(t =>
    cy.request({ method, url, failOnStatusCode: false, headers: { Authorization: `Bearer ${t}`, ...headers } }),
  );
}

const preview = (user: User, code: string) =>
  call(user, 'GET', `/api/v1/trip-codes/${encodeURIComponent(code)}`, { 'X-Forwarded-For': spoofedIp() });
const join = (user: User, code: string) =>
  call(user, 'POST', `/api/v1/trip-codes/${encodeURIComponent(code)}/join`, { 'X-Forwarded-For': spoofedIp() });

/** Nuovo utente registrato: ogni test sul limite ha i suoi conteggi. */
function newUser(): Cypress.Chainable<Creds> {
  const creds = { email: uniqueEmail(), password: 'Segreta123!' };
  return cy
    .request({
      method: 'POST', url: '/auth/register',
      body: { firstName: 'Codice', lastName: 'Viaggio', birthDate: '1990-01-01', ...creds },
    })
    .then(() => creds);
}

function moveClock(seconds: number) {
  token('admin').then(t =>
    cy.request({ method: 'PUT', url: '/api/v1/test/rate-limits/clock', body: { offsetSeconds: seconds }, headers: { Authorization: `Bearer ${t}` } }),
  );
}

function resetLimits() {
  token('admin').then(t =>
    cy.request({ method: 'DELETE', url: '/api/v1/test/rate-limits', headers: { Authorization: `Bearer ${t}` } }),
  );
}

/** Un codice nel formato giusto che non esiste (diverso dal codice indicato). */
function wrongCode(except = ''): string {
  let code = '';
  do {
    code = Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
  } while (code === except);
  return code;
}

/** Gruppo nuovo di admin con sofia come membro e un viaggio con il codice generato da admin. */
function tripWithCode(): Cypress.Chainable<{ group: any; trip: any; code: string }> {
  const name = uniq('E2E Codice viaggio');
  return cy.createGroup('admin', name).then(group =>
    cy.joinGroup('sofia', group.inviteCode).then(() =>
      cy.createTrip('admin', name, { title: uniq('Viaggio col codice'), startDate: '2027-05-02', endDate: '2027-05-05' }).then(trip =>
        call('admin', 'POST', `/api/v1/trips/${trip.id}/join-code`).then(res => {
          expect(res.status).to.eq(201);
          return { group, trip, code: res.body.code as string };
        }),
      ),
    ),
  );
}

function expectError(res: Cypress.Response<any>, status: number, code: string) {
  expect(res.status, `${code}`).to.eq(status);
  expect(res.body.code).to.eq(code);
  expect(res.body.message).to.be.a('string').and.not.be.empty;
}

describe('Codice di viaggio – generazione e controllo accessi', () => {
  beforeEach(resetLimits);
  after(resetLimits);

  it('l\'admin genera un codice di 6 caratteri senza caratteri ambigui che scade dopo 7 giorni', () => {
    tripWithCode().then(({ trip, code }) => {
      expect(code).to.match(CODE_FORMAT);
      expect(code).not.to.match(/[01OI]/);
      call('admin', 'GET', `/api/v1/trips/${trip.id}/join-code`).then(res => {
        expect(res.status).to.eq(200);
        expect(res.body.code).to.eq(code);
        expect(res.body.expired).to.eq(false);
        const ttl = (Date.parse(res.body.expiresAt) - Date.parse(res.body.createdAt)) / 1000;
        expect(ttl).to.eq(TTL_SECONDS);
      });
    });
  });

  it('un membro legge il codice ma non lo genera né lo revoca (403); chi non è nel gruppo riceve 404', () => {
    tripWithCode().then(({ trip, code }) => {
      const url = `/api/v1/trips/${trip.id}/join-code`;
      call('sofia', 'GET', url).its('body.code').should('eq', code);
      call('sofia', 'POST', url).then(res => expectError(res, 403, 'TRIP_CODE_ADMIN_ONLY'));
      call('sofia', 'DELETE', url).then(res => expectError(res, 403, 'TRIP_CODE_ADMIN_ONLY'));
      ['GET', 'POST', 'DELETE'].forEach(method => call('luca', method, url).its('status').should('eq', 404));
      // Nessuna modifica dai tentativi rifiutati.
      call('admin', 'GET', url).its('body.code').should('eq', code);
    });
  });

  it('un viaggio senza codice risponde code null; l\'id di un viaggio inesistente 404', () => {
    const name = uniq('E2E Senza codice');
    cy.createGroup('admin', name).then(() =>
      cy.createTrip('admin', name).then(trip => {
        call('admin', 'GET', `/api/v1/trips/${trip.id}/join-code`).its('body.code').should('eq', null);
      }),
    );
    call('admin', 'GET', '/api/v1/trips/non-esiste/join-code').its('status').should('eq', 404);
  });

  it('rigenerare o revocare il codice fa smettere subito di funzionare il vecchio', () => {
    tripWithCode().then(({ trip, code }) => {
      newUser().then(user => {
        call('admin', 'POST', `/api/v1/trips/${trip.id}/join-code`).then(res => {
          expect(res.status).to.eq(201);
          const fresh = res.body.code as string;
          expect(fresh).to.match(CODE_FORMAT).and.not.eq(code);
          preview(user, code).then(r => expectError(r, 404, 'TRIP_CODE_INVALID'));
          preview(user, fresh).its('status').should('eq', 200);

          call('admin', 'DELETE', `/api/v1/trips/${trip.id}/join-code`).its('status').should('eq', 204);
          preview(user, fresh).then(r => expectError(r, 404, 'TRIP_CODE_INVALID'));
          call('admin', 'GET', `/api/v1/trips/${trip.id}/join-code`).its('body.code').should('eq', null);
        });
      });
    });
  });
});

describe('Codice di viaggio – anteprima e ingresso', () => {
  beforeEach(resetLimits);
  after(resetLimits);

  it('l\'anteprima mostra solo dati reali: chi invita, viaggio, date, persone e cosa può fare chi entra', () => {
    tripWithCode().then(({ group, trip, code }) => {
      newUser().then(user => {
        // Il codice si può scrivere in minuscolo e con un trattino.
        preview(user, `${code.slice(0, 3).toLowerCase()}-${code.slice(3).toLowerCase()}`).then(res => {
          expect(res.status).to.eq(200);
          const p = res.body;
          expect(p.tripId).to.eq(trip.id);
          expect(p.title).to.eq(trip.title);
          expect(p.destination).to.eq(trip.destination);
          expect(p.startDate).to.eq('2027-05-02');
          expect(p.endDate).to.eq('2027-05-05');
          expect(p.invitedBy.name).to.eq(USERS.admin.name);
          expect(p.group.name).to.eq(group.name);
          expect(p.group.memberCount).to.eq(2); // admin e sofia: i numeri del design sono solo d'esempio
          expect(p.activityCount).to.eq(0);
          expect(p.permissions).to.deep.eq(['view_itinerary', 'edit_itinerary', 'manage_expenses', 'vote', 'view_group_trips']);
          expect(p.requiresApproval).to.eq(true);
          expect(p.isMember).to.eq(false);
          expect(p.requestStatus).to.eq(null);
          expect(p.expiresAt).to.be.a('string');
          // Niente dati riservati: email, codice del gruppo, elenco dei membri, ruoli.
          const json = JSON.stringify(p);
          expect(json).not.to.contain('@');
          expect(json).not.to.contain(group.inviteCode);
          expect(p).not.to.have.any.keys('members', 'inviteCode', 'email', 'groupId');
        });
        preview('sofia', code).its('body.isMember').should('eq', true);
      });
    });
  });

  it('entrare con il codice invia la richiesta al gruppo; approvata, il viaggio è accessibile', () => {
    tripWithCode().then(({ group, trip, code }) => {
      newUser().then(user => {
        call(user, 'GET', `/api/v1/trips/${trip.id}`).its('status').should('eq', 404);
        join(user, code).then(res => {
          expect(res.status).to.eq(201);
          expect(res.body).to.include({ status: 'pending', tripId: trip.id, groupId: group.id });
          const requestId = res.body.requestId as string;
          // Ripetere l'ingresso non crea una seconda richiesta.
          join(user, code).its('body.requestId').should('eq', requestId);
          preview(user, code).its('body.requestStatus').should('eq', 'pending');
          // Finché un admin non approva, il viaggio resta inaccessibile.
          call(user, 'GET', `/api/v1/trips/${trip.id}`).its('status').should('eq', 404);
          cy.api<any[]>('admin', 'GET', `/api/v1/groups/${group.id}/join-requests`)
            .then(list => expect(list.map(r => r.id)).to.include(requestId));
          cy.api('admin', 'POST', `/api/v1/groups/${group.id}/join-requests/${requestId}/approve`);
          call(user, 'GET', `/api/v1/trips/${trip.id}`).its('status').should('eq', 200);
          join(user, code).then(again => {
            expect(again.status).to.eq(200);
            expect(again.body).to.include({ status: 'member', tripId: trip.id, requestId: null });
          });
        });
      });
    });
  });

  it('i codici dei gruppi (GRP-…) non sono codici di viaggio: /join/<codice> distingue i due dal formato', () => {
    cy.groupByName('admin', 'Gli Esploratori ✈️').then(group => {
      expect(group.inviteCode).to.match(/^GRP-/);
      newUser().then(user => preview(user, group.inviteCode).then(res => expectError(res, 400, 'TRIP_CODE_MALFORMED')));
    });
  });
});

describe('Codice di viaggio – errori distinti, tentativi e blocco', () => {
  beforeEach(resetLimits);
  after(resetLimits);

  it('codice malformato (400, non conta), errato (404), scaduto (410) e bloccato (429) hanno errori distinti', () => {
    tripWithCode().then(({ code }) => {
      newUser().then(user => {
        ['ABC', 'ABCDEFG', 'ABCDE0', 'ABCDEI'].forEach(bad => preview(user, bad).then(res => expectError(res, 400, 'TRIP_CODE_MALFORMED')));
        // Appena prima dei 7 giorni il codice funziona ancora; dopo è scaduto, per l'anteprima e per l'ingresso.
        moveClock(TTL_SECONDS - 60);
        preview(user, code).its('status').should('eq', 200);
        moveClock(TTL_SECONDS + 60);
        preview(user, wrongCode(code)).then(res => {
          expectError(res, 404, 'TRIP_CODE_INVALID');
          expect(res.body.attemptsLeft, 'i codici malformati non contano').to.eq(MAX_ATTEMPTS - 1);
        });
        preview(user, code).then(res => {
          expectError(res, 410, 'TRIP_CODE_EXPIRED');
          expect(res.body.attemptsLeft).to.eq(MAX_ATTEMPTS - 2);
        });
        join(user, code).then(res => expectError(res, 410, 'TRIP_CODE_EXPIRED'));
        preview(user, wrongCode(code)).then(res => expectError(res, 404, 'TRIP_CODE_INVALID'));
        preview(user, wrongCode(code)).then(res => {
          expectError(res, 404, 'TRIP_CODE_INVALID');
          expect(res.body.attemptsLeft).to.eq(0);
        });
        preview(user, code).then(res => {
          expectError(res, 429, 'TRIP_CODE_LOCKED');
          expect(Number(res.headers['retry-after'])).to.be.within(1, LOCKOUT_SECONDS);
        });
      });
    });
  });

  it('dopo 5 tentativi sbagliati l\'utente è bloccato per 10 minuti, anche con IP falsificati e con il codice giusto', () => {
    tripWithCode().then(({ code }) => {
      newUser().then(user => {
        for (let i = MAX_ATTEMPTS - 1; i >= 0; i--) {
          // Ogni richiesta ha un X-Forwarded-For diverso: non cambia nulla.
          preview(user, wrongCode(code)).then(res => {
            expectError(res, 404, 'TRIP_CODE_INVALID');
            expect(res.body.attemptsLeft).to.eq(i);
          });
        }
        // Bloccato: stessa risposta per il codice giusto e per uno inesistente (non rivela quale esiste).
        preview(user, code).then(valid => {
          expectError(valid, 429, 'TRIP_CODE_LOCKED');
          const retryAfter = Number(valid.headers['retry-after']);
          expect(retryAfter).to.be.within(LOCKOUT_SECONDS - 30, LOCKOUT_SECONDS);
          expect(valid.body.retryAfterSeconds).to.eq(retryAfter);
          preview(user, wrongCode(code)).then(invalid => {
            expect(invalid.status).to.eq(valid.status);
            expect(Object.keys(invalid.body)).to.deep.eq(Object.keys(valid.body));
            expect(invalid.body.code).to.eq(valid.body.code);
          });
        });
        join(user, code).then(res => expectError(res, 429, 'TRIP_CODE_LOCKED'));
        // Gli altri utenti non sono toccati.
        newUser().then(other => preview(other, code).its('status').should('eq', 200));
        // Poco prima dei 10 minuti è ancora bloccato, dopo può riprovare (e il conteggio riparte da zero).
        moveClock(LOCKOUT_SECONDS - 30);
        preview(user, code).its('status').should('eq', 429);
        moveClock(LOCKOUT_SECONDS + 1);
        preview(user, code).its('status').should('eq', 200);
        preview(user, wrongCode(code)).its('body.attemptsLeft').should('eq', MAX_ATTEMPTS - 1);
      });
    });
  });

  it('un codice giusto non azzera i tentativi: un codice valido noto non serve a ricaricarli', () => {
    tripWithCode().then(({ code }) => {
      newUser().then(user => {
        for (let i = 0; i < MAX_ATTEMPTS - 1; i++) preview(user, wrongCode(code)).its('status').should('eq', 404);
        preview(user, code).its('status').should('eq', 200);
        preview(user, wrongCode(code)).its('body.attemptsLeft').should('eq', 0);
        preview(user, code).its('status').should('eq', 429);
      });
    });
  });

  it('il limite vale anche per codice: 5 utenti diversi che sbagliano lo stesso codice lo bloccano', () => {
    tripWithCode().then(({ code }) => {
      const target = wrongCode(code);
      for (let i = 0; i < MAX_ATTEMPTS; i++) newUser().then(u => preview(u, target).its('status').should('eq', 404));
      newUser().then(u => {
        preview(u, target).then(res => expectError(res, 429, 'TRIP_CODE_LOCKED'));
        // Per l'utente nuovo gli altri codici restano utilizzabili.
        preview(u, code).its('status').should('eq', 200);
      });
    });
  });

  it('entropia: la ricerca a tappeto dei codici non è praticabile con il limite osservato', () => {
    // Codici generati: sempre nel formato, nessun simbolo fuori dall'alfabeto di 32 caratteri, nessun doppione.
    tripWithCode().then(({ trip, code }) => {
      const seen = new Set<string>([code]);
      const regenerate = (left: number): Cypress.Chainable<any> =>
        left === 0
          ? cy.wrap(seen)
          : call('admin', 'POST', `/api/v1/trips/${trip.id}/join-code`).then(res => {
              expect(res.body.code).to.match(CODE_FORMAT);
              seen.add(res.body.code);
              return regenerate(left - 1);
            });
      regenerate(15).then(() => expect(seen.size).to.eq(16));
    });

    // Limite misurato: tentativi concessi prima del blocco e durata del blocco.
    tripWithCode().then(({ code }) => {
      newUser().then(user => {
        let allowed = 0;
        const probe = (): Cypress.Chainable<any> =>
          preview(user, wrongCode(code)).then(res => {
            if (res.status === 404) {
              allowed++;
              return probe();
            }
            expect(res.status).to.eq(429);
            const lockSeconds = Number(res.headers['retry-after']);
            const space = Math.pow(ALPHABET.length, 6); // 32^6 = 2^30 ≈ 1,07 miliardi
            expect(space).to.eq(1_073_741_824);
            const perDay = allowed * (86400 / lockSeconds); // tentativi al giorno per account
            expect(allowed).to.eq(MAX_ATTEMPTS);
            expect(perDay).to.be.at.most(750);
            // Anche con 1.000 codici attivi servono in media ~1 milione di tentativi per indovinarne uno:
            // oltre 1.400 giorni per account. Provare tutti i codici richiederebbe più di 4.000 anni.
            const activeCodes = 1000;
            expect(space / activeCodes / perDay, 'giorni per indovinare un codice').to.be.greaterThan(1400);
            expect(space / perDay / 365, 'anni per provarli tutti').to.be.greaterThan(4000);
            return cy.wrap(null);
          });
        probe();
      });
    });
  });
});
