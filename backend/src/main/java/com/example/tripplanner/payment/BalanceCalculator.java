package com.example.tripplanner.payment;

import com.example.tripplanner.model.TripExpense;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Saldi delle spese, in centesimi, con lo stesso calcolo del frontend ({@code trip-expenses.utils.ts}:
 * {@code computeBalances} e {@code simplifyDebts}), così «Marco ti deve € 18» è lo stesso numero sul server e
 * nell'app. I rimborsi (type = settlement) sono spese come le altre e pareggiano i conti.
 */
final class BalanceCalculator {

    private BalanceCalculator() {
    }

    /** Un debito semplificato: {@code from} deve {@code cents} a {@code to}. */
    record Transfer(String from, String to, long cents) {
    }

    /** Come {@code toCents} del frontend: {@code Math.round((amount + Number.EPSILON) * 100)}. */
    static long toCents(double amount) {
        return Math.round((amount + Math.ulp(1.0)) * 100);
    }

    /** Saldo per persona: positivo = deve ricevere, negativo = deve dare. */
    static Map<String, Long> balances(List<TripExpense> expenses) {
        Map<String, Long> cents = new LinkedHashMap<>();
        for (TripExpense e : expenses) {
            if (e.getAmount() == null) continue;
            if (e.getPaidBy() != null) cents.merge(e.getPaidBy(), toCents(e.getAmount()), Long::sum);
            if (e.getShares() == null) continue;
            e.getShares().forEach((id, share) -> {
                if (id != null && share != null) cents.merge(id, -toCents(share), Long::sum);
            });
        }
        return cents;
    }

    /** Semplificazione golosa: il debitore più grande paga il creditore più grande, finché i conti tornano. */
    static List<Transfer> simplify(Map<String, Long> balances) {
        List<Entry> creditors = new ArrayList<>();
        List<Entry> debtors = new ArrayList<>();
        balances.forEach((id, c) -> {
            if (c > 0) creditors.add(new Entry(id, c));
            else if (c < 0) debtors.add(new Entry(id, -c));
        });
        Comparator<Entry> byAmount = Comparator.<Entry>comparingLong(e -> -e.cents).thenComparing(e -> e.id);
        List<Transfer> out = new ArrayList<>();
        while (!creditors.isEmpty() && !debtors.isEmpty()) {
            creditors.sort(byAmount);
            debtors.sort(byAmount);
            Entry cr = creditors.get(0);
            Entry db = debtors.get(0);
            long pay = Math.min(cr.cents, db.cents);
            out.add(new Transfer(db.id, cr.id, pay));
            cr.cents -= pay;
            db.cents -= pay;
            if (cr.cents == 0) creditors.remove(0);
            if (db.cents == 0) debtors.remove(0);
        }
        return out;
    }

    private static final class Entry {
        final String id;
        long cents;

        Entry(String id, long cents) {
            this.id = id;
            this.cents = cents;
        }
    }
}
