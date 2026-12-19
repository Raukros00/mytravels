-- #181 Punto di partenza di ogni giornata dell'itinerario (casa, aeroporto, hotel…), condiviso dal gruppo,
-- con il mezzo per arrivare alla prima tappa. Solo una tabella nuova: nessun dato esistente viene toccato.
-- Al massimo un punto di partenza per giorno; eliminando il viaggio si eliminano anche i suoi.
CREATE TABLE IF NOT EXISTS trip_day_starts (
    id          VARCHAR(255) PRIMARY KEY,
    trip_id     VARCHAR(255) NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    day         INTEGER      NOT NULL CHECK (day >= 1),
    name        VARCHAR(255),
    address     TEXT,
    lat         DOUBLE PRECISION,
    lng         DOUBLE PRECISION,
    travel_mode VARCHAR(16)  NOT NULL DEFAULT 'driving',
    CONSTRAINT uq_trip_day_starts_day UNIQUE (trip_id, day)
);
