package founder

const (
	previousRegistryVersion = "abx-analytics-2a.1"
	expandedRegistryVersion = "abx-analytics-2a.2"
	registryVersion         = "abx-analytics-2a.3"
)

const (
	concludedCode       = "direction.concluded_events"
	ballotsCode         = "mvp.ballots"
	qrCode              = "acquisition.managed_qr_conversion"
	durationCode        = "engagement.legacy_mean_duration"
	uniqueVotersCode    = "mvp.observed_unique_voters"
	registrationsCode   = "acquisition.matchday_registrations"
	qrOpeningsCode      = "acquisition.managed_qr_openings"
	qrArrivalsCode      = "acquisition.managed_qr_confirmed_arrivals"
	measuredSessionCode = "engagement.measured_session_duration"
	activeHoursCode     = "engagement.measured_active_hours"
	gameStartsCode      = "gaming.observed_game_starts"
	impressionsCode     = "sponsor.measured_impressions"
)

type metricDefinition struct {
	Code          string   `json:"code"`
	Namespace     string   `json:"namespace"`
	Version       string   `json:"version"`
	Formula       string   `json:"formula"`
	Unit          string   `json:"unit"`
	Numerator     string   `json:"numerator_definition"`
	Denominator   string   `json:"denominator_definition,omitempty"`
	Population    string   `json:"population"`
	Sources       []string `json:"sources"`
	Method        string   `json:"method"`
	Granularity   string   `json:"granularity"`
	Aggregation   string   `json:"aggregation"`
	Compatibility string   `json:"temporal_compatibility"`
	Availability  string   `json:"availability"`
	Suppression   string   `json:"suppression"`
	ManualSources []string `json:"manual_sources_excluded"`
	Since         string   `json:"registry_introduced,omitempty"`
}

