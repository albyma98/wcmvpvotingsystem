package main

import (
	"context"
	"flag"
	"log"
	"os"
	"os/signal"
	"syscall"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/founder"
	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/mobileaccess"
)

func main() {
	host := flag.String("host", "", "mobile access HTTPS hostname")
	flag.Parse()
	if flag.NArg() != 0 || *host == "" {
		log.Fatal("specify the trusted mobile access hostname")
	}
	oauth, err := mobileaccess.LoadOAuth("/access-auth/oauth.json")
	if err != nil {
		log.Fatal("invalid or inaccessible Auth0 configuration")
	}
	scope, err := founder.ReadConfig("/access-auth/founder.json")
	if err != nil {
		log.Fatal("invalid or inaccessible founder scope configuration")
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := mobileaccess.Serve(ctx, *host, "/access-socket/mcp.sock", "/access-auth", "/access-snapshots", scope, oauth, log.Default()); err != nil {
		log.Fatal("mobile access service could not run")
	}
}
