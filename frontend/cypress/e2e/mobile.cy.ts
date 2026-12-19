import { uniq } from '../support/e2e';
import { GROUPS, USERS } from '../support/users';
import { flowAddTextMeta, flowNext, flowPickDates, flowPickGroup } from '../support/trip-flow';

const bottomNav = () => cy.get('nav[aria-label="Navigazione"]');

describe('Mobile – header e barra in basso', () => {
  beforeEach(() => {
    cy.viewport('iphone-x');
    cy.login('admin');
  });

  it('l\'header mostra solo il logo, al centro', () => {
    cy.visit('/trips');
    cy.get('header').within(() => {
      cy.contains('a', 'WanderBite').should('be.visible').then($logo => {
        const r = $logo[0].getBoundingClientRect();
        const width = $logo[0].ownerDocument.defaultView!.innerWidth;
        // centrato (tolleranza di qualche pixel)
        expect(Math.abs(r.left + r.width / 2 - width / 2)).to.be.lessThan(6);
      });
      cy.get('button[title="Notifiche"]').should('not.be.visible');
      cy.contains('button', 'EN').should('not.be.visible');
    });
  });

  it('l\'header su mobile non ha ombra né bordo', () => {
    cy.visit('/trips');
    cy.get('header').should($h => {
      const cs = getComputedStyle($h[0]);
      expect(cs.boxShadow).to.eq('none');
      expect(cs.borderBottomWidth).to.eq('0px');
    });
  });

  it('la barra in basso è una pillola flottante: non tocca i bordi dello schermo e le voci stanno dentro', () => {
    cy.visit('/trips');
    // La viewport del browser di test conta anche la barra di scorrimento, che sui telefoni non c'è:
    // si misura rispetto alla larghezza del documento.
    cy.get('nav[aria-label="Navigazione"]').then($nav => {
      const nav = $nav[0].getBoundingClientRect();
      const width = $nav[0].ownerDocument.documentElement.clientWidth;
      expect(nav.left, 'margine a sinistra').to.be.gte(12);
      expect(width - nav.right, 'margine a destra').to.be.gte(12);
      $nav[0].querySelectorAll('.mtb__item').forEach(item => {
        const r = item.getBoundingClientRect();
        expect(r.left, 'voce dentro la barra (sinistra)').to.be.gte(nav.left);
        expect(r.right, 'voce dentro la barra (destra)').to.be.lte(nav.right);
      });
    });
  });

  it('la barra in basso lascia spazio sotto di sé (barra Home dell\'iPhone)', () => {
    cy.visit('/trips');
    bottomNav().should($nav => {
      const win = $nav[0].ownerDocument.defaultView!;
      expect(win.innerHeight - $nav[0].getBoundingClientRect().bottom).to.be.gte(12);
    });
    cy.get('meta[name="viewport"]').should('have.attr', 'content').and('contain', 'viewport-fit=cover');
  });

  it('la barra ha Esplora, Viaggi, il + al centro, Gruppi e Profilo, con Viaggi attiva', () => {
    cy.visit('/trips');
    bottomNav().within(() => {
      cy.get('.mtb__item').then($items => {
        expect([...$items].map(i => i.textContent!.replace(/\s+/g, ' ').trim().replace(/^[a-z_]+/, '')))
          .to.deep.eq(['Esplora', 'Viaggi', 'Gruppi', 'Profilo']);
      });
      cy.contains('a.mtb__item', 'Viaggi').should('have.attr', 'aria-current', 'page');
      cy.contains('a.mtb__item', 'Esplora').should('not.have.attr', 'aria-current');
      // Il + sta tra le prime due voci e le ultime due.
      cy.get('.mtb__fab').then($fab => {
        const fab = $fab[0].getBoundingClientRect();
        const viaggi = Cypress.$('.mtb__item:contains("Viaggi")')[0].getBoundingClientRect();
        const gruppi = Cypress.$('.mtb__item:contains("Gruppi")')[0].getBoundingClientRect();
        expect(fab.left).to.be.gte(viaggi.right);
        expect(fab.right).to.be.lte(gruppi.left);
      });
    });
  });

  it('il + apre il foglio «Nuovo viaggio»: Crea da zero porta alla creazione, nel flusso la barra sparisce', () => {
    cy.visit('/trips');
    bottomNav().find('button[aria-label="Nuovo viaggio"]').click();
    cy.dialog('Nuovo viaggio').within(() => {
      cy.contains('a', 'Crea da zero').should('be.visible');
      // «Proponilo al gruppo» (#202) e «Unisciti con un codice» (#207) portano alle loro schermate.
      cy.contains('a', 'Proponilo al gruppo').should('have.attr', 'href', '/trips/propose');
      cy.contains('a', 'Unisciti con un codice').should('have.attr', 'href', '/join');
      cy.get('[aria-disabled="true"]').should('not.exist');
      cy.get('a[href]').should('have.length', 3);
      cy.contains('a', 'Crea da zero').click();
    });
    cy.location('pathname').should('eq', '/trips/new');
    cy.get('[role="dialog"]').should('not.exist');
    cy.get('nav[aria-label="Navigazione"]').should('not.exist');
  });

  it('il foglio «Nuovo viaggio» si chiude senza cambiare pagina', () => {
    cy.visit('/trips');
    bottomNav().find('button[aria-label="Nuovo viaggio"]').click();
    cy.dialog('Nuovo viaggio').find('button[aria-label="Chiudi"]').click();
    cy.get('[role="dialog"]').should('not.exist');
    cy.location('pathname').should('eq', '/trips');
    bottomNav().should('be.visible');
  });

  it('i campi hanno testo di almeno 16px (niente zoom automatico di iOS al tocco)', () => {
    const atLeast16 = ($el: JQuery<HTMLElement>) => expect(parseFloat(getComputedStyle($el[0]).fontSize)).to.be.gte(16);
    cy.clock(new Date('2027-04-20T10:00:00'), ['Date']);
    // Flusso «Crea da zero» (#196): la ricerca della meta e il nome del viaggio.
    cy.visit('/trips/new');
    cy.get('#destination').should(atLeast16);
    flowAddTextMeta('Bari');
    flowNext();
    flowPickDates('2027-04-22', '2027-04-24');
    flowNext();
    cy.get('input[aria-label="Cerca persone per nome o email"]').should(atLeast16);
    flowPickGroup(GROUPS.esploratori);
    flowNext();
    cy.get('#title').should(atLeast16);
  });

  it('nel flusso «Crea da zero» il calendario sta nello schermo e «Continua» resta sopra l\'area sicura', () => {
    cy.clock(new Date('2027-04-20T10:00:00'), ['Date']);
    cy.visit('/trips/new');
    flowAddTextMeta('Bari');
    flowNext();
    // Sette colonne di giorni senza scorrimento orizzontale, a 375px.
    cy.document().then(doc => expect(doc.documentElement.scrollWidth).to.be.lte(doc.documentElement.clientWidth));
    cy.get('button[data-date]').each($b => {
      const r = $b[0].getBoundingClientRect();
      expect(r.right).to.be.lte(375);
      expect(r.width).to.be.gte(40);
    });
    // Il piè con «Continua» è fisso in fondo allo schermo.
    cy.window().then(win => {
      cy.contains('button', 'Continua').should('be.visible').then($b => {
        const r = $b[0].getBoundingClientRect();
        expect(r.bottom).to.be.lte(win.innerHeight);
        expect(r.height).to.be.gte(44);
      });
    });
  });

  it('l\'header sta a inizio pagina: scorrendo non segue la pagina', () => {
    cy.visit('/trips/all');
    cy.get('.trip-card').should('have.length.greaterThan', 2);
    // Lo scroll della pagina è animato (scroll-behavior: smooth): si aspetta che arrivi a destinazione.
    cy.scrollTo(0, 900);
    cy.window().its('scrollY').should('be.gte', 600);
    cy.get('header').then($h => expect($h[0].getBoundingClientRect().bottom).to.be.lte(0));
    cy.scrollTo(0, 0);
    cy.window().its('scrollY').should('eq', 0);
    cy.get('header').then($h => expect($h[0].getBoundingClientRect().top).to.eq(0));
  });

  it('la barra in basso ha il profilo e il pallino delle notifiche non lette', () => {
    const name = uniq('E2E Invito mobile');
    cy.createGroup('marco', name).then(group => {
      cy.me('admin').then(admin =>
        cy.api('marco', 'POST', '/api/v1/notifications', { recipientId: admin.id, groupId: group.id }));
    });
    cy.visit('/trips');
    bottomNav().within(() => {
      cy.get('button[aria-label="Account e notifiche"]').as('profile').should('contain.text', 'Profilo');
      cy.get('@profile').find('[aria-label="Notifiche non lette"]').should('exist');
      cy.get('@profile').click();
    });

    cy.dialog('Il tuo account').within(() => {
      cy.contains(USERS.admin.email).should('be.visible');
      cy.contains('p', name).should('contain.text', 'ti ha invitato');
    });
    // Aperto il pannello, le notifiche risultano lette.
    bottomNav().find('[aria-label="Notifiche non lette"]').should('not.exist');
  });

  it('dal pannello account si va al profilo, si cambia lingua e si esce', () => {
    cy.visit('/trips');
    bottomNav().find('button[aria-label="Account e notifiche"]').click();
    cy.dialog('Il tuo account').within(() => {
      cy.contains('button', 'Switch to English').click();
      cy.contains('button', 'Passa all\'italiano').click();
      cy.contains('a', 'Profilo').click();
    });
    cy.location('pathname').should('eq', '/profile');
    cy.get('[role="dialog"]').should('not.exist');

    bottomNav().find('button[aria-label="Account e notifiche"]').click();
    cy.dialog('Il tuo account').contains('button', 'Disconnetti').click();
    cy.location('pathname').should('eq', '/explore');
    bottomNav().contains('button', 'Accedi').should('be.visible');
  });

  it('nel dettaglio gruppo la copertina è in cima, poi il testo e sotto i pulsanti, senza sovrapporsi', () => {
    cy.groupByName('admin', GROUPS.esploratori).then(g => cy.visit(`/groups/${g.id}`));
    cy.get('.group-hero').then($card => {
      const card = $card[0].getBoundingClientRect();
      cy.get('.group-hero-cover').should('be.visible').then($cover => {
        const cover = $cover[0].getBoundingClientRect();
        // Copertina a tutta larghezza della card (meno il bordo), alta 160–180 px.
        expect(cover.width).to.be.closeTo(card.width, 3);
        expect(cover.top).to.be.closeTo(card.top, 2);
        expect(cover.height).to.be.within(160, 180);
        cy.get('.group-hero-info').then($info => {
          const info = $info[0].getBoundingClientRect();
          expect(info.top).to.be.gte(cover.bottom);
          cy.get('.hero-actions').then($actions => {
            const actions = $actions[0].getBoundingClientRect();
            expect(actions.top).to.be.gte(info.bottom);
            expect(actions.right).to.be.lte(card.right);
          });
        });
      });
    });
  });
});

