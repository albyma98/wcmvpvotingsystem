package founder

import (
	"bytes"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func TestMobileSnapshotProjection(t *testing.T) {
	db, path := modernFixture(t)
	mustExec(t, db, "INSERT INTO votes (event_id,player_id) VALUES (103,0),(103,0),(102,8001)")
	raw, rawDir := published(t, path, testConfig())
	projection := filepath.Join(t.TempDir(), "projection.sqlite")
	if err := ProjectMobileSnapshot(t.Context(), rawDir, projection, testConfig()); err != nil {
		t.Fatal(err)
	}
	safe, safeDir := published(t, projection, testConfig())

	rawClient := connect(t, raw, &bytes.Buffer{})
	safeClient := connect(t, safe, &bytes.Buffer{})
	for _, tc := range []struct {
		name string
		args any
	}{
		{"list_organizations", map[string]any{}},
		{"list_events", eventsInput{OrgID: 1, Period: testPeriod}},
		{"get_event_status", Scope{1, 101}},
		{"get_event_status", Scope{1, 102}},
		{"get_organization_overview", overviewInput{OrgID: 1, Period: &testPeriod}},
		{"get_event_voting_summary", votingInput{Scope{1, 101}, "team"}},
		{"get_event_voting_summary", votingInput{Scope{1, 104}, "team"}},
		{"get_report_snapshot", reportInput{Scope: Scope{1, 101}}},
		{"get_report_snapshot", reportInput{Scope: Scope{1, 101}, Profile: "executive"}},
		{"get_report_snapshot", reportInput{Scope: Scope{1, 101}, Profile: "sponsor"}},
		{"get_event_status", Scope{4, 401}},
		{"get_event_status", Scope{1, 105}},
	} {
		a := compareProjectionReply(call(t, rawClient, tc.name, tc.args))
		b := compareProjectionReply(call(t, safeClient, tc.name, tc.args))
		if !reflect.DeepEqual(a, b) {
			t.Errorf("%s differs:\nraw:  %s %+v %s\nsafe: %s %+v %s", tc.name, a.Error, a.Coverage, a.Data, b.Error, b.Coverage, b.Data)
		}
	}
	data, err := os.ReadFile(filepath.Join(safeDir, "arenaboostx.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	for _, forbidden := range []string{private, "private-raw-slug", "+391234567890", "password_hash", "fan_profiles", "approved_by", "ticket_code", "device_id"} {
		if bytes.Contains(data, []byte(forbidden)) {
			t.Errorf("projection retained forbidden marker %q", forbidden)
		}
	}
	if got := mustQueryInt(t, safe.db, "SELECT count(1) FROM votes WHERE event_id=102"); got != 1 {
		t.Errorf("actual small count retained, got %d marker rows", got)
	}
	if got := mustQueryInt(t, safe.db, "SELECT count(1) FROM players WHERE id IN (8001,8002,8003)"); got != 0 {
		t.Errorf("projection retained original player identifiers")
	}
}

func TestMobileProjectionLegacy(t *testing.T) {
	_, path := fixture(t, `CREATE TABLE organizations(id INTEGER PRIMARY KEY); INSERT INTO organizations VALUES(1);
	CREATE TABLE events(id INTEGER PRIMARY KEY,organization_id INTEGER,start_datetime TEXT);
	INSERT INTO events VALUES(101,1,'2025-03-03T19:00:00Z');`)
	raw, rawDir := published(t, path, testConfig())
	projection := filepath.Join(t.TempDir(), "projection.sqlite")
	if err := ProjectMobileSnapshot(t.Context(), rawDir, projection, testConfig()); err != nil {
		t.Fatal(err)
	}
	safe, _ := published(t, projection, testConfig())
	before := connect(t, raw, &bytes.Buffer{})
	after := connect(t, safe, &bytes.Buffer{})
	for _, name := range []string{"get_event_status", "get_report_snapshot"} {
		a := compareProjectionReply(call(t, before, name, Scope{1, 101}))
		b := compareProjectionReply(call(t, after, name, Scope{1, 101}))
		if !reflect.DeepEqual(a, b) {
			t.Errorf("%s lost legacy coverage: %+v != %+v", name, a.Coverage, b.Coverage)
		}
	}
}

func compareProjectionReply(r testReply) testReply {
	r.ReadAt, r.CapturedFrom, r.CapturedThrough = time.Time{}, time.Time{}, time.Time{}
	r.SQLiteSchemaVersion = 0
	return r
}
