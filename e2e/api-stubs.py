"""Finti servizi esterni per i test e2e (Unsplash, GeoNames, Photon, Wikidata e Open-Meteo): stessa forma di risposta delle
API reali, nessuna rete esterna.

GeoNames
GET  /searchJSON?name_startsWith=...&username=e2e -> città il cui nome italiano o locale inizia con il testo

Photon (luoghi OpenStreetMap)
GET  /photon/api?q=...[&lat=&lon=][&lang=] -> GeoJSON dei luoghi che contengono il testo, i più vicini prima
                                             se c'è la posizione. Come l'istanza pubblica: lang solo
                                             default/de/en/fr (altrimenti 400). Un testo con "offline" -> 503.
                                             Con bbox=minLon,minLat,maxLon,maxLat solo i luoghi al suo interno.
GET  /photon/reverse?lat=&lon=&limit=1  -> indirizzo del punto (il "name" è quello di un locale vicino)

Wikidata (monumenti con il nome in italiano)
GET  /wikidata/w/api.php?action=wbsearchentities&search=...&language=it -> id delle entità che contengono il testo
GET  /wikidata/w/api.php?action=wbgetentities&ids=Q..|Q..&languages=... -> coordinate (P625) ed etichette
     Un testo con "offline" -> 503.

Open-Meteo (meteo della giornata nella guida)
GET  /open-meteo/v1/forecast?latitude=&longitude=&start_date=&end_date=&daily=...&hourly=...
     -> previsioni del giorno: sereno fino alle 15, pioggia dalle 16:00 (24° di massima). Con latitude >= 50
        sereno tutto il giorno (nessuna pioggia).

Wikipedia (suggerimenti di cosa visitare, #183)
GET  /wikipedia/w/api.php?action=query&generator=geosearch&ggscoord=lat|lng&ggsradius=... -> voci vicine (SIGHTS),
     con descrizione breve, coordinate e id Wikidata; le più vicine prima
GET  /wikipedia/w/api.php?action=query&prop=extracts&titles=A|B -> inizio delle voci
GET  /wikidata/w/api.php?action=wbgetentities&props=sitelinks&ids=... -> edizioni di Wikipedia (importanza)

Claude (Messages API finta, #183)
POST /anthropic/v1/messages -> sceglie tra i candidati: cantine per prime, poi gli altri nell'ordine ricevuto; aggiunge
     un id inventato e un doppione (il backend deve scartarli). Registra le richieste in /__state ("anthropic").

GET  /__fail?service=wikidata|photon|open-meteo|wikipedia|anthropic  -> mette fuori uso il servizio (503) finché non si chiama /__fail senza parametri

Unsplash
GET  /search/photos?query=...   -> 3 foto (alt con la query), richiede "Authorization: Client-ID e2e-fake-key"
GET  /photos/<id>/download      -> registra il "download" (linee guida Unsplash)
GET  /img/<id>                  -> immagine PNG servita al browser
GET  /__state                   -> per i test: ricerche e download ricevuti

Push service (Web Push, RFC 8030): gli endpoint delle subscription di test sono http://api-stubs:8000/push/<id>
POST /push/<id>                 -> registra il messaggio (cifrato) e risponde 201. Con <id> che inizia per
                                   "gone" risponde 410, per "missing" 404, per "fail" 500 (abbonamento scaduto/errore).
GET  /__push?id=<id>            -> per i test: messaggi ricevuti per quell'id (headers + body in base64)
"""
import base64
import json
import math
import os
import unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

