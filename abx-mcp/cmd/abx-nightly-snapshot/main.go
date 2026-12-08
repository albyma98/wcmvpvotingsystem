package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/founder"
	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
)

func main() {
	source := flag.String("source", "", "existing source SQLite file")
	config := flag.String("config", "", "founder scope configuration")
	private := flag.String("private", "", "owner-only working directory")
	published := flag.String("published", "", "owner-only directory for verified snapshots")
	flag.Parse()
	if flag.NArg() != 0 || *source == "" || *config == "" || *private == "" || *published == "" {
		flag.Usage()
		os.Exit(2)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, 15*time.Minute)
	defer cancel()
	cfg, err := founder.ReadConfig(*config)
	if err != nil {
		log.Fatal("invalid or inaccessible founder scope configuration")
	}
	if err := publish(ctx, *source, *private, *published, cfg); err != nil {
		log.Fatal(err)
	}
	log.Print("nightly snapshot published")
}

func publish(ctx context.Context, source, private, published string, cfg founder.Config) error {
	if err := checkPaths(source, private, published); err != nil {
		return err
	}
	work, err := os.MkdirTemp(private, "capture-")
	if err != nil {
		return errors.New("cannot create private working directory")
	}
	defer os.RemoveAll(work)

	backup := filepath.Join(work, "source-backup")
	if err := snapshot.Create(ctx, source, backup, nil); err != nil {
		return errors.New("read-only SQLite backup failed")
	}
	acquisition, err := snapshot.ReadManifest(backup)
	if err != nil {
		return err
	}
	projected := filepath.Join(work, "projected.sqlite")
	if err := founder.ProjectMobileSnapshot(ctx, backup, projected, cfg); err != nil {
		return errors.New("snapshot projection failed")
	}
	if err := os.RemoveAll(backup); err != nil {
		return errors.New("cannot clear the private intermediate backup")
	}

	staging, err := os.MkdirTemp(published, ".stage-")
	if err != nil {
		return errors.New("cannot create publication staging directory")
	}
	defer os.RemoveAll(staging)
	dir := filepath.Join(staging, "snapshot")
	if err := snapshot.CreateWithMetadata(ctx, projected, dir, acquisition.SourceAsOf, snapshot.Metadata{
		Profile: snapshot.Analytics, AnalyticsSchema: snapshot.AnalyticsVersion,
		AcquiredFrom: &acquisition.CapturedFrom, AcquiredThrough: &acquisition.CapturedThrough,
	}); err != nil {
		return errors.New("cannot prepare the projected snapshot")
	}
	store, err := founder.OpenHTTP(ctx, dir, cfg, snapshot.Analytics)
	if err != nil {
		return errors.New("projected snapshot failed reader validation")
	}
	if err := store.Close(); err != nil {
		return errors.New("cannot close validation reader")
	}
	if err := ctx.Err(); err != nil {
		return err
	}

	latest := filepath.Join(published, "latest")
	info, err := os.Lstat(latest)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return errors.New("publication pointer is inaccessible")
	}
	if info != nil && info.Mode()&os.ModeSymlink == 0 {
		return errors.New("publication pointer must be a symlink")
	}
	name := acquisition.CapturedFrom.Format("20060102T150405Z") + "-" + strings.TrimPrefix(filepath.Base(staging), ".stage-")
	link := filepath.Join(staging, "latest")
	if err := os.Symlink(name, link); err != nil {
		return errors.New("cannot prepare publication pointer")
	}
	target := filepath.Join(published, name)
	if err := os.Rename(dir, target); err != nil {
		return errors.New("cannot install verified snapshot")
	}
	if err := os.Rename(link, latest); err != nil {
		os.RemoveAll(target)
		return errors.New("cannot update publication pointer")
	}
	return nil
}

func checkPaths(source, private, published string) error {
	info, err := os.Lstat(source)
	if err != nil || !info.Mode().IsRegular() {
		return errors.New("source must be an existing SQLite file")
	}
	info, err = os.Lstat(private)
	if err != nil || !info.IsDir() || info.Mode().Perm()&0o077 != 0 {
		return errors.New("working directory must exist and allow owner access only")
	}
	out, err := os.Lstat(published)
	if err != nil || !out.IsDir() || out.Mode().Perm()&0o077 != 0 || os.SameFile(info, out) {
		return errors.New("publication directory must be separate and allow owner access only")
	}
	return nil
}
