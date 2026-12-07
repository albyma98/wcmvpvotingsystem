// Package snapshot handles the read-only snapshot format used by the MCP server.
package snapshot

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"modernc.org/sqlite"
)

const databaseName = "arenaboostx.sqlite"
const manifestName = "manifest.json"

type Manifest struct {
	Version         int        `json:"version"`
	CapturedFrom    time.Time  `json:"captured_from"`
	CapturedThrough time.Time  `json:"captured_through"`
	SHA256          string     `json:"sha256"`
	SourceAsOf      *time.Time `json:"source_as_of,omitempty"`
}

// Open verifies a published, self-contained file before enabling immutable mode.
// The deployment owns the invariant that it will never replace the file in place.
func Open(ctx context.Context, dir string, authorizer sqlite.AuthorizerFn) (*sql.DB, Manifest, error) {
	var manifest Manifest
	path, err := filepath.Abs(dir)
	if err != nil {
		return nil, manifest, err
	}
	if err := readManifest(filepath.Join(path, manifestName), &manifest); err != nil {
		return nil, manifest, err
	}
	dbPath := filepath.Join(path, databaseName)
	digest, err := inspectFile(ctx, dbPath)
	if err != nil {
		return nil, manifest, err
	}
	if digest != manifest.SHA256 {
		return nil, manifest, errors.New("snapshot checksum mismatch")
	}
	if authorizer == nil {
		return nil, manifest, errors.New("snapshot authorizer required")
	}
	connector, err := sqlite.NewConnector(uri(dbPath, "ro", true))
	if err != nil {
		return nil, manifest, err
	}
	db := sql.OpenDB(&readConnector{Connector: connector, authorizer: authorizer})
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	if err := db.PingContext(ctx); err != nil {
		db.Close()
		return nil, manifest, err
	}
	return db, manifest, nil
}

func uri(path, mode string, immutable bool) string {
	path = filepath.ToSlash(path)
	if !strings.HasPrefix(path, "/") {
		path = "/" + path // Windows drive letter in a file URI.
	}
	params := url.Values{"mode": {mode}}
	if mode == "ro" {
		params["_pragma"] = []string{"query_only(1)", "trusted_schema(0)", "temp_store(2)", "busy_timeout(75)"}
	}
	if immutable {
		params.Set("immutable", "1")
	}
	return (&url.URL{Scheme: "file", Path: path, RawQuery: params.Encode()}).String()
}

func readManifest(path string, manifest *Manifest) error {
	f, err := openRegular(path)
	if err != nil {
		return err
	}
	defer f.Close()
	raw, err := io.ReadAll(io.LimitReader(f, 4097))
	if err != nil {
		return err
	}
	if len(raw) > 4096 || json.Unmarshal(raw, manifest) != nil || manifest.Version != 1 ||
		manifest.CapturedFrom.IsZero() || manifest.CapturedThrough.Before(manifest.CapturedFrom) ||
		manifest.CapturedThrough.After(time.Now().Add(time.Minute)) ||
		(manifest.SourceAsOf != nil && (manifest.SourceAsOf.IsZero() || manifest.SourceAsOf.After(manifest.CapturedFrom))) {
		return errors.New("invalid snapshot manifest")
	}
	return nil
}

func openRegular(path string) (*os.File, error) {
	info, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, errors.New("snapshot requires a regular file")
	}
	return os.Open(path)
}

// inspectFile rejects WAL and hot-journal layouts, including empty sidecars.
func inspectFile(ctx context.Context, path string) (string, error) {
	for _, suffix := range []string{"-wal", "-shm", "-journal"} {
		if _, err := os.Lstat(path + suffix); !errors.Is(err, os.ErrNotExist) {
			return "", errors.New("snapshot sidecar present or inaccessible")
		}
	}
	f, err := openRegular(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	hdr := make([]byte, 100)
	if _, err := io.ReadFull(f, hdr); err != nil {
		return "", err
	}
	if string(hdr[:16]) != "SQLite format 3\x00" || hdr[18] != 1 || hdr[19] != 1 {
		return "", errors.New("snapshot is not a self-contained SQLite database")
	}
	hash := sha256.New()
	_, _ = hash.Write(hdr)
	buf := make([]byte, 128*1024)
	for {
		if err := ctx.Err(); err != nil {
			return "", err
		}
		n, err := f.Read(buf)
		_, _ = hash.Write(buf[:n])
		if err == io.EOF {
			return hex.EncodeToString(hash.Sum(nil)), nil
		}
		if err != nil {
			return "", err
		}
	}
}
