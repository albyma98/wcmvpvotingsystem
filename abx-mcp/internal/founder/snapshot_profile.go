package founder

import (
	"context"
	"errors"
	"slices"
	"strings"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
)

var errMinimizedSchema = errors.New("incompatible minimized snapshot schema")

func (s *Store) validateMinimizedSchema(ctx context.Context) error {
	rows, err := s.db.QueryContext(ctx, "PRAGMA table_list")
	if err != nil {
		return errMinimizedSchema
	}
	var tables []string
	for rows.Next() {
		var schema, name, kind string
		var count, withoutRowID, strict int
		if err := rows.Scan(&schema, &name, &kind, &count, &withoutRowID, &strict); err != nil {
			rows.Close()
			return errMinimizedSchema
		}
		if schema != "main" || name == "sqlite_schema" {
			continue
		}
		if kind != "table" || columns[name] == nil ||
			(strings.HasPrefix(name, "analytics_") && s.manifest.AnalyticsSchema == 0) {
			rows.Close()
			return errMinimizedSchema
		}
		tables = append(tables, name)
	}
	rows.Close()
	if rows.Err() != nil {
		return errMinimizedSchema
	}
	for _, table := range tables {
		if err := s.validateMinimizedColumns(ctx, table); err != nil {
			return err
		}
	}
	rows, err = s.db.QueryContext(ctx, "SELECT type,name,tbl_name FROM sqlite_schema")
	if err != nil {
		return errMinimizedSchema
	}
	for rows.Next() {
		var kind, name, table string
		if err := rows.Scan(&kind, &name, &table); err != nil ||
			!(kind == "table" && slices.Contains(tables, name) && name == table ||
				kind == "index" && slices.Contains(tables, table) && name == minimizedIndex(table)) {
			rows.Close()
			return errMinimizedSchema
		}
	}
	rows.Close()
	if rows.Err() != nil {
		return errMinimizedSchema
	}
	if s.manifest.AnalyticsSchema == 0 {
		return nil
	}
	for _, table := range []string{"analytics_generation_metadata", "analytics_event_facts", "analytics_report_coverage"} {
		if !s.has(table, columns[table]...) {
			return errMinimizedSchema
		}
	}
	var schema, count int
	var registry string
	if err := s.db.QueryRowContext(ctx, "SELECT count(1),max(schema_version),max(registry_version) FROM analytics_generation_metadata").
		Scan(&count, &schema, &registry); err != nil || count != 1 ||
		schema != snapshot.AnalyticsVersion ||
		(registry != registryVersion && registry != expandedRegistryVersion && registry != previousRegistryVersion) {
		return errMinimizedSchema
	}
	s.analyticsRegistry = registry
	return nil
}

func minimizedIndex(table string) string {
	switch table {
	case "events":
		return "mobile_events_org"
	case "engagement_report_snapshots":
		return "mobile_reports_event"
	case "votes", "engagement_report_signals", "event_feedback", "fan_wallet_movements",
		"tracking_events", "page_engagements", "matchday_api_requests":
		return "mobile_" + table + "_event"
	}
	return ""
}

func (s *Store) validateMinimizedColumns(ctx context.Context, table string) error {
	rows, err := s.db.QueryContext(ctx, "PRAGMA table_xinfo("+table+")") // table checked against columns.
	if err != nil {
		return errMinimizedSchema
	}
	defer rows.Close()
	for rows.Next() {
		var cid, notNull, primary, hidden int
		var name, typ string
		var defaultValue *string
		if err := rows.Scan(&cid, &name, &typ, &notNull, &defaultValue, &primary, &hidden); err != nil ||
			hidden != 0 || !slices.Contains(columns[table], name) || (table == "organizations" && name == "slug") {
			return errMinimizedSchema
		}
	}
	if rows.Err() != nil {
		return errMinimizedSchema
	}
	return nil
}
