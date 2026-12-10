package founder

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"log/slog"
	"strconv"
	"strings"
	"time"

	"github.com/google/jsonschema-go/jsonschema"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const dictionaryURI = "arenaboostx://docs/data-dictionary"
const dictionary = `# Dizionario ArenaBoostX

org_id è una società autorizzata. event_id identifica soltanto una partita Live di quella società.
periodo usa le date civili Europe/Rome, con inizio incluso e fine esclusa.
ballots conta le schede persistite. Il consuntivo per società esclude le partite con meno di 10 schede positive.
available indica una misura presente, partial una copertura incompleta, missing una fonte o osservazione assente.
suppressed indica un valore protetto. null indica un valore non pubblicato o indisponibile.
data_as_of è la data nota della fonte, oppure null. captured_from e captured_through descrivono la copia.
acquired_from e acquired_through descrivono l’acquisizione a monte. Una finestra di copia non indica il cutoff delle singole fonti.
snapshot_profile distingue fixture, copie integrali, proiezioni e snapshot legacy non classificati.
snapshot_generation_id identifica una generazione. Ricominciare la paginazione al cambio di generazione.
I tool Level 2A richiedono analytics_schema_version=2. I KPI ricalcolati offline e gli indici dei report approvati hanno provenienze distinte.
Le percentuali e le medie mensili usano somme di numeratori e denominatori compatibili. Un bucket con una gara soppressa resta soppresso.
`

type serverState struct {
	store *Store
	log   *log.Logger
	gate  chan struct{}
}

func NewServer(store *Store, logger *log.Logger) *mcp.Server {
	if logger == nil {
		logger = log.New(io.Discard, "", 0)
	}
	s := &serverState{store: store, log: logger, gate: make(chan struct{}, 1)}
	server := mcp.NewServer(&mcp.Implementation{Name: "arenaboostx-founder", Version: "1.0.0"}, &mcp.ServerOptions{
		Logger: slog.New(slog.DiscardHandler), // SDK diagnostics can contain request data.
	})
	type properties = map[string]any
	id := properties{"type": "integer", "minimum": 1, "maximum": (1 << 53) - 1}
	date := properties{"type": "string", "pattern": `^[0-9]{4}-[0-9]{2}-[0-9]{2}$`}
	period := object(properties{"from": date, "to": date}, "from", "to")
	page := object(properties{
		"limit":  properties{"type": "integer", "minimum": 1, "maximum": 50},
		"cursor": properties{"type": "string", "minLength": 1, "maxLength": 24},
	})
	register(server, s, "list_organizations", "Elenca le società autorizzate con sport, attivazione, bar e assegnazione arena.",
		object(properties{"active": properties{"type": "boolean"}, "sport": enumeration(sports), "page": page}),
		[]string{"organizations"}, func(organizationInput) Scope { return Scope{} }, store.listOrganizations)
	register(server, s, "list_events", "Elenca il calendario e lo storico Live nello scope della società. Il periodo dura al massimo 90 giorni.",
		object(properties{"org_id": id, "periodo": period, "status": enumeration(eventStatuses), "page": page}, "org_id", "periodo"),
		[]string{"organizations", "events"}, func(in eventsInput) Scope { return Scope{OrgID: in.OrgID} }, store.listEvents)
	register(server, s, "get_event_status", "Legge fase della partita, voto e funzionalità configurate nello snapshot.",
		object(properties{"org_id": id, "event_id": id}, "org_id", "event_id"),
		[]string{"organizations", "events", "votes"}, func(in Scope) Scope { return in }, store.getEventStatus)
	register(server, s, "get_organization_overview", "Riepiloga partite, attivazioni, monitoraggio e schede pubblicabili. Di default usa gli ultimi 90 giorni di calendario dello snapshot.",
		object(properties{"org_id": id, "periodo": period}, "org_id"),
		[]string{"organizations", "events", "votes", "engagement_report_signals", "event_feedback", "fan_wallet_movements", "tracking_events", "page_engagements", "matchday_api_requests"},
		func(in overviewInput) Scope { return Scope{OrgID: in.OrgID} }, store.getOrganizationOverview)
	register(server, s, "get_event_voting_summary", "Conta le schede MVP salvate e, quando pubblicabile, restituisce la distribuzione per squadra.",
		object(properties{"org_id": id, "event_id": id, "group_by": enumeration([]string{"none", "team"})}, "org_id", "event_id"),
		[]string{"organizations", "events", "votes", "players"}, func(in votingInput) Scope { return in.Scope }, store.getVotingSummary)
	register(server, s, "get_report_snapshot", "Legge dall'archivio l'ultimo report approvato a livello evento, con eventuale filtro per destinatario.",
		object(properties{"org_id": id, "event_id": id, "profile": enumeration(profiles), "selector": enumeration([]string{"latest_approved"})}, "org_id", "event_id"),
		[]string{"organizations", "events", "engagement_report_snapshots"}, func(in reportInput) Scope { return in.Scope }, store.getReportSnapshot)
	var metricCodes []string
	for _, metric := range metricRegistry {
		metricCodes = append(metricCodes, metric.Code)
	}
	selection := func(values []string) properties {
		return properties{"type": "array", "minItems": 1, "maxItems": len(values), "uniqueItems": true, "items": enumeration(values)}
	}
	register(server, s, "get_report_coverage", "Indice dei report approvati per eventi Live della società.",
		object(properties{"org_id": id, "periodo": period, "profiles": selection(append([]string{"latest"}, profiles...)),
			"page": page}, "org_id", "periodo"),
		[]string{"events", "analytics_report_coverage"}, func(in reportCoverageInput) Scope { return Scope{OrgID: in.OrgID} }, store.getReportCoverage)
	register(server, s, "get_matchday_kpis", "KPI materializzati di una gara Live conclusa e confronto compatibile opzionale.",
		object(properties{"org_id": id, "event_id": id,
			"sections":     selection([]string{"direction", "mvp", "acquisition", "engagement", "gaming", "sponsor"}),
			"metric_codes": selection(metricCodes), "compare": enumeration([]string{"none", "previous"})}, "org_id", "event_id"),
		[]string{"events", "analytics_event_facts"}, func(in matchdayInput) Scope { return in.Scope }, store.getMatchdayKPIs)
	register(server, s, "get_metric_series", "Serie per gara conclusa o mese civile, con regole di aggregazione per metrica.",
		object(properties{"org_id": id, "periodo": period, "metric_codes": selection(metricCodes),
			"grain": enumeration([]string{"event", "month"}), "event_scope": enumeration([]string{"concluded"}), "page": page},
			"org_id", "periodo", "grain"),
		[]string{"events", "analytics_event_facts"}, func(in seriesInput) Scope { return Scope{OrgID: in.OrgID} }, store.getMetricSeries)
	server.AddResource(&mcp.Resource{URI: dictionaryURI, Name: "data-dictionary", MIMEType: "text/markdown"}, func(context.Context, *mcp.ReadResourceRequest) (*mcp.ReadResourceResult, error) {
		return &mcp.ReadResourceResult{Contents: []*mcp.ResourceContents{{URI: dictionaryURI, MIMEType: "text/markdown", Text: store.metricDictionary()}}}, nil
	})
	server.AddPrompt(&mcp.Prompt{Name: "brief_matchday", Description: "Prepara un riepilogo della partita dallo snapshot.", Arguments: []*mcp.PromptArgument{
		{Name: "org_id", Required: true}, {Name: "event_id", Required: true},
	}}, briefMatchday)
	return server
}

