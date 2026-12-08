package founder

import (
	"bytes"
	"context"
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"testing"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
)

func publishAnalyticsFixture(t *testing.T, source string) (*Store, string) {
	t.Helper()
	root := t.TempDir()
	raw, local, clean := filepath.Join(root, "backup"), filepath.Join(root, "clean.sqlite"), filepath.Join(root, "published")
	if err := snapshot.Create(t.Context(), source, raw, nil); err != nil {
		t.Fatal(err)
	}
	if err := ProjectMobileSnapshot(t.Context(), raw, local, testConfig()); err != nil {
		t.Fatal(err)
	}
	if err := snapshot.CreateWithMetadata(t.Context(), local, clean, nil,
		snapshot.Metadata{Profile: snapshot.Analytics, AnalyticsSchema: snapshot.AnalyticsVersion}); err != nil {
		t.Fatal(err)
	}
	store, err := OpenHTTP(t.Context(), clean, testConfig(), snapshot.Analytics)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.Close() })
	return store, clean
}

func TestAnalyticsMetricsSeriesAndCoverage(t *testing.T) {
	db, source := modernFixture(t)
	mustExec(t, db, `UPDATE events SET is_concluded=1 WHERE id IN (102,104,201);
		UPDATE events SET start_datetime='2025-04-04T18:00:00Z' WHERE id=102;
		ALTER TABLE page_engagements ADD COLUMN duration_seconds INTEGER;
		CREATE TABLE matchday_qr_arrivals(organization_id INTEGER,event_id INTEGER,landed_at TEXT,token_key TEXT);
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<41)
		INSERT INTO matchday_qr_arrivals SELECT 1,104,CASE WHEN n<=30 THEN 'confirmed' END,'PRIVATE-DO-NOT-EXPORT' FROM seq WHERE n<=40;
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<20)
		INSERT INTO matchday_qr_arrivals SELECT 1,101,CASE WHEN n<=10 THEN 'confirmed' END,'PRIVATE-DO-NOT-EXPORT' FROM seq;
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<25)
		INSERT INTO matchday_qr_arrivals SELECT 1,102,CASE WHEN n<=24 THEN 'confirmed' END,'PRIVATE-DO-NOT-EXPORT' FROM seq;
		INSERT INTO matchday_qr_arrivals VALUES(2,101,'confirmed','outside-org');
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<20)
		INSERT INTO page_engagements SELECT 101,'PRIVATE-DO-NOT-EXPORT-'||n,30 FROM seq WHERE n<=10;
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<20)
		INSERT INTO page_engagements SELECT 104,'PRIVATE-DO-NOT-EXPORT-'||n,60 FROM seq;
		INSERT INTO page_engagements VALUES (101,'excluded-zero',0);
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<40)
		INSERT INTO page_engagements SELECT 102,'same-device',60 FROM seq;
		INSERT INTO engagement_report_snapshots VALUES
		  ('invalid-version',104,'2025-03-10T12:00:00Z','{"schema_version":7,"event":{"id":104},"recipient":{"id":"marketing"}}',7001);`)
	before, err := os.ReadFile(source)
	if err != nil {
		t.Fatal(err)
	}
	store, dir := publishAnalyticsFixture(t, source)
	after, err := os.ReadFile(source)
	if err != nil || !bytes.Equal(before, after) {
		t.Fatal("publisher modified the source fixture")
	}
	data, err := os.ReadFile(filepath.Join(dir, "arenaboostx.sqlite"))
	if err != nil || bytes.Contains(data, []byte(private)) || bytes.Contains(data, []byte("token_key")) ||
		bytes.Contains(data, []byte("duration_seconds")) || bytes.Contains(data, []byte("device_id")) {
		t.Fatal("minimized SQLite retained a source column or private marker")
	}
	client := connect(t, store, &bytes.Buffer{})
	reply := call(t, client, "get_matchday_kpis", matchdayInput{Scope: Scope{1, 101}})
	day := readData[matchdayResult](t, reply)
	if day.Basis != "recalculated_offline" || len(day.Metrics) != len(metricRegistry) {
		t.Fatalf("unexpected matchday result: %+v", day)
	}
	// Existing backend GetEventVoteCount, managed QR branch, and legacy duration loader.
	var ballots, opens, landings, seconds, observations int
	mustScan := func(q string, dest ...any) {
		t.Helper()
		if err := db.QueryRow(q).Scan(dest...); err != nil {
			t.Fatal(err)
		}
	}
	mustScan("SELECT COUNT(*) FROM votes WHERE event_id=101", &ballots)
	mustScan("SELECT COUNT(*),COUNT(landed_at) FROM matchday_qr_arrivals WHERE organization_id=1 AND event_id=101", &opens, &landings)
	mustScan("SELECT SUM(duration_seconds),COUNT(*) FROM page_engagements WHERE event_id=101 AND duration_seconds>0", &seconds, &observations)
	requireMetric(t, day.Metrics[0].metricValue, "available", 1)
	requireMetric(t, day.Metrics[1].metricValue, "available", float64(ballots))
	requireMetric(t, day.Metrics[2].metricValue, "available", 100*float64(landings)/float64(opens))
	requireMetric(t, day.Metrics[3].metricValue, "partial", float64(seconds)/float64(observations))
	if *day.Metrics[2].Numerator != 10 || *day.Metrics[2].Denominator != 20 {
		t.Fatal("QR numerator/denominator changed")
	}
	second := readData[matchdayResult](t, call(t, client, "get_matchday_kpis",
		matchdayInput{Scope: Scope{1, 104}, Codes: []string{qrCode}, Compare: "previous"}))
	if second.Comparison == nil || second.Comparison.EventID != 101 || *second.Comparison.Metrics[0].Delta != 25 {
		t.Fatalf("unexpected comparison: %+v", second.Comparison)
	}
	monthly := readData[seriesResult](t, call(t, client, "get_metric_series",
		seriesInput{OrgID: 1, Period: Period{"2025-03-01", "2025-05-01"}, Codes: []string{ballotsCode, qrCode, durationCode}, Grain: "month"}))
	if len(monthly.Buckets) != 2 || monthly.Buckets[0].Eligible != 2 {
		t.Fatalf("wrong monthly scope: %+v", monthly)
	}
	march, april := monthly.Buckets[0].Metrics, monthly.Buckets[1].Metrics
	requireMetric(t, march[0].metricValue, "available", 39)
	requireMetric(t, march[1].metricValue, "available", 100*40.0/60)
	requireMetric(t, march[2].metricValue, "partial", 50)
	for _, metric := range april {
		if metric.Status != "suppressed" || metric.Suppressed != 1 ||
			metric.Value != nil || metric.Numerator != nil || metric.Denominator != nil {
			t.Fatalf("monthly complement could be inferred: %+v", metric)
		}
	}
	index := readData[reportCoverageResult](t, call(t, client, "get_report_coverage",
		reportCoverageInput{OrgID: 1, Period: testPeriod, Profiles: []string{"executive", "marketing"}}))
	seen := make(map[int64][]reportCoverageValue)
	for _, event := range index.Events {
		seen[event.EventID] = event.Reports
	}
	if index.EligibleEvents == nil || *index.EligibleEvents != 3 ||
		seen[101][0].Status != "available" || *seen[101][0].MetricCount != 2 ||
		seen[104][1].Status != "incompatible" || *seen[104][1].Version != 7 {
		t.Fatalf("report coverage disagrees with approval projection: %+v", index)
	}
	if got := call(t, client, "get_matchday_kpis", matchdayInput{Scope: Scope{1, 201}}); got.Error != "not_found" {
		t.Fatalf("cross-org result: %+v", got)
	}
	if got := call(t, client, "get_metric_series", seriesInput{OrgID: 1, Period: testPeriod, Codes: []string{"invented"}, Grain: "month"}); got.Error != "invalid_input" {
		t.Fatalf("unknown metric accepted: %+v", got)
	}
	if err := store.db.QueryRowContext(t.Context(), "SELECT device_id FROM page_engagements").Scan(new(string)); err == nil {
		t.Fatal("reader exposed a source identity column")
	}
}

