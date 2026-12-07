package main

import (
	"context"
	"flag"
	"log"
	"os"
	"os/signal"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/snapshot"
)

func main() {
	source := flag.String("source", "", "SQLite source file")
	output := flag.String("out", "", "new snapshot directory")
	knownAsOf := flag.String("source-as-of", "", "verified source freshness as RFC3339, if known")
	timeout := flag.Duration("timeout", 2*time.Minute, "backup and verification timeout")
	flag.Parse()
	if *source == "" || *output == "" || *timeout <= 0 || flag.NArg() != 0 {
		flag.Usage()
		os.Exit(2)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	ctx, cancel := context.WithTimeout(ctx, *timeout)
	defer cancel()
	var sourceAsOf *time.Time
	if *knownAsOf != "" {
		value, err := time.Parse(time.RFC3339Nano, *knownAsOf)
		if err != nil {
			log.Fatal("invalid source-as-of timestamp")
		}
		value = value.UTC()
		sourceAsOf = &value
	}
	if err := snapshot.Create(ctx, *source, *output, sourceAsOf); err != nil {
		log.Fatal(err)
	}
	log.Print("snapshot published")
}
