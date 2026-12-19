package com.example.tripplanner.proposal;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Chiusura automatica delle votazioni alla scadenza (#201), come i promemoria push (#99): job ogni minuto
 * ({@code proposals.close-cron}, fuso Europe/Rome), attivabile con {@code proposals.close-enabled}.
 *
 * <p>Idempotente: ogni votazione si chiude sotto il lock della riga del viaggio e solo se è ancora aperta e
 * scaduta, quindi un giro ripetuto (o una richiesta che la chiude nello stesso momento) non la chiude due volte né
 * invia due push. Se il backend era spento, le votazioni scadute si chiudono al primo giro dopo il riavvio (e
 * comunque alla prima richiesta che le legge).
 */
@Component
public class ProposalCloser {

    private static final Logger log = LoggerFactory.getLogger(ProposalCloser.class);

    private final ProposalService proposalService;
    private final boolean enabled;

    public ProposalCloser(ProposalService proposalService,
                          @Value("${proposals.close-enabled:true}") boolean enabled) {
        this.proposalService = proposalService;
        this.enabled = enabled;
    }

    @Scheduled(cron = "${proposals.close-cron:0 * * * * *}", zone = "Europe/Rome")
    public void scheduled() {
        if (!enabled) return;
        try {
            run();
        } catch (Exception e) {
            log.warn("Chiusura delle votazioni scadute non riuscita: {}", e.getMessage());
        }
    }

    /** Chiude le votazioni scadute; restituisce quante ne ha chiuse (per i test). */
    public synchronized int run() {
        int closed = 0;
        for (String tripId : proposalService.dueIds()) {
            try {
                if (proposalService.closeIfDue(tripId)) closed++;
            } catch (Exception e) {
                log.warn("Chiusura della votazione {} non riuscita: {}", tripId, e.getMessage());
            }
        }
        if (closed > 0) log.info("Votazioni chiuse alla scadenza: {}", closed);
        return closed;
    }
}
