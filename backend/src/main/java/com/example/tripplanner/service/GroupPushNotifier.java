package com.example.tripplanner.service;

import com.example.tripplanner.model.Group;
import com.example.tripplanner.model.GroupMember;
import com.example.tripplanner.model.PushCategory;
import com.example.tripplanner.model.Trip;
import com.example.tripplanner.model.User;
import com.example.tripplanner.service.PushService.PushMessage;
import com.example.tripplanner.util.LiveGuidePlan;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;

/**
 * Notifiche push legate ai gruppi, affiancate a quelle della campanella: inviti e richieste di
 * ingresso (#96), proposte di viaggio, approvazioni e nuovi membri (#98).
 * Punto unico per le push legate a un gruppo: nessuna push a chi ha silenziato il gruppo (ha la
 * precedenza su tutto) né a chi ha fatto l'azione; PushService poi scarta chi ha disattivato la
 * categoria nelle preferenze (#97). Testi nella lingua del
 * dispositivo ('en'), altrimenti in italiano. Il `tag` (evento + gruppo) fa sì che notifiche ripetute
 * si sostituiscano invece di accumularsi. L'invio parte dopo il commit (vedi PushService).
 */
@Component
public class GroupPushNotifier {

    private final PushService pushService;

    public GroupPushNotifier(PushService pushService) {
        this.pushService = pushService;
    }

    /** Invito diretto in un gruppo: all'utente invitato. */
    public void invite(Group group, User sender, String recipientId) {
        String name = group.getName();
        send(group, sender, List.of(recipientId), PushCategory.INVITES, lang -> "en".equals(lang)
                ? new PushMessage("New invitation", sender.getName() + " invited you to «" + name + "»", "/groups", tag("invite", group))
                : new PushMessage("Nuovo invito", sender.getName() + " ti ha invitato in «" + name + "»", "/groups", tag("invite", group)));
    }

    /** Nuova richiesta di ingresso: agli admin del gruppo, che la gestiscono dal dettaglio. */
    public void joinRequest(Group group, User requester) {
        List<String> admins = group.getMembers().stream()
                .filter(m -> "admin".equalsIgnoreCase(m.getRole()))
                .map(GroupMember::getId)
                .toList();
        String name = group.getName();
        String url = "/groups/" + group.getId();
        send(group, requester, admins, PushCategory.INVITES, lang -> "en".equals(lang)
                ? new PushMessage("Join request", requester.getName() + " wants to join «" + name + "»", url, tag("join-request", group))
                : new PushMessage("Richiesta di ingresso", requester.getName() + " chiede di entrare in «" + name + "»", url, tag("join-request", group)));
    }

    /** Esito della richiesta: al richiedente. */
    public void joinDecision(Group group, User admin, String requesterId, boolean approved) {
        String name = group.getName();
        if (approved) {
            String url = "/groups/" + group.getId();
            send(group, admin, List.of(requesterId), PushCategory.INVITES, lang -> "en".equals(lang)
                    ? new PushMessage("Request accepted", "You joined «" + name + "»", url, tag("join-decision", group))
                    : new PushMessage("Richiesta accettata", "Sei entrato in «" + name + "»", url, tag("join-decision", group)));
        } else {
            send(group, admin, List.of(requesterId), PushCategory.INVITES, lang -> "en".equals(lang)
                    ? new PushMessage("Request declined", "Your request to join «" + name + "» was not accepted", "/groups", tag("join-decision", group))
                    : new PushMessage("Richiesta non accettata", "La tua richiesta per «" + name + "» non è stata accettata", "/groups", tag("join-decision", group)));
        }
    }

    /** Nuova proposta di viaggio: a tutti i membri tranne l'autore; si apre il gruppo, dove si vota. */
    public void tripProposed(Group group, Trip trip, User author) {
        String title = trip.getTitle();
        String url = "/groups/" + group.getId();
        String tag = "proposal:" + trip.getId();
        send(group, author, memberIds(group), PushCategory.PROPOSALS, lang -> "en".equals(lang)
                ? new PushMessage("New trip proposal", author.getName() + " proposes «" + title + "»: vote!", url, tag)
                : new PushMessage("Nuova proposta di viaggio", author.getName() + " propone «" + title + "»: vota!", url, tag));
    }

