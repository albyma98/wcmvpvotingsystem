package founder

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func TestExpansionAcquisitionAndIdentityBoundaries(t *testing.T) {
	db, source := modernFixture(t)
	mustExec(t, db, `ALTER TABLE fan_profiles ADD COLUMN organization_id INTEGER;
		ALTER TABLE fan_profiles ADD COLUMN registration_pending INTEGER;
		ALTER TABLE engagement_report_signals ADD COLUMN name TEXT;
		CREATE TABLE fan_matchday_registrations(fan_id INTEGER PRIMARY KEY,organization_id INTEGER,event_id INTEGER);
		CREATE TABLE matchday_qr_arrivals(organization_id INTEGER,event_id INTEGER,landed_at TEXT);
		UPDATE events SET is_concluded=1 WHERE id IN (102,103,104);
		UPDATE votes SET user_id=0 WHERE event_id=102;
		UPDATE votes SET user_id=9003 WHERE event_id=104 AND id=101;
		WITH RECURSIVE seq(n) AS (SELECT 2 UNION ALL SELECT n+1 FROM seq WHERE n<25)
		INSERT INTO fan_profiles SELECT 9000+n,'PRIVATE-DO-NOT-EXPORT',1,0 FROM seq;
		INSERT INTO fan_profiles VALUES(42,'PRIVATE-DO-NOT-EXPORT',1,1),(43,'PRIVATE-DO-NOT-EXPORT',2,0);
		INSERT INTO fan_matchday_registrations SELECT id,1,101 FROM fan_profiles WHERE id BETWEEN 9002 AND 9013;
		INSERT INTO fan_matchday_registrations VALUES(42,1,101),(43,2,101),(9014,1,102),(9015,2,101);
		INSERT INTO engagement_report_signals(event_id,metadata,name)
			VALUES (103,'{"entry_channel":" arena "}','page_view'),(104,'{"entry_channel":"older-client"}','page_view');
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<25)
		INSERT INTO matchday_qr_arrivals SELECT 1,101,CASE WHEN n<=11 THEN 'confirmed' END FROM seq;
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<12)
		INSERT INTO matchday_qr_arrivals SELECT 1,102,CASE WHEN n<=11 THEN 'confirmed' END FROM seq;
		INSERT INTO matchday_qr_arrivals VALUES(2,101,'outside-org');`)
	store, dir := publishAnalyticsFixture(t, source)
	client := connect(t, store, &bytes.Buffer{})
	read := func(id int64) map[string]metricValue {
		t.Helper()
		day := readData[matchdayResult](t, call(t, client, "get_matchday_kpis", matchdayInput{Scope: Scope{1, id}}))
		result := make(map[string]metricValue)
		for _, metric := range day.Metrics {
			result[metric.Code] = metric.metricValue
		}
		return result
	}
	one, two, three, four := read(101), read(102), read(103), read(104)
	requireMetric(t, one[uniqueVotersCode], "available", 24)  // Shared browser does not merge verified direct profiles.
	requireMetric(t, one[registrationsCode], "available", 12) // Pending and foreign profiles/registrations are excluded.
	requireMetric(t, one[qrCode], "available", 44)
	requireMetric(t, one[qrOpeningsCode], "available", 25)
	requireMetric(t, one[qrArrivalsCode], "available", 11)
	if two[uniqueVotersCode].Status != "missing" || two[uniqueVotersCode].Reason != "vote_identity_reconciliation_required" {
		t.Fatal("guest vote was treated as a confirmed unique voter")
	}
	requireMetric(t, three[uniqueVotersCode], "available", 0)
	requireMetric(t, three[registrationsCode], "available", 0)
	if four[registrationsCode].Status != "missing" || four[registrationsCode].Value != nil ||
		four[uniqueVotersCode].Status != "suppressed" || four[uniqueVotersCode].Value != nil {
		t.Fatal("legacy registration zero or small complement was disclosed")
	}
	for _, code := range []string{registrationsCode, qrCode, qrOpeningsCode, qrArrivalsCode} {
		value := two[code]
		if value.Status != "suppressed" || value.Value != nil || value.Numerator != nil || value.Denominator != nil {
			t.Fatalf("small linked cell can be recovered: %s %+v", code, value)
		}
	}
	series := readData[seriesResult](t, call(t, client, "get_metric_series", seriesInput{
		OrgID: 1, Period: Period{"2025-03-01", "2025-05-01"}, Codes: []string{uniqueVotersCode, qrOpeningsCode, qrArrivalsCode, qrCode}, Grain: "month",
	}))
	for _, item := range series.Buckets[0].Metrics {
		if item.Code == uniqueVotersCode {
			if item.Status != "not_aggregable" || item.Value != nil {
				t.Fatal("unique profiles observed in multiple matches were added together")
			}
		} else if item.Status != "suppressed" || item.Value != nil {
			t.Fatalf("series exposed a complement for %s", item.Code)
		}
	}
	rows := readData[reportCoverageResult](t, call(t, client, "get_report_coverage", reportCoverageInput{OrgID: 1, Period: testPeriod}))
	if len(rows.Events) == 0 || rows.Events[0].Analytics == nil {
		t.Fatal("approved versus calculated coverage was not distinguished")
	}
	file, err := os.ReadFile(filepath.Join(dir, "arenaboostx.sqlite"))
	if err != nil || bytes.Contains(file, []byte(private)) || bytes.Contains(file, []byte("fan_id")) ||
		bytes.Contains(file, []byte("user_id")) || bytes.Contains(file, []byte("fan_profiles")) {
		t.Fatal("projection retained an identity field or a raw fixture marker")
	}
}