func requireMetric(t *testing.T, metric metricValue, status string, value float64) {
	t.Helper()
	if metric.Status != status || metric.Value == nil || math.Abs(*metric.Value-value) > 1e-8 {
		t.Fatalf("expected %s %f, got %+v", status, value, metric)
	}
}

func TestAnalyticsAggregationRejectsInvalidComponents(t *testing.T) {
	def := metricRegistry[2]
	seen := ratioMetric(10, 20, 100)
	incompatible := ratioMetric(21, 20, 100)
	unknownDenominator := numericMetric(42)
	for _, invalid := range []metricValue{incompatible, unknownDenominator} {
		got := aggregateSeries(def, []metricValue{seen, invalid}, true)
		if got.Status != "not_aggregable" || got.Value != nil || got.Numerator != nil || got.Denominator != nil {
			t.Fatalf("invalid populations leaked into a bucket: %+v", got)
		}
	}
	got := aggregateSeries(def, []metricValue{seen, {Status: "missing"}}, true)
	requireMetric(t, got.metricValue, "partial", 50)
	if got.Observed != 1 || got.Excluded != 1 || *got.Denominator != 20 {
		t.Fatal("missing event affected the denominator")
	}
}

func TestAnalyticsProfilesAndLegacy(t *testing.T) {
	_, source := fixture(t, `CREATE TABLE organizations(id INTEGER PRIMARY KEY); INSERT INTO organizations VALUES(1);
		CREATE TABLE events(id INTEGER PRIMARY KEY,organization_id INTEGER,is_concluded INTEGER,start_datetime TEXT);
		INSERT INTO events VALUES(101,1,1,'2025-03-03T19:00:00Z');
		CREATE TABLE votes(event_id INTEGER);`)
	legacy, raw := published(t, source, testConfig())
	// Simulate a pre-Level 2 manifest and preserve desktop compatibility.
	manifest, err := snapshot.ReadManifest(raw)
	if err != nil {
		t.Fatal(err)
	}
	manifest.Profile = ""
	content, err := json.Marshal(manifest)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(raw, "manifest.json"), content, 0o600); err != nil {
		t.Fatal(err)
	}
	old, err := Open(t.Context(), raw, testConfig())
	if err != nil {
		t.Fatal(err)
	}
	defer old.Close()
	if old.manifest.SnapshotProfile() != snapshot.LegacyUnknown || old.generation == legacy.generation {
		t.Fatal("legacy profile or generation ID is incorrect")
	}
	client := connect(t, old, &bytes.Buffer{})
	if v := call(t, client, "get_matchday_kpis", matchdayInput{Scope: Scope{1, 101}}); v.Coverage.Status != "unavailable" {
		t.Fatalf("missing analytics not reported: %+v", v)
	}
	if v := call(t, client, "get_event_voting_summary", votingInput{Scope: Scope{1, 101}}); v.Error != "" {
		t.Fatalf("legacy voting regression: %+v", v)
	}
	for _, try := range []snapshot.Profile{snapshot.Analytics, snapshot.MobileMinimized, snapshot.DesktopBackup} {
		if store, err := OpenHTTP(t.Context(), raw, testConfig(), try); err == nil {
			store.Close()
			t.Fatalf("HTTP accepted legacy source using %s", try)
		}
	}
	store, _ := publishAnalyticsFixture(t, source)
	availableClient := connect(t, store, &bytes.Buffer{})
	got := readData[matchdayResult](t, call(t, availableClient, "get_matchday_kpis", matchdayInput{Scope: Scope{1, 101}}))
	requireMetric(t, got.Metrics[1].metricValue, "available", 0)
	if got.Metrics[2].Status != "missing" || got.Metrics[2].Value != nil || got.Metrics[3].Status != "missing" {
		t.Fatalf("legacy source turned missing observations into zero: %+v", got.Metrics)
	}
	// A declared profile cannot override physically unapproved objects or columns.
	for _, schema := range []string{
		"CREATE TABLE fan_profiles(id INTEGER PRIMARY KEY, phone TEXT);",
		"ALTER TABLE events ADD COLUMN private_note TEXT;",
		"ALTER TABLE events ADD COLUMN private_note TEXT GENERATED ALWAYS AS ('private');",
		"CREATE VIEW private_view AS SELECT id FROM events;",
	} {
		_, unsafe := fixture(t, "CREATE TABLE organizations(id INTEGER PRIMARY KEY); CREATE TABLE events(id INTEGER PRIMARY KEY,organization_id INTEGER); "+schema)
		dir := filepath.Join(t.TempDir(), "forged")
		if err := snapshot.CreateWithMetadata(context.Background(), unsafe, dir, nil,
			snapshot.Metadata{Profile: snapshot.MobileMinimized}); err != nil {
			t.Fatal(err)
		}
		if store, err := OpenHTTP(t.Context(), dir, testConfig(), snapshot.MobileMinimized); err == nil {
			store.Close()
			t.Fatal("HTTP accepted a declared but unsafe physical schema")
		}
	}
}