    /** Proposta approvata per maggioranza: a tutti i membri (anche a chi ha dato il voto decisivo); si apre il viaggio. */
    public void tripApproved(Group group, Trip trip) {
        String title = trip.getTitle();
        String url = "/trips/" + trip.getId();
        String tag = "proposal:" + trip.getId();
        send(group, Set.of(), memberIds(group), PushCategory.PROPOSALS, lang -> "en".equals(lang)
                ? new PushMessage("Trip chosen", "«" + title + "» has been chosen by the group 🎉", url, tag)
                : new PushMessage("Viaggio scelto", "«" + title + "» è stato scelto dal gruppo 🎉", url, tag));
    }

    /**
     * Votazione di una proposta chiusa (#201), alla scadenza o da chi l'ha creata: a tutti i membri.
     * Con un vincitore "si va a Lecce, 24–26 aprile"; con un pareggio ({@code chooserName} non null) dice chi sceglie.
     * Stesso tag della proposta: sostituisce il "vota!". Si apre il viaggio (la proposta).
     */
    public void proposalClosed(Group group, Trip trip, String destination, String startDate, String endDate,
                               String chooserName) {
        String title = trip.getTitle();
        String url = "/trips/" + trip.getId();
        String tag = "proposal:" + trip.getId();
        send(group, Set.of(), memberIds(group), PushCategory.PROPOSALS, lang -> {
            boolean en = "en".equals(lang);
            String who = chooserName == null || chooserName.isBlank() ? (en ? "the proposer" : "chi l'ha proposta") : chooserName;
            if (chooserName != null) {
                return en
                        ? new PushMessage("Voting closed", "«" + title + "»: it's a tie! " + who + " will choose.", url, tag)
                        : new PushMessage("Votazione chiusa", "«" + title + "»: pareggio! Sceglie " + who + ".", url, tag);
            }
            String dates = dateRange(startDate, endDate, en);
            String where = destination == null ? "" : destination + (dates.isEmpty() ? "" : ", " + dates);
            return en
                    ? new PushMessage("Voting closed", "«" + title + "»: you're going to " + where + " 🎉", url, tag)
                    : new PushMessage("Votazione chiusa", "«" + title + "»: si va a " + where + " 🎉", url, tag);
        });
    }

    /** Promemoria di voto (#201, "Ricordaglielo"): ai membri che non hanno ancora votato, non a chi lo chiede. */
    public void proposalReminder(Group group, Trip trip, User actor, List<String> recipients, java.time.Instant deadline) {
        String title = trip.getTitle();
        String url = "/trips/" + trip.getId();
        String tag = "proposal:" + trip.getId();
        String name = actor.getName() == null || actor.getName().isBlank() ? "Traveler" : actor.getName();
        send(group, actor, recipients, PushCategory.PROPOSALS, lang -> {
            boolean en = "en".equals(lang);
            String until = deadline == null ? "" : (en ? " by " : " entro ") + deadlineText(deadline, en);
            return en
                    ? new PushMessage("Your vote is missing", name + " reminds you to vote on «" + title + "»" + until, url, tag)
                    : new PushMessage("Manca il tuo voto", name + " ti ricorda di votare «" + title + "»" + until, url, tag);
        });
    }

    // ── Voti del viaggio: posti del pasto e sondaggi (#235) ─────────────────────────────────
    // Tag "poll:<id>": le notifiche dello stesso voto si sostituiscono. Si apre il viaggio.

    /** Nuovo voto nel viaggio: a tutti i membri tranne chi l'ha creato. */
    public void pollCreated(Group group, Trip trip, String pollId, String title, java.time.Instant deadline, User author) {
        String url = "/trips/" + trip.getId();
        String tag = "poll:" + pollId;
        String name = nameOf(author);
        send(group, author, memberIds(group), PushCategory.PROPOSALS, lang -> "en".equals(lang)
                ? new PushMessage("New vote", name + " asks you to vote on «" + title + "» by " + deadlineText(deadline, true), url, tag)
                : new PushMessage("Nuovo voto", name + " chiede di votare «" + title + "» entro " + deadlineText(deadline, false), url, tag));
    }

    /** Nuova opzione (es. un posto per la cena): a tutti i membri tranne chi l'ha proposta. */
    public void pollOptionAdded(Group group, Trip trip, String pollId, String title, String option, User proposer) {
        String url = "/trips/" + trip.getId();
        String tag = "poll:" + pollId;
        String name = nameOf(proposer);
        send(group, proposer, memberIds(group), PushCategory.PROPOSALS, lang -> "en".equals(lang)
                ? new PushMessage("New option", name + " suggests " + option + " for «" + title + "»", url, tag)
                : new PushMessage("Nuova proposta", name + " propone " + option + " per «" + title + "»", url, tag));
    }

