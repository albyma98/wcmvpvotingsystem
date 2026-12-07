package snapshot

import (
	"bytes"
	"database/sql"
	"os"
	"path/filepath"
	"testing"

	"modernc.org/sqlite"
)

func allowForTest(sqlite.AuthorizerActionCode, string, string, string, string) sqlite.AuthorizerReturnCode {
	return sqlite.AuthorizerOK
}

func TestOnlineBackupIncludesCommittedWALAndLeavesSourceUnchanged(t *testing.T) {
	root := t.TempDir()
	file := filepath.Join(root, "source database.db")
	writer, err := sql.Open("sqlite", file)
	if err != nil {
		t.Fatal(err)
	}
	defer writer.Close()
	if _, err := writer.Exec(`PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;
		CREATE TABLE sample(id INTEGER PRIMARY KEY); INSERT INTO sample VALUES (1), (2);`); err != nil {
		t.Fatal(err)
	}
	mainBefore, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	walBefore, err := os.ReadFile(file + "-wal")
	if err != nil || len(walBefore) == 0 {
		t.Fatalf("fixture has no committed WAL: %v", err)
	}
	dir := filepath.Join(root, "snapshot")
	if err := Create(t.Context(), file, dir, nil); err != nil {
		t.Fatal(err)
	}
	if err := Create(t.Context(), file, dir, nil); err == nil {
		t.Fatal("existing snapshot was allowed to be overwritten")
	}
	for i, path := range []string{file, file + "-wal"} {
		after, err := os.ReadFile(path)
		if err != nil || !bytes.Equal([][]byte{mainBefore, walBefore}[i], after) {
			t.Fatalf("backup changed the source: %v", err)
		}
	}
	db, manifest, err := Open(t.Context(), dir, allowForTest)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var n int
	if err := db.QueryRow(`SELECT count(*) FROM sample`).Scan(&n); err != nil || n != 2 || manifest.SHA256 == "" || manifest.SourceAsOf != nil {
		t.Fatalf("WAL data missing from backup: count=%d, err=%v", n, err)
	}
	// This test bypasses the production authorizer to verify the database mode
	// itself rejects writes even after query_only is deliberately disabled.
	if _, err := db.Exec(`PRAGMA query_only=0`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO sample VALUES (3)`); err == nil {
		t.Fatal("mode=ro unexpectedly allowed mutation")
	}
}

func TestSnapshotValidation(t *testing.T) {
	root := t.TempDir()
	source := filepath.Join(root, "source.sqlite")
	writer, err := sql.Open("sqlite", source)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := writer.Exec(`CREATE TABLE sample(id INTEGER)`); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	dir := filepath.Join(root, "snapshot")
	if err := Create(t.Context(), source, dir, nil); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(dir, databaseName)
	if err := os.WriteFile(file+"-wal", nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if db, _, err := Open(t.Context(), dir, allowForTest); err == nil {
		db.Close()
		t.Fatal("snapshot with a WAL sidecar was accepted")
	}
	if err := os.Remove(file + "-wal"); err != nil {
		t.Fatal(err)
	}
	// Modify a non-layout header byte while keeping a plausible SQLite header.
	f, err := os.OpenFile(file, os.O_WRONLY, 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.WriteAt([]byte{0x42}, 61); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
	if db, _, err := Open(t.Context(), dir, allowForTest); err == nil {
		db.Close()
		t.Fatal("tampered snapshot was accepted")
	}
	if err := os.Remove(filepath.Join(dir, manifestName)); err != nil {
		t.Fatal(err)
	}
	if db, _, err := Open(t.Context(), dir, allowForTest); err == nil {
		db.Close()
		t.Fatal("unpublished snapshot was accepted")
	}
}
