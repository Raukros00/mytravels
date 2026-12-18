package com.example.tripplanner.ratelimit;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Map;

/**
 * Limiti ai tentativi su accesso, registrazione e anteprima dei codici invito (#65, #83).
 * Valori da {@code app.rate-limit.*} (variabili d'ambiente {@code RATE_LIMIT_*}), con default sicuri.
 */
@Component
public class RateLimits {

    /** Login falliti per email (normalizzata). */
    public final AttemptLimiter loginByEmail;
    /** Login falliti per IP. */
    public final AttemptLimiter loginByIp;
    /** Registrazioni per IP. */
    public final AttemptLimiter registerByIp;
    /** Anteprime di codici invito per IP (contro la ricerca a tappeto dei codici). */
    public final AttemptLimiter invitePreviewByIp;
    /** Codici di viaggio sbagliati o scaduti, per utente (id del JWT, non falsificabile con header) (#206). */
    public final AttemptLimiter tripCodeByUser;
    /** Codici di viaggio sbagliati o scaduti, per codice digitato (#206). */
    public final AttemptLimiter tripCodeByCode;
    /** Orologio dei codici di viaggio (blocchi e scadenze): quello di sistema, spostato solo dagli e2e. */
    public final AdjustableClock tripCodeClock = new AdjustableClock();

    private final int loginMax, registerMax, inviteMax, tripCodeMax;
    private final Duration loginWindow, registerWindow, inviteWindow, tripCodeLockout;

    public RateLimits(
            @Value("${app.rate-limit.login.max-attempts:5}") int loginMax,
            @Value("${app.rate-limit.login.window:15m}") Duration loginWindow,
            @Value("${app.rate-limit.register.max-attempts:5}") int registerMax,
            @Value("${app.rate-limit.register.window:1h}") Duration registerWindow,
            @Value("${app.rate-limit.invite-preview.max-attempts:30}") int inviteMax,
            @Value("${app.rate-limit.invite-preview.window:1m}") Duration inviteWindow,
            // Dal design (#206): 5 codici sbagliati → 10 minuti di blocco. Nessuna variabile d'ambiente nuova.
            @Value("${app.rate-limit.trip-code.max-attempts:5}") int tripCodeMax,
            @Value("${app.rate-limit.trip-code.lockout:10m}") Duration tripCodeLockout) {
        this.loginMax = loginMax;
        this.loginWindow = loginWindow;
        this.registerMax = registerMax;
        this.registerWindow = registerWindow;
        this.inviteMax = inviteMax;
        this.inviteWindow = inviteWindow;
        this.tripCodeMax = tripCodeMax;
        this.tripCodeLockout = tripCodeLockout;
        Clock clock = Clock.systemUTC();
        loginByEmail = new AttemptLimiter(loginMax, loginWindow, clock);
        loginByIp = new AttemptLimiter(loginMax, loginWindow, clock);
        registerByIp = new AttemptLimiter(registerMax, registerWindow, clock);
        invitePreviewByIp = new AttemptLimiter(inviteMax, inviteWindow, clock);
        tripCodeByUser = new AttemptLimiter(tripCodeMax, tripCodeLockout, tripCodeClock, true);
        tripCodeByCode = new AttemptLimiter(tripCodeMax, tripCodeLockout, tripCodeClock, true);
    }

    /** Cambia i limiti di un gruppo ("login", "register", "invitePreview", "tripCode"): usato solo dai test e2e. */
    public void configure(String group, int max, Duration window) {
        switch (group) {
            case "login" -> {
                loginByEmail.configure(max, window);
                loginByIp.configure(max, window);
            }
            case "register" -> registerByIp.configure(max, window);
            case "invitePreview" -> invitePreviewByIp.configure(max, window);
            case "tripCode" -> {
                tripCodeByUser.configure(max, window);
                tripCodeByCode.configure(max, window);
            }
            default -> throw new IllegalArgumentException("Limite sconosciuto: " + group);
        }
    }

    /** Ripristina i limiti configurati e azzera tutti i conteggi: usato solo dai test e2e. */
    public void resetAll() {
        configure("login", loginMax, loginWindow);
        configure("register", registerMax, registerWindow);
        configure("invitePreview", inviteMax, inviteWindow);
        configure("tripCode", tripCodeMax, tripCodeLockout);
        tripCodeClock.setOffset(Duration.ZERO);
        List.of(loginByEmail, loginByIp, registerByIp, invitePreviewByIp, tripCodeByUser, tripCodeByCode)
                .forEach(AttemptLimiter::resetAll);
    }

    /**
     * IP del client: il primo indirizzo di {@code X-Forwarded-For} (il backend è dietro nginx), altrimenti
     * l'indirizzo della connessione.
     */
    public static String clientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            String first = forwarded.split(",")[0].trim();
            if (!first.isEmpty()) return first;
        }
        return request.getRemoteAddr();
    }

    /** Risposta 429 con {@code Retry-After} (secondi) e il tempo di attesa anche nel corpo. */
    public static ResponseEntity<Map<String, Object>> tooManyRequests(long retryAfterSeconds) {
        long minutes = Math.max(1, (retryAfterSeconds + 59) / 60);
        String message = "Troppi tentativi, riprova tra " + minutes + (minutes == 1 ? " minuto." : " minuti.");
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, String.valueOf(retryAfterSeconds))
                .body(Map.of("message", message, "retryAfterSeconds", retryAfterSeconds));
    }
}