KEY = os.environ.get("STUB_KEY", "e2e-fake-key")
PUBLIC = os.environ.get("PUBLIC_URL", "http://127.0.0.1:18090")
API = os.environ.get("API_URL", "http://api-stubs:8000")
IMAGE = open(os.environ.get("STUB_IMAGE", "/stub/photo.png"), "rb").read()
GEONAMES_USER = os.environ.get("STUB_GEONAMES_USER", "e2e")
CITIES = [
    # (geonameId, nome italiano, nome locale/internazionale, regione, nazione, codice, lat, lng, abitanti[, fcode])
    (2657896, "Zurigo", "Zürich", "Zurigo", "Svizzera", "CH", 47.36667, 8.55, 341730),
    (2562305, "Żurrieq", "Żurrieq", "Malta", "Malta", "MT", 35.83, 14.47, 11000),
    (3169070, "Roma", "Rome", "Lazio", "Italia", "IT", 41.89193, 12.51133, 2318895),
    (2867714, "Monaco di Baviera", "Munich", "Baviera", "Germania", "DE", 48.13743, 11.57549, 1260391),
    (2993458, "Monaco", "Monaco", "Monaco", "Principato di Monaco", "MC", 43.73333, 7.41667, 32965),
    (2267057, "Lisbona", "Lisbon", "Lisbona", "Portogallo", "PT", 38.71667, -9.13333, 517802),
    (2660646, "Ginevra", "Geneva", "Ginevra", "Svizzera", "CH", 46.20222, 6.14569, 183981),
    # Casi reali che il backend deve scartare:
    # traslitterazione minuscola trovata per "zur" (Zliten, Libia)...
    (2208425, "zuriten", "Zliten", "Misurata", "Libia", "LY", 32.46738, 14.56685, 109972),
    # ...e un quartiere (PPLX) di Zurigo.
    (6295515, "Zürich (Kreis 11)", "Zürich (Kreis 11)", "Zurigo", "Svizzera", "CH", 47.42, 8.53, 75000, "PPLX"),
]
POIS = [
    # (osm_type, osm_id, osm_key, osm_value, nome, via, civico, cap, città, nazione, lat, lon)
    # Senza posizione l'ordine è questo: la Sagrada Familia di Sabadell viene prima di quella di Barcellona.
    ("W", 693532629, "amenity", "place_of_worship", "Sagrada Familia", "Illa Sacra", "", "08203", "Sabadell", "España", 41.53135, 2.12031),
    ("R", 9194723, "amenity", "place_of_worship", "Basílica de la Sagrada Família", "Carrer de Mallorca", "401", "08013", "Barcelona", "España", 41.40350, 2.17443),
    ("N", 3397396651, "railway", "stop", "Sagrada Família", "Carrer de la Marina", "", "08013", "Barcelona", "España", 41.40399, 2.17510),
    ("W", 25356963, "tourism", "attraction", "Casa Batlló", "Passeig de Gràcia", "43", "08007", "Barcelona", "España", 41.39164, 2.16494),
    ("W", 27354262, "tourism", "attraction", "Colosseo", "Piazza del Colosseo", "", "00184", "Roma", "Italia", 41.89021, 12.49223),
    # Parigi: la torre (nome locale, a pochi metri dall'entità Wikidata Q243), un liceo a ~1 km e un omonimo
    # in Messico che il bbox della destinazione deve escludere.
    ("W", 5013364, "tourism", "attraction", "Tour Eiffel", "Avenue Anatole France", "5", "75007", "Paris", "France", 48.85826, 2.29450),
    ("N", 5013365, "amenity", "school", "Lycée Gustave Eiffel", "Rue Saint-Dominique", "", "75007", "Paris", "France", 48.85934, 2.30610),
    ("W", 6612931, "tourism", "attraction", "Torre Eiffel", "Calle Alameda", "", "20000", "Aguascalientes", "México", 21.88234, -102.28259),
]
# Wikidata: (id, etichette per lingua, alias italiani, coordinate P625 o None)
WIKIDATA = [
    ("Q243", {"it": "torre Eiffel", "fr": "tour Eiffel", "en": "Eiffel Tower"}, [], (48.858222, 2.2945)),
    ("Q134457469", {"it": "Torre Eiffel", "en": "Torre Eiffel"}, [], None),  # una canzone: senza coordinate
    ("Q99000001", {"it": "Torre Eiffel di Aguascalientes", "es": "Torre Eiffel"}, [], (21.88240, -102.28250)),
    ("Q10285", {"it": "Colosseo", "en": "Colosseum", "fr": "Colisée", "la": "Amphitheatrum Flavium"}, [], (41.890278, 12.492222)),
]
# Photon /reverse: (punto, proprietà). Il nome è quello di un locale vicino: il backend non deve usarlo.
REVERSE = [
    ((48.858222, 2.2945), {"osm_type": "N", "osm_id": 1, "osm_key": "amenity", "osm_value": "restaurant", "name": "Le Jules Verne",
                           "street": "Avenue Anatole France", "housenumber": "5", "postcode": "75007", "city": "Paris",
                           "country": "France", "countrycode": "FR"}),
    ((41.890278, 12.492222), {"osm_type": "R", "osm_id": 2, "osm_key": "historic", "osm_value": "archaeological_site", "name": "Colosseo",
                              "street": "Piazza del Colosseo", "postcode": "00184", "city": "Roma",
                              "country": "Italia", "countrycode": "IT"}),
]
# Wikipedia vicino a Marsala (37.798, 12.436): (id Wikidata, titolo, descrizione breve, lat, lng, edizioni, estratto).
# Le voci da scartare (stazione, strada, assedio, la città stessa) hanno tante edizioni: devono sparire lo stesso.
SIGHTS = [
    ("Q1", "Marsala", "comune italiano", 37.79823, 12.43601, 90, "Marsala è un comune italiano."),
    ("Q2", "Mozia", "città della Sicilia antica e sito archeologico nel comune italiano di Marsala (TP)", 37.8672, 12.4686, 35,
     "Mozia fu un'antica città fenicia, sita sull'isola di San Pantaleo, nello Stagnone di Marsala."),
    ("Q3", "Assedio di Lilibeo", "battaglia della prima guerra punica", 37.80, 12.43, 30, "L'assedio di Lilibeo fu..."),
    ("Q4", "Duomo di Marsala", "chiesa nel comune italiano di Marsala", 37.7987, 12.4343, 12,
     "La chiesa madre di Marsala è dedicata a San Tommaso di Canterbury."),
    ("Q5", "Stazione di Marsala", "stazione ferroviaria italiana", 37.7944, 12.4417, 10, "La stazione di Marsala..."),
    ("Q6", "Museo archeologico Baglio Anselmi", "museo italiano a Marsala", 37.8025, 12.4253, 8,
     "Il Museo archeologico regionale Lilibeo Baglio Anselmi è un museo archeologico che si trova a Capo Boeo a Marsala."),
    ("Q7", "Via Garibaldi (Marsala)", "strada di Marsala", 37.7985, 12.4350, 7, "Via Garibaldi è una strada..."),
    ("Q8", "Cantine Florio", "cantina vinicola di Marsala", 37.7867, 12.4472, 6,
     "Le Cantine Florio sono un'azienda vinicola storica di Marsala, fondata nel 1833."),
    ("Q9", "Isole dello Stagnone", "isole della laguna di Marsala", 37.8500, 12.4700, 5,
     "Le isole dello Stagnone si trovano nella laguna più vasta della Sicilia."),
    ("Q10", "Porta Garibaldi (Marsala)", "", 37.7996, 12.4349, 3, "Porta Garibaldi è una delle porte della città di Marsala."),
]
PHOTON_LANGS = {"default", "de", "en", "fr"}
state = {"searches": [], "downloads": [], "places": [], "poi": [], "wikidata": [], "reverse": [], "weather": [],
         "wikipedia": [], "anthropic": []}
