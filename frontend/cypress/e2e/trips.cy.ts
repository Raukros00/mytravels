import { openSection } from '../support/trip-sections';
import { uniq } from '../support/e2e';
import { GROUPS, TRIPS } from '../support/users';
import { flowAddTextMeta, flowDay, flowMeta, flowNext, flowPickCity, flowPickDates, flowPickGroup, flowStep } from '../support/trip-flow';

/** Data fissa (solo `Date`, i timer restano reali): Dolomiti è in corso, gli altri viaggi demo di admin in arrivo. */
const TODAY = new Date('2026-07-20T10:00:00Z');

describe('Viaggi – lista', () => {
  beforeEach(() => {
    cy.login('admin');
    cy.clock(TODAY, ['Date']);
    // L'elenco completo, con ricerca, filtri ed elimina, sta dietro «Vedi tutti» della home (#192).
    cy.visit('/trips/all');
  });

  it('mostra i viaggi di tutti i gruppi dell\'utente e non quelli degli altri', () => {
    cy.contains('.trip-title', TRIPS.barcellona).should('be.visible');
    cy.contains('.trip-title', TRIPS.lisbona).should('be.visible');
    cy.contains('.trip-title', TRIPS.amsterdam).should('be.visible');
    // admin non è membro di "Foodies on Tour"
    cy.contains('.trip-title', TRIPS.napoli).should('not.exist');
    cy.contains('.trip-title', TRIPS.tokyo).should('not.exist');
  });

  it('la card mostra destinazione, gruppo e tag', () => {
    cy.contains('.trip-card', TRIPS.barcellona).within(() => {
      cy.contains('.trip-location', 'Barcellona, Spagna');
      cy.contains('.trip-group', GROUPS.esploratori);
      cy.contains('.badge', '#Gourmet');
    });
  });

  it('evidenzia il viaggio in corso', () => {
    cy.get('.current-hero').should('contain.text', TRIPS.dolomiti).and('contain.text', 'In corso');
  });

  it('la ricerca filtra per titolo, destinazione e tag', () => {
    // Titolo: tra i demo "Sintra" c'è solo nel titolo di Lisbona (altri spec creano viaggi con meta Sintra).
    cy.get('.search-input').type('sintra');
    cy.contains('.trip-card', TRIPS.lisbona).should('be.visible');
    cy.get('.trip-card').each($card => expect($card.text().toLowerCase()).to.contain('sintra'));

    // Destinazione: altri spec creano per admin viaggi verso Lisbona (es. promemoria push), quindi
    // si verifica che ci sia il viaggio demo e che ogni risultato sia davvero a Lisbona.
    cy.get('.search-input').clear().type('lisbona');
    cy.contains('.trip-card', TRIPS.lisbona).should('be.visible');
    cy.get('.trip-card').each($card => expect($card.text().toLowerCase()).to.contain('lisbona'));
    cy.contains('.trip-card', TRIPS.barcellona).should('not.exist');

    cy.get('.search-input').clear().type('tulipani'); // tag di Amsterdam
    cy.get('.trip-card').should('have.length', 1).first().should('contain.text', TRIPS.amsterdam);

    cy.get('.search-input').clear().type('nessun-viaggio-così');
    cy.contains('Nessun risultato').should('be.visible');
    cy.get('.search-clear').click();
    cy.get('.trip-card').should('have.length.greaterThan', 3);
  });

  it('i filtri per stato mostrano solo i viaggi corrispondenti', () => {
    cy.contains('.filter-pill-btn', 'In corso').click().should('have.class', 'filter-pill-btn--active');
    cy.contains('.trip-title', TRIPS.dolomiti).should('be.visible');
    cy.contains('.trip-title', TRIPS.barcellona).should('not.exist');

    cy.contains('.filter-pill-btn', 'In arrivo').click();
    cy.contains('.trip-title', TRIPS.barcellona).should('be.visible');
    cy.contains('.trip-title', TRIPS.dolomiti).should('not.exist');

    cy.contains('.filter-pill-btn', 'Tutti').click();
    cy.contains('.trip-title', TRIPS.dolomiti).should('be.visible');
  });

  it('una card apre il dettaglio del viaggio', () => {
    cy.contains('.trip-card', TRIPS.lisbona).find('.trip-body').click();
    cy.location('pathname').should('match', /^\/trips\/[\w-]+(\/[a-z]+)?$/);
    cy.contains('h1', TRIPS.lisbona).should('be.visible');
  });

  it('elimina un viaggio dal menu della card, dopo conferma', () => {
    const title = uniq('E2E da eliminare');
    cy.createTrip('admin', GROUPS.esploratori, { title });
    cy.reload();

    cy.contains('.trip-card', title).find('.card-menu-btn').click();
    cy.on('window:confirm', msg => {
      expect(msg).to.contain(title);
      return true;
    });
    cy.intercept('DELETE', '/api/v1/trips/*').as('delete');
    cy.contains('.trip-card', title).contains('button', 'Elimina viaggio').click();

    cy.wait('@delete').its('response.statusCode').should('eq', 200);
    cy.contains('.trip-title', title).should('not.exist');
    cy.reload();
    cy.contains('.trip-title', TRIPS.barcellona).should('be.visible');
    cy.contains('.trip-title', title).should('not.exist');
  });

  it('annullando la conferma il viaggio non viene eliminato', () => {
    const title = uniq('E2E da tenere');
    cy.createTrip('admin', GROUPS.esploratori, { title });
    cy.reload();

    cy.on('window:confirm', () => false);
    cy.contains('.trip-card', title).find('.card-menu-btn').click();
    cy.contains('.trip-card', title).contains('button', 'Elimina viaggio').click();
    cy.contains('.trip-title', title).should('be.visible');
  });
});

