package com.example.tripplanner.payment;

import com.example.tripplanner.model.Group;
import com.example.tripplanner.model.GroupMember;
import com.example.tripplanner.model.Trip;
import com.example.tripplanner.model.TripExpense;
import com.example.tripplanner.model.User;
import com.example.tripplanner.payment.BalanceCalculator.Transfer;
import com.example.tripplanner.payment.dto.PaymentDtos.BalanceView;
import com.example.tripplanner.payment.dto.PaymentDtos.BalancesView;
import com.example.tripplanner.payment.dto.PaymentDtos.DebtView;
import com.example.tripplanner.payment.dto.PaymentDtos.RemindAllResult;
import com.example.tripplanner.payment.dto.PaymentDtos.RemindResult;
import com.example.tripplanner.payment.dto.PaymentDtos.Skipped;
import com.example.tripplanner.proposal.ProposalClock;
import com.example.tripplanner.service.GroupPushNotifier;
import com.example.tripplanner.service.TripService;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Saldi del viaggio e promemoria di pagamento (#237): «Marco ti deve € 18 · Ricorda» e «Chiedi i soldi».
 *
 * <ul>
 *   <li>I debiti sono quelli semplificati mostrati dall'app (stesso calcolo, {@link BalanceCalculator}).</li>
 *   <li>Il promemoria lo chiede il creditore, solo a chi gli deve davvero dei soldi (409 altrimenti) ed è ancora nel
 *   gruppo; al massimo uno ogni 24 ore per (viaggio, creditore, debitore), come «Ricordaglielo» di #201 (429 con
 *   Retry-After). Il limite è nel database ({@code trip_payment_reminders}) e si applica con un unico
 *   {@code INSERT … ON CONFLICT DO UPDATE … WHERE}: due richieste insieme non inviano due push.</li>
 *   <li>Push nella categoria «Promemoria», dopo il commit; orologio delle votazioni (spostabile negli e2e).</li>
 * </ul>
 */
@Service
public class PaymentService {

    static final Duration REMINDER_INTERVAL = Duration.ofHours(24);

    private final TripService tripService;
    private final GroupPushNotifier notifier;
    private final ProposalClock clock;
    private final EntityManager em;

    public PaymentService(TripService tripService, GroupPushNotifier notifier, ProposalClock clock, EntityManager em) {
        this.tripService = tripService;
        this.notifier = notifier;
        this.clock = clock;
        this.em = em;
    }

    @Transactional(readOnly = true)
    public BalancesView balances(Trip trip, Group group, User me) {
        Instant now = clock.instant();
        List<TripExpense> expenses = tripService.getExpensesByTrip(trip.getId());
        Map<String, Long> balances = BalanceCalculator.balances(expenses);
        List<Transfer> transfers = BalanceCalculator.simplify(balances);
        Set<String> members = memberIds(group);
        Map<String, Instant> sent = lastReminders(trip.getId());

        long total = 0;
        long myPaid = 0;
        long myShare = 0;
        for (TripExpense e : expenses) {
            if ("settlement".equals(e.getType()) || e.getAmount() == null) continue;
            long amount = BalanceCalculator.toCents(e.getAmount());
            total += amount;
            if (me.getId().equals(e.getPaidBy())) myPaid += amount;
            Double share = e.getShares() == null ? null : e.getShares().get(me.getId());
            if (share != null) myShare += BalanceCalculator.toCents(share);
        }
        List<BalanceView> balanceViews = new ArrayList<>();
        for (String id : members) balanceViews.add(new BalanceView(id, balances.getOrDefault(id, 0L) / 100.0, false));
        balances.forEach((id, c) -> {
            if (!members.contains(id) && c != 0) balanceViews.add(new BalanceView(id, c / 100.0, true));
        });
        balanceViews.sort((a, b) -> Double.compare(b.balance(), a.balance()));

        List<DebtView> debts = transfers.stream().map(t -> {
            Instant last = sent.get(key(t.to(), t.from()));
            long wait = waitSeconds(last, now);
            boolean can = t.to().equals(me.getId()) && members.contains(t.from()) && wait == 0;
            return new DebtView(t.from(), t.to(), t.cents() / 100.0, last, can, wait);
        }).toList();
        long owedToMe = transfers.stream().filter(t -> t.to().equals(me.getId())).mapToLong(Transfer::cents).sum();
        int owedBy = (int) transfers.stream().filter(t -> t.to().equals(me.getId())).count();
        long iOwe = transfers.stream().filter(t -> t.from().equals(me.getId())).mapToLong(Transfer::cents).sum();
        long perPerson = members.isEmpty() ? 0 : Math.round((double) total / members.size());
        return new BalancesView(trip.getId(), currency(trip), total / 100.0, perPerson / 100.0, myPaid / 100.0,
                myShare / 100.0, balances.getOrDefault(me.getId(), 0L) / 100.0, owedToMe / 100.0, owedBy, iOwe / 100.0,
                balanceViews, debts, now);
    }

