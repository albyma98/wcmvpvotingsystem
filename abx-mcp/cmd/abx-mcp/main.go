package main

import (
	"context"
	"flag"
	"log"
	"os"
	"os/signal"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/founder"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func main() {
	log.SetOutput(os.Stderr)
	dir := flag.String("snapshot", "", "published snapshot directory")
	config := flag.String("config", "", "founder scope configuration JSON")
	flag.Parse()
	if *dir == "" || *config == "" || flag.NArg() != 0 {
		flag.Usage()
		os.Exit(2)
	}
	cfg, err := founder.ReadConfig(*config)
	if err != nil {
		log.Fatal("invalid or inaccessible founder configuration")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	startup, cancel := context.WithTimeout(ctx, 30*time.Second)
	store, err := founder.Open(startup, *dir, cfg)
	cancel()
	if err != nil {
		log.Fatal("snapshot incompatible, invalid or inaccessible")
	}
	defer store.Close()
	if err := founder.NewServer(store, log.Default()).Run(ctx, &mcp.StdioTransport{MaxLineLength: 16 * 1024}); err != nil && ctx.Err() == nil {
		log.Print("MCP stdio session ended with an error")
		os.Exit(1)
	}
}
