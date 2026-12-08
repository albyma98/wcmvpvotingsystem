package founder

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type testReply struct {
	SchemaVersion       int             `json:"schema_version"`
	SQLiteSchemaVersion int             `json:"sqlite_schema_version"`
	DataSource          string          `json:"data_source"`
	Sources             []string        `json:"sources"`
	ReadAt              time.Time       `json:"read_at"`
	DataAsOf            *time.Time      `json:"data_as_of"`
	CapturedFrom        time.Time       `json:"captured_from"`
	CapturedThrough     time.Time       `json:"captured_through"`
	Scope               Scope           `json:"scope"`
	Coverage            Coverage        `json:"coverage"`
	Data                json.RawMessage `json:"data"`
	Error               string          `json:"error"`
}

func connect(t *testing.T, s *Store, logs *bytes.Buffer) *mcp.ClientSession {
	t.Helper()
	serverTransport, clientTransport := mcp.NewInMemoryTransports()
	server, err := NewServer(s, log.New(logs, "", 0)).Connect(t.Context(), serverTransport, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { server.Close() })
	client := mcp.NewClient(&mcp.Implementation{Name: "test-client", Version: "1"}, nil)
	session, err := client.Connect(t.Context(), clientTransport, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { session.Close() })
	return session
}

func call(t *testing.T, session *mcp.ClientSession, tool string, args any) testReply {
	t.Helper()
	res, err := session.CallTool(t.Context(), &mcp.CallToolParams{Name: tool, Arguments: args})
	if err != nil {
		t.Fatal(err)
	}
	raw := mustJSON(t, res)
	for _, secret := range []string{private, "private-raw-slug", "+391234567890", `"player_id"`, `"approved_by"`, `"fan_id"`, `"admin_id"`, `"ticket_code"`, `"device_id"`} {
		if bytes.Contains(raw, []byte(secret)) {
			t.Fatalf("tool %s disclosed a forbidden field or fixture value", tool)
		}
	}
	var reply testReply
	if err := json.Unmarshal(mustJSON(t, res.StructuredContent), &reply); err != nil {
		t.Fatal(err)
	}
	if reply.SchemaVersion != 1 || reply.SQLiteSchemaVersion <= 0 || reply.DataSource != "snapshot" || reply.CapturedFrom.IsZero() ||
		reply.CapturedThrough.Before(reply.CapturedFrom) || reply.ReadAt.Before(reply.CapturedThrough) || reply.Coverage.Status == "" || reply.Sources == nil ||
		(reply.DataAsOf != nil && reply.DataAsOf.After(reply.CapturedFrom)) {
		t.Fatalf("tool %s returned incomplete metadata: %+v", tool, reply)
	}
	if res.IsError != (reply.Error != "") {
		t.Fatalf("tool %s returned inconsistent error status", tool)
	}
	if len(res.Content) != 1 {
		t.Fatalf("tool %s has no text fallback", tool)
	}
	text, ok := res.Content[0].(*mcp.TextContent)
	var textReply map[string]any
	var structured map[string]any
	if !ok || json.Unmarshal([]byte(text.Text), &textReply) != nil ||
		json.Unmarshal(mustJSON(t, res.StructuredContent), &structured) != nil || !reflect.DeepEqual(structured, textReply) {
		t.Fatalf("tool %s has inconsistent structured and text responses", tool)
	}
	return reply
}

