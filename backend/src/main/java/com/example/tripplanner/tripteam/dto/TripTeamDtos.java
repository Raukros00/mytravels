package com.example.tripplanner.tripteam.dto;

import java.time.Instant;
import java.util.List;

/** Ruoli e regole del viaggio (#237). */
public final class TripTeamDtos {

    private TripTeamDtos() {
    }

    /** Ruoli ricavati dai dati. */
    public static final String ORGANIZER = "organizer";
    public static final String TREASURER = "treasurer";

    /**
     * Regole del viaggio.
     *
     * @param splitEqually      «Dividi le spese in parti uguali» (default delle spese nuove)
     * @param autoCloseVotes    «Chiudi i voti in automatico»: il voto del pasto senza scadenza si chiude
     *                          {@code autoCloseHours} ore prima della tappa
     * @param notifyOnProposals «Avvisami quando qualcuno propone»: push per nuovi voti e nuovi posti proposti
     * @param canEdit           l'utente può modificarle (admin del gruppo o organizzatore del viaggio)
     * @param updatedBy         chi le ha cambiate l'ultima volta (null = default mai modificati)
     */
    public record RulesView(String tripId, boolean splitEqually, boolean autoCloseVotes, int autoCloseHours,
                            boolean notifyOnProposals, boolean canEdit, String updatedBy, Instant updatedAt) {
    }

    /** {@code PUT …/rules}: si aggiornano solo i campi inviati. */
    public record UpdateRulesRequest(Boolean splitEqually, Boolean autoCloseVotes, Integer autoCloseHours,
                                     Boolean notifyOnProposals) {
    }

    /**
     * Un membro del gruppo nel viaggio.
     *
     * @param roles           {@code organizer} («Organizza il viaggio»), {@code treasurer} («Tiene i conti»)
     * @param placesAdded     posti del Food aggiunti al viaggio («Ha proposto 6 posti»)
     * @param optionsProposed opzioni proposte nei voti del viaggio (posti per un pasto, risposte ai sondaggi)
     * @param paid            spese pagate (rimborsi esclusi)
     */
    public record CrewMember(String memberId, String name, List<String> roles, int placesAdded, int optionsProposed,
                             double paid) {
    }

    /** I membri del gruppo con i loro ruoli nel viaggio. */
    public record CrewView(String tripId, String organizerId, String treasurerId, List<CrewMember> members) {
    }
}