    /** Voto chiuso: a tutti i membri. Con un vincitore «ha vinto …»; con un pareggio ({@code winner} null) chi sceglie. */
    public void pollClosed(Group group, Trip trip, String pollId, String title, String winner, String chooserName) {
        String url = "/trips/" + trip.getId();
        String tag = "poll:" + pollId;
        send(group, Set.of(), memberIds(group), PushCategory.PROPOSALS, lang -> {
            boolean en = "en".equals(lang);
            if (winner != null) {
                return en
                        ? new PushMessage("Vote closed", "«" + title + "»: " + winner + " won 🎉", url, tag)
                        : new PushMessage("Voto chiuso", "«" + title + "»: ha vinto " + winner + " 🎉", url, tag);
            }
            String who = chooserName == null || chooserName.isBlank() ? (en ? "whoever created it" : "chi l'ha creato") : chooserName;
            return en
                    ? new PushMessage("Vote closed", "«" + title + "»: it's a tie! " + who + " will choose.", url, tag)
                    : new PushMessage("Voto chiuso", "«" + title + "»: pareggio! Sceglie " + who + ".", url, tag);
        });
    }

    /**
     * Promemoria di voto ai membri che non hanno ancora votato: chiesto da un membro ({@code actor}, «Ricordaglielo»)
     * o automatico poco prima della scadenza ({@code actor} null).
     */
    public void pollReminder(Group group, Trip trip, String pollId, String title, User actor, List<String> recipients,
                             java.time.Instant deadline) {
        String url = "/trips/" + trip.getId();
        String tag = "poll:" + pollId;
        send(group, actor, recipients, PushCategory.PROPOSALS, lang -> {
            boolean en = "en".equals(lang);
            String until = deadlineText(deadline, en);
            if (actor == null) {
                return en
                        ? new PushMessage("Your vote is missing", "«" + title + "» closes " + until + ": vote now", url, tag)
                        : new PushMessage("Manca il tuo voto", "«" + title + "» si chiude " + until + ": vota adesso", url, tag);
            }
            String name = nameOf(actor);
            return en
                    ? new PushMessage("Your vote is missing", name + " reminds you to vote on «" + title + "» by " + until, url, tag)
                    : new PushMessage("Manca il tuo voto", name + " ti ricorda di votare «" + title + "» entro " + until, url, tag);
        });
    }

    /**
     * Promemoria di pagamento (#237, «Ricorda» / «Chiedi i soldi»): al debitore, da parte del creditore. Categoria
     * «Promemoria»; tag per viaggio e creditore (un promemoria nuovo sostituisce il precedente). Si apre il viaggio.
     */
    public void paymentReminder(Group group, Trip trip, User creditor, String debtorId, long cents, String currency) {
        String url = "/trips/" + trip.getId();
        String tag = "payment:" + trip.getId() + ":" + creditor.getId();
        String name = nameOf(creditor);
        String title = trip.getTitle();
        send(group, creditor, List.of(debtorId), PushCategory.REMINDERS, lang -> {
            boolean en = "en".equals(lang);
            String amount = money(cents, currency, en);
            return en
                    ? new PushMessage("Payment reminder", name + " reminds you that you owe " + amount + " for «" + title + "»", url, tag)
                    : new PushMessage("Promemoria di pagamento", name + " ti ricorda che gli devi " + amount + " per «" + title + "»", url, tag);
        });
    }

    /** "€ 18,50" (o "€18.50"); con una valuta sconosciuta il codice ("18,50 XYZ"). */
    static String money(long cents, String currency, boolean en) {
        java.math.BigDecimal value = java.math.BigDecimal.valueOf(cents, 2);
        java.text.DecimalFormat f = new java.text.DecimalFormat("#,##0.00",
                java.text.DecimalFormatSymbols.getInstance(en ? java.util.Locale.ENGLISH : java.util.Locale.ITALIAN));
        String code = currency == null || currency.isBlank() ? "EUR" : currency.trim().toUpperCase(java.util.Locale.ROOT);
        String symbol = switch (code) {
            case "EUR" -> "€";
            case "USD" -> "$";
            case "GBP" -> "£";
            default -> null;
        };
        if (symbol == null) return f.format(value) + " " + code;
        return en ? symbol + f.format(value) : symbol + " " + f.format(value);
    }

