-- #201 Proposte con più mete e date in gara, voto per opzione e scadenza.
--
-- Una proposta resta un viaggio con decision = 'proposal' (le API e le schermate attuali continuano a
-- funzionare); qui si aggiungono la votazione (stato, scadenza, vincitori), le opzioni di meta e di date e
-- un voto per persona e per tipo di opzione.
--
-- Dati esistenti: per ogni viaggio con decision = 'proposal' si crea la votazione «aperta», SENZA scadenza
-- (nessuna proposta esistente si chiude da sola), con un'unica opzione di meta e un'unica opzione di date
-- copiate dal viaggio; ogni voto attuale (trip_votes) diventa un voto su entrambe le opzioni.
-- trip_votes e i viaggi non vengono modificati né cancellati; i viaggi confermati non sono toccati.
-- Idempotente: tabelle IF NOT EXISTS, id delle opzioni derivati dall'id del viaggio, ON CONFLICT DO NOTHING.

CREATE TABLE IF NOT EXISTS trip_proposals (
    trip_id                  VARCHAR(255) PRIMARY KEY REFERENCES trips (id) ON DELETE CASCADE,
    -- 'open' (si vota) | 'closed' (chiusa con un pareggio: sceglie chi ha creato la proposta) | 'decided'
    status                   VARCHAR(16)  NOT NULL DEFAULT 'open',
    -- NULL solo per le proposte create prima di questa versione (nessuna chiusura automatica)
    deadline                 TIMESTAMPTZ,
    created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
    closed_at                TIMESTAMPTZ,
    -- 'deadline' | 'manual' | 'majority' (regola delle proposte senza scadenza)
    closed_reason            VARCHAR(16),
    winner_destination_id    VARCHAR(255),
    winner_dates_id          VARCHAR(255),
    last_reminder_at         TIMESTAMPTZ,
    CONSTRAINT ck_trip_proposals_status CHECK (status IN ('open', 'closed', 'decided'))
);
CREATE INDEX IF NOT EXISTS idx_trip_proposals_due ON trip_proposals (status, deadline);

CREATE TABLE IF NOT EXISTS trip_proposal_options (
    id                    VARCHAR(255) PRIMARY KEY,
    trip_id               VARCHAR(255) NOT NULL REFERENCES trip_proposals (trip_id) ON DELETE CASCADE,
    -- 'destination' (meta) | 'dates' (date)
    kind                  VARCHAR(16)  NOT NULL,
    position              INTEGER      NOT NULL DEFAULT 0,
    destination           VARCHAR(255),
    country               VARCHAR(255),
    country_code          VARCHAR(2),
    destination_place_id  VARCHAR(255),
    destination_intl_name VARCHAR(255),
    destination_lat       DOUBLE PRECISION,
    destination_lng       DOUBLE PRECISION,
    cover_url             TEXT,
    cover_credit_name     VARCHAR(255),
    cover_credit_url      TEXT,
    start_date            VARCHAR(10),
    end_date              VARCHAR(10),
    CONSTRAINT ck_trip_proposal_options_kind CHECK (kind IN ('destination', 'dates'))
);
CREATE INDEX IF NOT EXISTS idx_trip_proposal_options_trip ON trip_proposal_options (trip_id);

-- Un voto per persona e per tipo di opzione: cambiare voto aggiorna la riga, non ne aggiunge un'altra.
CREATE TABLE IF NOT EXISTS trip_proposal_votes (
    trip_id   VARCHAR(255) NOT NULL REFERENCES trip_proposals (trip_id) ON DELETE CASCADE,
    kind      VARCHAR(16)  NOT NULL,
    user_id   VARCHAR(255) NOT NULL,
    option_id VARCHAR(255) NOT NULL REFERENCES trip_proposal_options (id) ON DELETE CASCADE,
    voted_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (trip_id, kind, user_id)
);
CREATE INDEX IF NOT EXISTS idx_trip_proposal_votes_option ON trip_proposal_votes (option_id);

-- ── Proposte esistenti ────────────────────────────────────────────────────────────────────────

INSERT INTO trip_proposals (trip_id, status, deadline)
SELECT t.id, 'open', NULL
FROM trips t
WHERE t.decision = 'proposal'
ON CONFLICT (trip_id) DO NOTHING;

INSERT INTO trip_proposal_options (id, trip_id, kind, position, destination, country, country_code,
                                   destination_place_id, destination_intl_name, destination_lat, destination_lng,
                                   cover_url, cover_credit_name, cover_credit_url)
SELECT 'opt_' || md5(t.id || ':destination'), t.id, 'destination', 0, t.destination, t.country, t.country_code,
       t.destination_place_id, t.destination_intl_name, t.destination_lat, t.destination_lng,
       t.cover_url, t.cover_credit_name, t.cover_credit_url
FROM trips t
JOIN trip_proposals p ON p.trip_id = t.id
WHERE t.decision = 'proposal'
  AND NOT EXISTS (SELECT 1 FROM trip_proposal_options o WHERE o.trip_id = t.id AND o.kind = 'destination')
ON CONFLICT (id) DO NOTHING;

INSERT INTO trip_proposal_options (id, trip_id, kind, position, start_date, end_date)
SELECT 'opt_' || md5(t.id || ':dates'), t.id, 'dates', 0, LEFT(t.start_date, 10), LEFT(t.end_date, 10)
FROM trips t
JOIN trip_proposals p ON p.trip_id = t.id
WHERE t.decision = 'proposal'
  AND NOT EXISTS (SELECT 1 FROM trip_proposal_options o WHERE o.trip_id = t.id AND o.kind = 'dates')
ON CONFLICT (id) DO NOTHING;

-- Il «sì» attuale diventa un voto sull'unica meta e sulle uniche date.
INSERT INTO trip_proposal_votes (trip_id, kind, user_id, option_id)
SELECT v.trip_id, o.kind, v.voter_id, o.id
FROM trip_votes v
JOIN trips t ON t.id = v.trip_id AND t.decision = 'proposal'
JOIN trip_proposal_options o ON o.trip_id = v.trip_id
    AND o.id IN ('opt_' || md5(v.trip_id || ':destination'), 'opt_' || md5(v.trip_id || ':dates'))
ON CONFLICT (trip_id, kind, user_id) DO NOTHING;
