import { USERS } from '../support/users';

describe('Navigazione, dashboard e profilo', () => {
  beforeEach(() => cy.login('admin'));

  it('la home porta alla lista viaggi (senza viaggi in corso)', () => {
    // Data senza viaggi di admin in corso: altrimenti la home è la guida della giornata (#104, vedi trip-home.cy.ts).
    cy.clock(new Date(2031, 0, 15, 10, 0), ['Date']);
    cy.visit('/');
    cy.location('pathname').should('eq', '/trips');
    cy.contains('h1', 'I tuoi viaggi').should('be.visible');
  });

  it('una rotta inesistente porta alla lista viaggi', () => {
    cy.visit('/pagina-che-non-esiste');
    cy.location('pathname').should('eq', '/trips');
  });

  it('i link della navbar aprono Esplora, Viaggi e Gruppi', () => {
    cy.visit('/trips');
    cy.get('header nav').within(() => {
      cy.contains('a', 'Esplora').click();
    });
    cy.location('pathname').should('eq', '/explore');
    cy.contains('h1', 'Esplora').should('be.visible');

    cy.get('header nav').contains('a', 'Gruppi').click();
    cy.location('pathname').should('eq', '/groups');

    cy.get('header nav').contains('a', 'Viaggi').click();
    cy.location('pathname').should('eq', '/trips');
    cy.get('header nav').contains('a', 'Viaggi').should('have.class', 'desktop-nav-active');
  });

  it('il logo riporta ai viaggi', () => {
    cy.visit('/groups');
    cy.get('header a[href="/trips"]').first().click();
    cy.location('pathname').should('eq', '/trips');
  });

  it('il menu utente mostra nome, email e il link al profilo', () => {
    cy.visit('/trips');
    // Senza foto profilo l'avatar mostra l'emoji scelta (👑 per l'admin demo).
    cy.get(`button[title="${USERS.admin.name}"]`).find('app-user-avatar').should('contain.text', '👑');
    cy.get(`button[title="${USERS.admin.name}"]`).click();
    cy.contains(USERS.admin.email).should('be.visible');
    cy.contains('a', 'Profilo').click();
    cy.location('pathname').should('eq', '/profile');
  });

  it('il pannello notifiche si apre dalla campanella', () => {
    cy.visit('/trips');
    cy.get('button[title="Notifiche"]').click();
    cy.contains('header', 'Notifiche').should('be.visible');
  });

  it('il cambio lingua passa all\'inglese e viene ricordato', () => {
    cy.visit('/groups');
    cy.get('header').contains('button', 'EN').click();
    cy.get('header').contains('button', 'IT').should('be.visible');
    cy.window().its('localStorage').invoke('getItem', 'wb_lang').should('eq', 'en');

    cy.reload();
    cy.get('header').contains('button', 'IT').click();
    cy.window().its('localStorage').invoke('getItem', 'wb_lang').should('eq', 'it');
  });

  it('la dashboard saluta l\'utente e mostra le scorciatoie', () => {
    cy.visit('/dashboard');
    cy.contains('h1', `Ciao, ${USERS.admin.name}!`).should('be.visible');
    cy.get('a[href="/trips/new"]').should('be.visible');
    cy.get('a[href="/groups"]').should('be.visible');
  });

  // Contenuti, lingua, statistiche e layout del profilo: vedi profile.cy.ts.

  describe('su mobile', () => {
    beforeEach(() => cy.viewport('iphone-x'));

    it('la barra in basso naviga tra le sezioni e il + apre un nuovo viaggio', () => {
      cy.visit('/trips');
      // Barra Mercato (#193): «+» apre il foglio «Nuovo viaggio», da cui «Crea da zero» porta alla creazione.
      cy.get('nav[aria-label="Navigazione"]').within(() => {
        cy.contains('a', 'Gruppi').click();
      });
      cy.location('pathname').should('eq', '/groups');

      cy.get('nav[aria-label="Navigazione"] button[aria-label="Nuovo viaggio"]').click();
      cy.dialog('Nuovo viaggio').within(() => cy.contains('a', 'Crea da zero').click());
      cy.location('pathname').should('eq', '/trips/new');
    });
  });
});
