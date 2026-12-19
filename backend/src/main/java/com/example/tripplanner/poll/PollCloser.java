package com.example.tripplanner.poll;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Job dei voti del viaggio (#235), con le stesse proprietà delle proposte (#201: {@code proposals.close-enabled},
 * {@code proposals.close-cron}, ogni minuto sul fuso Europe/Rome): chiude i voti scaduti e invia l'avviso «voto in
 * scadenza» un'ora prima a chi non ha votato.
 *
 * <p>Idempotente: ogni voto si chiude (o si avvisa) sotto il lock della sua riga e solo se è ancora nello stato
 * atteso, con il registro dell'avviso ({@code due_soon_notified_at}); dopo un riavvio recupera i voti scaduti.
 */
@Component
public class PollCloser {

    private static final Logger log = LoggerFactory.getLogger(PollCloser.class);

    private final PollService pollService;
    private final boolean enabled;

    public PollCloser(PollService pollService, @Value("${proposals.close-enabled:true}") boolean enabled) {
        this.pollService = pollService;
        this.enabled = enabled;
    }

    @Scheduled(cron = "${proposals.close-cron:0 * * * * *}", zone = "Europe/Rome")
    public void scheduled() {
        if (!enabled) return;
        try {
            run();
        } catch (Exception e) {
            log.warn("Job dei voti del viaggio non riuscito: {}", e.getMessage());
        }
    }

    public record Result(int closed, int warned) {
    }

    /** Chiude i voti scaduti e avvisa quelli in scadenza; restituisce i conteggi (per i test). */
    public synchronized Result run() {
        int closed = 0;
        for (String id : pollService.dueIds()) {
            try {
                if (pollService.closeIfDue(id)) closed++;
            } catch (Exception e) {
                log.warn("Chiusura del voto {} non riuscita: {}", id, e.getMessage());
            }
        }
        int warned = 0;
        for (String id : pollService.dueSoonIds()) {
            try {
                if (pollService.warnIfDueSoon(id)) warned++;
            } catch (Exception e) {
                log.warn("Avviso di scadenza del voto {} non riuscito: {}", id, e.getMessage());
            }
        }
        if (closed > 0 || warned > 0) log.info("Voti del viaggio: {} chiusi, {} avvisi di scadenza", closed, warned);
        return new Result(closed, warned);
    }
}
