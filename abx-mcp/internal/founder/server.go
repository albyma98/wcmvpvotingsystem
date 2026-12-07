package founder

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"log/slog"
	"strconv"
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
	server.AddResource(&mcp.Resource{URI: dictionaryURI, Name: "data-dictionary", MIMEType: "text/markdown"}, func(context.Context, *mcp.ReadResourceRequest) (*mcp.ReadResourceResult, error) {
		return &mcp.ReadResourceResult{Contents: []*mcp.ResourceContents{{URI: dictionaryURI, MIMEType: "text/markdown", Text: dictionary}}}, nil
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