func TestExpansionMeasuredSessionIntervals(t *testing.T) {
	db, source := modernFixture(t)
	mustExec(t, db, `ALTER TABLE engagement_report_signals ADD COLUMN name TEXT;
		ALTER TABLE engagement_report_signals ADD COLUMN device_key TEXT;
		ALTER TABLE engagement_report_signals ADD COLUMN session_id TEXT;
		ALTER TABLE engagement_report_signals ADD COLUMN occurred_at TEXT;
		UPDATE events SET is_concluded=1 WHERE id IN (102,104);
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<10)
		INSERT INTO engagement_report_signals(event_id,name,device_key,session_id,occurred_at,metadata)
			SELECT 101,'active_time','PRIVATE-DO-NOT-EXPORT-'||n,'shared-session','2025-03-03T19:00:15Z',
				'{"seconds":50,"started_at":"2025-03-03T19:00:00Z"}' FROM seq;
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<10)
		INSERT INTO engagement_report_signals(event_id,name,device_key,session_id,occurred_at,metadata)
			SELECT 101,'active_time','PRIVATE-DO-NOT-EXPORT-'||n,'shared-session','2025-03-03T20:01:00Z',
				'{"seconds":30,"started_at":"2025-03-03T19:00:10Z","ended_at":"2025-03-03T19:00:25Z"}' FROM seq;
		INSERT INTO engagement_report_signals(event_id,name,device_key,session_id,occurred_at,metadata) VALUES
			(101,'active_time','PRIVATE-DO-NOT-EXPORT-1','shared-session','2025-03-03T19:00:15Z','{"seconds":15}'),
			(101,'active_time','PRIVATE-DO-NOT-EXPORT-1','guest-second-session','2025-03-03 19:01:08','{"seconds":8}'),
			(101,'active_time','invalid-browser','invalid-session','bad','{"seconds":14}'),
			(101,'active_time','ignored-without-session','','2025-03-03T19:00:15Z','{"seconds":15}'),
			(104,'active_time','small-browser','only-session','2025-03-09T20:00:15Z','{"seconds":15}');`)
	store, dir := publishAnalyticsFixture(t, source)
	client := connect(t, store, &bytes.Buffer{})
	read := func(id int64) metricValue {
		t.Helper()
		return readData[matchdayResult](t, call(t, client, "get_matchday_kpis", matchdayInput{
			Scope: Scope{1, id}, Codes: []string{measuredSessionCode},
		})).Metrics[0].metricValue
	}
	one := read(101)
	// Each of ten distinct browsers contributes [0,15] U [10,25].
	// One browser has a second eight-second session. The repeated interval
	// does not add time and the malformed/empty intervals add no session.
	requireMetric(t, one, "partial", 258.0/11)
	if *one.Numerator != 258 || *one.Denominator != 11 ||
		read(102).Status != "not_measurable" || read(104).Status != "suppressed" {
		t.Fatal("measured duration mixed invalid intervals, coorts or legacy evidence")
	}
	data, err := os.ReadFile(filepath.Join(dir, "arenaboostx.sqlite"))
	if err != nil || bytes.Contains(data, []byte("guest-second-session")) || bytes.Contains(data, []byte("occurred_at")) {
		t.Fatal("projections retained a measured signal instead of only its aggregate")
	}
}

