package com.example.tripplanner.proposal.dto;

import java.time.Instant;
import java.util.List;

/** DTO delle proposte con voto per opzione (#201). */
public final class ProposalDtos {

    private ProposalDtos() {
    }

    // ── Richieste ────────────────────────────────────────────────────────────────────────────

    /** Una meta in gara: come la destinazione di un viaggio (testo libero o luogo scelto dai suggerimenti). */
    public record DestinationOptionRequest(
            String destination,
            String country,
            String countryCode,
            String destinationPlaceId,
            String destinationIntlName,
            Double destinationLat,
            Double destinationLng,
            String coverUrl,
            String coverCreditName,
            String coverCreditUrl) {
    }

    /** Date in gara, {@code yyyy-MM-dd}, entrambe obbligatorie. */
    public record DatesOptionRequest(String startDate, String endDate) {
    }

    /**
     * Nuova proposta nel gruppo.
     *
     * @param destinations mete in gara (1–6)
     * @param dates        date in gara (1–6)
     * @param deadline     fine della votazione, ISO-8601 con fuso (es. {@code 2027-03-20T21:00:00+01:00}),
     *                     nel futuro e al massimo tra 90 giorni
     */
    public record CreateProposalRequest(
            String title,
            List<DestinationOptionRequest> destinations,
            List<DatesOptionRequest> dates,
            String deadline,
            String notes,
            Double budgetEstimate,
            String currency) {
    }

    /** Voto: una o due opzioni (al massimo una per tipo); sostituisce il voto precedente su quel tipo. */
    public record VoteRequest(List<String> optionIds) {
    }

    /** Riapertura con una nuova scadenza (stesse regole della creazione). */
    public record ReopenRequest(String deadline) {
    }

    /** Scelta in caso di pareggio: l'opzione per ogni tipo a pari merito (gli altri possono mancare). */
    public record ChooseRequest(String destinationOptionId, String datesOptionId) {
    }

    // ── Risposte ─────────────────────────────────────────────────────────────────────────────

    /**
     * Opzione con il conteggio dei voti dei membri attuali.
     *
     * @param voterIds id dei membri che l'hanno votata (i voti di chi ha lasciato il gruppo non contano)
     * @param mine     l'utente l'ha votata
     * @param leading  è tra le più votate (con {@code tied} del suo tipo, è a pari merito)
     * @param winner   è la vincente (votazione chiusa o decisa)
     */
    public record OptionView(
            String id,
            String kind,
            int position,
            String destination,
            String country,
            String countryCode,
            String destinationPlaceId,
            String destinationIntlName,
            Double destinationLat,
            Double destinationLng,
            String coverUrl,
            String coverCreditName,
            String coverCreditUrl,
            String startDate,
            String endDate,
            int votes,
            List<String> voterIds,
            boolean mine,
            boolean leading,
            boolean winner) {
    }

    /**
     * La votazione per le schermate F_Proponi / F_Voto / F_Voto_Pareggio.
     *
     * @param status          {@code open} | {@code closed} (pareggio: sceglie chi l'ha creata) | {@code decided}
     * @param tripConfirmed   il viaggio è stato creato ({@code decision = confirmed}): non si cambia più nulla
     * @param deadline        fine della votazione; null per le proposte nate prima del voto per opzione
     * @param closedReason    {@code deadline} | {@code manual} | {@code majority} (proposte senza scadenza)
     * @param proposedBy      id di chi ha creato la proposta
     * @param canManage       l'utente può chiudere, riaprire, scegliere e creare il viaggio
     * @param destinationTied pareggio tra le mete più votate (a votazione chiusa: da risolvere)
     * @param datesTied       pareggio tra le date più votate
     * @param memberCount     membri attuali del gruppo (tutti votano; chi non vota è astenuto)
     * @param votedCount      membri che hanno votato
     * @param pendingMemberIds membri che non hanno ancora votato (per «Ricordaglielo»)
     * @param myDestinationOptionId voto dell'utente sulla meta (null = nessuno)
     * @param myDatesOptionId voto dell'utente sulle date
     */
    public record ProposalView(
            String tripId,
            String groupId,
            String title,
            String status,
            boolean tripConfirmed,
            Instant deadline,
            Instant createdAt,
            Instant closedAt,
            String closedReason,
            String proposedBy,
            boolean canManage,
            List<OptionView> destinations,
            List<OptionView> dates,
            boolean destinationTied,
            boolean datesTied,
            String winnerDestinationId,
            String winnerDatesId,
            int memberCount,
            int votedCount,
            List<String> pendingMemberIds,
            String myDestinationOptionId,
            String myDatesOptionId,
            Instant lastReminderAt,
            Instant now) {
    }

    /** Esito del promemoria: a quanti membri è stato inviato. */
    public record RemindResponse(int recipients, Instant lastReminderAt) {
    }
}
