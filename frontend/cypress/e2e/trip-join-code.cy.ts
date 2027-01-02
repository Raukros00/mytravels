import i18n from '../../public/i18n/it.json';
import { uniq } from '../support/e2e';
import { openSection } from '../support/trip-sections';

/**
 * «Unisciti con un codice» (#207): inserimento, anteprima, richiesta, errori, link /join/<codice> e gestione del codice.
 * Il codice si genera con le API reali come admin; `cy.intercept` solo per gli errori difficili da ottenere
 * (scaduto e bloccato) e per controllare le chiamate. I limiti di tentativi si azzerano prima di ogni test.
 */
const t = i18n.join;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

type Creds = { email: string; password: string };

const codeField = () => cy.get('input#trip-code');
const footer = () => cy.get('footer.tj-foot');

function resetLimits() {
  cy.apiToken('admin').then(token =>
    cy.request({ method: 'DELETE', url: '/api/v1/test/rate-limits', headers: { Authorization: `Bearer ${token}` } }),
  );
}

/** Utente nuovo: niente gruppi né viaggi, conteggi dei tentativi suoi. */
function newUser(): Cypress.Chainable<Creds> {
  const creds = { email: `e2e.join.${Date.now()}${Math.floor(Math.random() * 100000)}@example.com`, password: 'Segreta123!' };
  return cy
    .request({ method: 'POST', url: '/auth/register', body: { firstName: 'Nuovo', lastName: 'Viaggiatore', birthDate: '1990-01-01', ...creds } })
    .then(() => creds);
}

/** Gruppo nuovo di admin (con sofia membro), un viaggio dal 2 al 5 maggio 2027 e il suo codice. */
function tripWithCode(): Cypress.Chainable<{ group: any; trip: any; code: string }> {
  const name = uniq('E2E Unisciti');
  return cy.createGroup('admin', name).then(group =>
    cy.joinGroup('sofia', group.inviteCode).then(() =>
      cy.createTrip('admin', name, { title: uniq('Lisbona col codice'), startDate: '2027-05-02', endDate: '2027-05-05' }).then(trip =>
        cy.api('admin', 'POST', `/api/v1/trips/${trip.id}/join-code`).then(res => ({ group, trip, code: res.code as string })),
      ),
    ),
  );
}

/** Un codice ben formato che non esiste. */
function wrongCode(except: string): string {
  let code = '';
  do {
    code = Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
  } while (code === except);
  return code;
}