func TestExpansionRegistryCompatibilityAndResponsePaging(t *testing.T) {
	db, source := modernFixture(t)
	mustExec(t, db, `WITH RECURSIVE seq(n) AS (SELECT 0 UNION ALL SELECT n+1 FROM seq WHERE n<28)
		INSERT INTO events SELECT 1000+n,1,'match','2025-03-05T19:00:00Z',11,12,0,1,1,1,'' FROM seq;`)
	store, dir := publishAnalyticsFixture(t, source)
	client := connect(t, store, &bytes.Buffer{})
	resource, err := client.ReadResource(t.Context(), &mcp.ReadResourceParams{URI: dictionaryURI})
	if err != nil || !strings.Contains(resource.Contents[0].Text, measuredSessionCode) {
		t.Fatal("dictionary does not advertise the materialized registry")
	}
	limit := 25
	in := seriesInput{OrgID: 1, Period: testPeriod, Grain: "event", Page: Page{Limit: &limit}}
	result, err := client.CallTool(t.Context(), &mcp.CallToolParams{Name: "get_metric_series", Arguments: in})
	if err != nil {
		t.Fatal(err)
	}
	if result.IsError || len(mustJSON(t, result)) > 60*1024 {
		t.Fatalf("expanded catalogue did not return a bounded page: %s", mustJSON(t, result.StructuredContent))
	}
	page := readData[seriesResult](t, call(t, client, "get_metric_series", in))
	if page.NextCursor == "" || len(page.Definitions) != len(metricRegistry) ||
		len(page.Buckets)*len(page.Definitions) > maxEventMetricCells {
		t.Fatalf("unexpected page size or lost cursor: %+v", page)
	}
	in.Page.Cursor = page.NextCursor
	next := readData[seriesResult](t, call(t, client, "get_metric_series", in))
	if next.Buckets[0].EventID == page.Buckets[len(page.Buckets)-1].EventID {
		t.Fatal("adaptive paging repeated an event")
	}
	tmp := t.TempDir()
	data, err := os.ReadFile(filepath.Join(dir, "arenaboostx.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(tmp, "previous.sqlite")
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatal(err)
	}
	copyDB, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	mustExec(t, copyDB, "UPDATE analytics_generation_metadata SET registry_version=?", previousRegistryVersion)
	mustExec(t, copyDB, "DELETE FROM analytics_event_facts WHERE code NOT IN (?,?,?,?)", concludedCode, ballotsCode, qrCode, durationCode)
	if err := copyDB.Close(); err != nil {
		t.Fatal(err)
	}
	previousDir := filepath.Join(tmp, "published")
	if err := snapshot.CreateWithMetadata(t.Context(), path, previousDir, nil,
		snapshot.Metadata{Profile: snapshot.Analytics, AnalyticsSchema: snapshot.AnalyticsVersion}); err != nil {
		t.Fatal(err)
	}
	previous, err := OpenHTTP(t.Context(), previousDir, testConfig(), snapshot.Analytics)
	if err != nil {
		t.Fatal(err)
	}
	defer previous.Close()
	old := connect(t, previous, &bytes.Buffer{})
	if v := call(t, old, "get_metric_series", in); v.Error != "invalid_input" {
		t.Fatal("page cursor crossed generations")
	}
	in.Page.Cursor = ""
	legacyPage := readData[seriesResult](t, call(t, old, "get_metric_series", in))
	if previous.analyticsRegistry != previousRegistryVersion || len(legacyPage.Definitions) != 4 {
		t.Fatal("previous registry did not keep its original definitions")
	}
	day := readData[matchdayResult](t, call(t, old, "get_matchday_kpis", matchdayInput{
		Scope: Scope{1, 101}, Codes: []string{measuredSessionCode},
	}))
	if day.Metrics[0].Reason != "metric_requires_newer_registry" || day.Metrics[0].Value != nil {
		t.Fatal("new metric appeared as observed in the older generation")
	}
	var envelope struct {
		Version string `json:"analytics_metric_definition_version"`
	}
	raw, err := old.CallTool(t.Context(), &mcp.CallToolParams{Name: "list_organizations", Arguments: map[string]any{}})
	if err != nil || json.Unmarshal(mustJSON(t, raw.StructuredContent), &envelope) != nil ||
		envelope.Version != previousRegistryVersion {
		t.Fatal("envelope does not identify the older registry")
	}
}
