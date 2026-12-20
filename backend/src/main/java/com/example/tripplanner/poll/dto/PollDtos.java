package com.example.tripplanner.poll.dto;

import java.time.Instant;
import java.util.List;

/** Richieste e risposte dei voti del viaggio (#235). */
public final class PollDtos {

    private PollDtos() {
    }

    /** Opzione: {@code placeId} (posto del Food del viaggio, per il pasto) o {@code label} (sondaggio). */
    public record OptionRequest(String placeId, String label) {
    }

    /**
     * Nuovo voto. {@code kind}: {@code meal} o {@code poll}. Per il pasto servono {@code day} e {@code meal};
     * {@code startTime} ('HH:mm') è l'orario della tappa: senza {@code deadline} il voto si chiude due ore prima.
     */
    public record CreatePollRequest(String kind, String title, Integer day, String meal, String startTime,
                                    String deadline, List<OptionRequest> options) {
    }

    public record VoteRequest(String optionId) {
    }

    public record ReopenRequest(String deadline) {
    }

    public record ChooseRequest(String optionId) {
    }

    public record RemindResponse(int sent, Instant lastReminderAt) {
    }

    /**
     * @param placeName nome del posto (pasto)
     * @param votes     voti dei membri attuali
     * @param voters    id dei membri che l'hanno votata
     * @param mine      l'utente l'ha votata
     * @param leading   tra le più votate (con almeno un voto)
     * @param winner    vincente (voto deciso)
     */
    public record OptionView(String id, int position, String label, String placeId, String placeName,
                             String proposedBy, int votes, List<String> voters, boolean mine, boolean leading,
                             boolean winner) {
    }

    /**
     * Un voto del viaggio.
     *
     * @param date           data del giorno ({@code yyyy-MM-dd}), se il voto ha un giorno
     * @param canManage      l'utente può chiudere, riaprire, scegliere ed eliminare
     * @param tied           pareggio (aperto: più opzioni in testa con almeno un voto; chiuso: nessuna vincente)
     * @param eligibleVoters membri attuali del gruppo
     * @param votedCount     membri attuali che hanno votato («2 voti su 4»)
     * @param pendingVoters  id dei membri che non hanno ancora votato («mancano 2 voti»)
     * @param myOptionId     il voto dell'utente (null = non ha votato: «voti che aspettano te»)
     */
    public record PollView(String id, String tripId, String kind, String title, Integer day, String date,
                           String meal, String startTime, String status, Instant deadline, String createdBy,
                           Instant createdAt, Instant closedAt, String closedReason, boolean canManage,
                           List<OptionView> options, boolean tied, String winnerOptionId, int eligibleVoters,
                           int votedCount, List<String> pendingVoters, String myOptionId, Instant lastReminderAt,
                           Instant serverTime) {
    }

    /** Elenco dei voti del viaggio, con quanti aspettano il voto dell'utente («2 voti che aspettano te»). */
    public record PollList(List<PollView> polls, int waitingForMe) {
    }
}