    /** «Ricorda»: promemoria a {@code debtorId}, che deve dei soldi all'utente. */
    @Transactional
    public RemindResult remind(Trip trip, Group group, User me, String debtorId) {
        String debtor = debtorId == null ? null : debtorId.trim();
        if (debtor == null || debtor.isEmpty()) throw invalid("Indica a chi ricordarlo.");
        if (debtor.equals(me.getId()) || !memberIds(group).contains(debtor)) throw invalid("Questa persona non è nel gruppo del viaggio.");
        Transfer t = owedToMe(trip, me).stream().filter(x -> x.from().equals(debtor)).findFirst()
                .orElseThrow(() -> new PaymentException(409, PaymentException.NOTHING_OWED, "Questa persona non ti deve niente.", "debtorId", 0));
        Instant now = clock.instant();
        Optional<Long> wait = claim(trip.getId(), me.getId(), debtor, now);
        if (wait.isPresent()) {
            throw new PaymentException(429, PaymentException.REMINDER_TOO_SOON,
                    "Gliel'hai già ricordato da poco: riprova domani.", null, wait.get());
        }
        notifier.paymentReminder(group, trip, me, debtor, t.cents(), currency(trip));
        return new RemindResult(debtor, t.cents() / 100.0, now);
    }

    /** «Chiedi i soldi»: promemoria a tutti quelli che devono dei soldi all'utente (salta chi è già stato avvisato). */
    @Transactional
    public RemindAllResult remindAll(Trip trip, Group group, User me) {
        Set<String> members = memberIds(group);
        List<Transfer> owed = owedToMe(trip, me).stream().filter(t -> members.contains(t.from())).toList();
        if (owed.isEmpty()) throw new PaymentException(409, PaymentException.NOTHING_OWED, "Nessuno ti deve dei soldi.", null, 0);
        Instant now = clock.instant();
        List<RemindResult> sent = new ArrayList<>();
        List<Skipped> skipped = new ArrayList<>();
        for (Transfer t : owed) {
            Optional<Long> wait = claim(trip.getId(), me.getId(), t.from(), now);
            if (wait.isPresent()) {
                skipped.add(new Skipped(t.from(), wait.get()));
                continue;
            }
            notifier.paymentReminder(group, trip, me, t.from(), t.cents(), currency(trip));
            sent.add(new RemindResult(t.from(), t.cents() / 100.0, now));
        }
        return new RemindAllResult(sent, skipped);
    }

    // ── Utilità ──────────────────────────────────────────────────────────────────────────────

    private List<Transfer> owedToMe(Trip trip, User me) {
        return BalanceCalculator.simplify(BalanceCalculator.balances(tripService.getExpensesByTrip(trip.getId()))).stream()
                .filter(t -> t.to().equals(me.getId())).toList();
    }

    /**
     * Registra il promemoria se l'ultimo è di almeno 24 ore fa (o non c'è), in modo atomico.
     *
     * @return vuoto se registrato (si può inviare), altrimenti i secondi da attendere
     */
    private Optional<Long> claim(String tripId, String creditor, String debtor, Instant now) {
        int rows = em.createNativeQuery("""
                        INSERT INTO trip_payment_reminders (trip_id, creditor_id, debtor_id, last_sent_at)
                        VALUES (?1, ?2, ?3, ?4)
                        ON CONFLICT (trip_id, creditor_id, debtor_id)
                        DO UPDATE SET last_sent_at = EXCLUDED.last_sent_at
                        WHERE trip_payment_reminders.last_sent_at <= ?5""")
                .setParameter(1, tripId).setParameter(2, creditor).setParameter(3, debtor)
                .setParameter(4, Timestamp.from(now)).setParameter(5, Timestamp.from(now.minus(REMINDER_INTERVAL)))
                .executeUpdate();
        if (rows > 0) return Optional.empty();
        Instant last = lastReminders(tripId).get(key(creditor, debtor));
        return Optional.of(Math.max(1, waitSeconds(last, now)));
    }

    @SuppressWarnings("unchecked")
    private Map<String, Instant> lastReminders(String tripId) {
        Map<String, Instant> out = new HashMap<>();
        List<Object[]> rows = em.createNativeQuery(
                        "SELECT creditor_id, debtor_id, last_sent_at FROM trip_payment_reminders WHERE trip_id = ?1")
                .setParameter(1, tripId).getResultList();
        rows.forEach(r -> out.put(key((String) r[0], (String) r[1]), instant(r[2])));
        return out;
    }

    private static long waitSeconds(Instant last, Instant now) {
        if (last == null) return 0;
        Instant next = last.plus(REMINDER_INTERVAL);
        return now.isBefore(next) ? Math.max(1, Duration.between(now, next).getSeconds()) : 0;
    }

    private static String key(String creditor, String debtor) {
        return creditor + "|" + debtor;
    }

    private static Instant instant(Object o) {
        if (o == null) return null;
        if (o instanceof Instant i) return i;
        if (o instanceof Timestamp t) return t.toInstant();
        if (o instanceof OffsetDateTime odt) return odt.toInstant();
        return Instant.parse(o.toString());
    }

    private static Set<String> memberIds(Group group) {
        return group.getMembers().stream().map(GroupMember::getId).filter(Objects::nonNull)
                .collect(Collectors.toCollection(java.util.LinkedHashSet::new));
    }

    private static String currency(Trip trip) {
        return trip.getCurrency() == null || trip.getCurrency().isBlank() ? "EUR" : trip.getCurrency();
    }

    private static PaymentException invalid(String message) {
        return new PaymentException(400, PaymentException.INVALID, message, "debtorId", 0);
    }
}