func object(properties map[string]any, required ...string) map[string]any {
	schema := map[string]any{"type": "object", "additionalProperties": false, "properties": properties}
	if len(required) > 0 {
		schema["required"] = required
	}
	return schema
}

func enumeration(values []string) map[string]any {
	return map[string]any{"type": "string", "enum": values}
}

func briefMatchday(_ context.Context, req *mcp.GetPromptRequest) (*mcp.GetPromptResult, error) {
	args := req.Params.Arguments
	org, orgErr := strconv.ParseUint(args["org_id"], 10, 53)
	event, eventErr := strconv.ParseUint(args["event_id"], 10, 53)
	if len(args) != 2 || orgErr != nil || eventErr != nil || org == 0 || event == 0 {
		return nil, errInvalid
	}
	text := "Usa get_event_status e get_event_voting_summary con org_id=" + strconv.FormatUint(org, 10) + " ed event_id=" + strconv.FormatUint(event, 10) +
		". Indica fase, voto, funzionalità coperte e finestra di acquisizione dello snapshot. Mantieni i valori mancanti o soppressi distinti da zero."
	return &mcp.GetPromptResult{Messages: []*mcp.PromptMessage{{Role: "user", Content: &mcp.TextContent{Text: text}}}}, nil
}

func register[In, Out any](server *mcp.Server, s *serverState, name, description string, input map[string]any, sources []string,
	scope func(In) Scope, run func(context.Context, In) (Out, Coverage, error)) {
	rawSchema, err := json.Marshal(input)
	var schema jsonschema.Schema
	if err != nil || json.Unmarshal(rawSchema, &schema) != nil {
		panic("invalid compiled MCP tool schema: " + name)
	}
	resolved, err := schema.Resolve(nil)
	if err != nil {
		panic("invalid compiled MCP tool schema: " + name)
	}
	openWorld := false
	server.AddTool(&mcp.Tool{Name: name, Description: description, InputSchema: input, Annotations: &mcp.ToolAnnotations{
		ReadOnlyHint: true, IdempotentHint: true, OpenWorldHint: &openWorld,
	}}, func(ctx context.Context, req *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		start := time.Now().UTC()
		reply := envelope{
			SchemaVersion: schemaVersion, SQLiteSchemaVersion: s.store.version, MetricDefinitionVersion: metricVersion,
			DataSource: "snapshot", Sources: []string{}, ReadAt: start, DataAsOf: s.store.manifest.SourceAsOf,
			CapturedFrom: s.store.manifest.CapturedFrom, CapturedThrough: s.store.manifest.CapturedThrough,
			SnapshotProfile: string(s.store.manifest.SnapshotProfile()), SnapshotGenerationID: s.store.generation,
			AcquiredFrom: s.store.manifest.AcquiredFrom, AcquiredThrough: s.store.manifest.AcquiredThrough,
		}
		if s.store.hasAnalytics() {
			reply.AnalyticsSchemaVersion = &s.store.manifest.AnalyticsSchema
			reply.AnalyticsMetricVersion = s.store.analyticsRegistry
		}
		defer func() {
			s.log.Printf("tool=%s outcome=%s duration_ms=%d", name, reply.Coverage.Status, time.Since(start).Milliseconds())
		}()
		fail := func(code string) (*mcp.CallToolResult, error) {
			reply.Error = code
			reply.Data, reply.Scope = nil, Scope{}
			reply.Coverage = coverage("unavailable", code)
			return encodeResult(reply)
		}
		raw := req.Params.Arguments
		if len(raw) == 0 {
			raw = json.RawMessage(`{}`)
		}
		var args In
		var fields map[string]any
		if len(raw) > 4096 || decodeObject(raw, &args) != nil || json.Unmarshal(raw, &fields) != nil || resolved.Validate(fields) != nil {
			return fail("invalid_input")
		}
		select {
		case s.gate <- struct{}{}:
			defer func() { <-s.gate }()
		default:
			return fail("temporarily_unavailable")
		}
		ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		data, state, err := run(ctx, args)
		switch {
		case ctx.Err() != nil:
			return fail("deadline_or_cancelled")
		case errors.Is(err, errInvalid), errors.Is(err, errNotFound), errors.Is(err, errReportUnsupported):
			return fail(err.Error())
		case err != nil:
			return fail("snapshot_query_failed")
		}
		for _, table := range sources {
			if len(s.store.cols[table]) != 0 {
				reply.Sources = append(reply.Sources, table)
			}
		}
		reply.Data, reply.Coverage, reply.Scope = data, state, scope(args)
		res, err := encodeResult(reply)
		if err != nil {
			return fail("response_limit")
		}
		return res, nil
	})
}

