package main

import (
	"context"
	"flag"
	"log"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/founder"
	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/mobilepilot"
)

func main() {
	log.SetOutput(os.Stderr)
	host := flag.String("host", "", "dedicated HTTPS hostname")
	buildSnapshot := flag.String("build-snapshot", "", "publish the embedded synthetic fixture and exit")
	flag.Parse()
	if flag.NArg() != 0 || (*host == "") == (*buildSnapshot == "") {
		log.Fatal("specify either -host or -build-snapshot")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	startup, cancel := context.WithTimeout(ctx, 30*time.Second)
	if *buildSnapshot != "" {
		err := mobilepilot.BuildSnapshot(startup, *buildSnapshot)
		cancel()
		if err != nil {
			log.Fatal("synthetic snapshot generation failed")
		}
		return
	}

	store, err := mobilepilot.Open(startup, "/pilot-snapshot")
	cancel()
	if err != nil {
		log.Fatal("synthetic snapshot invalid or inaccessible")
	}
	defer store.Close()
	server := founder.NewServer(store, log.Default())
	if err := mobilepilot.Serve(ctx, "/pilot-socket/mcp.sock", *host, "/pilot-credentials/bearer", log.Default(), server); err != nil {
		log.Fatal("mobile pilot socket or HTTP service failed")
	}
}
