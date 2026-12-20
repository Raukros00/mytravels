package com.example.tripplanner.tripteam;

import com.example.tripplanner.model.Group;
import com.example.tripplanner.model.GroupMember;
import com.example.tripplanner.model.Trip;
import com.example.tripplanner.model.TripExpense;
import com.example.tripplanner.model.User;
import com.example.tripplanner.security.GroupAccess;
import com.example.tripplanner.tripteam.dto.TripTeamDtos;
import com.example.tripplanner.tripteam.dto.TripTeamDtos.CrewMember;
import com.example.tripplanner.tripteam.dto.TripTeamDtos.CrewView;
import com.example.tripplanner.tripteam.dto.TripTeamDtos.RulesView;
import com.example.tripplanner.tripteam.dto.TripTeamDtos.UpdateRulesRequest;
import com.example.tripplanner.tripteam.model.TripRules;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Ruoli e regole del viaggio (#237).
 *
 * <p><b>Ruoli</b>: ricavati dai dati, non salvati.
 * <ul>
 *   <li>«Organizza il viaggio» ({@code organizer}): chi ha creato il viaggio ({@code trips.created_by}), se è ancora
 *   nel gruppo. I viaggi creati prima di questa versione lo hanno solo se nati come proposta.</li>
 *   <li>«Tiene i conti» ({@code treasurer}): il membro che ha pagato di più (rimborsi esclusi); nessuno con un
 *   pareggio in testa o senza spese.</li>
 * </ul>
 *
 * <p><b>Regole</b>: per viaggio, con i default quando non sono mai state modificate; le leggono tutti i membri, le
 * cambiano gli admin del gruppo e l'organizzatore (403 {@code TRIP_RULES_FORBIDDEN} agli altri). La modifica blocca la
 * riga delle regole, così due modifiche di campi diversi non si sovrascrivono.
 */
@Service
public class TripTeamService {

    /** Regole effettive di un viaggio. */
    public record Rules(boolean splitEqually, boolean autoCloseVotes, int autoCloseHours, boolean notifyOnProposals) {
    }

    public static final Rules DEFAULTS = new Rules(true, true, 2, true);
    static final int MIN_HOURS = 1;
    static final int MAX_HOURS = 12;

    private final TripRulesRepository rules;
    private final EntityManager em;

    public TripTeamService(TripRulesRepository rules, EntityManager em) {
        this.rules = rules;
        this.em = em;
    }

    /** Regole del viaggio (i default se non sono mai state modificate). */
    @Transactional(readOnly = true)
    public Rules rulesOf(String tripId) {
        return rules.findById(tripId)
                .map(r -> new Rules(r.getSplitEqually(), r.getAutoCloseVotes(), r.getAutoCloseHours(), r.getNotifyOnProposals()))
                .orElse(DEFAULTS);
    }

    @Transactional(readOnly = true)
    public RulesView rulesView(Trip trip, Group group, User me) {
        TripRules saved = rules.findById(trip.getId()).orElse(null);
        Rules r = rulesOf(trip.getId());
        return new RulesView(trip.getId(), r.splitEqually(), r.autoCloseVotes(), r.autoCloseHours(), r.notifyOnProposals(),
                canEdit(trip, group, me.getId()), saved == null ? null : saved.getUpdatedBy(),
                saved == null ? null : saved.getUpdatedAt());
    }

    /** Aggiorna i campi inviati (admin del gruppo o organizzatore). */
    @Transactional
    public RulesView updateRules(Trip trip, Group group, User me, UpdateRulesRequest req) {
        if (!canEdit(trip, group, me.getId())) {
            throw new TripTeamException(403, TripTeamException.FORBIDDEN,
                    "Le regole le cambiano gli admin del gruppo e chi organizza il viaggio.", null);
        }
        if (req == null || (req.splitEqually() == null && req.autoCloseVotes() == null && req.autoCloseHours() == null
                && req.notifyOnProposals() == null)) {
            throw new TripTeamException(400, TripTeamException.INVALID, "Indica almeno una regola da cambiare.", null);
        }
        if (req.autoCloseHours() != null && (req.autoCloseHours() < MIN_HOURS || req.autoCloseHours() > MAX_HOURS)) {
            throw new TripTeamException(400, TripTeamException.INVALID,
                    "Le ore prima della tappa vanno da " + MIN_HOURS + " a " + MAX_HOURS + ".", "autoCloseHours");
        }
        // Riga con i default se manca, poi bloccata: le modifiche concorrenti vengono applicate una dopo l'altra.
        em.createNativeQuery("INSERT INTO trip_rules (trip_id) VALUES (?1) ON CONFLICT (trip_id) DO NOTHING")
                .setParameter(1, trip.getId()).executeUpdate();
        em.createNativeQuery("SELECT trip_id FROM trip_rules WHERE trip_id = ?1 FOR UPDATE")
                .setParameter(1, trip.getId()).getResultList();
        TripRules r = rules.findById(trip.getId()).orElseThrow();
        em.refresh(r);
        if (req.splitEqually() != null) r.setSplitEqually(req.splitEqually());
        if (req.autoCloseVotes() != null) r.setAutoCloseVotes(req.autoCloseVotes());
        if (req.autoCloseHours() != null) r.setAutoCloseHours(req.autoCloseHours());
        if (req.notifyOnProposals() != null) r.setNotifyOnProposals(req.notifyOnProposals());
        r.setUpdatedBy(me.getId());
        r.setUpdatedAt(Instant.now());
        rules.flush();
        return new RulesView(trip.getId(), r.getSplitEqually(), r.getAutoCloseVotes(), r.getAutoCloseHours(),
                r.getNotifyOnProposals(), true, r.getUpdatedBy(), r.getUpdatedAt());
    }

    /** Membri del gruppo con i ruoli ricavati e i contatori («Ha proposto 6 posti»). */
    @Transactional(readOnly = true)
    public CrewView crew(Trip trip, Group group) {
        String organizer = organizerOf(trip, group);
        Map<String, Long> paidCents = new HashMap<>();
        for (TripExpense e : trip.getExpenses()) {
            if ("settlement".equals(e.getType()) || e.getPaidBy() == null || e.getAmount() == null) continue;
            paidCents.merge(e.getPaidBy(), toCents(e.getAmount()), Long::sum);
        }
        String treasurer = treasurerOf(group, paidCents);
        Map<String, Integer> places = new HashMap<>();
        trip.getPlacesToEat().forEach(p -> {
            if (p.getAddedBy() != null) places.merge(p.getAddedBy(), 1, Integer::sum);
        });
        Map<String, Integer> proposed = new HashMap<>();
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("""
                        SELECT o.proposed_by, COUNT(*) FROM trip_poll_options o JOIN trip_polls p ON p.id = o.poll_id
                        WHERE p.trip_id = ?1 GROUP BY o.proposed_by""")
                .setParameter(1, trip.getId()).getResultList();
        rows.forEach(r -> proposed.put((String) r[0], ((Number) r[1]).intValue()));

        List<CrewMember> members = new ArrayList<>();
        for (GroupMember m : group.getMembers()) {
            List<String> roles = new ArrayList<>();
            if (m.getId().equals(organizer)) roles.add(TripTeamDtos.ORGANIZER);
            if (m.getId().equals(treasurer)) roles.add(TripTeamDtos.TREASURER);
            members.add(new CrewMember(m.getId(), m.getName(), roles, places.getOrDefault(m.getId(), 0),
                    proposed.getOrDefault(m.getId(), 0), paidCents.getOrDefault(m.getId(), 0L) / 100.0));
        }
        return new CrewView(trip.getId(), organizer, treasurer, members);
    }

    /** Admin del gruppo o organizzatore del viaggio. */
    public static boolean canEdit(Trip trip, Group group, String userId) {
        return GroupAccess.isAdmin(group, userId) || userId.equals(organizerOf(trip, group));
    }

    /** Chi ha creato il viaggio, se è ancora nel gruppo; altrimenti null. */
    static String organizerOf(Trip trip, Group group) {
        String creator = trip.getCreatedBy();
        return creator != null && GroupAccess.isMember(group, creator) ? creator : null;
    }

    /** Il membro attuale che ha pagato di più; null senza spese o con un pareggio in testa. */
    static String treasurerOf(Group group, Map<String, Long> paidCents) {
        long max = 0;
        String best = null;
        boolean tie = false;
        for (GroupMember m : group.getMembers()) {
            long paid = paidCents.getOrDefault(m.getId(), 0L);
            if (paid > max) {
                max = paid;
                best = m.getId();
                tie = false;
            } else if (paid == max && paid > 0 && !Objects.equals(best, m.getId())) {
                tie = true;
            }
        }
        return tie ? null : best;
    }

    /** Centesimi come nel frontend ({@code Math.round((amount + EPSILON) * 100)}). */
    static long toCents(double amount) {
        return Math.round((amount + Math.ulp(1.0)) * 100);
    }
}
