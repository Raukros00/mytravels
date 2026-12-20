-- #235 Voti sui posti del pasto («Cena di stasera») e sondaggi del viaggio («Sintra o Cascais?»).
--
-- Stesse regole delle proposte (#201): un voto per persona (modificabile finché si vota), contano solo i membri
-- attuali, chi non vota è astenuto, alla scadenza vince la più votata; con un pareggio sceglie chi ha creato il voto.
--   trip_polls          il voto: tipo ('meal' = posti del pasto, 'poll' = sondaggio), giorno, pasto e orario della
--                       tappa (solo per il pasto), stato, scadenza, vincente;
--   trip_poll_options   le opzioni: un posto del Food (meal) o un testo libero (poll), con chi l'ha proposta;
--   trip_poll_votes     un voto per persona e per voto.
--
-- Dati esistenti: nessuno. Solo tabelle nuove; nessuna tabella esistente viene modificata.
-- Idempotente: CREATE TABLE / INDEX IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS trip_polls (
    id                   VARCHAR(255) PRIMARY KEY,
    trip_id              VARCHAR(255) NOT NULL REFERENCES trips (id) ON DELETE CASCADE,
    kind                 VARCHAR(16)  NOT NULL,
    title                VARCHAR(255) NOT NULL,
    -- giorno del viaggio (1 = primo giorno); obbligatorio per il pasto, facoltativo per il sondaggio
    day                  INTEGER,
    -- 'breakfast' | 'lunch' | 'dinner' | 'aperitivo' | 'snack' (solo per il pasto)
    meal                 VARCHAR(16),
    -- orario 'HH:mm' della tappa «da decidere» (facoltativo): il posto scelto lo prende
    start_time           VARCHAR(5),
    -- 'open' (si vota) | 'closed' (chiuso con un pareggio: sceglie chi l'ha creato) | 'decided'
    status               VARCHAR(16)  NOT NULL DEFAULT 'open',
    deadline             TIMESTAMPTZ  NOT NULL,
    created_by           VARCHAR(255) NOT NULL,
    created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
    closed_at            TIMESTAMPTZ,
    -- 'deadline' | 'manual'
    closed_reason        VARCHAR(16),
    winner_option_id     VARCHAR(255),
    last_reminder_at     TIMESTAMPTZ,
    -- promemoria automatico «voto in scadenza» già inviato (una volta per voto)
    due_soon_notified_at TIMESTAMPTZ,
    CONSTRAINT ck_trip_polls_kind   CHECK (kind IN ('meal', 'poll')),
    CONSTRAINT ck_trip_polls_status CHECK (status IN ('open', 'closed', 'decided'))
);
CREATE INDEX IF NOT EXISTS idx_trip_polls_trip ON trip_polls (trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_polls_due ON trip_polls (status, deadline);

CREATE TABLE IF NOT EXISTS trip_poll_options (
    id          VARCHAR(255) PRIMARY KEY,
    poll_id     VARCHAR(255) NOT NULL REFERENCES trip_polls (id) ON DELETE CASCADE,
    position    INTEGER      NOT NULL DEFAULT 0,
    -- testo dell'opzione (sondaggio)
    label       VARCHAR(255),
    -- posto del Food (pasto): se il posto viene eliminato, l'opzione (e i suoi voti) spariscono con lui
    place_id    VARCHAR(255) REFERENCES trip_places_to_eat (id) ON DELETE CASCADE,
    proposed_by VARCHAR(255) NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT uq_trip_poll_options_place UNIQUE (poll_id, place_id)
);
CREATE INDEX IF NOT EXISTS idx_trip_poll_options_poll ON trip_poll_options (poll_id);
CREATE INDEX IF NOT EXISTS idx_trip_poll_options_place ON trip_poll_options (place_id);

-- Un voto per persona e per voto: cambiare voto aggiorna la riga.
CREATE TABLE IF NOT EXISTS trip_poll_votes (
    poll_id   VARCHAR(255) NOT NULL REFERENCES trip_polls (id) ON DELETE CASCADE,
    user_id   VARCHAR(255) NOT NULL,
    option_id VARCHAR(255) NOT NULL REFERENCES trip_poll_options (id) ON DELETE CASCADE,
    voted_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (poll_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_trip_poll_votes_option ON trip_poll_votes (option_id);
