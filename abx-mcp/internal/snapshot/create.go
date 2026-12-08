package snapshot

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"time"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

// Create uses the Online Backup API with a read-only source. The manifest is
// published last, so the server never opens an unfinished backup directory.
func Create(ctx context.Context, source, output string, sourceAsOf *time.Time) error {
	return CreateWithMetadata(ctx, source, output, sourceAsOf, Metadata{Profile: DesktopBackup})
}

func CreateWithMetadata(ctx context.Context, source, output string, sourceAsOf *time.Time, metadata Metadata) error {
	if sourceAsOf != nil && (sourceAsOf.IsZero() || sourceAsOf.After(time.Now())) {
		return errors.New("source timestamp must be known and at or before acquisition")
	}
	source, err := filepath.Abs(source)
	if err != nil {
		return err
	}
	output, err = filepath.Abs(output)
	if err != nil {
		return err
	}
	if err := os.Mkdir(output, 0o700); err != nil {
		return err
	}
	dbPath := filepath.Join(output, databaseName)
	file, err := os.OpenFile(dbPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	start := time.Now().UTC()
	if !metadata.valid(start) {
		return errors.New("invalid snapshot publication metadata")
	}
	if err := backUp(ctx, source, dbPath); err != nil {
		return err
	}
	end := time.Now().UTC()
	if err := verifyBackup(ctx, dbPath); err != nil {
		return err
	}
	digest, err := inspectFile(ctx, dbPath)
	if err != nil {
		return err
	}
	manifest, err := json.Marshal(Manifest{Version: 1, CapturedFrom: start, CapturedThrough: end, SHA256: digest, SourceAsOf: sourceAsOf, Metadata: metadata})
	if err != nil {
		return err
	}
	tempPath := filepath.Join(output, "manifest.pending")
	if err := os.WriteFile(tempPath, append(manifest, '\n'), 0o600); err != nil {
		return err
	}
	return os.Rename(tempPath, filepath.Join(output, manifestName))
}

func backUp(ctx context.Context, source, output string) error {
	db, err := sql.Open("sqlite", uri(source, "ro", false))
	if err != nil {
		return err
	}
	defer db.Close()
	conn, err := db.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	return conn.Raw(func(driverConn any) (err error) {
		backupConn, ok := driverConn.(interface {
			NewBackup(string) (*sqlite.Backup, error)
		})
		if !ok {
			return errors.New("SQLite Online Backup API unavailable")
		}
		backup, err := backupConn.NewBackup(uri(output, "rw", false))
		if err != nil {
			return err
		}
		defer func() { err = errors.Join(err, backup.Finish()) }()
		for {
			if err := ctx.Err(); err != nil {
				return err
			}
			more, err := backup.Step(128)
			if err == nil && !more {
				return nil
			}
			var sqliteErr *sqlite.Error
			if err != nil && (!errors.As(err, &sqliteErr) ||
				(sqliteErr.Code()&255 != sqlite3.SQLITE_BUSY && sqliteErr.Code()&255 != sqlite3.SQLITE_LOCKED)) {
				return err
			}
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(15 * time.Millisecond):
			}
		}
	})
}

func verifyBackup(ctx context.Context, path string) (err error) {
	db, err := sql.Open("sqlite", uri(path, "rw", false))
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, db.Close()) }()
	var mode string
	if err := db.QueryRowContext(ctx, "PRAGMA journal_mode=DELETE").Scan(&mode); err != nil {
		return err
	}
	if mode != "delete" {
		return errors.New("backup did not leave WAL mode")
	}
	var check string
	if err := db.QueryRowContext(ctx, "PRAGMA quick_check(1)").Scan(&check); err != nil {
		return err
	}
	if check != "ok" {
		return errors.New("backup did not pass SQLite quick_check")
	}
	return nil
}