func (s *Store) metricDictionary() string {
	if !s.hasAnalytics() {
		return dictionary + "\nQuesta generazione non contiene fatti Analytics.\n"
	}
	var result strings.Builder
	result.WriteString(dictionary)
	result.WriteString("\n## Metriche materializzate supportate in questa generazione\n\n")
	result.WriteString(s.analyticsRegistry + "\n\n")
	for _, metric := range metricRegistry {
		if metric.inRegistry(s.analyticsRegistry) {
			result.WriteString("- `" + metric.Code + "` (" + metric.Unit + "): " + metric.Formula + ". " + metric.Availability + ".\n")
		}
	}
	result.WriteString("\nPer scoprire definizioni complete, filtra per sections in get_matchday_kpis o ometti metric_codes in get_metric_series.\n")
	result.WriteString("Reach, FAR, retention e durata ricostruita non sono ricalcolati offline. Le approvazioni Engagement Report hanno definizioni e prove di copertura proprie.\n")
	return result.String()
}

func encodeResult(reply envelope) (*mcp.CallToolResult, error) {
	raw, err := json.Marshal(reply)
	if err != nil {
		return nil, err
	}
	res := &mcp.CallToolResult{IsError: reply.Error != "", StructuredContent: json.RawMessage(raw), Content: []mcp.Content{&mcp.TextContent{Text: string(raw)}}}
	msg, err := json.Marshal(res)
	if err != nil {
		return nil, err
	}
	if len(msg) > 60*1024 {
		return nil, errors.New("MCP result too large")
	}
	return res, nil
}