    private static String nameOf(User user) {
        return user == null || user.getName() == null || user.getName().isBlank() ? "Traveler" : user.getName();
    }

    /** "24–26 aprile", "30 aprile – 2 maggio" (o "24–26 April"); vuoto se le date mancano o non si leggono. */
    static String dateRange(String start, String end, boolean en) {
        try {
            java.time.LocalDate s = java.time.LocalDate.parse(start);
            java.time.LocalDate e = java.time.LocalDate.parse(end);
            java.util.Locale locale = en ? java.util.Locale.ENGLISH : java.util.Locale.ITALIAN;
            java.time.format.DateTimeFormatter month = java.time.format.DateTimeFormatter.ofPattern("MMMM", locale);
            if (s.equals(e)) return s.getDayOfMonth() + " " + month.format(s);
            if (s.getMonth() == e.getMonth() && s.getYear() == e.getYear()) {
                return s.getDayOfMonth() + "–" + e.getDayOfMonth() + " " + month.format(e);
            }
            return s.getDayOfMonth() + " " + month.format(s) + " – " + e.getDayOfMonth() + " " + month.format(e);
        } catch (RuntimeException ex) {
            return "";
        }
    }

    /** "dom 20 dic, 21:00" in ora italiana (o "Sun 20 Dec, 21:00"). */
    static String deadlineText(java.time.Instant deadline, boolean en) {
        java.util.Locale locale = en ? java.util.Locale.ENGLISH : java.util.Locale.ITALIAN;
        return java.time.format.DateTimeFormatter.ofPattern("EEE d MMM, HH:mm", locale)
                .withZone(com.example.tripplanner.util.AppDates.ZONE)
                .format(deadline);
    }

    /**
     * Nuovo membro nel gruppo: agli altri membri che hanno attivato la categoria "nuovi membri".
     * Esclusi il nuovo arrivato e chi lo ha fatto entrare (`exceptIds`, es. l'admin che ha approvato).
     */
    public void memberJoined(Group group, String memberId, String memberName, Collection<String> exceptIds) {
        String name = group.getName();
        String url = "/groups/" + group.getId();
        String who = memberName == null || memberName.isBlank() ? "Traveler" : memberName;
        Set<String> exclude = new java.util.HashSet<>(exceptIds);
        exclude.add(memberId);
        send(group, exclude, memberIds(group), PushCategory.NEW_MEMBERS, lang -> "en".equals(lang)
                ? new PushMessage("New member", who + " joined «" + name + "»", url, tag("new-member", group))
                : new PushMessage("Nuovo membro", who + " è entrato in «" + name + "»", url, tag("new-member", group)));
    }

    /**
     * Promemoria prima della partenza (#99) ai destinatari indicati (membri attuali, già filtrati dal
     * job per l'invio unico): "Mancano 3 giorni a …" o "Domani si parte per …". Si apre il viaggio.
     */
    public void tripReminder(Group group, Trip trip, boolean tomorrow, List<String> recipients) {
        String place = trip.getDestination() == null || trip.getDestination().isBlank() ? trip.getTitle() : trip.getDestination();
        String title = trip.getTitle();
        String url = "/trips/" + trip.getId();
        String tag = "reminder:" + trip.getId();
        send(group, Set.of(), recipients, PushCategory.REMINDERS, lang -> {
            if ("en".equals(lang)) {
                return tomorrow
                        ? new PushMessage(title, "Tomorrow you leave for " + place + "!", url, tag)
                        : new PushMessage(title, "3 days to go until " + place + " ✈️", url, tag);
            }
            return tomorrow
                    ? new PushMessage(title, "Domani si parte per " + place + "!", url, tag)
                    : new PushMessage(title, "Mancano 3 giorni a " + place + " ✈️", url, tag);
        });
    }

    /**
     * Guida durante il viaggio (#110) ai destinatari indicati (membri attuali, già filtrati dal job per l'invio
     * unico): buongiorno, pasto, chiusura imminente o fine giornata. Si apre la guida della giornata.
     */
    public void liveGuide(Group group, Trip trip, LiveGuidePlan.Event event, List<String> recipients) {
        String url = "/trips/" + trip.getId() + "/live";
        String tag = "live:" + trip.getId() + ":" + event.kind().code + (event.ref().isEmpty() ? "" : ":" + event.ref());
        String title = trip.getTitle();
        send(group, Set.of(), recipients, PushCategory.LIVE_GUIDE, lang -> {
            boolean en = "en".equals(lang);
            return new PushMessage(title, liveGuideBody(event, en), url, tag);
        });
    }

