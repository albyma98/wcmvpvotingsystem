package founder

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	_ "time/tzdata"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
	"modernc.org/sqlite"
)

var columns = map[string][]string{
	"organizations":                 strings.Fields("id slug sport is_active bar_enabled arena_id"),
	"events":                        strings.Fields("id organization_id type team1_id team2_id start_datetime is_active is_concluded votes_closed show_reaction_test show_selfie show_vote_trend show_feedback_survey show_pre_vote_sponsors show_pre_vote_bottom_sponsors show_vote_counter show_lottery_ticket show_branded_game"),
	"votes":                         {"event_id", "player_id"},
	"players":                       {"id", "team_id", "organization_id"},
	"engagement_report_signals":     {"event_id"},
	"engagement_report_snapshots":   {"event_id", "id", "approved_at", "payload"},
	"event_feedback":                {"event_id"},
	"fan_wallet_movements":          {"event_id", "organization_id"},
	"tracking_events":               {"event_id", "organization_id"},
	"page_engagements":              {"event_id"},
	"matchday_api_requests":         {"event_id"},
	"analytics_generation_metadata": {"schema_version", "registry_version"},
	"analytics_event_facts":         {"event_id", "org_id", "code", "status", "reason", "value", "numerator", "denominator"},
	"analytics_report_coverage":     {"event_id", "org_id", "profile", "status", "schema_version", "metric_count"},
}

var publisherColumns = map[string][]string{
	"matchday_qr_arrivals":       {"organization_id", "event_id", "landed_at"},
	"page_engagements":           {"device_id", "duration_seconds"},
	"votes":                      {"user_id"},
	"fan_profiles":               {"id", "organization_id", "registration_pending"},
	"fan_matchday_registrations": {"fan_id", "organization_id", "event_id"},
	"engagement_report_signals":  {"name", "metadata", "device_key", "session_id", "occurred_at"},
	"sponsor_measured_exposures": {"club_id", "match_id", "impression", "audience_key"},
}

func authorize(action sqlite.AuthorizerActionCode, a, b, database, origin string) sqlite.AuthorizerReturnCode {
	// SQLite reports the CTE name as the origin of its underlying reads.
	// Only the two CTEs in the fixed overview query are allowed.
	if origin != "" && origin != "match_facts" && origin != "last_activity" {
		return sqlite.AuthorizerDeny
	}
	switch action {
	case sqlite.AuthSelect:
		return sqlite.AuthorizerOK
	case sqlite.AuthRead:
		if database == "main" && (a == "sqlite_master" || a == "sqlite_schema") &&
			(b == "type" || b == "name" || b == "tbl_name") {
			return sqlite.AuthorizerOK
		}
		// For a PK-only optimization SQLite can report a table read with
		// neither a schema nor a column. Named column reads must target main.
		if permitted := columns[a]; permitted != nil &&
			((b == "" && (database == "main" || database == "")) || (database == "main" && slices.Contains(permitted, b))) {
			return sqlite.AuthorizerOK
		}
	case sqlite.AuthPragma:
		if ((a == "table_info" || a == "table_xinfo") && columns[b] != nil) ||
			((a == "schema_version" || a == "table_list") && b == "") {
			return sqlite.AuthorizerOK
		}
	case sqlite.AuthFunction:
		switch b {
		case "coalesce", "substr", "count", "sum", "max", "julianday", "length":
			return sqlite.AuthorizerOK
		}
	}
	return sqlite.AuthorizerDeny
}

func authorizePublisher(action sqlite.AuthorizerActionCode, a, b, database, origin string) sqlite.AuthorizerReturnCode {
	if origin == "" {
		if action == sqlite.AuthRead && database == "main" && slices.Contains(publisherColumns[a], b) {
			return sqlite.AuthorizerOK
		}
		if action == sqlite.AuthPragma && a == "table_info" && publisherColumns[b] != nil {
			return sqlite.AuthorizerOK
		}
	}
	return authorize(action, a, b, database, origin)
}

type Store struct {
	db                *sql.DB
	manifest          snapshot.Manifest
	version           int
	config            Config
	cols              map[string]map[string]bool
	rome              *time.Location
	generation        string
	analyticsRegistry string
}

func Open(ctx context.Context, dir string, config Config) (*Store, error) {
	return openStore(ctx, dir, config, false, nil)
}

// OpenHTTP requires an explicitly typed snapshot with the permitted physical schema.
func OpenHTTP(ctx context.Context, dir string, config Config, profiles ...snapshot.Profile) (*Store, error) {
	if len(profiles) == 0 {
		return nil, errors.New("HTTP snapshot profile is required")
	}
	for _, profile := range profiles {
		switch profile {
		case snapshot.Analytics, snapshot.Synthetic, snapshot.MobileMinimized:
		default:
			return nil, errors.New("unsafe HTTP snapshot profile")
		}
	}
	return openStore(ctx, dir, config, false, profiles)
}

func openStore(ctx context.Context, dir string, config Config, publisher bool, required []snapshot.Profile) (*Store, error) {
	if err := config.validate(); err != nil {
		return nil, err
	}
	rome, err := time.LoadLocation("Europe/Rome")
	if err != nil {
		return nil, err
	}
	reader := authorize
	if publisher {
		reader = authorizePublisher
	}
	db, manifest, err := snapshot.Open(ctx, dir, reader, required...)
	if err != nil {
		return nil, err
	}
	profile := manifest.SnapshotProfile()
	s := &Store{db: db, manifest: manifest, config: config, rome: rome,
		cols: make(map[string]map[string]bool), generation: manifest.GenerationID()}
	if err := s.inspectSchema(ctx, publisher); err != nil {
		db.Close()
		return nil, err
	}
	if profile == snapshot.Analytics || profile == snapshot.Synthetic || profile == snapshot.MobileMinimized {
		if err := s.validateMinimizedSchema(ctx); err != nil {
			db.Close()
			return nil, err
		}
	}
	return s, nil
}

