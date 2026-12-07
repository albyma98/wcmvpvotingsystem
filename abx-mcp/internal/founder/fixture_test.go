package founder

import (
	"context"
	"database/sql"
	"encoding/json"
	"path/filepath"
	"testing"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
)

const private = "PRIVATE-DO-NOT-EXPORT"

var testPeriod = Period{From: "2025-03-01", To: "2025-04-01"}

func fixture(t *testing.T, schema string) (*sql.DB, string) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "source.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	mustExec(t, db, schema)
	return db, path
}

func mustExec(t *testing.T, db *sql.DB, statement string, args ...any) {
	t.Helper()
	if _, err := db.Exec(statement, args...); err != nil {
		t.Fatal(err)
	}
}

func testConfig() Config {
	return Config{
		Organizations: map[int64]OrgLabel{1: {Name: "Club Alba", Slug: "club-alba"}, 2: {}, 3: {}},
		Teams:         map[int64]string{11: "Squadra Alba"},
	}
}

func modernFixture(t *testing.T) (*sql.DB, string) {
	t.Helper()
	db, path := fixture(t, `
CREATE TABLE organizations(id INTEGER PRIMARY KEY, name TEXT,slug TEXT,sport TEXT,is_active INTEGER,bar_enabled INTEGER,arena_id INTEGER);
CREATE TABLE events(id INTEGER PRIMARY KEY, organization_id INTEGER, type TEXT, start_datetime TEXT,team1_id INTEGER,team2_id INTEGER,
    is_active INTEGER,is_concluded INTEGER,votes_closed INTEGER,show_feedback_survey INTEGER,location TEXT);
CREATE INDEX idx_events_org ON events(organization_id);
CREATE TABLE players(id INTEGER PRIMARY KEY,team_id INTEGER,organization_id INTEGER,first_name TEXT,last_name TEXT);
CREATE TABLE votes(id INTEGER PRIMARY KEY,event_id INTEGER,player_id INTEGER,user_id INTEGER,device_id TEXT,ticket_code TEXT,ticket_signature TEXT);
CREATE INDEX idx_votes_event ON votes(event_id);
CREATE TABLE engagement_report_snapshots(id TEXT PRIMARY KEY,event_id INTEGER,approved_at TEXT,payload TEXT,admin_id INTEGER);
CREATE TABLE engagement_report_calculations(id TEXT PRIMARY KEY,payload TEXT);
CREATE TABLE engagement_report_signals(event_id INTEGER,fan_id INTEGER,metadata TEXT);
CREATE TABLE event_feedback(event_id INTEGER,suggestion TEXT);
CREATE TABLE fan_wallet_movements(event_id INTEGER,organization_id INTEGER,fan_id INTEGER);
CREATE TABLE tracking_events(event_id INTEGER,organization_id INTEGER,metadata_json TEXT);
CREATE TABLE page_engagements(event_id INTEGER,device_id TEXT);
CREATE TABLE matchday_api_requests(event_id INTEGER,route TEXT);
CREATE TABLE admins(id INTEGER PRIMARY KEY,password_hash TEXT);
CREATE TABLE fan_profiles(id INTEGER PRIMARY KEY,phone TEXT);
INSERT INTO organizations VALUES(1,'PRIVATE-DO-NOT-EXPORT','private-raw-slug','Pallavolo',1,1,7),
    (2,'PRIVATE-DO-NOT-EXPORT','private-other','Pallacanestro',0,0,NULL),(3,'System','__system','Pallavolo',1,0,NULL),(4,'Hidden','private-hidden','Calcio',1,0,NULL);
INSERT INTO players VALUES (8001,11,1,'PRIVATE-DO-NOT-EXPORT','PRIVATE-DO-NOT-EXPORT'),(8002,12,1,'PRIVATE-DO-NOT-EXPORT','PRIVATE-DO-NOT-EXPORT'),
    (8003,21,2,'PRIVATE-DO-NOT-EXPORT','PRIVATE-DO-NOT-EXPORT');
INSERT INTO events VALUES
    (101,1,'match','2025-03-03T19:00:00+01:00',11,12,0,1,1,1,'PRIVATE-DO-NOT-EXPORT'),
    (102,1,'match','2025-03-04 18:00',11,12,1,0,0,0,'PRIVATE-DO-NOT-EXPORT'),
    (103,1,'match','2025-03-30T22:30:00Z',11,12,0,0,0,0,'PRIVATE-DO-NOT-EXPORT'),
    (104,1,'match','2025-03-09T19:00:00Z',11,12,0,0,0,0,'PRIVATE-DO-NOT-EXPORT'),
    (105,1,'tournament','2025-03-10T19:00:00Z',11,12,1,0,0,0,'PRIVATE-DO-NOT-EXPORT'),
    (201,2,'match','2025-03-05T19:00:00Z',21,22,1,0,0,0,'PRIVATE-DO-NOT-EXPORT'),
    (401,4,'match','2025-03-05T19:00:00Z',31,32,1,0,0,0,'PRIVATE-DO-NOT-EXPORT');
INSERT INTO engagement_report_signals VALUES (101,9001,'PRIVATE-DO-NOT-EXPORT');
INSERT INTO tracking_events VALUES (104,2,'PRIVATE-DO-NOT-EXPORT');
INSERT INTO engagement_report_calculations VALUES ('calc','PRIVATE-DO-NOT-EXPORT');
INSERT INTO admins VALUES (7001,'PRIVATE-DO-NOT-EXPORT');
INSERT INTO fan_profiles VALUES(9001,'+391234567890');`)
	mustExec(t, db, `WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i<24)
	INSERT INTO votes SELECT i,101,CASE WHEN i<=12 THEN 8001 ELSE 8002 END,9001+i,'PRIVATE-DO-NOT-EXPORT','PRIVATE-DO-NOT-EXPORT','PRIVATE-DO-NOT-EXPORT' FROM seq`)
	mustExec(t, db, `WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i<15)
	INSERT INTO votes SELECT i+100,104,CASE WHEN i<=12 THEN 8001 ELSE 8002 END,9001+i,'PRIVATE-DO-NOT-EXPORT','PRIVATE-DO-NOT-EXPORT','PRIVATE-DO-NOT-EXPORT' FROM seq`)
	mustExec(t, db, `INSERT INTO votes VALUES (201,102,8001,9001,?,?,?),(202,201,8003,9002,?,?,?)`, private, private, private, private, private, private)
	approved := `{"schema_version":3,"event":{"id":101,"title":"PRIVATE-DO-NOT-EXPORT"},"recipient":{"id":"executive","name":"PRIVATE-DO-NOT-EXPORT"},
	"notes":"PRIVATE-DO-NOT-EXPORT","approved_by":"PRIVATE-DO-NOT-EXPORT","facts":{"fan_id":9001},"analysis":{"notes":"PRIVATE-DO-NOT-EXPORT"},"kpis":[
	{"id":"visitors","unit":"count","value":37,"source":"operational","description":"PRIVATE-DO-NOT-EXPORT"},
	{"id":"new_profiles","unit":"count","value":1,"source":"operational"},
	{"id":"mvp_participation","unit":"percent","value":50,"source":"new_tracking","numerator":20,"denominator":40},
	{"id":"event_retention","unit":"percent","value":75,"source":"new_tracking","numerator":15,"denominator":20},
	{"id":"game_participation","unit":"percent","value":null,"source":"unavailable","availability":{"reason":"tracking_missing","message":"PRIVATE-DO-NOT-EXPORT"}},
	{"id":"multi_experience","unit":"percent","value":50,"source":"manual","corrected":true,"numerator":20,"denominator":40},
	{"id":"identified_visitors","unit":"count","value":25,"source":"mixed"},
	{"id":"PRIVATE-DO-NOT-EXPORT","unit":"count","value":9001,"source":"PRIVATE-DO-NOT-EXPORT"}]}`
	mustExec(t, db, `INSERT INTO engagement_report_snapshots VALUES ('r1',101,'2025-03-04T10:00:00Z',?,7001),
	    ('r2',101,'2025-03-04T11:00:00Z',?,7001), ('r3',101,'2025-03-04T12:00:00Z',?,7001)`,
		`{"schema_version":1,"event":{"id":101},"kpis":[]}`, approved,
		`{"schema_version":3,"event":{"id":101},"recipient":{"id":"sponsor"},"sponsor_id":99,"kpis":[]}`)
	return db, path
}

func published(t *testing.T, source string, config Config) (*Store, string) {
	t.Helper()
	dir := filepath.Join(t.TempDir(), "published")
	asOf := time.Date(2025, time.April, 1, 0, 0, 0, 0, time.UTC)
	if err := snapshot.Create(t.Context(), source, dir, &asOf); err != nil {
		t.Fatal(err)
	}
	s, err := Open(t.Context(), dir, config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	return s, dir
}

func mustQueryInt(t *testing.T, db *sql.DB, query string, args ...any) int64 {
	t.Helper()
	var n int64
	if err := db.QueryRowContext(context.Background(), query, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func mustJSON(t *testing.T, input any) []byte {
	t.Helper()
	raw, err := json.Marshal(input)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}