describe('Mobile – schede del viaggio senza scorrimento orizzontale (#180)', () => {
  beforeEach(() => cy.login('admin'));

  for (const [width, height] of [[375, 812], [360, 740]] as const) {
    it(`Food & Drink e Attività restano nello schermo a ${width}px, anche con testi lunghi`, () => {
      cy.viewport(width, height);
      cy.createTrip('admin', GROUPS.esploratori, { title: uniq('E2E Mobile Food'), destination: 'Marsala', country: 'Italia' }).then(trip => {
        cy.api('admin', 'POST', `/api/v1/trips/${trip.id}/places-to-eat`, {
          name: 'Trattoria Garibaldi della Cucina Tipica Marsalese', category: 'dinner', priceRange: '€€',
          address: 'Via Giuseppe Garibaldi 21, 91025 Marsala TP, Italia',
          specialties: 'Cous cous di pesce, busiate al pesto trapanese', notes: 'Prenotare', bookingRequired: false,
        });
        cy.visit(`/trips/${trip.id}`);
        for (const tab of ['Food & Drink', 'Attività']) {
          cy.contains('.trip-tab-btn', tab).click().should('have.class', 'trip-tab-btn--active');
          cy.get('.section-card').first().should('be.visible');
          cy.document().then(doc => {
            expect(doc.documentElement.scrollWidth, `${tab}: nessuno scorrimento orizzontale`)
              .to.be.at.most(doc.documentElement.clientWidth);
          });
        }
      });
    });
  }
});

describe('Desktop – l\'header resta fisso', () => {
  it('scorrendo l\'header non sparisce e la barra in basso non c\'è', () => {
    cy.login('admin');
    cy.visit('/trips/all');
    cy.get('.trip-card').should('have.length.greaterThan', 2);
    cy.scrollTo(0, 900);
    cy.get('header').should('be.visible').then($h => expect($h[0].getBoundingClientRect().top).to.eq(0));
    bottomNav().should('not.be.visible');
  });
});