func (s *Store) Close() error { return s.db.Close() }

func (s *Store) inspectSchema(ctx context.Context, publisher bool) error {
	if err := s.db.QueryRowContext(ctx, "PRAGMA schema_version").Scan(&s.version); err != nil {
		return err
	}
	tables := make(map[string]bool)
	for table := range columns {
		tables[table] = true
	}
	if publisher {
		for table := range publisherColumns {
			tables[table] = true
		}
	}
	for table := range tables {
		rows, err := s.db.QueryContext(ctx, "PRAGMA table_info("+table+")") // Table names are fixed above.
		if err != nil {
			return err
		}
		known := make(map[string]bool)
		for rows.Next() {
			var cid, notNull, pk int
			var name, typ string
			var defaultValue sql.NullString
			if err := rows.Scan(&cid, &name, &typ, &notNull, &defaultValue, &pk); err != nil {
				rows.Close()
				return err
			}
			known[name] = true
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		s.cols[table] = known
	}
	if !s.has("organizations", "id") || !s.has("events", "id", "organization_id") {
		return errors.New("unsupported essential snapshot schema")
	}
	return nil
}

func (s *Store) has(table string, names ...string) bool {
	for _, name := range names {
		if !s.cols[table][name] {
			return false
		}
	}
	return true
}

func (s *Store) col(table, alias, name string) string {
	if s.has(table, name) {
		return alias + "." + name
	}
	return "NULL"
}

func (s *Store) orgFilter() string {
	if s.has("organizations", "slug") {
		return ` AND substr(coalesce(o.slug,''),1,2)<>'__'`
	}
	return ""
}

func (s *Store) requireOrg(ctx context.Context, id int64) error {
	if id <= 0 {
		return errInvalid
	}
	if _, ok := s.config.Organizations[id]; !ok {
		return errNotFound
	}
	var found int64
	err := s.db.QueryRowContext(ctx, `SELECT o.id FROM organizations o WHERE o.id=?`+s.orgFilter(), id).Scan(&found)
	if errors.Is(err, sql.ErrNoRows) {
		return errNotFound
	}
	return err
}

func (s *Store) matchFilter() string {
	if s.has("events", "type") {
		return ` AND e.type='match'`
	}
	return "" // Legacy snapshots predate Tournament Mode.
}

func (s *Store) bounds(p Period) (time.Time, time.Time, error) {
	from, errFrom := time.ParseInLocation(time.DateOnly, p.From, s.rome)
	to, errTo := time.ParseInLocation(time.DateOnly, p.To, s.rome)
	if errFrom != nil || errTo != nil || !to.After(from) || to.After(from.AddDate(0, 0, 90)) ||
		from.Format(time.DateOnly) != p.From || to.Format(time.DateOnly) != p.To {
		return time.Time{}, time.Time{}, errInvalid
	}
	return from.UTC(), to.UTC(), nil
}

func (s *Store) pageBounds(p Page, key string) (limit, offset int, binding [32]byte, err error) {
	binding = sha256.Sum256([]byte(s.manifest.SHA256 + "|" + key))
	limit = 20
	if p.Limit != nil {
		limit = *p.Limit
	}
	if limit < 1 || limit > 50 || len(p.Cursor) > 24 {
		return 0, 0, binding, errInvalid
	}
	if p.Cursor != "" {
		raw, decodeErr := base64.RawURLEncoding.DecodeString(p.Cursor)
		if decodeErr != nil || len(raw) != 16 || string(raw[4:]) != string(binding[:12]) {
			return 0, 0, binding, errInvalid
		}
		offset = int(binary.BigEndian.Uint32(raw[:4]))
		if offset < 1 || offset > 10000 {
			return 0, 0, binding, errInvalid
		}
	}
	return limit, offset, binding, nil
}

func finishPage[T any](items []T, limit, offset int, binding [32]byte) pageResult[T] {
	out := pageResult[T]{Items: items}
	if len(items) > limit {
		out.Items = items[:limit]
		if offset+limit <= 10000 {
			var raw [16]byte
			binary.BigEndian.PutUint32(raw[:4], uint32(offset+limit))
			copy(raw[4:], binding[:12])
			out.NextCursor = base64.RawURLEncoding.EncodeToString(raw[:])
		}
	}
	return out
}

func available() Coverage { return Coverage{Status: "available"} }

func coverage(status string, reasons ...string) Coverage { return Coverage{status, reasons} }

func optionalBool(b sql.NullBool) *bool {
	if b.Valid {
		return &b.Bool
	}
	return nil
}

func optionalTime(s sql.NullString) *time.Time {
	// Mirrors parseEventStart in the existing event-history service, with UTC
	// for timestamps without a timezone and no passthrough for invalid strings.
	value := strings.Replace(strings.TrimSpace(s.String), " ", "T", 1)
	for _, layout := range []string{time.RFC3339Nano, "2006-01-02T15:04:05", "2006-01-02T15:04"} {
		if at, err := time.Parse(layout, value); err == nil {
			at = at.UTC()
			return &at
		}
	}
	return nil
}

func dateArg(t time.Time) string { return t.Format(time.RFC3339Nano) }

func sortKey(values ...any) string { return fmt.Sprintf("%#v", values) }