# Messaggi ricevuti dal finto push service, per id della subscription.
pushes = {}
PUSH_HEADERS = ("TTL", "Urgency", "Topic", "Content-Encoding", "Content-Type", "Authorization")
# Servizi messi fuori uso dai test (GET /__fail?service=wikidata; GET /__fail per ripristinare).
failing = set()


def in_bbox(bbox, lat, lon):
    min_lon, min_lat, max_lon, max_lat = (float(v) for v in bbox.split(","))
    return min_lon <= lon <= max_lon and min_lat <= lat <= max_lat


def site_id(n):
    """Edizione di Wikipedia finta con solo lettere, come quelle vere ("itwiki"): 0 -> "xawiki", 12 -> "xbcwiki"."""
    return "x" + "".join(chr(97 + int(d)) for d in str(n)) + "wiki"


def fold(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").lower()


class Handler(BaseHTTPRequestHandler):
    def _json(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        url = urlparse(self.path)
        if url.path == "/anthropic/v1/messages":
            length = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(length) or b"{}")
            text = "".join(c.get("text", "") if isinstance(c, dict) else str(c)
                           for m in body.get("messages", []) for c in (m["content"] if isinstance(m["content"], list) else [m["content"]]))
            state["anthropic"].append({"model": body.get("model"), "apiKey": self.headers.get("x-api-key"),
                                       "outputConfig": body.get("output_config"), "maxTokens": body.get("max_tokens"),
                                       "candidates": [line.split(" | ")[0] for line in text.splitlines() if line.startswith("Q")]})
            if "anthropic" in failing:
                return self._json(529, {"type": "error", "error": {"type": "overloaded_error", "message": "Overloaded"}})
            ids = [line.split(" | ")[0] for line in text.splitlines() if line.startswith("Q")]
            names = {line.split(" | ")[0]: line for line in text.splitlines() if line.startswith("Q")}
            wineries = [i for i in ids if "cantin" in names[i].lower()]
            ordered = wineries + [i for i in ids if i not in wineries]
            category = lambda i: "experience" if i in wineries else "museum" if "museo" in names[i].lower() else "monument"
            places = [{"id": i, "category": category(i)} for i in ordered]
            places += [{"id": "Q999999", "category": "monument"}, {"id": ordered[0] if ordered else "Q0", "category": "other"}]
            return self._json(200, {
                "id": "msg_e2e", "type": "message", "role": "assistant", "model": body.get("model"),
                "content": [{"type": "text", "text": json.dumps({"places": places})}],
                "stop_reason": "end_turn", "stop_sequence": None,
                "usage": {"input_tokens": 1200, "output_tokens": 250},
            })
        if url.path.startswith("/push/"):
            push_id = url.path[len("/push/"):]
            length = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(length) if length else b""
            status = 410 if push_id.startswith("gone") else 404 if push_id.startswith("missing") else \
                500 if push_id.startswith("fail") else 201
            pushes.setdefault(push_id, []).append({
                "status": status,
                "headers": {h: self.headers.get(h) for h in PUSH_HEADERS},
                "body": base64.b64encode(body).decode(),
            })
            self.send_response(status)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        return self._json(404, {"errors": ["not found"]})

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/__state":
            return self._json(200, state)
        if url.path == "/__push":
            return self._json(200, pushes.get(parse_qs(url.query).get("id", [""])[0], []))
        if url.path.startswith("/img/"):
            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.send_header("Content-Length", str(len(IMAGE)))
            self.end_headers()
            self.wfile.write(IMAGE)
            return
        if url.path == "/__fail":
            failing.clear()
            failing.update(parse_qs(url.query).get("service", []))
            return self._json(200, {"failing": sorted(failing)})
        if url.path == "/open-meteo/v1/forecast":
            params = {k: v[0] for k, v in parse_qs(url.query).items()}
            state["weather"].append(params)
            if "open-meteo" in failing:
                return self._json(503, {"error": True, "reason": "Service Unavailable"})
            day = params.get("start_date", "2030-01-01")
            dry = float(params.get("latitude", "0")) >= 50
            rain = [not dry and h >= 16 for h in range(24)]
            temps = [round(15 + 9 * math.sin(math.pi * max(0, h - 6) / 16), 1) if 6 <= h <= 22 else 15.0 for h in range(24)]
            return self._json(200, {
                "latitude": float(params.get("latitude", "0")), "longitude": float(params.get("longitude", "0")),
                "timezone": "Europe/Rome", "timezone_abbreviation": "CEST", "utc_offset_seconds": 7200,
                "daily": {"time": [day], "weather_code": [1 if dry else 61], "temperature_2m_max": [max(temps)],
                          "temperature_2m_min": [min(temps)], "precipitation_probability_max": [5 if dry else 80],
                          "precipitation_sum": [0.0 if dry else 6.0]},
                "hourly": {"time": [f"{day}T{h:02d}:00" for h in range(24)], "temperature_2m": temps,
                           "precipitation_probability": [80 if r else 5 for r in rain],
                           "precipitation": [1.2 if r else 0.0 for r in rain],
                           "weather_code": [61 if r else (1 if 6 <= h <= 20 else 0) for h, r in enumerate(rain)]},
            })
        if url.path == "/photon/reverse":
            params = parse_qs(url.query)
            lat, lon = float(params.get("lat", ["0"])[0]), float(params.get("lon", ["0"])[0])
            state["reverse"].append({"lat": lat, "lon": lon, "userAgent": self.headers.get("User-Agent")})
            if "photon" in failing:
                return self._json(503, {"message": "Service Unavailable"})
            near = [(pt, props) for pt, props in REVERSE if math.hypot(pt[0] - lat, pt[1] - lon) < 0.01]
            return self._json(200, {"type": "FeatureCollection", "features": [{
                "type": "Feature", "geometry": {"type": "Point", "coordinates": [pt[1], pt[0]]}, "properties": props,
            } for pt, props in near[:1]]})
        if url.path == "/wikipedia/w/api.php":
            params = {k: v[0] for k, v in parse_qs(url.query).items()}
            state["wikipedia"].append({**params, "userAgent": self.headers.get("User-Agent")})
            if "wikipedia" in failing:
                return self._json(503, {"error": "Service Unavailable"})
            if params.get("generator") == "geosearch":
                lat, lng = (float(v) for v in params.get("ggscoord", "0|0").split("|"))
                radius_deg = int(params.get("ggsradius", "10000")) / 111_000
                near = sorted((p for p in SIGHTS if math.hypot(p[3] - lat, p[4] - lng) <= radius_deg),
                              key=lambda p: math.hypot(p[3] - lat, p[4] - lng))
                if not near:
                    return self._json(200, {"batchcomplete": True})
                return self._json(200, {"batchcomplete": True, "query": {"pages": [{
                    "pageid": i + 1, "ns": 0, "title": p[1],
                    **({"description": p[2], "descriptionsource": "central"} if p[2] else {}),
                    "coordinates": [{"lat": p[3], "lon": p[4], "primary": True, "globe": "earth"}],
                    "pageprops": {"wikibase_item": p[0]},
                } for i, p in enumerate(near)]}})
            if params.get("prop") == "extracts":
                titles = params.get("titles", "").split("|")
                return self._json(200, {"batchcomplete": True, "query": {"pages": [{
                    "pageid": i + 1, "ns": 0, "title": p[1], "extract": p[6],
                } for i, p in enumerate(SIGHTS) if p[1] in titles]}})
            return self._json(400, {"error": {"code": "badvalue"}})
        if url.path == "/wikidata/w/api.php":
            params = {k: v[0] for k, v in parse_qs(url.query).items()}
            state["wikidata"].append({**params, "userAgent": self.headers.get("User-Agent")})
            action = params.get("action")
            if "wikidata" in failing or "offline" in params.get("search", "").lower():
                return self._json(503, {"error": "Service Unavailable"})
            if action == "wbgetentities" and params.get("props") == "sitelinks":
                ids = params.get("ids", "").split("|")
                return self._json(200, {"success": 1, "entities": {p[0]: {"type": "item", "id": p[0], "sitelinks": {
                    site_id(n): {"site": site_id(n), "title": p[1]} for n in range(p[5])
                } | {"commonswiki": {"site": "commonswiki", "title": p[1]}}} for p in SIGHTS if p[0] in ids}})
            if action == "wbsearchentities":
                q = fold(params.get("search", ""))
                hits = [e for e in WIKIDATA if any(q in fold(v) for v in list(e[1].values()) + e[2])]
                lang = params.get("language", "en")
                return self._json(200, {"searchinfo": {"search": params.get("search")}, "success": 1, "search": [{
                    "id": e[0], "title": e[0], "label": e[1].get(lang, e[1].get("en", "")),
                } for e in hits[:int(params.get("limit", "7"))]]})
            if action == "wbgetentities":
                langs = params.get("languages", "").split("|")
                entities = {}
                for e in WIKIDATA:
                    if e[0] not in params.get("ids", "").split("|"):
                        continue
                    claims = {}
                    if e[3]:
                        claims["P625"] = [{"mainsnak": {"snaktype": "value", "property": "P625", "datatype": "globe-coordinate",
                                                        "datavalue": {"type": "globecoordinate", "value": {
                                                            "latitude": e[3][0], "longitude": e[3][1], "precision": 0.0001}}},
                                           "type": "statement", "rank": "normal"}]
                    entities[e[0]] = {"type": "item", "id": e[0], "claims": claims, "labels": {
                        lang: {"language": lang, "value": v} for lang, v in e[1].items() if lang in langs}}
                return self._json(200, {"entities": entities, "success": 1})
            return self._json(400, {"error": {"code": "badvalue"}})
        if url.path == "/photon/api":
            params = parse_qs(url.query)
            q = params.get("q", [""])[0]
            lat, lon = params.get("lat", [None])[0], params.get("lon", [None])[0]
            lang = params.get("lang", [None])[0]
            bbox = params.get("bbox", [None])[0]
            state["poi"].append({"q": q, "lat": lat, "lon": lon, "lang": lang, "zoom": params.get("zoom", [None])[0],
                                 "bbox": bbox, "userAgent": self.headers.get("User-Agent")})
            if lang is not None and lang not in PHOTON_LANGS:
                return self._json(400, {"lang": [{"message": "Language is not supported. Supported are: default, de, en, fr", "value": lang}]})
            if "offline" in q.lower() or "photon" in failing:
                return self._json(503, {"message": "Service Unavailable"})
            # Come Photon: con il bbox solo i luoghi al suo interno.
            hits = [p for p in POIS if (fold(q) in fold(p[4]) or fold(q) in fold(p[5]))
                    and (bbox is None or in_bbox(bbox, p[10], p[11]))]
            if lat is not None and lon is not None:
                hits.sort(key=lambda p: math.hypot(p[10] - float(lat), p[11] - float(lon)))
            limit = int(params.get("limit", ["15"])[0])
            return self._json(200, {"type": "FeatureCollection", "features": [{
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [p[11], p[10]]},
                "properties": {k: v for k, v in {
                    "osm_type": p[0], "osm_id": p[1], "osm_key": p[2], "osm_value": p[3], "type": "house",
                    "name": p[4], "street": p[5], "housenumber": p[6], "postcode": p[7], "city": p[8],
                    "country": p[9],
                }.items() if v != ""},
            } for p in hits[:limit]]})
        if url.path == "/searchJSON":
            params = parse_qs(url.query)
            if params.get("username", [""])[0] != GEONAMES_USER:
                # Come GeoNames: errore con HTTP 200 e oggetto "status".
                return self._json(200, {"status": {"message": "user account not enabled to use the free webservice.", "value": 10}})
            q = params.get("name_startsWith", [""])[0].lower()
            italian_only = params.get("searchlang", [""])[0] == "it"
            state["places"].append(q + (" [it]" if italian_only else ""))
            # searchlang=it: solo i nomi italiani (le traslitterazioni non sono "nomi italiani").
            hits = [c for c in CITIES if c[1].lower().startswith(q) and (not italian_only or c[1] != c[1].lower())
                    or (not italian_only and c[2].lower().startswith(q))]
            hits.sort(key=lambda c: -c[8])
            return self._json(200, {"totalResultsCount": len(hits), "geonames": [{
                "geonameId": c[0], "name": c[1], "toponymName": c[2], "adminName1": c[3],
                "countryName": c[4], "countryCode": c[5], "lat": str(c[6]), "lng": str(c[7]), "population": c[8],
                "fcode": c[9] if len(c) > 9 else "PPLA",
            } for c in hits]})
        if self.headers.get("Authorization") != f"Client-ID {KEY}":
            return self._json(401, {"errors": ["OAuth error: The access token is invalid"]})
        if url.path == "/search/photos":
            query = parse_qs(url.query).get("query", [""])[0]
            state["searches"].append(query)
            results = [{
                "id": f"stub{i}",
                "alt_description": f"{query} foto {i}",
                "urls": {"raw": f"{PUBLIC}/img/stub{i}?ixid=e2e"},
                "user": {"name": f"Fotografo {i}", "links": {"html": f"https://unsplash.com/@fotografo{i}"}},
                "links": {"download_location": f"{API}/photos/stub{i}/download?ixid=e2e"},
            } for i in range(1, 4)]
            return self._json(200, {"total": 3, "results": results})
        if url.path.startswith("/photos/") and url.path.endswith("/download"):
            state["downloads"].append(url.path.split("/")[2])
            return self._json(200, {"url": f"{PUBLIC}/img/x"})
        return self._json(404, {"errors": ["not found"]})

    def log_message(self, *args):
        pass


ThreadingHTTPServer(("0.0.0.0", 8000), Handler).serve_forever()
