package com.example.tripplanner.payment.dto;

import java.time.Instant;
import java.util.List;

/** Saldi e promemoria di pagamento (#237). Importi in unità della valuta del viaggio (es. 18.5 = € 18,50). */
public final class PaymentDtos {

    private PaymentDtos() {
    }

    /** {@code former}: non è più nel gruppo ma ha ancora un saldo. */
    public record BalanceView(String memberId, double balance, boolean former) {
    }

    /**
     * Debito semplificato («Marco ti deve € 18»).
     *
     * @param canRemind         l'utente può ricordarlo ora (è il creditore, il debitore è nel gruppo e non gliel'ha
     *                          già ricordato nelle ultime 24 ore)
     * @param retryAfterSeconds tra quanto si potrà ricordare di nuovo (0 = subito)
     */
    public record DebtView(String from, String to, double amount, Instant lastReminderAt, boolean canRemind,
                           long retryAfterSeconds) {
    }

    /**
     * Conti del viaggio per la sezione Spese.
     *
     * @param totalSpent spese reali (rimborsi esclusi): «€ 612 spesi in tutto»
     * @param perPerson  spese reali divise per i membri attuali: «€ 153 a testa finora»
     * @param owedToMe   quanto devono all'utente: «Ti devono € 42,50»
     * @param owedToMeBy da quante persone: «da 2 persone»
     * @param iOwe       quanto deve l'utente
     */
    public record BalancesView(String tripId, String currency, double totalSpent, double perPerson, double myPaid,
                               double myShare, double myBalance, double owedToMe, int owedToMeBy, double iOwe,
                               List<BalanceView> balances, List<DebtView> debts, Instant serverTime) {
    }

    public record RemindRequest(String debtorId) {
    }

    public record RemindResult(String debtorId, double amount, Instant sentAt) {
    }

    public record Skipped(String debtorId, long retryAfterSeconds) {
    }

    /** «Chiedi i soldi»: a chi è partito il promemoria e chi è stato saltato perché già avvisato da poco. */
    public record RemindAllResult(List<RemindResult> sent, List<Skipped> skipped) {
    }
}
