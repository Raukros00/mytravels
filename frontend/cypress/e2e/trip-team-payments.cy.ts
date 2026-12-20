import { moveProposalClock, resetProposalClock } from '../support/proposals';
import { expectNoPush, rawPushes, receivedPushes, resetPushPreferences, subscribeDevice } from '../support/push';
import { addPlace, expectError, expectHidden, inDays, parallel, rawApi, TestTrip, tripWith } from '../support/trip-api';
import { DemoUser, USERS } from '../support/users';

/**
 * Promemoria di pagamento, ruoli e regole del viaggio (#237): «Marco ti deve € 18 · Ricorda», «Chiedi i soldi»
 * (una volta al giorno per persona), «Organizza il viaggio» / «Tiene i conti» ricavati dai dati, regole del viaggio
 * modificabili da admin e organizzatore, con effetto sui voti del pasto (#235).
 */

const balances = (tripId: string) => `/api/v1/trips/${tripId}/balances`;
const DAY = 86400;

/** Spesa di `payer` divisa secondo `shares` (id → quota). */
function expense(t: TestTrip, payer: DemoUser, amount: number, shares: Record<string, number>, type = 'expense') {
  return cy.api('admin', 'POST', `/api/v1/trips/${t.tripId}/expenses`, {
    title: `Spesa ${amount}`, amount, paidBy: t.ids[payer], splitAmong: Object.keys(shares), shares,
    type, category: 'food', date: inDays(10),
  });
}