describe('Viaggi – home «I tuoi viaggi»', () => {
  beforeEach(() => {
    cy.login('admin');
    cy.clock(TODAY, ['Date']);
  });

  it('su mobile: il viaggio in corso, i prossimi e «Apri oggi» porta alla guida della giornata', () => {
    cy.viewport('iphone-x');
    cy.visit('/trips');
    cy.contains('h1', 'I tuoi viaggi').should('be.visible');
    cy.get('.th-hero').should('be.visible').and('contain.text', 'In viaggio · giorno');
    cy.contains('.th-hero a', 'Apri oggi').should('have.attr', 'href').and('match', /^\/trips\/[\w-]+\/oggi$/);
    // Prossimi: una riga per viaggio, col conto alla rovescia.
    cy.contains('.th-only-mobile [app-list-row]', TRIPS.barcellona).should('be.visible').and('contain.text', 'giorni');
    cy.contains('.th-only-mobile [app-list-row]', TRIPS.dolomiti).should('not.exist');
  });

  it('una riga dei prossimi apre il dettaglio del viaggio', () => {
    cy.viewport('iphone-x');
    cy.visit('/trips');
    cy.contains('.th-only-mobile [app-list-row]', TRIPS.lisbona).click();
    cy.location('pathname').should('match', /^\/trips\/[\w-]+(\/[a-z]+)?$/);
    cy.contains('h1', TRIPS.lisbona).should('be.visible');
  });

  it('la campanella apre le notifiche in un foglio', () => {
    cy.viewport('iphone-x');
    cy.visit('/trips');
    cy.get('.th-bell').click();
    cy.dialog('Notifiche').should('be.visible');
    cy.get('[role="dialog"] button[aria-label="Chiudi"]').click();
    cy.get('[role="dialog"]').should('not.exist');
  });

  it('«Vedi tutti» (o «Cerca tra tutti i viaggi») porta all\'elenco completo, che torna alla home', () => {
    cy.visit('/trips');
    cy.contains('a', /Vedi tutti|Cerca tra tutti i viaggi/).click();
    cy.location('pathname').should('eq', '/trips/all');
    cy.contains('h1', 'Tutti i viaggi').should('be.visible');
    cy.contains('a', 'I tuoi viaggi').click();
    cy.location('pathname').should('eq', '/trips');
  });

  it('su desktop: riepilogo in testata, tessere dei prossimi e pulsante «Nuovo viaggio»', () => {
    cy.visit('/trips');
    cy.get('.th-summary').should('be.visible').and('contain.text', 'in corso');
    cy.get('.th-tiles.th-only-desktop .th-tile').should('have.length.greaterThan', 1);
    cy.get('.th-bell').should('not.be.visible');
    cy.contains('a', 'Nuovo viaggio').click();
    cy.location('pathname').should('eq', '/trips/new');
  });
});

describe('Viaggi – utente senza gruppi', () => {
  it('vede il primo accesso con l\'invito a creare un viaggio (#194)', () => {
    const email = `e2e.vuoto.${Date.now()}@example.com`;
    cy.request('POST', '/auth/register', { firstName: 'Senza', lastName: 'Gruppi', birthDate: '1990-01-01', email, password: 'Segreta123!', avatar: '🎒', color: '#10b981' });
    cy.login({ email, password: 'Segreta123!' });
    cy.visit('/trips');
    cy.contains('Il primo viaggio parte da qui').should('be.visible');
    cy.contains('[data-cy="trips-empty"] a', 'Crea un viaggio').click();
    cy.location('pathname').should('eq', '/trips/new');
  });
});

