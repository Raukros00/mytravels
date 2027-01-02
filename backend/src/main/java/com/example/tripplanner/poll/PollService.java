package com.example.tripplanner.poll;

import com.example.tripplanner.model.Group;
import com.example.tripplanner.model.GroupMember;
import com.example.tripplanner.model.Trip;
import com.example.tripplanner.model.TripPlaceToEat;
import com.example.tripplanner.model.User;
import com.example.tripplanner.poll.dto.PollDtos.ChooseRequest;
import com.example.tripplanner.poll.dto.PollDtos.CreatePollRequest;
import com.example.tripplanner.poll.dto.PollDtos.OptionRequest;
import com.example.tripplanner.poll.dto.PollDtos.OptionView;
import com.example.tripplanner.poll.dto.PollDtos.PollList;
import com.example.tripplanner.poll.dto.PollDtos.PollView;
import com.example.tripplanner.poll.dto.PollDtos.RemindResponse;
import com.example.tripplanner.poll.model.PollOption;
import com.example.tripplanner.poll.model.PollVote;
import com.example.tripplanner.poll.model.TripPoll;
import com.example.tripplanner.proposal.ProposalClock;
import com.example.tripplanner.proposal.ProposalTally;
import com.example.tripplanner.security.GroupAccess;
import com.example.tripplanner.service.GroupPushNotifier;
import com.example.tripplanner.service.GroupService;
import com.example.tripplanner.service.TripService;
import com.example.tripplanner.tripteam.TripTeamService;
import com.example.tripplanner.util.AppDates;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Voti dentro il viaggio (#235): posti del pasto («Cena di stasera») e sondaggi («Sintra o Cascais?»).
 *
 * <p>Stesse regole delle proposte di viaggio (#201), con lo stesso conteggio ({@link ProposalTally}) e lo stesso
 * orologio ({@link ProposalClock}, spostabile dagli e2e):
 * <ul>
 *   <li>votano i membri attuali del gruppo, un voto a testa modificabile finché il voto è aperto; i voti di chi esce
 *   non contano; chi non vota è astenuto (nessun quorum);</li>
 *   <li>alla scadenza il voto si chiude da solo (job ogni minuto, e comunque alla prima richiesta dopo la scadenza):
 *   vince l'opzione più votata; con un pareggio (anche a zero voti) o senza opzioni resta «chiuso» e sceglie chi l'ha
 *   creato (o lo riapre); push a tutti i membri;</li>
 *   <li>per il pasto il posto vincente diventa la tappa: giorno, pasto e orario del voto;</li>
 *   <li>senza una scadenza esplicita, il voto del pasto si chiude prima dell'orario della tappa secondo le regole del
 *   viaggio (#237: «Chiudi i voti in automatico», default due ore prima);</li>
 *   <li>chiudere prima, riaprire, scegliere in caso di pareggio ed eliminare spettano a chi ha creato il voto; se non
 *   è più nel gruppo, agli admin;</li>
 *   <li>concorrenza (#79): ogni modifica blocca la riga del voto ({@code SELECT … FOR UPDATE}); la creazione blocca la
 *   riga del viaggio (un solo voto aperto per pasto e giorno).</li>
 * </ul>
 * Notifiche (#98, categoria «Proposte e voti»): nuovo voto, nuova opzione, voto chiuso, promemoria («Ricordaglielo»,
 * al massimo una volta l'ora) e avviso automatico un'ora prima della scadenza a chi non ha votato. Le push partono
 * dopo il commit (PushService).
 */
@Service
public class PollService {

    static final int MAX_OPTIONS = 8;
    static final int MAX_TEXT = 255;
    static final int MAX_TRIP_DAYS = 60;
    static final Duration MAX_DEADLINE = Duration.ofDays(180);
    static final Duration REMINDER_INTERVAL = Duration.ofHours(1);
    static final Duration DUE_SOON = Duration.ofHours(1);
    static final Set<String> MEALS = Set.of("breakfast", "lunch", "dinner", "aperitivo", "snack");

    private final TripPollRepository polls;
    private final PollOptionRepository options;
    private final PollVoteRepository votes;
    private final TripService tripService;
    private final GroupService groupService;
    private final GroupPushNotifier notifier;
    private final ProposalClock clock;
    private final TripTeamService team;
    private final EntityManager em;

    public PollService(TripPollRepository polls, PollOptionRepository options, PollVoteRepository votes,
                       TripService tripService, GroupService groupService, GroupPushNotifier notifier,
                       ProposalClock clock, TripTeamService team, EntityManager em) {
        this.polls = polls;
        this.options = options;
        this.votes = votes;
        this.tripService = tripService;
        this.groupService = groupService;
        this.notifier = notifier;
        this.clock = clock;
        this.team = team;
        this.em = em;
    }

    /** Ora ai microsecondi, come la salva Postgres: la risposta che chiude e le letture dopo danno lo stesso istante. */
    Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MICROS);
    }

    /** Stato di un voto caricato (sotto lock per le modifiche). */
    private static final class Ctx {
        final Trip trip;
        final TripPoll poll;
        final List<PollOption> options;
        final List<PollVote> votes;

        Ctx(Trip trip, TripPoll poll, List<PollOption> options, List<PollVote> votes) {
            this.trip = trip;
            this.poll = poll;
            this.options = options;
            this.votes = votes;
        }

        Optional<PollOption> option(String id) {
            return options.stream().filter(o -> o.getId().equals(id)).findFirst();
        }

        Optional<PollVote> voteOf(String userId) {
            return votes.stream().filter(v -> v.getUserId().equals(userId)).findFirst();
        }
    }

    // ── Creazione ────────────────────────────────────────────────────────────────────────────

    @Transactional
    public PollView create(Trip trip, Group group, User me, CreatePollRequest req) {
        if (req == null) throw PollException.invalid(null, "Richiesta mancante.");
        String kind = req.kind() == null ? null : req.kind().trim().toLowerCase(Locale.ROOT);
        if (kind == null || !TripPoll.KINDS.contains(kind)) throw PollException.invalid("kind", "Tipo non valido: meal o poll.");
        boolean meal = TripPoll.MEAL.equals(kind);
        lockTrip(trip.getId());

        Integer day = req.day();
        if (day != null && (day < 1 || day > dayCount(trip))) throw PollException.invalid("day", "Il viaggio non ha il giorno " + day + ".");
        String mealName = null;
        String startTime = null;
        if (meal) {
            if (day == null) throw PollException.invalid("day", "Indica il giorno del pasto.");
            mealName = req.meal() == null ? null : req.meal().trim().toLowerCase(Locale.ROOT);
            if (mealName == null || !MEALS.contains(mealName)) {
                throw PollException.invalid("meal", "Pasto non valido: breakfast, lunch, dinner, aperitivo o snack.");
            }
            startTime = time(req.startTime());
            if (polls.existsByTripIdAndKindAndDayAndMealAndStatus(trip.getId(), TripPoll.MEAL, day, mealName, TripPoll.OPEN)) {
                throw new PollException(409, PollException.MEAL_ALREADY_OPEN, "C'è già un voto aperto per questo pasto.");
            }
        }
        String title = trimmed(req.title());
        if (title == null && meal) title = mealTitle(mealName);
        if (title == null) throw PollException.invalid("title", "Scrivi la domanda del sondaggio.");
        if (title.length() > MAX_TEXT) throw PollException.invalid("title", "Al massimo " + MAX_TEXT + " caratteri.");

        Instant now = now();
        Instant deadline = trimmed(req.deadline()) != null
                ? deadline(req.deadline(), now)
                : defaultDeadline(trip, meal, day, startTime, now);

        List<OptionRequest> requested = req.options() == null ? List.of() : req.options();
        int min = meal ? 0 : 2;
        if (requested.size() < min || requested.size() > MAX_OPTIONS) {
            throw PollException.invalid("options", meal
                    ? "Al massimo " + MAX_OPTIONS + " posti."
                    : "Aggiungi da 2 a " + MAX_OPTIONS + " opzioni.");
        }

        TripPoll poll = TripPoll.builder()
                .id("poll_" + UUID.randomUUID()).tripId(trip.getId()).kind(kind).title(title)
                .day(day).meal(mealName).startTime(startTime)
                .status(TripPoll.OPEN).deadline(deadline).createdBy(me.getId()).createdAt(now)
                .build();
        Ctx c = new Ctx(trip, poll, new ArrayList<>(), new ArrayList<>());
        for (OptionRequest o : requested) {
            PollOption built = buildOption(c, o, me.getId(), now);
            if (built == null) throw PollException.invalid("options", "Opzione ripetuta.");
            c.options.add(built);
        }
        polls.save(poll);
        options.saveAll(c.options);
        // #237 «Avvisami quando qualcuno propone»: regola del viaggio.
        if (team.rulesOf(trip.getId()).notifyOnProposals()) notifier.pollCreated(group, trip, poll.getId(), title, deadline, me);
        return view(c, group, me);
    }

    // ── Lettura ──────────────────────────────────────────────────────────────────────────────

    /** I voti del viaggio (i più vecchi prima); quelli scaduti si chiudono prima di rispondere. */
    @Transactional
    public PollList list(Trip trip, Group group, User me, String status) {
        String filter = status == null || status.isBlank() ? "all" : status.trim().toLowerCase(Locale.ROOT);
        if (!Set.of("all", "open", "closed").contains(filter)) throw PollException.invalid("status", "Filtro non valido: all, open o closed.");
        Instant now = now();
        for (TripPoll p : polls.findByTripIdOrderByCreatedAtAsc(trip.getId())) {
            if (p.isDue(now)) closeDueLocked(p.getId(), trip.getId());
        }
        List<TripPoll> all = polls.findByTripIdOrderByCreatedAtAsc(trip.getId());
        List<String> ids = all.stream().map(TripPoll::getId).toList();
        Map<String, List<PollOption>> optsByPoll = ids.isEmpty() ? Map.of() : options.findByPollIdInOrderByPositionAscCreatedAtAsc(ids)
                .stream().collect(Collectors.groupingBy(PollOption::getPollId, LinkedHashMap::new, Collectors.toList()));
        Map<String, List<PollVote>> votesByPoll = ids.isEmpty() ? Map.of() : votes.findByPollIdIn(ids)
                .stream().collect(Collectors.groupingBy(PollVote::getPollId));
        List<PollView> views = all.stream()
                .filter(p -> switch (filter) {
                    case "open" -> p.isOpen();
                    case "closed" -> !p.isOpen();
                    default -> true;
                })
                .map(p -> view(new Ctx(trip, p, new ArrayList<>(optsByPoll.getOrDefault(p.getId(), List.of())),
                        new ArrayList<>(votesByPoll.getOrDefault(p.getId(), List.of()))), group, me))
                .toList();
        int waiting = (int) views.stream().filter(v -> TripPoll.OPEN.equals(v.status()) && v.myOptionId() == null && !v.options().isEmpty()).count();
        return new PollList(views, waiting);
    }

    @Transactional
    public PollView get(Trip trip, Group group, User me, String pollId) {
        return view(load(trip, group, pollId, true), group, me);
    }

    // ── Voto ─────────────────────────────────────────────────────────────────────────────────

    /** Vota (o cambia voto). */
    @Transactional(noRollbackFor = PollException.class)
    public PollView vote(Trip trip, Group group, User me, String pollId, String optionId) {
        Ctx c = load(trip, group, pollId, true);
        requireOpen(c);
        if (trimmed(optionId) == null) throw PollException.invalid("optionId", "Indica l'opzione da votare.");
        PollOption o = c.option(optionId).orElseThrow(() -> new PollException(400, PollException.OPTION_NOT_FOUND,
                "Opzione non trovata in questo voto.", "optionId", 0));
        Instant now = now();
        Optional<PollVote> existing = c.voteOf(me.getId());
        if (existing.isEmpty()) {
            c.votes.add(votes.save(PollVote.builder().pollId(pollId).userId(me.getId()).optionId(o.getId()).votedAt(now).build()));
        } else if (!existing.get().getOptionId().equals(o.getId())) {
            existing.get().setOptionId(o.getId());
            existing.get().setVotedAt(now);
        }
        return view(c, group, me);
    }

    /** Ritira il proprio voto (idempotente). */
    @Transactional(noRollbackFor = PollException.class)
    public PollView withdraw(Trip trip, Group group, User me, String pollId) {
        Ctx c = load(trip, group, pollId, true);
        requireOpen(c);
        c.voteOf(me.getId()).ifPresent(v -> {
            votes.delete(v);
            c.votes.remove(v);
        });
        return view(c, group, me);
    }

    // ── Opzioni ──────────────────────────────────────────────────────────────────────────────

    /** Nuova opzione (qualsiasi membro, finché si vota): un posto del Food per il pasto, un testo per il sondaggio. */
    @Transactional(noRollbackFor = PollException.class)
    public PollView addOption(Trip trip, Group group, User me, String pollId, OptionRequest req) {
        Ctx c = load(trip, group, pollId, true);
        requireOpen(c);
        if (req == null) throw PollException.invalid(null, "Richiesta mancante.");
        if (c.options.size() >= MAX_OPTIONS) {
            throw new PollException(409, PollException.TOO_MANY_OPTIONS, "Al massimo " + MAX_OPTIONS + " opzioni.");
        }
        PollOption built = buildOption(c, req, me.getId(), now());
        if (built == null) throw new PollException(409, PollException.OPTION_DUPLICATE, "Questa opzione c'è già.");
        built.setPosition(c.options.stream().mapToInt(PollOption::getPosition).max().orElse(-1) + 1);
        c.options.add(options.save(built));
        if (team.rulesOf(trip.getId()).notifyOnProposals()) {
            notifier.pollOptionAdded(group, trip, pollId, c.poll.getTitle(), optionName(c, built), me);
        }
        return view(c, group, me);
    }

    /** Toglie un'opzione (chi l'ha proposta o chi gestisce il voto, finché si vota); i suoi voti si perdono. */
    @Transactional(noRollbackFor = PollException.class)
    public PollView removeOption(Trip trip, Group group, User me, String pollId, String optionId) {
        Ctx c = load(trip, group, pollId, true);
        requireOpen(c);
        PollOption o = c.option(optionId).orElseThrow(() -> new PollException(404, PollException.OPTION_NOT_FOUND, "Opzione non trovata in questo voto."));
        if (!o.getProposedBy().equals(me.getId()) && !canManage(c.poll, group, me.getId())) {
            throw new PollException(403, PollException.OPTION_FORBIDDEN, "Solo chi l'ha proposta o chi ha creato il voto può toglierla.");
        }
        List<PollVote> onIt = c.votes.stream().filter(v -> v.getOptionId().equals(optionId)).toList();
        votes.deleteAll(onIt);
        c.votes.removeAll(onIt);
        options.delete(o);
        c.options.remove(o);
        return view(c, group, me);
    }

    // ── Chiusura, riapertura, scelta, promemoria, eliminazione ───────────────────────────────

    @Transactional(noRollbackFor = PollException.class)
    public PollView close(Trip trip, Group group, User me, String pollId) {
        Ctx c = load(trip, group, pollId, true);
        requireManager(c, group, me);
        requireOpen(c);
        decide(c, group, TripPoll.REASON_MANUAL, true);
        return view(c, group, me);
    }

    /**
     * Riapre un voto chiuso con un pareggio (o senza opzioni), con una nuova scadenza; i voti restano. Un voto già
     * deciso non si riapre: per il pasto il posto vincente è già nell'itinerario.
     */
    @Transactional(noRollbackFor = PollException.class)
    public PollView reopen(Trip trip, Group group, User me, String pollId, String rawDeadline) {
        Ctx c = load(trip, group, pollId, true);
        requireManager(c, group, me);
        if (c.poll.isOpen()) throw new PollException(409, PollException.STILL_OPEN, "Il voto è ancora aperto.");
        if (TripPoll.DECIDED.equals(c.poll.getStatus())) {
            throw new PollException(409, PollException.ALREADY_DECIDED, "Il voto è già deciso.");
        }
        Instant now = now();
        Instant deadline = trimmed(rawDeadline) != null
                ? deadline(rawDeadline, now)
                : defaultDeadline(trip, c.poll.isMeal(), c.poll.getDay(), c.poll.getStartTime(), now);
        TripPoll p = c.poll;
        p.setStatus(TripPoll.OPEN);
        p.setDeadline(deadline);
        p.setClosedAt(null);
        p.setClosedReason(null);
        p.setWinnerOptionId(null);
        p.setDueSoonNotifiedAt(null);
        return view(c, group, me);
    }

    /** Risolve il pareggio: una delle opzioni in testa diventa la vincente (per il pasto, la tappa). */
    @Transactional(noRollbackFor = PollException.class)
    public PollView choose(Trip trip, Group group, User me, String pollId, ChooseRequest req) {
        Ctx c = load(trip, group, pollId, true);
        requireManager(c, group, me);
        if (c.poll.isOpen()) throw new PollException(409, PollException.STILL_OPEN, "Il voto è ancora aperto.");
        if (!TripPoll.CLOSED.equals(c.poll.getStatus())) throw new PollException(409, PollException.NOT_TIED, "Non c'è un pareggio da risolvere.");
        String pick = req == null ? null : trimmed(req.optionId());
        List<String> leaders = tally(c, group).leaders();
        if (pick == null || !leaders.contains(pick)) {
            throw new PollException(400, PollException.CHOICE_INVALID, "Scegli una delle opzioni a pari merito.", "optionId", 0);
        }
        c.poll.setWinnerOptionId(pick);
        c.poll.setStatus(TripPoll.DECIDED);
        applyWinner(c);
        notifier.pollClosed(group, trip, pollId, c.poll.getTitle(), optionName(c, c.option(pick).orElseThrow()), null);
        return view(c, group, me);
    }

    /** Ricorda di votare ai membri che non l'hanno ancora fatto (al massimo una volta l'ora per voto). */
    @Transactional(noRollbackFor = PollException.class)
    public RemindResponse remind(Trip trip, Group group, User me, String pollId) {
        Ctx c = load(trip, group, pollId, true);
        requireOpen(c);
        Instant now = now();
        Instant last = c.poll.getLastReminderAt();
        if (last != null && now.isBefore(last.plus(REMINDER_INTERVAL))) {
            long wait = Math.max(1, Duration.between(now, last.plus(REMINDER_INTERVAL)).getSeconds());
            throw new PollException(429, PollException.REMINDER_TOO_SOON, "Promemoria già inviato: riprova più tardi.", null, wait);
        }
        List<String> recipients = pending(c, group).stream().filter(id -> !id.equals(me.getId())).toList();
        if (recipients.isEmpty()) return new RemindResponse(0, last);
        c.poll.setLastReminderAt(now);
        notifier.pollReminder(group, trip, pollId, c.poll.getTitle(), me, recipients, c.poll.getDeadline());
        return new RemindResponse(recipients.size(), now);
    }

    /** Elimina il voto con opzioni e voti (chi l'ha creato); il posto già scelto resta nell'itinerario. */
    @Transactional(noRollbackFor = PollException.class)
    public void delete(Trip trip, Group group, User me, String pollId) {
        Ctx c = load(trip, group, pollId, true);
        requireManager(c, group, me);
        em.flush();
        em.clear();
        em.createNativeQuery("DELETE FROM trip_polls WHERE id = ?1").setParameter(1, pollId).executeUpdate();
    }

    // ── Chiusura automatica e avviso di scadenza (job) ───────────────────────────────────────

    @Transactional(readOnly = true)
    public List<String> dueIds() {
        return polls.findByStatusAndDeadlineLessThanEqual(TripPoll.OPEN, now()).stream().map(TripPoll::getId).toList();
    }

    @Transactional(readOnly = true)
    public List<String> dueSoonIds() {
        Instant now = now();
        return polls.findByStatusAndDueSoonNotifiedAtIsNullAndDeadlineLessThanEqual(TripPoll.OPEN, now.plus(DUE_SOON)).stream()
                .filter(p -> p.getDeadline().isAfter(now))
                .map(TripPoll::getId).toList();
    }

    /** Chiude il voto se è scaduto (ricontrollando sotto lock). true se l'ha chiuso questa chiamata. */
    @Transactional
    public boolean closeIfDue(String pollId) {
        Optional<TripPoll> p = polls.findById(pollId);
        return p.isPresent() && closeDueLocked(pollId, p.get().getTripId());
    }

    /** Avviso «voto in scadenza» (una volta per voto) a chi non ha ancora votato. true se è stato segnato ora. */
    @Transactional
    public boolean warnIfDueSoon(String pollId) {
        if (!lockPoll(pollId, null)) return false;
        em.clear();
        TripPoll p = polls.findById(pollId).orElse(null);
        Instant now = now();
        if (p == null || !p.isOpen() || p.getDueSoonNotifiedAt() != null || !p.getDeadline().isAfter(now)
                || p.getDeadline().isAfter(now.plus(DUE_SOON))) return false;
        Optional<Trip> trip = tripService.getTrip(p.getTripId());
        Optional<Group> group = trip.flatMap(t -> groupService.getGroup(t.getGroupId()));
        if (group.isEmpty()) return false;
        p.setDueSoonNotifiedAt(now);
        Ctx c = new Ctx(trip.get(), p, new ArrayList<>(options.findByPollIdOrderByPositionAscCreatedAtAsc(pollId)),
                new ArrayList<>(votes.findByPollId(pollId)));
        List<String> recipients = pending(c, group.get());
        if (!recipients.isEmpty() && !c.options.isEmpty()) {
            notifier.pollReminder(group.get(), trip.get(), pollId, p.getTitle(), null, recipients, p.getDeadline());
        }
        return true;
    }

    private boolean closeDueLocked(String pollId, String tripId) {
        if (!lockPoll(pollId, tripId)) return false;
        TripPoll p = polls.findById(pollId).orElse(null);
        if (p == null) return false;
        em.refresh(p);
        if (!p.isDue(now())) return false;
        Optional<Trip> trip = tripService.getTrip(tripId);
        Optional<Group> group = trip.flatMap(t -> groupService.getGroup(t.getGroupId()));
        if (group.isEmpty()) return false;
        Ctx c = new Ctx(trip.get(), p, new ArrayList<>(options.findByPollIdOrderByPositionAscCreatedAtAsc(pollId)),
                new ArrayList<>(votes.findByPollId(pollId)));
        decide(c, group.get(), TripPoll.REASON_DEADLINE, true);
        return true;
    }

    // ── Regole ───────────────────────────────────────────────────────────────────────────────

    /** Chiude il voto: vince l'unica opzione in testa; con un pareggio o senza opzioni resta «chiuso». */
    private void decide(Ctx c, Group group, String reason, boolean notify) {
        ProposalTally t = tally(c, group);
        String winner = c.options.isEmpty() ? null : t.winner();
        TripPoll p = c.poll;
        p.setWinnerOptionId(winner);
        p.setStatus(winner != null ? TripPoll.DECIDED : TripPoll.CLOSED);
        p.setClosedAt(now());
        p.setClosedReason(reason);
        if (winner != null) applyWinner(c);
        if (!notify) return;
        notifier.pollClosed(group, c.trip, p.getId(), p.getTitle(),
                winner == null ? null : optionName(c, c.option(winner).orElseThrow()),
                winner == null ? chooserName(p, group) : null);
    }

    /**
     * Pasto deciso: il posto vincente diventa la tappa del giorno e del pasto del voto, all'orario indicato (la fine,
     * se non è più dopo l'inizio, si toglie); torna «da fare» e si posiziona in base all'orario.
     */
    private void applyWinner(Ctx c) {
        if (!c.poll.isMeal() || c.poll.getWinnerOptionId() == null) return;
        String placeId = c.option(c.poll.getWinnerOptionId()).map(PollOption::getPlaceId).orElse(null);
        if (placeId == null) return;
        em.flush();
        String time = c.poll.getStartTime();
        var q = time == null
                ? em.createNativeQuery("""
                        UPDATE trip_places_to_eat SET assigned_day = ?1, assigned_meal = ?2, day_order = NULL, is_skipped = FALSE
                        WHERE id = ?3 AND trip_id = ?4""")
                : em.createNativeQuery("""
                        UPDATE trip_places_to_eat SET assigned_day = ?1, assigned_meal = ?2, day_order = NULL, is_skipped = FALSE,
                               start_time = ?5, end_time = CASE WHEN end_time > ?5 THEN end_time ELSE NULL END
                        WHERE id = ?3 AND trip_id = ?4""").setParameter(5, time);
        q.setParameter(1, c.poll.getDay()).setParameter(2, c.poll.getMeal()).setParameter(3, placeId)
                .setParameter(4, c.trip.getId()).executeUpdate();
    }

    private ProposalTally tally(Ctx c, Group group) {
        Map<String, String> byUser = new LinkedHashMap<>();
        c.votes.forEach(v -> byUser.put(v.getUserId(), v.getOptionId()));
        return ProposalTally.count(c.options.stream().map(PollOption::getId).toList(), byUser, memberIds(group));
    }

    private void requireOpen(Ctx c) {
        if (!c.poll.isOpen()) throw new PollException(409, PollException.CLOSED, "Il voto è chiuso.");
    }

    private void requireManager(Ctx c, Group group, User me) {
        if (!canManage(c.poll, group, me.getId())) {
            throw new PollException(403, PollException.AUTHOR_ONLY, "Solo chi ha creato il voto può farlo.");
        }
    }

    /** Chi ha creato il voto; se non è più nel gruppo, gli admin del gruppo. */
    static boolean canManage(TripPoll poll, Group group, String userId) {
        String author = poll.getCreatedBy();
        if (author != null && GroupAccess.isMember(group, author)) return author.equals(userId);
        return GroupAccess.isAdmin(group, userId);
    }

    private static String chooserName(TripPoll poll, Group group) {
        return group.getMembers().stream()
                .filter(m -> poll.getCreatedBy().equals(m.getId()))
                .map(GroupMember::getName)
                .findFirst().orElse("");
    }

    private static List<String> pending(Ctx c, Group group) {
        Set<String> voted = c.votes.stream().map(PollVote::getUserId).collect(Collectors.toSet());
        return group.getMembers().stream().map(GroupMember::getId).filter(Objects::nonNull)
                .filter(id -> !voted.contains(id)).toList();
    }

    /** Opzione validata, o null se è già tra quelle del voto. */
    private PollOption buildOption(Ctx c, OptionRequest o, String userId, Instant now) {
        if (o == null) throw PollException.invalid("options", "Opzione mancante.");
        PollOption.PollOptionBuilder b = PollOption.builder().id("pollopt_" + UUID.randomUUID()).pollId(c.poll.getId())
                .position(c.options.size()).proposedBy(userId).createdAt(now);
        if (c.poll.isMeal()) {
            String placeId = trimmed(o.placeId());
            if (placeId == null) throw PollException.invalid("placeId", "Indica il posto da proporre.");
            boolean ofTrip = c.trip.getPlacesToEat().stream().anyMatch(p -> placeId.equals(p.getId()));
            if (!ofTrip) throw new PollException(400, PollException.PLACE_NOT_FOUND, "Posto non trovato in questo viaggio.", "placeId", 0);
            if (c.options.stream().anyMatch(x -> placeId.equals(x.getPlaceId()))) return null;
            return b.placeId(placeId).build();
        }
        String label = trimmed(o.label());
        if (label == null) throw PollException.invalid("label", "Scrivi l'opzione.");
        if (label.length() > MAX_TEXT) throw PollException.invalid("label", "Al massimo " + MAX_TEXT + " caratteri.");
        if (c.options.stream().anyMatch(x -> x.getLabel() != null && x.getLabel().equalsIgnoreCase(label))) return null;
        return b.label(label).build();
    }

    private static String optionName(Ctx c, PollOption o) {
        if (o.getPlaceId() == null) return o.getLabel();
        return c.trip.getPlacesToEat().stream().filter(p -> o.getPlaceId().equals(p.getId()))
                .map(TripPlaceToEat::getName).filter(Objects::nonNull).findFirst().orElse("?");
    }

    // ── Caricamento ──────────────────────────────────────────────────────────────────────────

    /** Il voto del viaggio; con {@code forUpdate} blocca la riga e chiude il voto scaduto. 404 se non è del viaggio. */
    private Ctx load(Trip trip, Group group, String pollId, boolean forUpdate) {
        if (forUpdate && !lockPoll(pollId, trip.getId())) throw notFound();
        TripPoll poll = polls.findById(pollId).filter(p -> trip.getId().equals(p.getTripId())).orElseThrow(PollService::notFound);
        if (forUpdate) em.refresh(poll);
        Ctx c = new Ctx(trip, poll, new ArrayList<>(options.findByPollIdOrderByPositionAscCreatedAtAsc(pollId)),
                new ArrayList<>(votes.findByPollId(pollId)));
        if (forUpdate && poll.isDue(now())) decide(c, group, TripPoll.REASON_DEADLINE, true);
        return c;
    }

    /** SELECT … FOR UPDATE sulla riga del voto (del viaggio indicato, se non null); false se non esiste. */
    private boolean lockPoll(String pollId, String tripId) {
        var q = tripId == null
                ? em.createNativeQuery("SELECT id FROM trip_polls WHERE id = ?1 FOR UPDATE").setParameter(1, pollId)
                : em.createNativeQuery("SELECT id FROM trip_polls WHERE id = ?1 AND trip_id = ?2 FOR UPDATE")
                        .setParameter(1, pollId).setParameter(2, tripId);
        return !q.getResultList().isEmpty();
    }

    private void lockTrip(String tripId) {
        em.createNativeQuery("SELECT id FROM trips WHERE id = ?1 FOR UPDATE").setParameter(1, tripId).getResultList();
    }

    // ── Vista ────────────────────────────────────────────────────────────────────────────────

    private PollView view(Ctx c, Group group, User me) {
        TripPoll p = c.poll;
        ProposalTally t = tally(c, group);
        int max = t.counts().values().stream().mapToInt(Integer::intValue).max().orElse(0);
        List<OptionView> opts = c.options.stream().map(o -> {
            List<String> voters = t.voters().getOrDefault(o.getId(), List.of());
            return new OptionView(o.getId(), o.getPosition(), o.getLabel(), o.getPlaceId(),
                    o.getPlaceId() == null ? null : optionName(c, o), o.getProposedBy(), voters.size(),
                    List.copyOf(voters), voters.contains(me.getId()), !voters.isEmpty() && voters.size() == max,
                    o.getId().equals(p.getWinnerOptionId()));
        }).toList();
        boolean tied = switch (p.getStatus()) {
            case TripPoll.CLOSED -> true;
            case TripPoll.DECIDED -> false;
            default -> t.tied() && max > 0;
        };
        List<String> pending = pending(c, group);
        int members = memberIds(group).size();
        String mine = c.voteOf(me.getId()).map(PollVote::getOptionId).orElse(null);
        return new PollView(p.getId(), p.getTripId(), p.getKind(), p.getTitle(), p.getDay(), dateOf(c.trip, p.getDay()),
                p.getMeal(), p.getStartTime(), p.getStatus(), p.getDeadline(), p.getCreatedBy(), p.getCreatedAt(),
                p.getClosedAt(), p.getClosedReason(), canManage(p, group, me.getId()), opts, tied, p.getWinnerOptionId(),
                members, members - pending.size(), pending, mine, p.getLastReminderAt(), now());
    }

    // ── Utilità ──────────────────────────────────────────────────────────────────────────────

    private static Set<String> memberIds(Group group) {
        return group.getMembers().stream().map(GroupMember::getId).filter(Objects::nonNull).collect(Collectors.toSet());
    }

    /**
     * Senza scadenza: per il pasto con l'orario della tappa, se la regola del viaggio «Chiudi i voti in automatico» è
     * attiva (#237, default due ore prima); altrimenti va indicata.
     */
    private Instant defaultDeadline(Trip trip, boolean meal, Integer day, String startTime, Instant now) {
        TripTeamService.Rules rules = team.rulesOf(trip.getId());
        if (!meal || startTime == null || dateOf(trip, day) == null || !rules.autoCloseVotes()) {
            throw PollException.invalid("deadline", "Indica fino a quando si vota.");
        }
        Instant stop = LocalDate.parse(dateOf(trip, day)).atTime(LocalTime.parse(startTime)).atZone(AppDates.ZONE).toInstant();
        Instant deadline = stop.minus(Duration.ofHours(rules.autoCloseHours()));
        if (!deadline.isAfter(now)) {
            throw PollException.invalid("deadline", "La tappa è troppo vicina per la chiusura automatica: indica fino a quando si vota.");
        }
        if (deadline.isAfter(now.plus(MAX_DEADLINE))) {
            throw PollException.invalid("deadline", "La scadenza può essere al massimo tra " + MAX_DEADLINE.toDays() + " giorni.");
        }
        return deadline;
    }

    /** Scadenza ISO-8601 con fuso, nel futuro e al massimo tra {@link #MAX_DEADLINE}. */
    static Instant deadline(String raw, Instant now) {
        Instant deadline;
        try {
            deadline = OffsetDateTime.parse(raw.trim()).toInstant();
        } catch (DateTimeParseException e) {
            try {
                deadline = Instant.parse(raw.trim());
            } catch (DateTimeParseException e2) {
                throw PollException.invalid("deadline", "Scadenza non valida: usa una data e ora ISO-8601 con fuso.");
            }
        }
        if (!deadline.isAfter(now)) throw PollException.invalid("deadline", "La scadenza deve essere nel futuro.");
        if (deadline.isAfter(now.plus(MAX_DEADLINE))) {
            throw PollException.invalid("deadline", "La scadenza può essere al massimo tra " + MAX_DEADLINE.toDays() + " giorni.");
        }
        return deadline;
    }

    private static String time(String raw) {
        String t = trimmed(raw);
        if (t == null) return null;
        if (!t.matches("([01]\\d|2[0-3]):[0-5]\\d")) throw PollException.invalid("startTime", "Orario non valido: usa HH:mm.");
        return t;
    }

    /** Data del giorno {@code day} del viaggio, o null se manca il giorno o le date non si leggono. */
    static String dateOf(Trip trip, Integer day) {
        if (day == null || trip.getStartDate() == null) return null;
        try {
            return LocalDate.parse(first10(trip.getStartDate())).plusDays(day - 1L).toString();
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static int dayCount(Trip trip) {
        try {
            long days = ChronoUnit.DAYS.between(LocalDate.parse(first10(trip.getStartDate())), LocalDate.parse(first10(trip.getEndDate()))) + 1;
            return (int) Math.max(1, Math.min(days, MAX_TRIP_DAYS));
        } catch (RuntimeException e) {
            return MAX_TRIP_DAYS;
        }
    }

    private static String first10(String s) {
        return s == null || s.length() <= 10 ? s : s.substring(0, 10);
    }

    private static String mealTitle(String meal) {
        return switch (meal) {
            case "breakfast" -> "Colazione";
            case "lunch" -> "Pranzo";
            case "aperitivo" -> "Aperitivo";
            case "snack" -> "Merenda";
            default -> "Cena";
        };
    }

    private static String trimmed(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    private static PollException notFound() {
        return new PollException(404, PollException.NOT_FOUND, "Voto non trovato.");
    }
}
