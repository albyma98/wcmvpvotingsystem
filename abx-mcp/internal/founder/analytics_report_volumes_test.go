package founder

import (
	"bytes"
	"database/sql"
	"os"
	"path/filepath"
	"testing"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
)

func TestReportVolumesProjection(t *testing.T) {
	db, source := modernFixture(t)
	mustExec(t, db, `ALTER TABLE engagement_report_signals ADD COLUMN name TEXT;
		ALTER TABLE engagement_report_signals ADD COLUMN device_key TEXT;
		ALTER TABLE engagement_report_signals ADD COLUMN session_id TEXT;
		ALTER TABLE engagement_report_signals ADD COLUMN occurred_at TEXT;
		CREATE TABLE sponsor_measured_exposures(club_id INTEGER,match_id INTEGER,impression INTEGER,audience_key TEXT,method TEXT);
		UPDATE events SET is_concluded=1 WHERE id IN (102,103,104);
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<12)
		INSERT INTO sponsor_measured_exposures
			SELECT 1,101,1,'PRIVATE-SPONSOR-KEY-'||n,CASE WHEN n%2=0 THEN 'html_display' ELSE 'geometry' END FROM seq
			UNION ALL SELECT 1,102,1,'single-audience','html_display' FROM seq;
		INSERT INTO sponsor_measured_exposures VALUES
			(1,101,1,'PRIVATE-SPONSOR-KEY-1','geometry'),(1,101,0,'no-impression','geometry'),
			(2,101,1,'foreign-audience','geometry'),(1,103,0,'observed-zero','html_display');
		WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<12)
		INSERT INTO engagement_report_signals(event_id,name,device_key,session_id,occurred_at,metadata)
			SELECT 101,'game_started','browser-'||n,'session','2025-03-03T19:00:15Z',
				'{"game_id":"tap","round_id":"PRIVATE-ROUND-'||n||'"}' FROM seq
			UNION ALL SELECT 102,'game_started','single-browser','session','2025-03-04T19:00:15Z',
				'{"game_id":"tap","round_id":"round-'||n||'"}' FROM seq
			UNION ALL SELECT 101,'active_time','browser-'||n,'session','2025-03-03T19:00:15Z','{"seconds":15}' FROM seq;
		INSERT INTO engagement_report_signals(event_id,name,device_key,session_id,occurred_at,metadata) VALUES
			(101,'game_started','browser-1','session','2025-03-03T19:00:15Z','{"game_id":"tap","round_id":"PRIVATE-ROUND-1"}'),
			(101,'game_started','browser-1','session','2025-03-03T19:00:15Z','{"game_id":"tap","round_id":"shared-live","mode":"live"}'),
			(101,'game_started','browser-2','session','2025-03-03T19:00:15Z','{"game_id":"tap","round_id":"shared-live","mode":"live"}'),
			(101,'game_completed','browser-1','session','2025-03-03T19:00:15Z','{"game_id":"tap","round_id":"completion-only"}'),
			(101,'game_started','','session','2025-03-03T19:00:15Z','{"game_id":"tap","round_id":"no-identity"}'),
			(102,'active_time','single-browser','session','2025-03-04T19:00:15Z','{"seconds":15}'),
			(103,'game_started','browser-1','session','2025-03-05T19:00:15Z','{"game_id":"tap"}');`)

	store, dir := publishAnalyticsFixture(t, source)
	client := connect(t, store, &bytes.Buffer{})
	codes := []string{impressionsCode, gameStartsCode, activeHoursCode}
	read := func(id int64) map[string]metricValue {
		t.Helper()
		day := readData[matchdayResult](t, call(t, client, "get_matchday_kpis", matchdayInput{Scope: Scope{1, id}, Codes: codes}))
		values := make(map[string]metricValue)
		for _, m := range day.Metrics {
			values[m.Code] = m.metricValue
		}
		return values
	}
	one, two, three, four := read(101), read(102), read(103), read(104)
	requireMetric(t, one[impressionsCode], "available", 13)
	requireMetric(t, one[gameStartsCode], "partial", 13)
	requireMetric(t, one[activeHoursCode], "partial", 0.05)
	requireMetric(t, three[impressionsCode], "available", 0)
	if three[gameStartsCode].Status != "missing" || four[impressionsCode].Status != "missing" {
		t.Fatal("absence of telemetry was represented as a measured zero")
	}
	for _, value := range two {
		if value.Status != "suppressed" || value.Value != nil || value.Numerator != nil || value.Denominator != nil {
			t.Fatalf("small audience was released: %+v", value)
		}
	}
	series := readData[seriesResult](t, call(t, client, "get_metric_series", seriesInput{
		OrgID: 1, Period: testPeriod, Codes: codes, Grain: "month",
	}))
	for _, m := range series.Buckets[0].Metrics {
		if m.Status != "suppressed" || m.Value != nil {
			t.Fatalf("monthly total exposed a protected value: %+v", m)
		}
	}
	file, err := os.ReadFile(filepath.Join(dir, "arenaboostx.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	for _, marker := range []string{"PRIVATE-SPONSOR-KEY", "PRIVATE-ROUND", "audience_key", "device_key", "CREATE TABLE sponsor_measured_exposures"} {
		if bytes.Contains(file, []byte(marker)) {
			t.Fatalf("snapshot retained raw measurement %q", marker)
		}
	}
	if _, err := store.db.ExecContext(t.Context(), "SELECT audience_key FROM sponsor_measured_exposures"); err == nil {
		t.Fatal("MCP reader granted access to the sponsor ledger")
	}

	// An existing expanded snapshot continues to advertise its original nine definitions.
	tmp := t.TempDir()
	path := filepath.Join(tmp, "expanded.sqlite")
	if err := os.WriteFile(path, file, 0o600); err != nil {
		t.Fatal(err)
	}
	copyDB, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	mustExec(t, copyDB, "UPDATE analytics_generation_metadata SET registry_version=?", expandedRegistryVersion)
	mustExec(t, copyDB, "DELETE FROM analytics_event_facts WHERE code IN (?,?,?)", impressionsCode, gameStartsCode, activeHoursCode)
	if err := copyDB.Close(); err != nil {
		t.Fatal(err)
	}
	oldDir := filepath.Join(tmp, "published")
	if err := snapshot.CreateWithMetadata(t.Context(), path, oldDir, nil,
		snapshot.Metadata{Profile: snapshot.Analytics, AnalyticsSchema: snapshot.AnalyticsVersion}); err != nil {
		t.Fatal(err)
	}
	old, err := OpenHTTP(t.Context(), oldDir, testConfig(), snapshot.Analytics)
	if err != nil {
		t.Fatal(err)
	}
	defer old.Close()
	defaults, err := old.selectMetrics(nil, nil)
	if err != nil || len(defaults) != 9 || old.analyticsRegistry != expandedRegistryVersion {
		t.Fatal("expanded snapshot lost its original registry")
	}
	previous := connect(t, old, &bytes.Buffer{})
	day := readData[matchdayResult](t, call(t, previous, "get_matchday_kpis", matchdayInput{Scope: Scope{1, 101}, Codes: codes}))
	for _, value := range day.Metrics {
		if value.Reason != "metric_requires_newer_registry" || value.Value != nil {
			t.Fatalf("new fact appeared in an old registry: %+v", value)
		}
	}
}