/** Data fissa per il flusso di creazione: il calendario si apre su aprile 2027, maggio è il mese dopo. */
const CREATE_TODAY = new Date('2027-04-20T10:00:00');

describe('Viaggi – creazione da zero in 4 passi (#196)', () => {
  beforeEach(() => {
    cy.login('admin');
    cy.clock(CREATE_TODAY, ['Date']);
    cy.visit('/trips');
    cy.contains('a', 'Nuovo viaggio').click();
    cy.location('pathname').should('eq', '/trips/new');
    flowStep(1);
    cy.contains('h1', 'Dove andate?').should('be.visible');
  });

  it('crea un viaggio passo dopo passo: città con coordinate, date, gruppo, nome e copertina con credito', () => {
    const title = uniq('E2E Zurigo');
    cy.intercept('GET', '/api/v1/places/search*').as('places');
    cy.intercept('GET', '/api/v1/covers/search*').as('covers');
    cy.intercept('POST', '/api/v1/trips').as('create');

    // Passo 1: la città dai suggerimenti, con la parte cercata in grassetto.
    cy.get('#destination').type('Zur');
    cy.wait('@places').its('request.query.q').should('eq', 'Zur');
    cy.get('#destination').should('have.attr', 'aria-expanded', 'true');
    cy.get('[role="listbox"]').should('have.attr', 'aria-label', 'Mete');
    cy.get('[role="option"]').first().should('contain.text', 'Zurigo').and('contain.text', 'Svizzera')
      .find('b').should('have.text', 'Zur');
    cy.contains('[role="option"]', 'Zurigo').click();
    cy.get('#destination').should('have.value', '').and('have.attr', 'aria-expanded', 'false');
    flowMeta('Zurigo').should('contain.text', 'Svizzera');
    // La copertina si cerca con il nome internazionale: in italiano Unsplash non trovava nulla.
    cy.wait('@covers').its('request.query.q').should('eq', 'Zürich');
    flowNext();

    // Passo 2: in testata la meta; partenza e ritorno sul calendario.
    flowStep(2);
    cy.contains('header', 'Zurigo').should('be.visible');
    cy.contains('h2', 'Aprile 2027').should('be.visible');
    cy.get('button[aria-label="Mese successivo"]').click();
    cy.contains('h2', 'Maggio 2027').should('be.visible');
    flowPickDates('2027-05-01', '2027-05-04');
    flowDay('2027-05-01').should('have.attr', 'aria-pressed', 'true');
    flowDay('2027-05-04').should('have.attr', 'aria-pressed', 'true');
    cy.contains('[role="status"]', 'Sab 1 – mar 4 maggio · 4 giorni, 3 notti').should('be.visible');
    flowNext();

    // Passo 3: il gruppo.
    flowStep(3);
    cy.contains('header', 'Zurigo · 1 – 4 mag').should('be.visible');
    flowPickGroup(GROUPS.esploratori);
    flowNext();

    // Passo 4: il nome proposto è la meta; lo cambio.
    flowStep(4);
    cy.get('#title').should('have.value', 'Zurigo').clear().type(title);
    cy.contains(`${title.length} / 40`).should('be.visible');
    flowNext('Crea il viaggio');

    cy.wait('@create').then(({ request, response }) => {
      expect(response?.statusCode).to.eq(201);
      expect(request.body).to.include({
        title, destination: 'Zurigo', country: 'Svizzera', countryCode: 'CH', destinationPlaceId: '2657896',
        destinationIntlName: 'Zürich', startDate: '2027-05-01', endDate: '2027-05-04', decision: 'confirmed',
        coverCreditName: 'Fotografo 1',
      });
      expect(request.body.destinationLat).to.be.closeTo(47.37, 0.01);
      expect(request.body.destinationLng).to.be.closeTo(8.55, 0.01);
      expect(request.body.coverUrl).to.contain('/img/stub1');
      expect(request.body.coverCreditUrl).to.contain('unsplash.com/@fotografo1');
    });
    cy.groupByName('admin', GROUPS.esploratori).then(g =>
      cy.get('@create').its('request.body.groupId').should('eq', g.id));
    cy.toast(`Viaggio "${title}" creato con successo!`).should('be.visible');
    // Schermata finale (#198), poi il viaggio.
    cy.contains('h1', 'Si parte per Zurigo!').should('be.visible');
    cy.contains('a', 'Apri il viaggio').click();
    cy.location('pathname').should('match', /^\/trips\/[0-9a-f-]{36}(\/[a-z]+)?$/);
    cy.contains('h1', title).should('be.visible');
    // La copertina con il credito è in Oggi (prima della partenza si apre l'Itinerario, #227).
    openSection('Oggi');
    cy.contains('.hero-cover-credit', 'Foto di Fotografo 1 su Unsplash').should('be.visible');
    // Linee guida Unsplash: la foto usata viene segnalata come "download".
    cy.request('http://127.0.0.1:18090/__state').its('body.downloads').should('include', 'stub1');
    // Salvato davvero sul server.
    cy.location('pathname').then(path => {
      cy.apiUntil('admin', `/api/v1/trips/${path.split('/')[2]}`, t =>
        expect(t).to.include({ title, destination: 'Zurigo', destinationIntlName: 'Zürich', startDate: '2027-05-01', endDate: '2027-05-04' }));
    });
  });

  it('avanti e indietro non si perde nulla; più mete, anche scritte a mano', () => {
    cy.intercept('POST', '/api/v1/trips').as('create');
    flowPickCity('Ginev', 'Ginevra');
    flowNext();
    flowPickDates('2027-04-24', '2027-04-26');
    flowNext();
    flowPickGroup(GROUPS.esploratori);

    // Indietro fino al primo passo: meta, date e gruppo restano.
    cy.get('button[aria-label="Indietro"]').click();
    flowStep(2);
    flowDay('2027-04-24').should('have.attr', 'aria-pressed', 'true');
    cy.contains('[role="status"]', '3 giorni, 2 notti').should('be.visible');
    cy.get('button[aria-label="Indietro"]').click();
    flowStep(1);
    flowMeta('Ginevra').should('be.visible');

    // Una seconda meta scritta a mano: nessun risultato, si aggiunge così com'è.
    cy.get('#destination').type('Borgo Sconosciuto');
    cy.contains('[role="status"]', 'Nessuna meta per “Borgo Sconosciuto”').should('be.visible');
    cy.contains('[role="option"]', 'Aggiungi “Borgo Sconosciuto” come meta').should('contain.text', 'senza mappa').click();
    flowMeta('Borgo Sconosciuto').should('contain.text', 'Scritta da te');
    // Una meta si può togliere.
    flowAddTextMeta('Paesino');
    cy.get('button[aria-label="Togli Paesino"]').click();
    cy.get('ul[aria-label="Mete scelte"] li').should('have.length', 2);

    flowNext();
    flowDay('2027-04-26').should('have.attr', 'aria-pressed', 'true');
    flowNext();
    cy.contains('button[aria-pressed="true"]', GROUPS.esploratori).should('be.visible');
    flowNext();
    cy.get('#title').should('have.value', 'Ginevra e Borgo Sconosciuto');
    flowNext('Crea il viaggio');
    cy.wait('@create').its('request.body').should(body => {
      expect(body).to.include({ destination: 'Ginevra e Borgo Sconosciuto', country: 'Svizzera', destinationPlaceId: '2660646' });
      expect(body).to.include({ startDate: '2027-04-24', endDate: '2027-04-26' });
    });
    cy.contains('h1', 'Si parte per Ginevra e Borgo Sconosciuto!').should('be.visible');
  });

  it('una meta solo scritta a mano si salva senza coordinate', () => {
    cy.intercept('GET', '/api/v1/covers/search*').as('covers');
    cy.intercept('POST', '/api/v1/trips').as('create');
    flowAddTextMeta('Borgo Sconosciuto');
    cy.wait('@covers').its('request.query.q').should('eq', 'Borgo Sconosciuto');
    flowNext();
    flowPickDates('2027-04-22', '2027-04-23');
    flowNext();
    flowPickGroup(GROUPS.esploratori);
    flowNext();
    cy.get('#title').clear().type(uniq('E2E Paesino'));
    flowNext('Crea il viaggio');
    cy.wait('@create').its('request.body').should(body => {
      expect(body.destination).to.eq('Borgo Sconosciuto');
      expect(body.destinationPlaceId).to.be.null;
      expect(body.destinationLat).to.be.null;
      expect(body.countryCode).to.be.null;
    });
  });

  it('le città si scelgono anche da tastiera', () => {
    cy.get('#destination').type('Mon');
    // Due città e, in fondo, «aggiungi come meta».
    cy.get('[role="option"]').should('have.length', 3);
    cy.get('#destination').type('{downarrow}');
    cy.get('#destination').should('have.attr', 'aria-activedescendant', 'destination-option-1');
    cy.get('#destination-option-1').should('have.attr', 'aria-selected', 'true').and('contain.text', 'Principato di Monaco');
    cy.get('#destination').type('{uparrow}{enter}');
    flowMeta('Monaco di Baviera').should('contain.text', 'Germania');
    // Invio ha scelto la città, non è andato avanti.
    flowStep(1);

    cy.get('#destination').type('Lis');
    cy.get('[role="option"]').should('have.length', 2);
    cy.get('#destination').type('{esc}');
    cy.get('[role="listbox"]').should('not.exist');
    cy.get('button[aria-label="Cancella la ricerca"]').click();
    cy.get('#destination').should('have.value', '').and('be.focused');
  });

  it('non cerca copertine per il testo a metà mentre si sceglie la città', () => {
    cy.intercept('GET', '/api/v1/covers/search*', cy.spy().as('covers'));
    cy.intercept('GET', '/api/v1/places/search*').as('places');
    cy.get('#destination').type('Monac');
    cy.wait('@places');
    cy.wait(800);
    cy.get('@covers').should('not.have.been.called');
    cy.contains('[role="option"]', 'Monaco di Baviera').click();
    cy.get('@covers').should('have.been.calledOnce');
  });

  it('«Continua» è spento e spiega perché finché il passo non è completo', () => {
    cy.intercept('POST', '/api/v1/trips', cy.spy().as('create'));
    cy.contains('button', 'Continua').should('have.attr', 'aria-disabled', 'true').click();
    flowStep(1);
    cy.contains('Scegli una meta o aggiungi la tua per continuare').should('be.visible');
    flowPickCity('Lis', 'Lisbona');
    cy.contains('button', 'Continua').should('not.have.attr', 'aria-disabled');
    flowNext();

    cy.contains('Scegli le date per continuare').should('be.visible');
    flowDay('2027-04-22').click();
    cy.contains('Scegli la data di ritorno per continuare').should('be.visible');
    cy.contains('button', 'Continua').click();
    flowStep(2);
    flowDay('2027-04-25').click();
    flowNext();

    cy.contains('Scegli un gruppo o delle persone, oppure vai da solo').should('be.visible');
    cy.contains('button', 'Continua').click();
    flowStep(3);
    flowPickGroup(GROUPS.esploratori);
    // Toccato di nuovo, il gruppo si toglie.
    cy.contains('button[aria-pressed]', GROUPS.esploratori).click().should('have.attr', 'aria-pressed', 'false');
    flowPickGroup(GROUPS.esploratori);
    flowNext();

    cy.get('#title').clear();
    cy.contains('Dai un nome al viaggio per crearlo').should('be.visible');
    cy.contains('button', 'Crea il viaggio').click();
    cy.get('#title').should('have.attr', 'aria-invalid', 'true');
    cy.contains('Il viaggio ha bisogno di un nome.').should('be.visible');
    cy.get('@create').should('not.have.been.called');
    cy.get('#title').type('Lisbona con calma');
    cy.contains('Il viaggio ha bisogno di un nome.').should('not.exist');
  });

  it('da un gruppo: il gruppo è già scelto e si vede il nome, non l\'URL dell\'icona', () => {
    const name = uniq('E2E Icona foto');
    cy.fixture('profile-photo.png', 'base64').then(png => {
      cy.createGroup('admin', name, { icon: `data:image/png;base64,${png}` }).then(group => {
        cy.visit(`/groups/${group.id}`);
        cy.contains('button', 'Nuovo viaggio').click();
        cy.location('search').should('contain', `groupId=${group.id}`);
        flowPickCity('Lis', 'Lisbona');
        flowNext();
        flowPickDates('2027-04-22', '2027-04-25');
        flowNext();
        cy.contains('button[aria-pressed="true"]', name).should('be.visible');
        cy.get('button[aria-pressed]').each($b => expect($b.text()).not.to.contain('data:image'));
        // Chiudendo (senza tenere la bozza, #199) si torna al gruppo.
        cy.get('button[aria-label="Chiudi"]').click();
        cy.get('[role="alertdialog"]').contains('button', 'Elimina e chiudi').click();
        cy.location('pathname').should('eq', `/groups/${group.id}`);
      });
    });
  });

  it('«Chiudi» e «Indietro» dal primo passo non creano nulla', () => {
    cy.intercept('POST', '/api/v1/trips', cy.spy().as('create'));
    cy.get('button[aria-label="Chiudi"]').click();
    cy.location('pathname').should('eq', '/trips');
    cy.visit('/trips/new');
    cy.get('button[aria-label="Indietro"]').click();
    cy.location('pathname').should('eq', '/trips');
    cy.get('@create').should('not.have.been.called');
  });
});