    /** Testo delle notifiche della guida (#110), in italiano o in inglese. */
    static String liveGuideBody(LiveGuidePlan.Event event, boolean en) {
        LiveGuidePlan.Stop stop = event.stop();
        return switch (event.kind()) {
            case MORNING -> (en ? "Good morning! Today: " : "Buongiorno! Oggi: ") + program(event.today(), en);
            case MEAL -> en
                    ? "It's " + mealName(stop.meal(), true) + " time: " + stop.name() + " is waiting for you"
                    : "È ora di " + mealName(stop.meal(), false) + ": " + stop.name() + " ti aspetta";
            case CLOSING -> en
                    ? stop.name() + " closes in 1 hour (at " + event.closesAt() + ")"
                    : stop.name() + " chiude tra 1 ora (alle " + event.closesAt() + ")";
            case EVENING -> {
                long done = event.today().stream().filter(LiveGuidePlan.Stop::done).count();
                int total = event.today().size();
                String summary = en
                        ? "Day over: " + done + " of " + total + " stops done."
                        : "Giornata finita: " + done + " " + (done == 1 ? "tappa fatta" : "tappe fatte") + " su " + total + ".";
                String next;
                if (event.lastDay()) next = en ? " It was the last day: have a good trip home!" : " Era l'ultimo giorno: buon rientro!";
                else if (event.tomorrow().isEmpty()) next = en ? " Nothing planned for tomorrow yet." : " Domani non c'è ancora niente in programma.";
                else next = (en ? " Tomorrow: " : " Domani: ") + program(event.tomorrow(), en);
                yield summary + next;
            }
        };
    }

    /** "Sagrada Família, Park Güell e cena da Bar Cañete" (al massimo 4 tappe, poi "e altre N"). */
    private static String program(List<LiveGuidePlan.Stop> stops, boolean en) {
        List<String> names = stops.stream()
                .map(s -> s.food() && s.meal() != null
                        ? (en ? mealName(s.meal(), true) + " at " : mealName(s.meal(), false) + " da ") + s.name()
                        : s.name())
                .toList();
        int max = 4;
        List<String> shown = names.size() > max ? names.subList(0, max - 1) : names;
        String and = en ? " and " : " e ";
        if (names.size() > max) {
            int others = names.size() - shown.size();
            return String.join(", ", shown) + and + (en ? others + " more" : "altre " + others);
        }
        if (shown.size() == 1) return shown.get(0);
        return String.join(", ", shown.subList(0, shown.size() - 1)) + and + shown.get(shown.size() - 1);
    }

    private static String mealName(String meal, boolean en) {
        if (meal == null) return en ? "a meal" : "mangiare";
        return switch (meal) {
            case "breakfast" -> en ? "breakfast" : "colazione";
            case "lunch" -> en ? "lunch" : "pranzo";
            case "dinner" -> en ? "dinner" : "cena";
            case "aperitivo" -> en ? "aperitivo" : "aperitivo";
            case "snack" -> en ? "a snack" : "merenda";
            default -> en ? "a meal" : "mangiare";
        };
    }

    private static List<String> memberIds(Group group) {
        return group.getMembers().stream().map(GroupMember::getId).toList();
    }

    /** Invio ai destinatari, esclusi l'autore e chi ha silenziato il gruppo; preferenze applicate da PushService. */
    void send(Group group, User actor, List<String> recipients, PushCategory category, Function<String, PushMessage> message) {
        send(group, actor == null || actor.getId() == null ? Set.of() : Set.of(actor.getId()), recipients, category, message);
    }

    void send(Group group, Set<String> exclude, List<String> recipients, PushCategory category, Function<String, PushMessage> message) {
        List<String> muted = group.getMutedBy() == null ? List.of() : group.getMutedBy();
        List<String> targets = recipients.stream()
                .filter(Objects::nonNull)
                .filter(id -> !exclude.contains(id))
                .filter(id -> !muted.contains(id))
                .distinct()
                .toList();
        if (!targets.isEmpty()) pushService.sendToUsers(targets, category, message);
    }

    private static String tag(String event, Group group) {
        return event + ":" + group.getId();
    }
}
