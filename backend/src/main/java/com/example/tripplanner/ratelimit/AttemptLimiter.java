package com.example.tripplanner.ratelimit;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Limite di tentativi in memoria, per chiave (email, IP...), a finestra fissa: la finestra parte dal primo
 * tentativo registrato e, raggiunti {@code maxAttempts}, la chiave resta bloccata fino al suo scadere.
 * Con un {@code lockout} (es. codici di viaggio, #206) il blocco dura invece quel tempo dal tentativo che
 * ha raggiunto il limite.
 * Basta una mappa in memoria perché il backend gira in una sola istanza (#65).
 */
public class AttemptLimiter {

    /** {@code lockedUntil}: fine del blocco, null finché il limite non è raggiunto. */
    private record Window(Instant start, int count, Instant lockedUntil) {}

    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();
    private final AtomicInteger writes = new AtomicInteger();
    private final Clock clock;
    private volatile int maxAttempts;
    private volatile Duration window;
    private final boolean lockoutFromLastAttempt;

    public AttemptLimiter(int maxAttempts, Duration window, Clock clock) {
        this(maxAttempts, window, clock, false);
    }

    /**
     * @param lockoutFromLastAttempt true = raggiunto il limite, la chiave resta bloccata per {@code window}
     *                               a partire da quel tentativo (non fino alla fine della finestra).
     */
    public AttemptLimiter(int maxAttempts, Duration window, Clock clock, boolean lockoutFromLastAttempt) {
        this.clock = clock;
        this.lockoutFromLastAttempt = lockoutFromLastAttempt;
        configure(maxAttempts, window);
    }

    public final void configure(int maxAttempts, Duration window) {
        if (maxAttempts < 1) throw new IllegalArgumentException("maxAttempts deve essere almeno 1");
        if (window == null || window.isNegative() || window.isZero()) throw new IllegalArgumentException("finestra non valida");
        this.maxAttempts = maxAttempts;
        this.window = window;
    }

    /** Secondi di attesa se la chiave è bloccata, altrimenti 0. */
    public long retryAfterSeconds(String key) {
        if (key == null) return 0;
        Window w = windows.get(key);
        if (w == null || w.lockedUntil() == null) return 0;
        Duration left = Duration.between(clock.instant(), w.lockedUntil());
        if (left.isNegative() || left.isZero()) return 0;
        return Math.max(1, (left.toMillis() + 999) / 1000);
    }

    /** Tentativi ancora disponibili per la chiave prima del blocco. */
    public int remainingAttempts(String key) {
        if (key == null) return maxAttempts;
        Window w = windows.get(key);
        if (w == null || expired(w, clock.instant())) return maxAttempts;
        return Math.max(0, maxAttempts - w.count());
    }

    /** Registra un tentativo (fallito, o comunque da contare) per la chiave. */
    public void record(String key) {
        if (key == null) return;
        Instant now = clock.instant();
        windows.compute(key, (k, w) -> {
            if (w == null || expired(w, now)) return new Window(now, 1, lockIfFull(now, now, 1));
            int count = w.count() + 1;
            return new Window(w.start(), count, w.lockedUntil() != null ? w.lockedUntil() : lockIfFull(w.start(), now, count));
        });
        if (writes.incrementAndGet() % 256 == 0) purgeExpired();
    }

    /** Azzera il conteggio della chiave (es. dopo un login riuscito). */
    public void reset(String key) {
        if (key != null) windows.remove(key);
    }

    public void resetAll() {
        windows.clear();
    }

    private Instant lockIfFull(Instant start, Instant now, int count) {
        if (count < maxAttempts) return null;
        return lockoutFromLastAttempt ? now.plus(window) : start.plus(window);
    }

    /** Finestra finita e nessun blocco in corso: il conteggio riparte da zero. */
    private boolean expired(Window w, Instant now) {
        boolean windowOver = !now.isBefore(w.start().plus(window));
        return windowOver && (w.lockedUntil() == null || !now.isBefore(w.lockedUntil()));
    }

    /** Toglie le finestre scadute, così la mappa non cresce senza limite. */
    private void purgeExpired() {
        Instant now = clock.instant();
        windows.entrySet().removeIf(e -> expired(e.getValue(), now));
    }
}
