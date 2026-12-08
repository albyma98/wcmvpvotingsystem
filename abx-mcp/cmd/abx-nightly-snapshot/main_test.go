package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/founder"
	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
)

func TestNightlyPublicationKeepsLastSnapshot(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the systemd publisher runs on Linux")
	}
	root := t.TempDir()
	source := filepath.Join(root, "live.sqlite")
	private := filepath.Join(root, "private")
	published := filepath.Join(root, "published")
	for _, dir := range []string{private, published} {
		if err := os.Mkdir(dir, 0o700); err != nil {
			t.Fatal(err)
		}
	}
	db, err := sql.Open("sqlite", source)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	exec := func(statement string) {
		t.Helper()
		if _, err := db.Exec(statement); err != nil {
			t.Fatal(err)
		}
	}
	exec(`PRAGMA journal_mode=WAL;
		CREATE TABLE organizations(id INTEGER PRIMARY KEY);
		INSERT INTO organizations VALUES(1);
		CREATE TABLE events(id INTEGER PRIMARY KEY, organization_id INTEGER);
		INSERT INTO events VALUES(101,1);`)
	if _, err := os.Stat(source + "-wal"); err != nil {
		t.Fatal(err)
	}
	cfg := founder.Config{Organizations: map[int64]founder.OrgLabel{1: {}}}
	if err := publish(t.Context(), source, private, published, cfg); err != nil {
		t.Fatal(err)
	}
	latest := filepath.Join(published, "latest")
	point := func() string {
		t.Helper()
		target, err := os.Readlink(latest)
		if err != nil {
			t.Fatal(err)
		}
		return filepath.Join(published, target)
	}
	first := point()
	read := func(dir string, count int) {
		t.Helper()
		// Acquisition timing and source cutoff must stay separate.
		data, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
		if err != nil {
			t.Fatal(err)
		}
		var manifest snapshot.Manifest
		if err := json.Unmarshal(data, &manifest); err != nil || manifest.SourceAsOf != nil ||
			manifest.Profile != snapshot.Analytics || manifest.AnalyticsSchema != snapshot.AnalyticsVersion ||
			manifest.AcquiredFrom == nil || manifest.AcquiredThrough == nil ||
			time.Since(*manifest.AcquiredFrom) > time.Minute {
			t.Fatalf("bad acquisition metadata: %v", err)
		}
		db, err := sql.Open("sqlite", "file:"+filepath.ToSlash(filepath.Join(dir, "arenaboostx.sqlite"))+"?mode=ro&immutable=1")
		if err != nil {
			t.Fatal(err)
		}
		defer db.Close()
		var got int
		if err := db.QueryRow("SELECT count(*) FROM events").Scan(&got); err != nil || got != count {
			t.Fatalf("got %d events, wanted %d: %v", got, count, err)
		}
	}
	read(first, 1)
	exec("INSERT INTO events VALUES(102,1)")
	if err := publish(t.Context(), source, private, published, cfg); err != nil {
		t.Fatal(err)
	}
	second := point()
	if second == first {
		t.Fatal("snapshot directory was reused")
	}
	read(first, 1)
	read(second, 2)
	if err := publish(t.Context(), source, private, published, founder.Config{Organizations: map[int64]founder.OrgLabel{2: {}}}); err == nil {
		t.Fatal("empty scope was published")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if err := publish(ctx, source, private, published, cfg); err == nil || point() != second {
		t.Fatal("failed acquisition changed publication")
	}
	work, err := os.ReadDir(private)
	if err != nil || len(work) != 0 {
		t.Fatalf("private copy was retained: %v", err)
	}
}
