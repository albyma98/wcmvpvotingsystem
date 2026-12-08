package mobilepilot

import (
	"context"
	"database/sql"
	_ "embed"
	"errors"
	"os"
	"path/filepath"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/founder"
	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
)

//go:embed fixture.sql
var fixtureSQL string

// BuildSnapshot creates a snapshot from the embedded fixture. It accepts no data source.
func BuildSnapshot(ctx context.Context, output string) error {
	temp, err := os.MkdirTemp("", "abx-pilot-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(temp)

	source := filepath.Join(temp, "fixture.sqlite")
	db, err := sql.Open("sqlite", source)
	if err != nil {
		return err
	}
	_, execErr := db.ExecContext(ctx, fixtureSQL)
	if err := errors.Join(execErr, db.Close()); err != nil {
		return err
	}
	asOf := time.Date(2025, time.April, 1, 0, 0, 0, 0, time.UTC)
	return snapshot.Create(ctx, source, output, &asOf)
}

func Open(ctx context.Context, dir string) (*founder.Store, error) {
	return founder.Open(ctx, dir, founder.Config{
		Organizations: map[int64]founder.OrgLabel{
			1: {Name: "Club Sintetico Pilot", Slug: "club-sintetico-pilot"},
		},
		Teams: map[int64]string{11: "Squadra Sintetica A", 12: "Squadra Sintetica B"},
	})
}