func TestToolDeadlineAndResultBudget(t *testing.T) {
	_, source := modernFixture(t)
	store, _ := published(t, source, testConfig())
	server := mcp.NewServer(&mcp.Implementation{Name: "budget-test", Version: "1"}, nil)
	state := &serverState{store: store, log: log.New(io.Discard, "", 0), gate: make(chan struct{}, 1)}
	scope := func(Scope) Scope { return Scope{} }
	register(server, state, "deadline", "", object(nil), nil, scope,
		func(ctx context.Context, _ Scope) (string, Coverage, error) {
			<-ctx.Done()
			return "", Coverage{}, ctx.Err()
		})
	register(server, state, "result_budget", "", object(nil), nil, scope,
		func(context.Context, Scope) (string, Coverage, error) {
			return strings.Repeat("x", 61*1024), available(), nil
		})
	serverTransport, clientTransport := mcp.NewInMemoryTransports()
	session, err := server.Connect(t.Context(), serverTransport, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer session.Close()
	client := mcp.NewClient(&mcp.Implementation{Name: "local", Version: "1"}, nil)
	conn, err := client.Connect(t.Context(), clientTransport, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	// Each trial follows the same registration/budget path as the three Analytics tools.
	if out := call(t, conn, "deadline", map[string]any{}); out.Error != "deadline_or_cancelled" {
		t.Fatalf("unexpected deadline outcome: %+v", out)
	}
	if out := call(t, conn, "result_budget", map[string]any{}); out.Error != "response_limit" {
		t.Fatalf("unexpected oversized result outcome: %+v", out)
	}
}

func readData[T any](t *testing.T, r testReply) T {
	t.Helper()
	var v T
	if r.Error != "" {
		t.Fatalf("unexpected MCP error %s", r.Error)
	}
	if err := json.Unmarshal(r.Data, &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func TestProtocolCatalogAndInvalidInput(t *testing.T) {
	_, source := modernFixture(t)
	s, _ := published(t, source, testConfig())
	var logs bytes.Buffer
	client := connect(t, s, &logs)
	tools, err := client.ListTools(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	names := make(map[string]bool)
	for _, tool := range tools.Tools {
		if tool.Annotations == nil || !tool.Annotations.ReadOnlyHint || tool.InputSchema == nil {
			t.Fatalf("tool %s is missing its read-only annotation or schema", tool.Name)
		}
		names[tool.Name] = true
	}
	want := map[string]bool{"list_organizations": true, "list_events": true, "get_event_status": true,
		"get_organization_overview": true, "get_event_voting_summary": true, "get_report_snapshot": true,
		"get_report_coverage": true, "get_matchday_kpis": true, "get_metric_series": true}
	if !reflect.DeepEqual(names, want) {
		t.Fatalf("unexpected tools %v", names)
	}
	resource, err := client.ReadResource(t.Context(), &mcp.ReadResourceParams{URI: dictionaryURI})
	if err != nil || len(resource.Contents) != 1 || !strings.HasPrefix(resource.Contents[0].Text, dictionary) {
		t.Fatalf("resource: %+v, %v", resource, err)
	}
	prompt, err := client.GetPrompt(t.Context(), &mcp.GetPromptParams{Name: "brief_matchday", Arguments: map[string]string{"org_id": "1", "event_id": "101"}})
	if err != nil || len(prompt.Messages) != 1 {
		t.Fatalf("prompt: %+v, %v", prompt, err)
	}
	id := map[string]any{"org_id": 1, "event_id": 101}
	for _, tc := range []struct {
		name string
		args any
	}{
		{"list_organizations", map[string]any{"sql": private}},
		{"list_organizations", map[string]any{"active": nil}},
		{"list_organizations", map[string]any{"page": map[string]any{"limit": 0}}},
		{"list_events", map[string]any{"org_id": 1}},
		{"list_events", map[string]any{"org_id": 1, "periodo": Period{From: "2025-02-30", To: "2025-03-31"}}},
		{"list_events", map[string]any{"org_id": 1, "periodo": testPeriod, "status": private}},
		{"get_organization_overview", map[string]any{"org_id": 1, "periodo": Period{From: "2025-01-01", To: "2025-07-01"}}},
		{"get_event_status", map[string]any{"org_id": 0, "event_id": 101}},
		{"get_event_status", map[string]any{"org_id": 1, "event_id": "101 OR 1=1"}},
		{"get_event_status", map[string]any{"org_id": 1, "event_id": 101.1}},
		{"get_event_status", map[string]any{"org_id": 1, "event_id": 9007199254740992}},
		{"get_event_voting_summary", map[string]any{"org_id": 1, "event_id": 101, "group_by": "player"}},
		{"get_report_snapshot", map[string]any{"org_id": 1, "event_id": 101, "profile": "private"}},
		{"get_report_snapshot", map[string]any{"org_id": 1, "event_id": 101, "selector": "sql"}},
	} {
		if r := call(t, client, tc.name, tc.args); r.Error != "invalid_input" || r.Scope != (Scope{}) {
			t.Fatalf("%s did not reject invalid input: %+v", tc.name, r)
		}
	}
	_ = call(t, client, "get_event_status", id)
	if strings.Contains(logs.String(), private) || strings.Contains(logs.String(), "event_id") {
		t.Fatal("logs contain request data")
	}
}

func TestOrganizationIsolationPagingAndMetricParity(t *testing.T) {
	db, source := modernFixture(t)
	s, _ := published(t, source, testConfig())
	client := connect(t, s, &bytes.Buffer{})
	orgs := readData[pageResult[organization]](t, call(t, client, "list_organizations", map[string]any{"page": map[string]int{"limit": 1}}))
	if len(orgs.Items) != 1 || orgs.Items[0].ID != 1 || orgs.Items[0].Name != "Club Alba" || orgs.NextCursor == "" {
		t.Fatalf("first page %+v", orgs)
	}
	nextPage := map[string]any{"limit": 1, "cursor": orgs.NextCursor}
	next := readData[pageResult[organization]](t, call(t, client, "list_organizations", map[string]any{"page": nextPage}))
	if len(next.Items) != 1 || next.Items[0].ID != 2 || next.NextCursor != "" || next.Items[0].Name != "" {
		t.Fatalf("second page %+v", next)
	}
	if res := call(t, client, "list_organizations", map[string]any{"sport": "Calcio", "page": nextPage}); res.Error != "invalid_input" {
		t.Fatal("cursor accepted against a different filter")
	}
	events := readData[pageResult[event]](t, call(t, client, "list_events", map[string]any{"org_id": 1, "periodo": testPeriod}))
	var ids []int64
	for _, e := range events.Items {
		ids = append(ids, e.ID)
	}
	if !reflect.DeepEqual(ids, []int64{103, 104, 102, 101}) {
		t.Fatalf("unexpected scope or order %v", ids)
	}
	for _, tc := range []struct {
		period Period
		count  int
	}{
		{Period{From: "2025-03-30", To: "2025-03-31"}, 0},
		{Period{From: "2025-03-31", To: "2025-04-01"}, 1},
	} {
		page := readData[pageResult[event]](t, call(t, client, "list_events", map[string]any{"org_id": 1, "periodo": tc.period}))
		if len(page.Items) != tc.count {
			t.Fatalf("date boundary in Europe/Rome: %+v -> %+v", tc.period, page.Items)
		}
	}
	active := readData[pageResult[event]](t, call(t, client, "list_events", map[string]any{"org_id": 1, "periodo": testPeriod, "status": "active"}))
	if len(active.Items) != 1 || active.Items[0].ID != 102 || active.Items[0].Status != "active" {
		t.Fatalf("active event filter %+v", active)
	}
	for _, target := range []Scope{{2, 101}, {1, 201}, {1, 105}, {3, 101}, {4, 401}, {1, 10000000}} {
		for _, tool := range []string{"get_event_status", "get_event_voting_summary", "get_report_snapshot"} {
			if r := call(t, client, tool, target); r.Error != "not_found" || r.Scope != (Scope{}) {
				t.Fatalf("%s leaked or accepted an out-of-scope event: %+v", tool, r)
			}
		}
	}
	status := readData[eventStatus](t, call(t, client, "get_event_status", Scope{1, 101}))
	if status.VotingOpen == nil || *status.VotingOpen || status.Event.Status != "concluded" || status.Features["show_feedback_survey"] == nil || !*status.Features["show_feedback_survey"] {
		t.Fatalf("event status %+v", status)
	}
	want := mustQueryInt(t, db, `SELECT COUNT(1) FROM votes WHERE event_id=?`, 101)
	if status.Ballots.Value == nil || *status.Ballots.Value != want {
		t.Fatalf("GetEventVoteCount parity, got %+v want %d", status.Ballots, want)
	}
	grouped := readData[votingSummary](t, call(t, client, "get_event_voting_summary", votingInput{Scope{1, 101}, "team"}))
	if grouped.Breakdown == nil || len(grouped.Breakdown.Items) != 2 || *grouped.Ballots.Value != want || grouped.Breakdown.Items[0].Ballots+grouped.Breakdown.Items[1].Ballots != want {
		t.Fatalf("ballot totals are inconsistent: %+v", grouped)
	}
	rare := readData[votingSummary](t, call(t, client, "get_event_voting_summary", votingInput{Scope{1, 104}, "team"}))
	if rare.Breakdown.Status != "suppressed" || len(rare.Breakdown.Items) != 0 {
		t.Fatalf("complementary suppression failed: %+v", rare.Breakdown)
	}
	zero := readData[votingSummary](t, call(t, client, "get_event_voting_summary", Scope{1, 103}))
	if zero.Ballots.Value == nil || *zero.Ballots.Value != 0 || zero.Ballots.Status != "available" {
		t.Fatalf("a measured zero was lost: %+v", zero.Ballots)
	}
	in := overviewInput{1, &testPeriod}
	summaryReply := call(t, client, "get_organization_overview", in)
	if summaryReply.Error != "" {
		_, _, err := s.getOrganizationOverview(t.Context(), in)
		t.Fatalf("overview failed with %s: %v", summaryReply.Error, err)
	}
	summary := readData[overview](t, summaryReply)
	activated := mustQueryInt(t, db, `SELECT count(1) FROM events e WHERE e.organization_id=1 AND type='match' AND (e.is_active OR e.is_concluded
		OR EXISTS(SELECT 1 FROM engagement_report_signals s WHERE s.event_id=e.id)
		OR EXISTS(SELECT 1 FROM votes v WHERE v.event_id=e.id)
		OR EXISTS(SELECT 1 FROM event_feedback f WHERE f.event_id=e.id)
		OR EXISTS(SELECT 1 FROM fan_wallet_movements w WHERE w.event_id=e.id AND w.organization_id=e.organization_id))`)
	if *summary.Events.Value != 4 || *summary.Activated.Value != activated || *summary.Concluded.Value != 1 ||
		*summary.WithMonitoring.Value != 1 || *summary.Ballots.Value != 39 || summary.Ballots.Status != "partial" || summary.LastActivity.EventID != 104 {
		t.Fatalf("overview aggregation %+v", summary)
	}
}

func TestReportProjectionAndNoWrites(t *testing.T) {
	db, source := modernFixture(t)
	s, dir := published(t, source, testConfig())
	client := connect(t, s, &bytes.Buffer{})
	path := filepath.Join(dir, "arenaboostx.sqlite")
	before, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	attach := filepath.Join(t.TempDir(), "attached.sqlite")
	for _, statement := range []string{
		`INSERT INTO votes(id) VALUES(999)`, `UPDATE events SET votes_closed=0`, `DELETE FROM votes`,
		`CREATE TABLE unexpected(id INTEGER)`, `CREATE TEMP TABLE unexpected(id INTEGER)`, `DROP TABLE votes`,
		`PRAGMA query_only=0`, `PRAGMA user_version=1`, `PRAGMA wal_checkpoint`, `VACUUM`,
		`SELECT password_hash FROM admins`, `SELECT phone FROM fan_profiles`, `SELECT device_id FROM votes`,
		`SELECT payload FROM engagement_report_calculations`,
	} {
		if _, err := s.db.ExecContext(t.Context(), statement); err == nil {
			t.Fatalf("reader unexpectedly accepted %s", statement)
		}
	}
	if _, err := s.db.ExecContext(t.Context(), `ATTACH DATABASE ? AS untrusted`, attach); err == nil {
		t.Fatal("reader accepted ATTACH")
	}
	if _, err := os.Stat(attach); !os.IsNotExist(err) {
		t.Fatal("denied ATTACH created a file")
	}
	report := readData[approvedReport](t, call(t, client, "get_report_snapshot", reportInput{Scope{1, 101}, "executive", "latest_approved"}))
	if report.ReportVersion != 3 || report.ApprovedAt == nil || report.ApprovedAt.Hour() != 11 || report.Profile != "executive" {
		t.Fatalf("wrong approval selected: %+v", report)
	}
	metrics := make(map[string]reportMetric)
	for _, metric := range report.Metrics {
		metrics[metric.Code] = metric
	}
	if len(metrics) != 6 || metrics["visitors"].Value == nil || *metrics["visitors"].Value != 37 ||
		metrics["mvp_participation"].Value == nil || *metrics["mvp_participation"].Value != 50 || metrics["game_participation"].Status != "missing" {
		t.Fatalf("report metric parity or missing value failed: %+v", metrics)
	}
	for _, code := range []string{"new_profiles", "event_retention", "multi_experience"} {
		m := metrics[code]
		if m.Status != "suppressed" || m.Value != nil || m.Numerator != nil || m.Denominator != nil {
			t.Fatalf("report metric %s exposed a small or corrected cohort: %+v", code, m)
		}
	}
	if r := call(t, client, "get_report_snapshot", reportInput{Scope{1, 101}, "sponsor", ""}); r.Coverage.Status != "missing" {
		t.Fatal("a sponsor-specific report was returned as event-wide")
	}
	after, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(before, after) {
		t.Fatal("the reader modified the published SQLite snapshot")
	}
	if n := mustQueryInt(t, db, `SELECT count(1) FROM engagement_report_calculations`); n != 1 {
		t.Fatal("reading an approval created a calculation")
	}
	if files, err := os.ReadDir(dir); err != nil || len(files) != 2 {
		t.Fatalf("the reader created sidecars: %v, %v", files, err)
	}
}

func TestLegacyMissingIsNull(t *testing.T) {
	_, path := fixture(t, `CREATE TABLE organizations(id INTEGER PRIMARY KEY); INSERT INTO organizations VALUES(1);
	CREATE TABLE events(id INTEGER PRIMARY KEY,organization_id INTEGER,start_datetime TEXT);
	INSERT INTO events VALUES(101,1,'2025-03-03T19:00:00Z');`)
	s, _ := published(t, path, testConfig())
	client := connect(t, s, &bytes.Buffer{})
	res := call(t, client, "get_event_status", Scope{1, 101})
	if res.Error != "" {
		_, _, err := s.getEventStatus(t.Context(), Scope{1, 101})
		t.Fatalf("legacy status failed with %s: %v", res.Error, err)
	}
	status := readData[eventStatus](t, res)
	if res.Coverage.Status != "partial" || status.VotingOpen != nil || status.Ballots.Value != nil || status.Ballots.Status != "missing" || status.Features["show_feedback_survey"] != nil {
		t.Fatalf("missing columns or tables collapsed to zero: %+v", status)
	}
	r := call(t, client, "get_report_snapshot", Scope{1, 101})
	if r.Coverage.Status != "missing" || r.Error != "" {
		t.Fatalf("missing report storage is not a measured zero: %+v", r)
	}
}