describe('API – promemoria di pagamento, ruoli e regole del viaggio (#237)', () => {
  afterEach(() => resetProposalClock());

  describe('saldi e promemoria', () => {
    beforeEach(() => resetPushPreferences('admin', 'sofia', 'marco', 'luca'));
    after(() => resetPushPreferences('admin', 'sofia', 'marco', 'luca'));

    it('conti come nell\'app; «Ricorda» al debitore una volta al giorno; «Chiedi i soldi» a tutti', () => {
      tripWith(['sofia', 'marco', 'luca']).then(t => {
        const { admin, sofia, marco, luca } = t.ids;
        // Alessandro paga 86 per tutti (21,50 a testa); Marco 12 per sé e Sofia; Luca restituisce 10 ad Alessandro.
        expense(t, 'admin', 86, { [admin]: 21.5, [sofia]: 21.5, [marco]: 21.5, [luca]: 21.5 });
        expense(t, 'marco', 12, { [marco]: 6, [sofia]: 6 });
        expense(t, 'luca', 10, { [admin]: 10 }, 'settlement');

        cy.api('admin', 'GET', balances(t.tripId)).then(b => {
          expect(b).to.include({ tripId: t.tripId, currency: 'EUR', totalSpent: 98, perPerson: 24.5, myPaid: 86, myShare: 21.5 });
          expect(b).to.include({ myBalance: 54.5, owedToMe: 54.5, owedToMeBy: 3, iOwe: 0 });
          expect(b.debts).to.deep.equal([
            { from: sofia, to: admin, amount: 27.5, lastReminderAt: null, canRemind: true, retryAfterSeconds: 0 },
            { from: marco, to: admin, amount: 15.5, lastReminderAt: null, canRemind: true, retryAfterSeconds: 0 },
            { from: luca, to: admin, amount: 11.5, lastReminderAt: null, canRemind: true, retryAfterSeconds: 0 },
          ]);
        });
        // Il debitore vede gli stessi debiti, ma non può «ricordare» quelli degli altri.
        cy.api('sofia', 'GET', balances(t.tripId)).then(b => {
          expect(b).to.include({ iOwe: 27.5, owedToMe: 0 });
          expect(b.debts.every((d: any) => d.canRemind === false)).to.eq(true);
        });

        subscribeDevice('marco', { prefix: 'pay-marco' }).then(marcoDev => {
          subscribeDevice('luca', { prefix: 'pay-luca', lang: 'en' }).then(lucaDev => {
            subscribeDevice('sofia', { prefix: 'pay-sofia' }).then(sofiaDev => {
              cy.api('admin', 'POST', `${balances(t.tripId)}/remind`, { debtorId: marco }).then(r => {
                expect(r).to.include({ debtorId: marco, amount: 15.5 });
              });
              receivedPushes(marcoDev, 1).then(list => {
                const n = list[0].payload.notification;
                expect(n.title).to.eq('Promemoria di pagamento');
                expect(n.body).to.match(new RegExp(`^${USERS.admin.name} ti ricorda che gli devi € 15,50 per «`));
                expect(n.tag).to.eq(`payment:${t.tripId}:${admin}`);
                expect(n.data.url).to.eq(`/trips/${t.tripId}`);
              });

              // Di nuovo a Marco: 429 con Retry-After; il saldo lo dice già.
              rawApi('admin', 'POST', `${balances(t.tripId)}/remind`, { debtorId: marco }).then(res => {
                expectError(res, 429, 'PAYMENT_REMINDER_TOO_SOON');
                expect(Number(res.headers['retry-after'])).to.be.within(1, DAY);
                expect(res.body.retryAfterSeconds).to.be.within(1, DAY);
              });
              cy.api('admin', 'GET', balances(t.tripId)).then(b => {
                const d = b.debts.find((x: any) => x.from === marco);
                expect(d.canRemind).to.eq(false);
                expect(d.lastReminderAt).to.be.a('string');
                expect(d.retryAfterSeconds).to.be.greaterThan(0);
              });

              // «Chiedi i soldi»: Sofia e Luca sì, Marco saltato.
              cy.api('admin', 'POST', `${balances(t.tripId)}/remind-all`).then(r => {
                expect(r.sent.map((x: any) => x.debtorId)).to.have.members([sofia, luca]);
                expect(r.skipped).to.have.length(1);
                expect(r.skipped[0].debtorId).to.eq(marco);
              });
              receivedPushes(lucaDev, 1).then(list => {
                expect(list[0].payload.notification.title).to.eq('Payment reminder');
                expect(list[0].payload.notification.body).to.match(new RegExp(`^${USERS.admin.name} reminds you that you owe €11.50 for «`));
              });
              receivedPushes(sofiaDev, 1);

              // Il giorno dopo si può ricordare di nuovo.
              moveProposalClock(DAY + 60);
              cy.api('admin', 'POST', `${balances(t.tripId)}/remind`, { debtorId: marco }).its('debtorId').should('eq', marco);
              receivedPushes(marcoDev, 2);
            });
          });
        });
      });
    });

    it('errori: niente da ricordare, debitore non valido, preferenza disattivata, gruppo silenziato', () => {
      tripWith(['sofia', 'marco']).then(t => {
        const { admin, sofia, marco } = t.ids;
        expense(t, 'admin', 30, { [admin]: 10, [sofia]: 10, [marco]: 10 });

        rawApi('sofia', 'POST', `${balances(t.tripId)}/remind`, { debtorId: admin }).then(res => expectError(res, 409, 'PAYMENT_NOTHING_OWED', 'debtorId'));
        rawApi('sofia', 'POST', `${balances(t.tripId)}/remind-all`).then(res => expectError(res, 409, 'PAYMENT_NOTHING_OWED'));
        rawApi('admin', 'POST', `${balances(t.tripId)}/remind`, {}).then(res => expectError(res, 400, 'PAYMENT_INVALID', 'debtorId'));
        rawApi('admin', 'POST', `${balances(t.tripId)}/remind`, { debtorId: admin }).then(res => expectError(res, 400, 'PAYMENT_INVALID', 'debtorId'));
        rawApi('admin', 'POST', `${balances(t.tripId)}/remind`, { debtorId: 'utente-sconosciuto' }).then(res => expectError(res, 400, 'PAYMENT_INVALID', 'debtorId'));

        // Push solo se l'utente vuole i «Promemoria» e non ha silenziato il gruppo; il limite si consuma comunque.
        cy.api('sofia', 'PUT', '/api/v1/push/preferences', { reminders: false });
        cy.api('marco', 'POST', `/api/v1/groups/${t.groupId}/mute`, { muted: true });
        subscribeDevice('sofia', { prefix: 'pay-off' }).then(sofiaDev => {
          subscribeDevice('marco', { prefix: 'pay-muted' }).then(marcoDev => {
            cy.api('admin', 'POST', `${balances(t.tripId)}/remind-all`).its('sent').should('have.length', 2);
            expectNoPush(sofiaDev);
            rawPushes(marcoDev).should('have.length', 0);
          });
        });
        cy.api('marco', 'POST', `/api/v1/groups/${t.groupId}/mute`, { muted: false });
      });
    });

    it('ex membri: il saldo resta («former») ma non si può ricordare', () => {
      tripWith(['sofia', 'luca']).then(t => {
        const { admin, sofia, luca } = t.ids;
        expense(t, 'admin', 30, { [admin]: 10, [sofia]: 10, [luca]: 10 });
        cy.api('luca', 'DELETE', `/api/v1/groups/${t.groupId}/members/${luca}`);
        cy.api('admin', 'GET', balances(t.tripId)).then(b => {
          expect(b.balances.find((x: any) => x.memberId === luca)).to.deep.equal({ memberId: luca, balance: -10, former: true });
          expect(b.debts.find((d: any) => d.from === luca).canRemind).to.eq(false);
          expect(b.perPerson).to.eq(15); // 30 diviso i 2 membri attuali
        });
        rawApi('admin', 'POST', `${balances(t.tripId)}/remind`, { debtorId: luca }).then(res => expectError(res, 400, 'PAYMENT_INVALID', 'debtorId'));
        cy.api('admin', 'POST', `${balances(t.tripId)}/remind-all`).then(r => {
          expect(r.sent.map((x: any) => x.debtorId)).to.deep.equal([sofia]);
        });
      });
    });

    it('concorrenza: due «Ricorda» insieme inviano un solo promemoria', () => {
      tripWith(['sofia']).then(t => {
        const { admin, sofia } = t.ids;
        expense(t, 'admin', 20, { [admin]: 10, [sofia]: 10 });
        subscribeDevice('sofia', { prefix: 'pay-race' }).then(dev => {
          parallel([
            { user: 'admin', method: 'POST', url: `${balances(t.tripId)}/remind`, body: { debtorId: sofia } },
            { user: 'admin', method: 'POST', url: `${balances(t.tripId)}/remind`, body: { debtorId: sofia } },
          ]).then(statuses => expect([...statuses].sort()).to.deep.equal([200, 429]));
          receivedPushes(dev, 1);
          cy.wait(1000);
          rawPushes(dev).should('have.length', 1);
        });
      });
    });
  });

  describe('ruoli', () => {
    it('«Organizza il viaggio» è chi l\'ha creato, «Tiene i conti» chi ha pagato di più; contatori dei posti', () => {
      tripWith(['sofia', 'marco']).then(g => {
        // Viaggio creato da Sofia: il client non può dichiarare un altro organizzatore.
        cy.api<any>('sofia', 'POST', '/api/v1/trips', {
          groupId: g.groupId, title: 'Porto', destination: 'Porto', startDate: inDays(20), endDate: inDays(22),
          decision: 'confirmed', createdBy: g.ids.admin,
        }).then(trip => {
          expect(trip.createdBy).to.eq(g.ids.sofia);
          const t = { ...g, tripId: trip.id };
          const { admin, sofia, marco } = t.ids;
          cy.api('admin', 'GET', `/api/v1/trips/${t.tripId}/crew`).then(c => {
            expect(c).to.include({ tripId: t.tripId, organizerId: sofia, treasurerId: null });
            expect(c.members.find((m: any) => m.memberId === sofia).roles).to.deep.equal(['organizer']);
          });

          addPlace('marco', t.tripId, 'Francesinha Café');
          addPlace('marco', t.tripId, 'Majestic');
          addPlace('sofia', t.tripId, 'Mercado do Bolhão').then(p =>
            cy.api('admin', 'POST', `/api/v1/trips/${t.tripId}/polls`, {
              kind: 'meal', day: 1, meal: 'dinner', deadline: new Date(Date.now() + 3600e3).toISOString(), options: [{ placeId: p.id }],
            }),
          );
          expense(t, 'marco', 40, { [admin]: 20, [marco]: 20 });
          expense(t, 'admin', 25, { [admin]: 25 });
          // Un rimborso non fa di nessuno il tesoriere.
          expense(t, 'admin', 100, { [marco]: 100 }, 'settlement');
          cy.api('sofia', 'GET', `/api/v1/trips/${t.tripId}/crew`).then(c => {
            expect(c.treasurerId).to.eq(marco);
            const m = c.members.find((x: any) => x.memberId === marco);
            expect(m).to.deep.equal({ memberId: marco, name: USERS.marco.name, roles: ['treasurer'], placesAdded: 2, optionsProposed: 0, paid: 40 });
            expect(c.members.find((x: any) => x.memberId === admin)).to.include({ optionsProposed: 1, placesAdded: 0, paid: 25 });
          });

          // Pareggio in testa: nessun tesoriere.
          expense(t, 'admin', 15, { [admin]: 15 });
          cy.api('sofia', 'GET', `/api/v1/trips/${t.tripId}/crew`).its('treasurerId').should('eq', null);

          // L'organizzatrice esce dal gruppo: nessun organizzatore.
          cy.api('sofia', 'DELETE', `/api/v1/groups/${t.groupId}/members/${sofia}`);
          cy.api('admin', 'GET', `/api/v1/trips/${t.tripId}/crew`).its('organizerId').should('eq', null);
        });
      });
    });
  });

  describe('regole del viaggio', () => {
    it('default, modifica parziale da admin e organizzatore, 403 agli altri, validazione', () => {
      tripWith(['sofia', 'marco']).then(g => {
        cy.api<any>('sofia', 'POST', '/api/v1/trips', {
          groupId: g.groupId, title: 'Sintra', destination: 'Sintra', startDate: inDays(10), endDate: inDays(14), decision: 'confirmed',
        }).then(trip => {
          const rules = `/api/v1/trips/${trip.id}/rules`;
          cy.api('marco', 'GET', rules).should('deep.equal', {
            tripId: trip.id, splitEqually: true, autoCloseVotes: true, autoCloseHours: 2, notifyOnProposals: true,
            canEdit: false, updatedBy: null, updatedAt: null,
          });
          cy.api('sofia', 'GET', rules).its('canEdit').should('eq', true); // organizzatrice
          cy.api('admin', 'GET', rules).its('canEdit').should('eq', true); // admin del gruppo

          rawApi('marco', 'PUT', rules, { splitEqually: false }).then(res => expectError(res, 403, 'TRIP_RULES_FORBIDDEN'));
          cy.api('sofia', 'PUT', rules, { splitEqually: false }).then(r => {
            expect(r).to.include({ splitEqually: false, autoCloseVotes: true, autoCloseHours: 2, notifyOnProposals: true, updatedBy: g.ids.sofia });
          });
          cy.api('admin', 'PUT', rules, { autoCloseHours: 4 }).should('include', { splitEqually: false, autoCloseHours: 4, updatedBy: g.ids.admin });

          rawApi('admin', 'PUT', rules, {}).then(res => expectError(res, 400, 'TRIP_RULES_INVALID'));
          rawApi('admin', 'PUT', rules, { autoCloseHours: 0 }).then(res => expectError(res, 400, 'TRIP_RULES_INVALID', 'autoCloseHours'));
          rawApi('admin', 'PUT', rules, { autoCloseHours: 13 }).then(res => expectError(res, 400, 'TRIP_RULES_INVALID', 'autoCloseHours'));
          rawApi('admin', 'PUT', rules, { splitEqually: 'forse' }).then(res => expectError(res, 400, 'TRIP_RULES_INVALID'));

          // Due modifiche di regole diverse insieme: restano entrambe.
          parallel([
            { user: 'admin', method: 'PUT', url: rules, body: { notifyOnProposals: false } },
            { user: 'sofia', method: 'PUT', url: rules, body: { autoCloseVotes: false } },
          ]).should('deep.equal', [200, 200]);
          cy.api('marco', 'GET', rules).should('include', { splitEqually: false, autoCloseVotes: false, autoCloseHours: 4, notifyOnProposals: false });
        });
      });
    });

    it('effetto sui voti del pasto: ore prima della tappa, chiusura automatica spenta, niente push delle proposte', () => {
      resetPushPreferences('sofia');
      tripWith(['sofia']).then(t => {
        const rules = `/api/v1/trips/${t.tripId}/rules`;
        const polls = `/api/v1/trips/${t.tripId}/polls`;
        cy.api('admin', 'PUT', rules, { autoCloseHours: 3 });
        cy.api('admin', 'POST', polls, { kind: 'meal', day: 2, meal: 'dinner', startTime: '20:30' }).then(poll => {
          const stop = new Date(new Date(poll.deadline).getTime() + 3 * 3600 * 1000);
          expect(stop.toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' })).to.eq('20:30');
        });

        cy.api('admin', 'PUT', rules, { autoCloseVotes: false });
        rawApi('admin', 'POST', polls, { kind: 'meal', day: 3, meal: 'dinner', startTime: '20:30' }).then(res => expectError(res, 400, 'POLL_INVALID', 'deadline'));

        cy.api('admin', 'PUT', rules, { notifyOnProposals: false });
        subscribeDevice('sofia', { prefix: 'rules-quiet' }).then(dev => {
          cy.api('admin', 'POST', polls, {
            kind: 'poll', title: 'Fado stasera?', deadline: new Date(Date.now() + 3 * 3600e3).toISOString(), options: [{ label: 'Sì' }, { label: 'No' }],
          }).then(poll => cy.api('admin', 'POST', `${polls}/${poll.id}/options`, { label: 'Forse' }));
          expectNoPush(dev);
        });
      });
    });
  });

  it('sicurezza: chi non è nel gruppo riceve 404 su saldi, promemoria, ruoli e regole', () => {
    tripWith(['sofia']).then(t => {
      const calls: [string, string, unknown?][] = [
        ['GET', balances(t.tripId)],
        ['POST', `${balances(t.tripId)}/remind`, { debtorId: t.ids.sofia }],
        ['POST', `${balances(t.tripId)}/remind-all`],
        ['GET', `/api/v1/trips/${t.tripId}/crew`],
        ['GET', `/api/v1/trips/${t.tripId}/rules`],
        ['PUT', `/api/v1/trips/${t.tripId}/rules`, { splitEqually: false }],
      ];
      calls.forEach(([method, url, body]) => rawApi('giulia', method as any, url, body).then(expectHidden));
    });
  });
});