var metricRegistry = []metricDefinition{
	{
		Code: concludedCode, Namespace: "direction", Version: "1",
		Formula: "Una gara per evento Live concluso", Unit: "count", Numerator: "Gare Live concluse",
		Population: "Eventi Live della società con is_concluded=1", Sources: []string{"events"},
		Method: "event_status", Granularity: "event", Aggregation: "sum",
		Compatibility: "Stesso scope Live e stessa definizione di conclusione",
		Availability:  "Stato di conclusione presente", Suppression: "Nessuna, conteggio istituzionale",
	},
	{
		Code: ballotsCode, Namespace: "mvp", Version: "1",
		Formula: "COUNT delle righe di votes associate all’evento", Unit: "count", Numerator: "Schede salvate",
		Population: "Schede MVP persistite per gara Live conclusa", Sources: []string{"votes"},
		Method: "stored_ballots", Granularity: "event", Aggregation: "sum",
		Compatibility: "Somma di schede evento, senza deduplica di persone tra gare",
		Availability:  "Fonte votes con event_id; zero ammesso", Suppression: "Da 1 a 9 schede, anche nei bucket che le includono",
	},
	{
		Code: qrCode, Namespace: "acquisition", Version: "1",
		Formula: "Arrivi confermati / aperture dei link QR gestiti × 100", Unit: "percent",
		Numerator: "Aperture con arrivo confermato", Denominator: "Aperture dei link QR gestiti",
		Population: "Aperture registrate per società e gara; unità di traffico, non persone",
		Sources:    []string{"matchday_qr_arrivals"}, Method: "managed_qr_arrivals", Granularity: "event", Aggregation: "weighted_ratio",
		Compatibility: "Solo QR gestiti; serie incompatibile con scansioni dichiarate o accessi attribuiti",
		Availability:  "Fonte, colonne e almeno un’apertura osservata",
		Suppression:   "Almeno 10 arrivi e 10 aperture senza arrivo; valore e componenti indivisibili",
		ManualSources: []string{"qr_scans"},
	},
	{
		Code: durationCode, Namespace: "engagement", Version: "1",
		Formula: "Secondi registrati / osservazioni di permanenza positive", Unit: "seconds",
		Numerator: "Secondi registrati nelle osservazioni positive", Denominator: "Osservazioni positive",
		Population: "Sole osservazioni legacy, con identità browser tecniche disponibili per il controllo della soglia",
		Sources:    []string{"page_engagements"}, Method: "legacy_duration", Granularity: "event", Aggregation: "weighted_ratio",
		Compatibility: "Solo regime legacy; media pesata sulle osservazioni, distinta dal tempo attivo moderno",
		Availability:  "Almeno un’osservazione positiva; sempre parziale sulla popolazione digitale",
		Suppression:   "Almeno 10 browser tecnici distinti riconoscibili; valore e componenti indivisibili",
	},
	{
		Code: uniqueVotersCode, Namespace: "mvp", Version: "1", Since: expandedRegistryVersion,
		Formula: "Profili distinti con voto accettato", Unit: "count", Numerator: "Identità di voto distinte",
		Population: "Votanti in una gara le cui schede sono tutte attribuite direttamente a profili verificati della società",
		Sources:    []string{"votes", "fan_profiles"}, Method: "direct_verified_vote_profiles", Granularity: "event",
		Aggregation: "event_only", Compatibility: "Ramo Matchday con attribuzione diretta completa; singolo evento",
		Availability: "Fonte voto e profili presenti; guest o profili non verificati richiedono riconciliazione",
		Suppression:  "Da 1 a 9 votanti, o differenza positiva da 1 a 9 rispetto alle schede",
	},
	{
		Code: registrationsCode, Namespace: "acquisition", Version: "1", Since: expandedRegistryVersion,
		Formula: "Conteggio delle registrazioni verificate attribuite alla gara dal server", Unit: "count",
		Numerator: "Registrazioni verificate", Population: "Una registrazione matchday per profilo non pendente della società",
		Sources: []string{"fan_matchday_registrations", "fan_profiles", "engagement_report_signals"},
		Method:  "event_registration", Granularity: "event", Aggregation: "sum",
		Compatibility: "Solo ramo Matchday event_registration; il fallback per giorno di registrazione è distinto",
		Availability:  "Almeno una registrazione verificata o prova di raccolta moderna per lo zero",
		Suppression:   "Da 1 a 9 registrazioni; si propaga ai bucket per metrica",
	},
	{
		Code: qrOpeningsCode, Namespace: "acquisition", Version: "1", Since: expandedRegistryVersion,
		Formula: "COUNT delle aperture dei link QR gestiti", Unit: "count", Numerator: "Aperture misurate",
		Population: "Aperture per società e gara", Sources: []string{"matchday_qr_arrivals"},
		Method: "managed_qr_arrivals", Granularity: "event", Aggregation: "sum",
		Compatibility: "Solo ramo QR gestiti; denominatore della conversione",
		Availability:  "Fonte e aperture osservate", Suppression: "Stessa coorte e soppressione della conversione e degli arrivi",
		ManualSources: []string{"qr_scans"},
	},
	{
		Code: qrArrivalsCode, Namespace: "acquisition", Version: "1", Since: expandedRegistryVersion,
		Formula: "COUNT(landed_at) per le aperture dei link QR gestiti", Unit: "count", Numerator: "Arrivi confermati",
		Population: "Aperture per società e gara", Sources: []string{"matchday_qr_arrivals"},
		Method: "managed_qr_arrivals", Granularity: "event", Aggregation: "sum",
		Compatibility: "Solo ramo QR gestiti; numeratore della conversione",
		Availability:  "Fonte e aperture osservate", Suppression: "Stessa coorte e soppressione della conversione e delle aperture",
		ManualSources: []string{"qr_scans"},
	},
	{
		Code: measuredSessionCode, Namespace: "engagement", Version: "1", Since: expandedRegistryVersion,
		Formula: "Secondi attivi misurati / sessioni attive misurate", Unit: "seconds",
		Numerator: "Unione degli intervalli attivi per browser e sessione", Denominator: "Coppie browser/sessione con intervalli validi",
		Population: "Sole sessioni con segnali active_time validi", Sources: []string{"engagement_report_signals"},
		Method: "matchday_active_session_intervals", Granularity: "event", Aggregation: "weighted_ratio",
		Compatibility: "Solo intervalli misurati a livello sessione; distinto da permanenza legacy, durata per persona e stime",
		Availability:  "Intervalli osservati; sempre parziale sulla popolazione digitale",
		Suppression:   "Almeno 10 browser tecnici distinti riconoscibili; valore e componenti indivisibili",
	},
	{
		Code: activeHoursCode, Namespace: "engagement", Version: "1", Since: registryVersion,
		Formula: "Somma dei secondi attivi misurati per sessione / 3600", Unit: "hours",
		Numerator:  "Ore di attività misurata nelle coppie browser/sessione",
		Population: "Sole sessioni con segnali active_time validi", Sources: []string{"engagement_report_signals"},
		Method: "matchday_active_session_intervals_total", Granularity: "event", Aggregation: "sum",
		Compatibility: "Somma di ore attive osservate in gare disgiunte. Esclude permanenza legacy e tempo stimato.",
		Availability:  "Intervalli osservati. Copertura parziale sul tempo complessivo della piattaforma.",
		Suppression:   "Stessa coorte e soppressione della durata media misurata",
	},
	{
		Code: gameStartsCode, Namespace: "gaming", Version: "1", Since: registryVersion,
		Formula: "Conteggio deduplicato degli avvii di round osservati nella telemetria di gioco", Unit: "count",
		Numerator: "Round avviati osservati", Population: "Avvii con gioco, round e browser riconoscibili. Un round Live condiviso conta una volta.",
		Sources: []string{"engagement_report_signals"}, Method: "deduplicated_game_start_telemetry", Granularity: "event", Aggregation: "sum",
		Compatibility: "Solo telemetria game_started. Esclude completamenti senza avvio e fonti operative o legacy non riconciliate.",
		Availability:  "Almeno un avvio riconoscibile. Sempre parziale rispetto a tutti gli avvii reali.",
		Suppression:   "Almeno 10 round e 10 browser tecnici distinti riconoscibili",
	},
	{
		Code: impressionsCode, Namespace: "sponsor", Version: "1", Since: registryVersion,
		Formula: "Somma delle impression HTML e geometriche registrate nel ledger sponsor", Unit: "count",
		Numerator: "Impression misurate", Population: "Esposizioni misurate per società e gara, aggregate su tutti gli sponsor",
		Sources: []string{"sponsor_measured_exposures"}, Method: "matchday_sponsor_measured_impressions", Granularity: "event", Aggregation: "sum",
		Compatibility: "Stesso ramo misurato Matchday. Distinto da copertura unica, impression visibili e click.",
		Availability:  "Almeno una riga di misurazione. Zero solo con misurazioni osservate senza impression.",
		Suppression:   "Per un totale positivo almeno 10 impression e 10 chiavi audience riconoscibili",
	},
}

func (d metricDefinition) inRegistry(version string) bool {
	switch version {
	case registryVersion:
		return true
	case expandedRegistryVersion:
		return d.Since == "" || d.Since == expandedRegistryVersion
	case previousRegistryVersion:
		return d.Since == ""
	default:
		return false
	}
}