describe('Unisciti con un codice (#207)', () => {
  beforeEach(() => resetLimits());

  it('dal foglio «Nuovo viaggio» si inserisce il codice (minuscolo, con trattino) e si invia la richiesta', () => {
    tripWithCode().then(({ trip, code, group }) => {
      newUser().then(user => {
        cy.login(user);
        // Il foglio «Nuovo viaggio» è il «+» della barra in basso, solo su telefono.
        cy.viewport('iphone-x');
        cy.visit('/trips');
        cy.get('nav[aria-label="Navigazione"]').find('button[aria-label="Nuovo viaggio"]').click();
        cy.dialog('Nuovo viaggio').contains('a', 'Unisciti con un codice').click();
        cy.location('pathname').should('eq', '/join');
        // Nel flusso la barra in basso sparisce.
        cy.get('nav[aria-label="Navigazione"]').should('not.exist');

        cy.contains('h1', t.entry_title).should('be.visible');
        cy.contains(t.entry_link_hint).should('be.visible');
        cy.contains('.tj-foot__why', t.entry_need_all).should('be.visible');
        footer().contains('button', t.continue).should('have.attr', 'aria-disabled', 'true');

        const typed = `${code.slice(0, 3).toLowerCase()}-${code.slice(3).toLowerCase()}`;
        codeField().type(typed);
        codeField().should('have.value', code);
        cy.get('.ce-code__box').then($boxes => expect([...$boxes].map(b => b.textContent?.trim()).join('')).to.eq(code));
        cy.get('.tj-foot__why').should('not.exist');

        cy.intercept('GET', `/api/v1/trip-codes/${code}`).as('preview');
        footer().contains('button', t.continue).click();
        cy.wait('@preview').its('response.statusCode').should('eq', 200);
        cy.location('pathname').should('eq', `/join/${code}`);

        cy.contains('h1', t.preview_title).should('be.visible');
        cy.get('section.cp-hero').should('contain.text', trip.title).and('contain.text', '2 – 5 mag').and('contain.text', '2 persone');
        cy.get('section.cp-hero').should('contain.text', 'ti invita');
        cy.get('.cp-row').should('contain.text', group.name).and('contain.text', 'Potrai votare, aggiungere spese');
        // Prima di entrare si dice che serve l'approvazione di un admin.
        cy.contains('[role="status"]', `un admin di «${group.name}» deve approvarla`).should('be.visible');

        cy.intercept('POST', `/api/v1/trip-codes/${code}/join`).as('join');
        footer().contains('button', t.join).click();
        cy.wait('@join').its('response.statusCode').should('eq', 201);
        cy.contains('h1', t.sent_title).should('be.visible');
        cy.contains('[role="status"]', 'Non sei ancora dentro').should('be.visible');
        footer().contains('button', t.join).should('not.exist');

        // La richiesta arriva agli admin del gruppo e resta in attesa anche ricaricando.
        cy.apiUntil('admin', `/api/v1/groups/${group.id}/join-requests`, (list: any[]) =>
          expect(list.some(r => r.status === 'pending' && r.userName.includes('Nuovo'))).to.be.true);
        cy.reload();
        cy.contains('h1', t.sent_title).should('be.visible');

        footer().contains('button', t.back_to_trips).click();
        cy.location('pathname').should('eq', '/trips');
      });
    });
  });

  it('il link /join/<codice> apre l\'anteprima senza digitare; «Non ora» torna ai viaggi', () => {
    tripWithCode().then(({ trip, code }) => {
      cy.login('luca');
      cy.visit(`/join/${code.toLowerCase()}`);
      cy.contains('h1', t.preview_title).should('be.visible');
      cy.get('section.cp-hero').should('contain.text', trip.title);
      cy.get('nav[aria-label="Navigazione"]').should('not.exist');
      footer().contains('button', t.not_now).click();
      cy.location('pathname').should('eq', '/trips');
    });
  });

  it('chi è già nel gruppo apre direttamente il viaggio', () => {
    tripWithCode().then(({ trip, code }) => {
      cy.login('sofia');
      cy.visit(`/join/${code}`);
      cy.contains('h1', t.member_title).should('be.visible');
      cy.contains('[role="status"]', 'Fai già parte del gruppo').should('be.visible');
      footer().contains('button', t.join).should('not.exist');
      footer().contains('button', t.open_trip).click();
      cy.location('pathname').should('eq', `/trips/${trip.id}`);
    });
  });

  it('avvisa se si ha già un viaggio nelle stesse date (ma si può entrare lo stesso)', () => {
    tripWithCode().then(({ code }) => {
      newUser().then(user => {
        const mine = uniq('E2E Mie date');
        cy.createGroup(user, mine).then(() => {
          cy.createTrip(user, mine, { title: 'Già in viaggio', startDate: '2027-05-04', endDate: '2027-05-07' });
          cy.login(user);
          cy.visit(`/join/${code}`);
          cy.contains('[role="status"]', 'Hai già un viaggio dal 4 mag al 7 mag. Puoi unirti lo stesso.').should('be.visible');
          footer().contains('button', t.join).should('not.be.disabled');
        });
      });
    });
  });

  it('codice inesistente: messaggio, caselle rosse, tentativi rimasti; «Riprova» svuota le caselle', () => {
    tripWithCode().then(({ code }) => {
      newUser().then(user => {
        cy.login(user);
        cy.visit('/join');
        codeField().type(wrongCode(code));
        footer().contains('button', t.continue).click();
        cy.contains('[role="alert"]', 'Questo codice non esiste').should('be.visible');
        cy.contains('[role="status"]', 'Ti restano 4 tentativi').should('be.visible');
        codeField().should('have.attr', 'aria-invalid', 'true');
        cy.get('.ce-code--err').should('exist');
        footer().contains('button', t.retry).click();
        codeField().should('have.value', '').and('be.focused');
        cy.get('[role="alert"]').should('not.exist');
        footer().contains('button', t.continue).should('have.attr', 'aria-disabled', 'true');
      });
    });
  });

  it('caratteri che non esistono nei codici (0, O, 1, I): «Continua» spiega il motivo e non chiama il server', () => {
    cy.login('luca');
    cy.intercept('GET', '/api/v1/trip-codes/*').as('preview');
    cy.visit('/join');
    codeField().type('ABC0O1');
    cy.contains('.tj-foot__why', t.entry_bad_chars).should('be.visible');
    footer().contains('button', t.continue).click();
    cy.get('@preview.all').should('have.length', 0);
  });

  it('codice scaduto e troppi tentativi hanno il loro messaggio', () => {
    cy.login('luca');
    cy.intercept('GET', '/api/v1/trip-codes/EXP234', {
      statusCode: 410, body: { code: 'TRIP_CODE_EXPIRED', message: 'Codice scaduto', attemptsLeft: 2 },
    });
    cy.visit('/join/EXP234');
    cy.contains('[role="alert"]', 'Questo codice è scaduto: dura 7 giorni').should('be.visible');
    cy.contains('[role="status"]', 'Ti restano 2 tentativi').should('be.visible');
    // «Riprova» dal link torna all'inserimento vuoto.
    footer().contains('button', t.retry).click();
    cy.location('pathname').should('eq', '/join');
    codeField().should('have.value', '');

    cy.intercept('GET', '/api/v1/trip-codes/LCK234', {
      statusCode: 429, headers: { 'Retry-After': '540' }, body: { code: 'TRIP_CODE_LOCKED', message: 'Troppi tentativi', retryAfterSeconds: 540 },
    }).as('locked');
    codeField().type('lck234');
    footer().contains('button', t.continue).click();
    cy.contains('[role="alert"]', 'Troppi tentativi sbagliati. Per sicurezza aspetta 9 min').should('be.visible');
    // Durante il blocco non si chiama di nuovo il server.
    footer().contains('button', t.retry).click();
    codeField().type('LCK234');
    footer().contains('button', t.continue).click();
    cy.contains('[role="alert"]', 'Troppi tentativi sbagliati').should('be.visible');
    cy.get('@locked.all').should('have.length', 1);
  });

  it('dopo 5 codici sbagliati il server blocca e la schermata lo dice', () => {
    tripWithCode().then(({ code }) => {
      newUser().then(user => {
        cy.login(user);
        cy.visit('/join');
        for (let i = 0; i < 5; i++) {
          codeField().clear().type(wrongCode(code));
          footer().contains('button', t.continue).click();
          cy.get('[role="alert"]').should('be.visible');
        }
        cy.contains('[role="status"]', t.attempts_left_zero).should('be.visible');
        // Anche il codice giusto ora è bloccato.
        codeField().clear().type(code);
        footer().contains('button', t.continue).click();
        cy.contains('[role="alert"]', 'Troppi tentativi sbagliati').should('be.visible');
      });
    });
  });

  it('il link di un gruppo (/join/GRP-…) apre ancora l\'invito al gruppo', () => {
    const name = uniq('E2E Link gruppo');
    cy.createGroup('marco', name).then(group => {
      cy.login('luca');
      cy.visit(`/join/${group.inviteCode}`);
      cy.contains('.join-eyebrow', 'Invito a un gruppo').should('be.visible');
      cy.contains('h1', name).should('be.visible');
      cy.get('input#trip-code').should('not.exist');
    });
  });

  it('nella sezione Gruppo del viaggio l\'admin genera, copia, rigenera e disattiva il codice; i membri lo vedono e basta', () => {
    const name = uniq('E2E Gestione codice');
    cy.createGroup('admin', name).then(group =>
      cy.joinGroup('sofia', group.inviteCode).then(() =>
        cy.createTrip('admin', name, { title: uniq('Viaggio da condividere') }).then(trip => {
          cy.login('admin');
          // Il codice sta nella sezione Gruppo del viaggio (#227).
          cy.visit(`/trips/${trip.id}`);
          openSection('Gruppo');
          // #234: per l'admin il codice si apre da «Invita qualcuno».
          cy.get('#trip-invite').should('not.be.visible');
          cy.get('[data-cy="crew-invite"]').should('have.attr', 'aria-expanded', 'false').click();
          cy.contains('h2', t.manage.title).scrollIntoView().should('be.visible');
          cy.contains(t.manage.none).should('be.visible');

          cy.intercept('POST', `/api/v1/trips/${trip.id}/join-code`).as('generate');
          cy.contains('button', t.manage.generate).click();
          cy.wait('@generate').its('response.statusCode').should('eq', 201);
          cy.toast(t.manage.generated).should('be.visible');
          cy.api('admin', 'GET', `/api/v1/trips/${trip.id}/join-code`).then(({ code }) => {
            cy.get('.jc-code__value').should('have.attr', 'aria-label', code);
            cy.window().then(win => cy.stub(win.navigator.clipboard, 'writeText').as('copy').resolves());
            cy.contains('button', t.manage.copy_link).click();
            cy.get('@copy').should('have.been.calledWith', `${Cypress.config('baseUrl')}/join/${code}`);

            // Rigenera con conferma: il vecchio codice smette di valere.
            cy.contains('button', t.manage.regenerate).click();
            cy.contains(t.manage.confirm_regenerate).should('be.visible');
            cy.get('.jc-confirm').contains('button', t.manage.regenerate).click();
            cy.wait('@generate');
            cy.get('.jc-code__value').should('not.have.attr', 'aria-label', code);
            cy.apiToken('luca').then(token =>
              cy.request({ url: `/api/v1/trip-codes/${code}`, failOnStatusCode: false, headers: { Authorization: `Bearer ${token}` } })
                .its('status').should('eq', 404));
          });

          // Un membro non admin vede il codice ma non i comandi dell'admin.
          cy.login('sofia');
          cy.visit(`/trips/${trip.id}/gruppo`);
          cy.contains('h2', t.manage.title).scrollIntoView().should('be.visible');
          cy.get('.jc-code__value').should('be.visible');
          cy.contains('button', t.manage.regenerate).should('not.exist');
          cy.contains('button', t.manage.revoke).should('not.exist');

          // L'admin lo disattiva: per i membri la sezione sparisce.
          cy.login('admin');
          cy.visit(`/trips/${trip.id}/gruppo`);
          cy.get('[data-cy="crew-invite"]').click();
          cy.contains('h2', t.manage.title).scrollIntoView();
          cy.contains('button', t.manage.revoke).click();
          cy.get('.jc-confirm').contains('button', t.manage.revoke).click();
          cy.toast(t.manage.revoked).should('be.visible');
          cy.contains(t.manage.none).should('be.visible');
          cy.login('sofia');
          cy.visit(`/trips/${trip.id}/gruppo`);
          cy.get('[data-cy="trip-group"]').should('be.visible');
          cy.contains('h2', t.manage.title).should('not.exist');
        }),
      ),
    );
  });

  describe('su telefono', () => {
    beforeEach(() => cy.viewport('iphone-x'));

    it('campo a 16px, sei caselle nello schermo, «Continua» visibile sopra il bordo', () => {
      cy.login('luca');
      cy.visit('/join');
      codeField().should($el => expect(parseFloat(getComputedStyle($el[0]).fontSize)).to.be.gte(16));
      cy.get('.ce-code__box').should('have.length', 6).last().should($el => {
        expect($el[0].getBoundingClientRect().right).to.be.lte(Cypress.config('viewportWidth'));
      });
      cy.document().then(doc => expect(doc.documentElement.scrollWidth).to.be.lte(doc.documentElement.clientWidth));
      footer().contains('button', t.continue).should('be.visible').should($b => {
        expect($b[0].getBoundingClientRect().bottom).to.be.lte(Cypress.config('viewportHeight'));
      });
      cy.get('nav[aria-label="Navigazione"]').should('not.exist');
    });
  });
});
