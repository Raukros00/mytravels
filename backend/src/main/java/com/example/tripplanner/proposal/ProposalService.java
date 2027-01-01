package com.example.tripplanner.proposal;

import com.example.tripplanner.dto.CreateTripRequest;
import com.example.tripplanner.dto.UpdateTripRequest;
import com.example.tripplanner.model.Group;
import com.example.tripplanner.model.GroupMember;
import com.example.tripplanner.model.Trip;
import com.example.tripplanner.model.User;
import com.example.tripplanner.proposal.dto.ProposalDtos.ChooseRequest;
import com.example.tripplanner.proposal.dto.ProposalDtos.CreateProposalRequest;
import com.example.tripplanner.proposal.dto.ProposalDtos.DatesOptionRequest;
import com.example.tripplanner.proposal.dto.ProposalDtos.DestinationOptionRequest;
import com.example.tripplanner.proposal.dto.ProposalDtos.OptionView;
import com.example.tripplanner.proposal.dto.ProposalDtos.ProposalView;
import com.example.tripplanner.proposal.dto.ProposalDtos.RemindResponse;
import com.example.tripplanner.proposal.model.ProposalOption;
import com.example.tripplanner.proposal.model.ProposalVote;
import com.example.tripplanner.proposal.model.TripProposal;
import com.example.tripplanner.security.GroupAccess;
import com.example.tripplanner.service.GroupPushNotifier;
import com.example.tripplanner.service.GroupService;
import com.example.tripplanner.service.TripService;
import com.example.tripplanner.validation.TripDates;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Proposte di viaggio con più mete e date in gara, voto per opzione e scadenza (#201).
 *
 * <p>La proposta resta un viaggio con {@code decision = proposal} (le API e le schermate esistenti continuano a
 * funzionare); la votazione è in {@code trip_proposals}, le opzioni in {@code trip_proposal_options} e i voti in
 * {@code trip_proposal_votes} (uno per persona e per tipo di opzione, modificabile finché la votazione è aperta).
 *
 * <p>Regole:
 * <ul>
 *   <li>votano i membri attuali del gruppo; i voti di chi esce non contano; chi non vota è astenuto (nessun quorum);</li>
 *   <li>alla scadenza la votazione si chiude da sola (job pianificato, e comunque alla prima richiesta dopo la
 *   scadenza): per ogni tipo vince l'opzione più votata; con un pareggio la votazione resta «chiusa» e sceglie chi ha
 *   creato la proposta (o la riapre); in entrambi i casi una push a tutti i membri;</li>
 *   <li>chiudere prima, riaprire, scegliere in caso di pareggio e creare il viaggio spettano a chi ha creato la
 *   proposta; se non è più nel gruppo, agli admin del gruppo;</li>
 *   <li>concorrenza (#79): ogni modifica blocca la riga del viaggio ({@code SELECT … FOR UPDATE}), così voti,
 *   chiusura e job vengono applicati uno dopo l'altro e nessun voto va perso;</li>
 *   <li>proposte nate prima di questa versione (senza scadenza, una meta e un intervallo di date): valgono ancora la
 *   regola della maggioranza e il vecchio {@code POST /trips/{id}/vote}; {@code trip_votes} resta allineato
 *   (chi ha almeno un voto) per le schermate non ancora migrate.</li>
 * </ul>
 * Le push partono dopo il commit (PushService).
 */
@Service
public class ProposalService {

    static final int MAX_OPTIONS = 6;
    static final int MAX_TEXT = 255;
    static final Duration MAX_DEADLINE = Duration.ofDays(90);
    static final Duration REMINDER_INTERVAL = Duration.ofHours(1);

    private final TripProposalRepository proposals;
    private final ProposalOptionRepository options;
    private final ProposalVoteRepository votes;
    private final TripService tripService;
    private final GroupService groupService;
    private final GroupPushNotifier notifier;
    private final ProposalClock clock;
    private final EntityManager em;

    public ProposalService(TripProposalRepository proposals, ProposalOptionRepository options,
                           ProposalVoteRepository votes, TripService tripService, GroupService groupService,
                           GroupPushNotifier notifier, ProposalClock clock, EntityManager em) {
        this.proposals = proposals;
        this.options = options;
        this.votes = votes;
        this.tripService = tripService;
        this.groupService = groupService;
        this.notifier = notifier;
        this.clock = clock;
        this.em = em;
    }

    /** Ora ai microsecondi, come la salva Postgres: la risposta che chiude e le letture dopo danno lo stesso istante. */
    Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MICROS);
    }

    /** Stato caricato sotto lock (o in sola lettura per la vista). */
    private static final class Ctx {
        final Trip trip;
        final TripProposal proposal;
        final List<ProposalOption> options;
        final List<ProposalVote> votes;

        Ctx(Trip trip, TripProposal proposal, List<ProposalOption> options, List<ProposalVote> votes) {
            this.trip = trip;
            this.proposal = proposal;
            this.options = options;
            this.votes = votes;
        }

        List<ProposalOption> of(String kind) {
            return options.stream().filter(o -> kind.equals(o.getKind())).toList();
        }

        Optional<ProposalOption> option(String id) {
            return options.stream().filter(o -> o.getId().equals(id)).findFirst();
        }

        boolean confirmed() {
            return !"proposal".equals(trip.getDecision());
        }

        /** Proposta nata prima del voto per opzione: senza scadenza, una meta e un intervallo di date. */
        boolean legacy() {
            return proposal.getDeadline() == null && of(ProposalOption.DESTINATION).size() == 1
                    && of(ProposalOption.DATES).size() == 1;
        }
    }

    // ── Creazione ────────────────────────────────────────────────────────────────────────────

    /** Nuova proposta nel gruppo (l'appartenenza la controlla il controller): l'autore è l'utente autenticato. */
    @Transactional(noRollbackFor = ProposalException.class)
    public ProposalView create(Group group, User me, CreateProposalRequest req) {
        if (req == null) throw ProposalException.invalid(null, "Richiesta mancante.");
        String title = required(req.title(), "title", "Dai un nome alla proposta.");
        List<DestinationOptionRequest> dests = req.destinations() == null ? List.of() : req.destinations();
        List<DatesOptionRequest> dates = req.dates() == null ? List.of() : req.dates();
        if (dests.isEmpty() || dests.size() > MAX_OPTIONS) {
            throw ProposalException.invalid("destinations", "Aggiungi da 1 a " + MAX_OPTIONS + " mete.");
        }
        if (dates.isEmpty() || dates.size() > MAX_OPTIONS) {
            throw ProposalException.invalid("dates", "Aggiungi da 1 a " + MAX_OPTIONS + " date possibili.");
        }
        Instant now = now();
        Instant deadline = deadline(req.deadline(), now);

        List<ProposalOption> built = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < dests.size(); i++) {
            DestinationOptionRequest d = dests.get(i);
            if (d == null) throw ProposalException.invalid("destinations", "Meta mancante.");
            String name = required(d.destination(), "destinations", "Ogni meta deve avere un nome.");
            if (!seen.add("d:" + name.toLowerCase(Locale.ROOT) + "|" + Objects.toString(d.destinationPlaceId(), ""))) {
                throw ProposalException.invalid("destinations", "La meta «" + name + "» è ripetuta.");
            }
            if ((d.destinationLat() == null) != (d.destinationLng() == null)
                    || (d.destinationLat() != null && (Math.abs(d.destinationLat()) > 90 || Math.abs(d.destinationLng()) > 180))) {
                throw ProposalException.invalid("destinations", "Coordinate della meta non valide.");
            }
            built.add(ProposalOption.builder()
                    .id(newOptionId()).kind(ProposalOption.DESTINATION).position(i)
                    .destination(name)
                    .country(trimmed(d.country()))
                    .countryCode(com.example.tripplanner.util.CountryCodes.resolve(d.countryCode(), d.country()))
                    .destinationPlaceId(trimmed(d.destinationPlaceId()))
                    .destinationIntlName(trimmed(d.destinationIntlName()))
                    .destinationLat(d.destinationLat()).destinationLng(d.destinationLng())
                    .coverUrl(trimmed(d.coverUrl())).coverCreditName(trimmed(d.coverCreditName()))
                    .coverCreditUrl(trimmed(d.coverCreditUrl()))
                    .build());
        }
        for (int i = 0; i < dates.size(); i++) {
            DatesOptionRequest d = dates.get(i);
            if (d == null || d.startDate() == null || d.endDate() == null) {
                throw ProposalException.invalid("dates", "Ogni opzione di date ha un inizio e una fine.");
            }
            try {
                TripDates.validate(d.startDate(), d.endDate());
            } catch (IllegalArgumentException e) {
                throw ProposalException.invalid("dates", e.getMessage());
            }
            if (!seen.add("t:" + d.startDate() + "|" + d.endDate())) {
                throw ProposalException.invalid("dates", "Le date " + d.startDate() + " – " + d.endDate() + " sono ripetute.");
            }
            built.add(ProposalOption.builder()
                    .id(newOptionId()).kind(ProposalOption.DATES).position(i)
                    .startDate(d.startDate()).endDate(d.endDate())
                    .build());
        }

        // Il viaggio-proposta prende la prima meta e le prime date: alla creazione del viaggio diventano le vincenti.
        ProposalOption firstDest = built.get(0);
        ProposalOption firstDates = built.get(dests.size());
        CreateTripRequest trip = new CreateTripRequest();
        trip.setGroupId(group.getId());
        trip.setTitle(title);
        trip.setDestination(firstDest.getDestination());
        trip.setCountry(firstDest.getCountry());
        trip.setCountryCode(firstDest.getCountryCode());
        trip.setDestinationPlaceId(firstDest.getDestinationPlaceId());
        trip.setDestinationIntlName(firstDest.getDestinationIntlName());
        trip.setDestinationLat(firstDest.getDestinationLat());
        trip.setDestinationLng(firstDest.getDestinationLng());
        trip.setCoverUrl(firstDest.getCoverUrl());
        trip.setCoverCreditName(firstDest.getCoverCreditName());
        trip.setCoverCreditUrl(firstDest.getCoverCreditUrl());
        trip.setStartDate(firstDates.getStartDate());
        trip.setEndDate(firstDates.getEndDate());
        trip.setNotes(req.notes());
        trip.setBudgetEstimate(req.budgetEstimate());
        trip.setCurrency(req.currency());
        trip.setDecision("proposal");
        Trip created = tripService.createTrip(trip, me.getId());

        TripProposal proposal = proposals.save(TripProposal.builder()
                .tripId(created.getId()).status(TripProposal.OPEN).deadline(deadline).createdAt(now).build());
        built.forEach(o -> o.setTripId(created.getId()));
        List<ProposalOption> saved = options.saveAll(built);

        // #98: la nuova proposta va votata dagli altri membri.
        notifier.tripProposed(group, created, me);
        return view(new Ctx(created, proposal, new ArrayList<>(saved), new ArrayList<>()), group, me);
    }

    // ── Lettura ──────────────────────────────────────────────────────────────────────────────

    /** La votazione; se la scadenza è passata la chiude prima di rispondere. */
    @Transactional(noRollbackFor = ProposalException.class)
    public ProposalView get(String tripId, Group group, User me) {
        Optional<TripProposal> peek = proposals.findById(tripId);
        boolean write = peek.isEmpty() || peek.get().isDue(now());
        if (write) em.clear();
        return view(load(tripId, group, write), group, me);
    }

    // ── Voto ─────────────────────────────────────────────────────────────────────────────────

    /** Vota (o cambia voto): una o due opzioni, al massimo una per tipo. */
    @Transactional(noRollbackFor = ProposalException.class)
    public ProposalView vote(String tripId, Group group, User me, List<String> optionIds) {
        Ctx c = load(tripId, group, true);
        requireOpen(c);
        if (optionIds == null || optionIds.isEmpty() || optionIds.size() > 2) {
            throw ProposalException.invalid("optionIds", "Indica una meta, delle date o entrambe.");
        }
        Set<String> kinds = new HashSet<>();
        List<ProposalOption> chosen = new ArrayList<>();
        for (String id : optionIds) {
            ProposalOption o = c.option(id).orElseThrow(() -> new ProposalException(400,
                    ProposalException.OPTION_NOT_FOUND, "Opzione non trovata in questa proposta.", "optionIds", 0));
            if (!kinds.add(o.getKind())) {
                throw ProposalException.invalid("optionIds", "Un solo voto per la meta e uno per le date.");
            }
            chosen.add(o);
        }
        Instant now = now();
        for (ProposalOption o : chosen) {
            ProposalVote existing = c.votes.stream()
                    .filter(v -> v.getKind().equals(o.getKind()) && v.getUserId().equals(me.getId()))
                    .findFirst().orElse(null);
            if (existing == null) {
                ProposalVote v = ProposalVote.builder().tripId(tripId).kind(o.getKind()).userId(me.getId())
                        .optionId(o.getId()).votedAt(now).build();
                c.votes.add(votes.save(v));
            } else if (!existing.getOptionId().equals(o.getId())) {
                existing.setOptionId(o.getId());
                existing.setVotedAt(now);
            }
        }
        afterVoteChange(c, group, me.getId());
        return view(c, group, me);
    }

    /** Ritira il proprio voto su un tipo ({@code destination} o {@code dates}). */
    @Transactional(noRollbackFor = ProposalException.class)
    public ProposalView withdraw(String tripId, Group group, User me, String kind) {
        if (!ProposalOption.KINDS.contains(kind)) {
            throw ProposalException.invalid("kind", "Tipo non valido: destination o dates.");
        }
        Ctx c = load(tripId, group, true);
        requireOpen(c);
        c.votes.stream()
                .filter(v -> v.getKind().equals(kind) && v.getUserId().equals(me.getId()))
                .findFirst()
                .ifPresent(v -> {
                    votes.delete(v);
                    c.votes.remove(v);
                });
        afterVoteChange(c, group, me.getId());
        return view(c, group, me);
    }

    /**
     * Dopo un voto: {@code trip_votes} (il «sì» delle schermate non ancora migrate) contiene chi ha almeno un voto;
     * per le proposte senza scadenza vale ancora la maggioranza dei membri attuali, che crea il viaggio.
     */
    private void afterVoteChange(Ctx c, Group group, String userId) {
        em.flush();
        boolean hasAny = c.votes.stream().anyMatch(v -> v.getUserId().equals(userId));
        if (hasAny) {
            em.createNativeQuery("INSERT INTO trip_votes (trip_id, voter_id) VALUES (?1, ?2) ON CONFLICT DO NOTHING")
                    .setParameter(1, c.trip.getId()).setParameter(2, userId).executeUpdate();
        } else {
            em.createNativeQuery("DELETE FROM trip_votes WHERE trip_id = ?1 AND voter_id = ?2")
                    .setParameter(1, c.trip.getId()).setParameter(2, userId).executeUpdate();
        }
        if (c.proposal.getDeadline() == null) {
            Set<String> members = memberIds(group);
            long voters = c.votes.stream().map(ProposalVote::getUserId).filter(members::contains).distinct().count();
            if (voters >= members.size() / 2 + 1) {
                decide(c, group, TripProposal.REASON_MAJORITY, false);
                if (c.proposal.getStatus().equals(TripProposal.DECIDED)) confirmTrip(c, group);
            }
        }
    }

    /**
     * Vecchio {@code POST /trips/{id}/vote} (schermate non ancora migrate): «sì» o «no» sulla proposta, con la
     * maggioranza dei membri attuali che la conferma. Solo per le proposte con una meta, un intervallo di date e
     * senza scadenza; sulle altre 409 {@code PROPOSAL_USE_OPTIONS}. Il «sì» è un voto su entrambe le opzioni.
     * Le push dell'approvazione restano al chiamante, come prima.
     */
    @Transactional(noRollbackFor = ProposalException.class)
    public TripService.VoteResult legacyVote(String tripId, Group group, String userId, Boolean voted) {
        if (!lockTrip(tripId)) return new TripService.VoteResult(TripService.VoteOutcome.NOT_FOUND, null, false);
        Optional<Trip> trip = tripService.getTrip(tripId);
        if (trip.isEmpty()) return new TripService.VoteResult(TripService.VoteOutcome.NOT_FOUND, null, false);
        if (!"proposal".equals(trip.get().getDecision())) {
            return new TripService.VoteResult(TripService.VoteOutcome.NOT_PROPOSAL, null, false);
        }
        Ctx c = load(tripId, group, true);
        if (!c.legacy()) {
            throw new ProposalException(409, ProposalException.USE_OPTIONS,
                    "Questa proposta ha più opzioni o una scadenza: vota la meta e le date.");
        }
        requireOpen(c);
        Set<String> members = memberIds(group);
        TripService.VoteResult result = tripService.vote(tripId, userId, members, voted);
        if (result.outcome() != TripService.VoteOutcome.OK) return result;

        boolean yes = result.trip().getVotes().contains(userId);
        Instant now = now();
        for (ProposalOption o : c.options) {
            ProposalVote existing = c.votes.stream()
                    .filter(v -> v.getKind().equals(o.getKind()) && v.getUserId().equals(userId))
                    .findFirst().orElse(null);
            if (yes && existing == null) {
                votes.save(ProposalVote.builder().tripId(tripId).kind(o.getKind()).userId(userId)
                        .optionId(o.getId()).votedAt(now).build());
            } else if (!yes && existing != null) {
                votes.delete(existing);
            }
        }
        if (result.approved()) {
            c.proposal.setStatus(TripProposal.DECIDED);
            c.proposal.setWinnerDestinationId(c.of(ProposalOption.DESTINATION).get(0).getId());
            c.proposal.setWinnerDatesId(c.of(ProposalOption.DATES).get(0).getId());
            c.proposal.setClosedAt(now);
            c.proposal.setClosedReason(TripProposal.REASON_MAJORITY);
        }
        return result;
    }

    // ── Chiusura, riapertura, scelta, creazione del viaggio ──────────────────────────────────

    /** Chiude subito la votazione (chi ha creato la proposta): stesso calcolo della scadenza. */
    @Transactional(noRollbackFor = ProposalException.class)
    public ProposalView close(String tripId, Group group, User me) {
        Ctx c = load(tripId, group, true);
        requireManager(c, group, me);
        requireOpen(c);
        decide(c, group, TripProposal.REASON_MANUAL, true);
        return view(c, group, me);
    }

    /** Riapre una votazione chiusa o decisa (non dopo la creazione del viaggio) con una nuova scadenza; i voti restano. */
    @Transactional(noRollbackFor = ProposalException.class)
    public ProposalView reopen(String tripId, Group group, User me, String deadline) {
        Ctx c = load(tripId, group, true);
        requireManager(c, group, me);
        requireNotConfirmed(c);
        if (c.proposal.isOpen()) {
            throw new ProposalException(409, ProposalException.STILL_OPEN, "La votazione è già aperta.");
        }
        Instant newDeadline = deadline(deadline, now());
        c.proposal.setStatus(TripProposal.OPEN);
        c.proposal.setDeadline(newDeadline);
        c.proposal.setClosedAt(null);
        c.proposal.setClosedReason(null);
        c.proposal.setWinnerDestinationId(null);
        c.proposal.setWinnerDatesId(null);
        return view(c, group, me);
    }

    /** Risolve il pareggio (chi ha creato la proposta): per ogni tipo a pari merito, una delle opzioni in testa. */
    @Transactional(noRollbackFor = ProposalException.class)
    public ProposalView choose(String tripId, Group group, User me, ChooseRequest req) {
        Ctx c = load(tripId, group, true);
        requireManager(c, group, me);
        requireNotConfirmed(c);
        if (c.proposal.isOpen()) {
            throw new ProposalException(409, ProposalException.STILL_OPEN, "La votazione è ancora aperta.");
        }
        if (!TripProposal.CLOSED.equals(c.proposal.getStatus())) {
            throw new ProposalException(409, ProposalException.NOT_TIED, "Non c'è un pareggio da risolvere.");
        }
        Set<String> members = memberIds(group);
        Map<String, String> picks = Map.of(
                ProposalOption.DESTINATION, Objects.toString(req == null ? null : req.destinationOptionId(), ""),
                ProposalOption.DATES, Objects.toString(req == null ? null : req.datesOptionId(), ""));
        // Prima si controllano entrambe le scelte, poi si applicano: niente scelte a metà.
        Map<String, String> winners = new java.util.HashMap<>();
        for (String kind : ProposalOption.KINDS) {
            String pick = picks.get(kind);
            String field = ProposalOption.DESTINATION.equals(kind) ? "destinationOptionId" : "datesOptionId";
            String winner = c.proposal.winnerOf(kind);
            if (winner != null) {
                if (!pick.isEmpty() && !pick.equals(winner)) {
                    throw new ProposalException(400, ProposalException.CHOICE_INVALID,
                            "Su questo tipo c'è già una vincente.", field, 0);
                }
                winners.put(kind, winner);
                continue;
            }
            List<String> leaders = ProposalTally.of(c.options, c.votes, kind, members).leaders();
            if (pick.isEmpty() || !leaders.contains(pick)) {
                throw new ProposalException(400, ProposalException.CHOICE_INVALID,
                        "Scegli una delle opzioni a pari merito.", field, 0);
            }
            winners.put(kind, pick);
        }
        winners.forEach(c.proposal::setWinner);
        c.proposal.setStatus(TripProposal.DECIDED);
        return view(c, group, me);
    }

    /** Crea il viaggio (chi ha creato la proposta): la meta e le date vincenti diventano quelle del viaggio. */
    @Transactional(noRollbackFor = ProposalException.class)
    public ProposalView confirm(String tripId, Group group, User me) {
        Ctx c = load(tripId, group, true);
        requireManager(c, group, me);
        requireNotConfirmed(c);
        if (c.proposal.isOpen()) {
            throw new ProposalException(409, ProposalException.STILL_OPEN, "La votazione è ancora aperta.");
        }
        if (!TripProposal.DECIDED.equals(c.proposal.getStatus())) {
            throw new ProposalException(409, ProposalException.NOT_DECIDED, "C'è un pareggio da risolvere.");
        }
        confirmTrip(c, group);
        return view(c, group, me);
    }

    /** Ricorda di votare ai membri che non l'hanno ancora fatto (al massimo una volta l'ora per proposta). */
    @Transactional(noRollbackFor = ProposalException.class)
    public RemindResponse remind(String tripId, Group group, User me) {
        Ctx c = load(tripId, group, true);
        requireOpen(c);
        Instant now = now();
        Instant last = c.proposal.getLastReminderAt();
        if (last != null && now.isBefore(last.plus(REMINDER_INTERVAL))) {
            long wait = Math.max(1, Duration.between(now, last.plus(REMINDER_INTERVAL)).getSeconds());
            throw new ProposalException(429, ProposalException.REMINDER_TOO_SOON,
                    "Promemoria già inviato: riprova più tardi.", null, wait);
        }
        List<String> recipients = pending(c, group).stream().filter(id -> !id.equals(me.getId())).toList();
        if (recipients.isEmpty()) return new RemindResponse(0, last);
        c.proposal.setLastReminderAt(now);
        notifier.proposalReminder(group, c.trip, me, recipients, c.proposal.getDeadline());
        return new RemindResponse(recipients.size(), now);
    }

    // ── Chiusura automatica ──────────────────────────────────────────────────────────────────

    /** Id delle votazioni da chiudere adesso (aperte, scadute, con il viaggio ancora proposta). */
    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public List<String> dueIds() {
        return em.createNativeQuery("""
                        SELECT p.trip_id FROM trip_proposals p JOIN trips t ON t.id = p.trip_id
                        WHERE p.status = 'open' AND p.deadline IS NOT NULL AND p.deadline <= ?1
                          AND t.decision = 'proposal'""")
                .setParameter(1, java.sql.Timestamp.from(now()))
                .getResultList()
                .stream().map(Object::toString).toList();
    }

    /** Chiude la votazione se è scaduta (ricontrollando sotto lock). true se l'ha chiusa questa chiamata. */
    @Transactional(noRollbackFor = ProposalException.class)
    public boolean closeIfDue(String tripId) {
        if (!lockTrip(tripId)) return false;
        Optional<TripProposal> p = proposals.findById(tripId);
        if (p.isEmpty() || !p.get().isDue(now())) return false;
        Optional<Trip> trip = tripService.getTrip(tripId);
        if (trip.isEmpty() || !"proposal".equals(trip.get().getDecision())) return false;
        Optional<Group> group = groupService.getGroup(trip.get().getGroupId());
        if (group.isEmpty()) return false;
        Ctx c = new Ctx(trip.get(), p.get(), new ArrayList<>(options.findByTripIdOrderByPositionAsc(tripId)),
                new ArrayList<>(votes.findByTripId(tripId)));
        decide(c, group.get(), TripProposal.REASON_DEADLINE, true);
        return true;
    }

    // ── Regole ───────────────────────────────────────────────────────────────────────────────

    /**
     * Chiude la votazione: per ogni tipo vince l'unica opzione in testa; con un pareggio la votazione resta
     * «chiusa» (sceglie chi l'ha creata), altrimenti è «decisa». {@code notify}: push a tutti i membri.
     */
    private void decide(Ctx c, Group group, String reason, boolean notify) {
        Set<String> members = memberIds(group);
        ProposalTally dest = ProposalTally.of(c.options, c.votes, ProposalOption.DESTINATION, members);
        ProposalTally dates = ProposalTally.of(c.options, c.votes, ProposalOption.DATES, members);
        TripProposal p = c.proposal;
        p.setWinnerDestinationId(dest.winner());
        p.setWinnerDatesId(dates.winner());
        boolean decided = dest.winner() != null && dates.winner() != null;
        p.setStatus(decided ? TripProposal.DECIDED : TripProposal.CLOSED);
        p.setClosedAt(now());
        p.setClosedReason(reason);
        if (!notify) return;
        if (decided) {
            ProposalOption d = c.option(dest.winner()).orElseThrow();
            ProposalOption t = c.option(dates.winner()).orElseThrow();
            notifier.proposalClosed(group, c.trip, d.getDestination(), t.getStartDate(), t.getEndDate(), null);
        } else {
            notifier.proposalClosed(group, c.trip, null, null, null, chooserName(c, group));
        }
    }

    /** Applica meta e date vincenti al viaggio e lo conferma; push «viaggio scelto» a tutti i membri (#98). */
    private void confirmTrip(Ctx c, Group group) {
        ProposalOption dest = c.option(c.proposal.getWinnerDestinationId()).orElseThrow();
        ProposalOption dates = c.option(c.proposal.getWinnerDatesId()).orElseThrow();
        UpdateTripRequest update = new UpdateTripRequest();
        if (!c.legacy()) {
            update.setDestination(dest.getDestination());
            update.setCountry(dest.getCountry() == null ? "" : dest.getCountry());
            update.setCountryCode(dest.getCountryCode());
            update.setDestinationPlaceId(dest.getDestinationPlaceId());
            update.setDestinationIntlName(dest.getDestinationIntlName());
            update.setDestinationLat(dest.getDestinationLat());
            update.setDestinationLng(dest.getDestinationLng());
            if (dest.getCoverUrl() != null) {
                update.setCoverUrl(dest.getCoverUrl());
                update.setCoverCreditName(dest.getCoverCreditName());
                update.setCoverCreditUrl(dest.getCoverCreditUrl());
            }
            update.setStartDate(dates.getStartDate());
            update.setEndDate(dates.getEndDate());
        }
        update.setDecision("confirmed");
        Trip trip = tripService.updateTrip(c.trip.getId(), update).orElseThrow();
        notifier.tripApproved(group, trip);
    }

    private void requireOpen(Ctx c) {
        requireNotConfirmed(c);
        if (!c.proposal.isOpen()) {
            throw new ProposalException(409, ProposalException.CLOSED, "La votazione è chiusa.");
        }
    }

    private static void requireNotConfirmed(Ctx c) {
        if (c.confirmed()) {
            throw new ProposalException(409, ProposalException.ALREADY_CONFIRMED, "Il viaggio è già stato creato.");
        }
    }

    private void requireManager(Ctx c, Group group, User me) {
        if (!canManage(c.trip, group, me.getId())) {
            throw new ProposalException(403, ProposalException.AUTHOR_ONLY,
                    "Solo chi ha creato la proposta può farlo.");
        }
    }

    /** Chi ha creato la proposta; se non è più nel gruppo (o manca), gli admin del gruppo. */
    static boolean canManage(Trip trip, Group group, String userId) {
        String author = trip.getProposedBy();
        if (author != null && GroupAccess.isMember(group, author)) return author.equals(userId);
        return GroupAccess.isAdmin(group, userId);
    }

    private static String chooserName(Ctx c, Group group) {
        String author = c.trip.getProposedBy();
        return group.getMembers().stream()
                .filter(m -> author != null && author.equals(m.getId()))
                .map(GroupMember::getName)
                .findFirst().orElse("");
    }

    /**
     * Membri che non hanno ancora votato: devono votare ogni tipo con almeno due opzioni (se nessun tipo ne ha due,
     * basta un voto qualsiasi).
     */
    private static List<String> pending(Ctx c, Group group) {
        List<String> required = ProposalOption.KINDS.stream().filter(k -> c.of(k).size() > 1).toList();
        List<String> out = new ArrayList<>();
        for (String member : memberIds(group)) {
            Set<String> kinds = c.votes.stream().filter(v -> v.getUserId().equals(member))
                    .map(ProposalVote::getKind).collect(Collectors.toSet());
            boolean voted = required.isEmpty() ? !kinds.isEmpty() : kinds.containsAll(required);
            if (!voted) out.add(member);
        }
        return out;
    }

    // ── Caricamento ──────────────────────────────────────────────────────────────────────────

    /**
     * Viaggio, votazione, opzioni e voti. Con {@code forUpdate} blocca prima la riga del viaggio; crea la votazione
     * delle proposte che non ce l'hanno ancora e chiude quella scaduta. 404 se il viaggio non è del gruppo o non è
     * (né è stato) una proposta.
     */
    private Ctx load(String tripId, Group group, boolean forUpdate) {
        if (forUpdate && !lockTrip(tripId)) throw notFound();
        Trip trip = tripService.getTrip(tripId).filter(t -> group.getId().equals(t.getGroupId())).orElseThrow(ProposalService::notFound);
        TripProposal proposal = proposals.findById(tripId).orElse(null);
        if (proposal == null) {
            if (!"proposal".equals(trip.getDecision()) || !forUpdate) throw notFound();
            return createLegacy(trip);
        }
        Ctx c = new Ctx(trip, proposal, new ArrayList<>(options.findByTripIdOrderByPositionAsc(tripId)),
                new ArrayList<>(votes.findByTripId(tripId)));
        syncLegacy(c);
        if (forUpdate && !c.confirmed() && proposal.isDue(now())) decide(c, group, TripProposal.REASON_DEADLINE, true);
        return c;
    }

    /** SELECT … FOR UPDATE sulla riga del viaggio; false se il viaggio non esiste. */
    private boolean lockTrip(String tripId) {
        return !em.createNativeQuery("SELECT id FROM trips WHERE id = ?1 FOR UPDATE")
                .setParameter(1, tripId).getResultList().isEmpty();
    }

    /**
     * Votazione di una proposta creata con le vecchie API (o prima della migrazione): aperta, senza scadenza, con
     * la meta e le date del viaggio come uniche opzioni; il «sì» attuale diventa un voto su entrambe.
     */
    private Ctx createLegacy(Trip trip) {
        Instant now = now();
        TripProposal p = proposals.save(TripProposal.builder()
                .tripId(trip.getId()).status(TripProposal.OPEN).createdAt(now).build());
        ProposalOption dest = ProposalOption.builder().id(newOptionId()).tripId(trip.getId())
                .kind(ProposalOption.DESTINATION).position(0).build();
        ProposalOption dates = ProposalOption.builder().id(newOptionId()).tripId(trip.getId())
                .kind(ProposalOption.DATES).position(0).build();
        copyFromTrip(trip, dest, dates);
        List<ProposalOption> opts = new ArrayList<>(options.saveAll(List.of(dest, dates)));
        List<ProposalVote> vs = new ArrayList<>();
        for (String voter : new HashSet<>(trip.getVotes())) {
            for (ProposalOption o : opts) {
                vs.add(votes.save(ProposalVote.builder().tripId(trip.getId()).kind(o.getKind()).userId(voter)
                        .optionId(o.getId()).votedAt(now).build()));
            }
        }
        return new Ctx(trip, p, opts, vs);
    }

    /**
     * Proposte senza scadenza con un'unica meta e un'unica data: le opzioni seguono il viaggio, che le schermate non
     * ancora migrate possono modificare con il PUT del viaggio.
     */
    private static void syncLegacy(Ctx c) {
        if (!c.legacy() || c.confirmed()) return;
        copyFromTrip(c.trip, c.of(ProposalOption.DESTINATION).get(0), c.of(ProposalOption.DATES).get(0));
    }

    private static void copyFromTrip(Trip trip, ProposalOption dest, ProposalOption dates) {
        setIfChanged(dest.getDestination(), trip.getDestination(), dest::setDestination);
        setIfChanged(dest.getCountry(), trip.getCountry(), dest::setCountry);
        setIfChanged(dest.getCountryCode(), trip.getCountryCode(), dest::setCountryCode);
        setIfChanged(dest.getDestinationPlaceId(), trip.getDestinationPlaceId(), dest::setDestinationPlaceId);
        setIfChanged(dest.getDestinationIntlName(), trip.getDestinationIntlName(), dest::setDestinationIntlName);
        setIfChanged(dest.getDestinationLat(), trip.getDestinationLat(), dest::setDestinationLat);
        setIfChanged(dest.getDestinationLng(), trip.getDestinationLng(), dest::setDestinationLng);
        setIfChanged(dest.getCoverUrl(), trip.getCoverUrl(), dest::setCoverUrl);
        setIfChanged(dest.getCoverCreditName(), trip.getCoverCreditName(), dest::setCoverCreditName);
        setIfChanged(dest.getCoverCreditUrl(), trip.getCoverCreditUrl(), dest::setCoverCreditUrl);
        setIfChanged(dates.getStartDate(), first10(trip.getStartDate()), dates::setStartDate);
        setIfChanged(dates.getEndDate(), first10(trip.getEndDate()), dates::setEndDate);
    }

    private static <T> void setIfChanged(T current, T value, java.util.function.Consumer<T> setter) {
        if (!Objects.equals(current, value)) setter.accept(value);
    }

    private static String first10(String s) {
        return s == null || s.length() <= 10 ? s : s.substring(0, 10);
    }

    // ── Vista ────────────────────────────────────────────────────────────────────────────────

    private ProposalView view(Ctx c, Group group, User me) {
        Set<String> members = memberIds(group);
        TripProposal p = c.proposal;
        List<OptionView> destViews = optionViews(c, ProposalOption.DESTINATION, members, me.getId());
        List<OptionView> dateViews = optionViews(c, ProposalOption.DATES, members, me.getId());
        List<String> pending = pending(c, group);
        String myDest = myVote(c, ProposalOption.DESTINATION, me.getId());
        String myDates = myVote(c, ProposalOption.DATES, me.getId());
        return new ProposalView(
                c.trip.getId(), c.trip.getGroupId(), c.trip.getTitle(), p.getStatus(), c.confirmed(),
                p.getDeadline(), p.getCreatedAt(), p.getClosedAt(), p.getClosedReason(), c.trip.getProposedBy(),
                canManage(c.trip, group, me.getId()) && !c.confirmed(),
                destViews, dateViews,
                tied(c, ProposalOption.DESTINATION, members), tied(c, ProposalOption.DATES, members),
                p.getWinnerDestinationId(), p.getWinnerDatesId(),
                members.size(), members.size() - pending.size(), pending,
                myDest, myDates, p.getLastReminderAt(), now());
    }

    private static List<OptionView> optionViews(Ctx c, String kind, Set<String> members, String me) {
        ProposalTally tally = ProposalTally.of(c.options, c.votes, kind, members);
        int max = tally.counts().values().stream().mapToInt(Integer::intValue).max().orElse(0);
        String winner = c.proposal.winnerOf(kind);
        return c.of(kind).stream().map(o -> {
            List<String> voters = tally.voters().getOrDefault(o.getId(), List.of());
            int count = voters.size();
            return new OptionView(o.getId(), o.getKind(), o.getPosition(),
                    o.getDestination(), o.getCountry(), o.getCountryCode(), o.getDestinationPlaceId(),
                    o.getDestinationIntlName(), o.getDestinationLat(), o.getDestinationLng(),
                    o.getCoverUrl(), o.getCoverCreditName(), o.getCoverCreditUrl(),
                    o.getStartDate(), o.getEndDate(),
                    count, List.copyOf(voters), voters.contains(me),
                    count > 0 && count == max, o.getId().equals(winner));
        }).toList();
    }

    /** Pareggio sul tipo: a votazione chiusa, nessuna vincente; aperta, più opzioni in testa con almeno un voto. */
    private static boolean tied(Ctx c, String kind, Set<String> members) {
        String status = c.proposal.getStatus();
        if (TripProposal.CLOSED.equals(status)) return c.proposal.winnerOf(kind) == null;
        if (TripProposal.DECIDED.equals(status)) return false;
        ProposalTally t = ProposalTally.of(c.options, c.votes, kind, members);
        return t.tied() && t.counts().getOrDefault(t.leaders().get(0), 0) > 0;
    }

    private static String myVote(Ctx c, String kind, String me) {
        return c.votes.stream().filter(v -> v.getKind().equals(kind) && v.getUserId().equals(me))
                .map(ProposalVote::getOptionId).findFirst().orElse(null);
    }

    // ── Utilità ──────────────────────────────────────────────────────────────────────────────

    private static Set<String> memberIds(Group group) {
        return group.getMembers().stream().map(GroupMember::getId).filter(Objects::nonNull).collect(Collectors.toSet());
    }

    /** Scadenza ISO-8601 con fuso, nel futuro e al massimo tra {@link #MAX_DEADLINE}. */
    static Instant deadline(String raw, Instant now) {
        if (raw == null || raw.isBlank()) throw ProposalException.invalid("deadline", "Indica fino a quando si vota.");
        Instant deadline;
        try {
            deadline = OffsetDateTime.parse(raw.trim()).toInstant();
        } catch (DateTimeParseException e) {
            try {
                deadline = Instant.parse(raw.trim());
            } catch (DateTimeParseException e2) {
                throw ProposalException.invalid("deadline", "Scadenza non valida: usa una data e ora ISO-8601 con fuso.");
            }
        }
        if (!deadline.isAfter(now)) throw ProposalException.invalid("deadline", "La scadenza deve essere nel futuro.");
        if (deadline.isAfter(now.plus(MAX_DEADLINE))) {
            throw ProposalException.invalid("deadline", "La scadenza può essere al massimo tra " + MAX_DEADLINE.toDays() + " giorni.");
        }
        return deadline;
    }

    private static String required(String value, String field, String message) {
        String v = trimmed(value);
        if (v == null) throw ProposalException.invalid(field, message);
        if (v.length() > MAX_TEXT) throw ProposalException.invalid(field, "Al massimo " + MAX_TEXT + " caratteri.");
        return v;
    }

    private static String trimmed(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    private static String newOptionId() {
        return "opt_" + UUID.randomUUID();
    }

    private static ProposalException notFound() {
        return new ProposalException(404, ProposalException.NOT_FOUND, "Proposta non trovata.");
    }
}
