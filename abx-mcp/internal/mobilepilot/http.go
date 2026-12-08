package mobilepilot

import (
	"context"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync/atomic"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"golang.org/x/time/rate"
)

const (
	maxRequestBytes = 16 * 1024
	maxConnections  = 32
	requestBudget   = 5 * time.Second
)

var publicHost = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$`)

func ValidHost(host string) bool { return len(host) <= 253 && publicHost.MatchString(host) }

type endpoint struct {
	host, credentials string
	audit             *log.Logger
	preAuth           *rate.Limiter
	founder           *rate.Limiter
	overloadAudit     *rate.Limiter
	inFlight          chan struct{}
	next              http.Handler
}

func newEndpoint(host, credentials string, audit *log.Logger, next http.Handler) *endpoint {
	return &endpoint{
		host: host, credentials: credentials, audit: audit,
		preAuth: rate.NewLimiter(2, 24), founder: rate.NewLimiter(1, 12),
		overloadAudit: rate.NewLimiter(1, 1),
		inFlight:      make(chan struct{}, 4), next: next,
	}
}

func (e *endpoint) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	w.Header().Set("Cache-Control", "no-store")
	outcome := "authenticated"
	defer func() {
		// Sample overload events so the logs cannot amplify a request flood.
		if outcome == "overloaded" && !e.overloadAudit.Allow() {
			return
		}
		e.audit.Printf("component=mobile_pilot outcome=%s duration_ms=%d", outcome, time.Since(start).Milliseconds())
	}()

	if !e.preAuth.Allow() {
		outcome = "overloaded"
		retry(w, http.StatusTooManyRequests)
		return
	}
	if (!strings.EqualFold(r.Host, e.host) && !strings.EqualFold(r.Host, e.host+":443")) ||
		r.URL.EscapedPath() != "/mcp" || r.URL.ForceQuery || r.URL.RawQuery != "" {
		outcome = "route_rejected"
		http.NotFound(w, r)
		return
	}
	origins := r.Header.Values("Origin")
	if len(origins) > 0 && (len(origins) != 1 ||
		(origins[0] != "https://"+e.host && origins[0] != "https://"+e.host+":443")) {
		outcome = "origin_rejected"
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}
	if !bearerAllowed(e.credentials, r.Header.Values("Authorization"), time.Now()) {
		outcome = "unauthorized"
		w.Header().Set("WWW-Authenticate", `Bearer realm="abx-mobile-pilot"`)
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	if !e.founder.Allow() {
		outcome = "overloaded"
		retry(w, http.StatusTooManyRequests)
		return
	}
	if r.Method != http.MethodPost {
		outcome = "method_rejected"
		w.Header().Set("Allow", http.MethodPost)
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
		return
	}
	if r.ContentLength > maxRequestBytes {
		outcome = "body_too_large"
		http.Error(w, "Request Entity Too Large", http.StatusRequestEntityTooLarge)
		return
	}
	if r.Header.Get("Content-Encoding") != "" {
		outcome = "encoding_rejected"
		http.Error(w, "Unsupported Media Type", http.StatusUnsupportedMediaType)
		return
	}
	select {
	case e.inFlight <- struct{}{}:
		defer func() { <-e.inFlight }()
	default:
		outcome = "overloaded"
		retry(w, http.StatusServiceUnavailable)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), requestBudget)
	defer cancel()
	e.next.ServeHTTP(w, r.WithContext(ctx))
}

func retry(w http.ResponseWriter, code int) {
	w.Header().Set("Retry-After", "1")
	http.Error(w, http.StatusText(code), code)
}

// Serve runs HTTP exclusively on the Unix socket. The directory is provisioned
// for this process and mounted read-only in Caddy. Exit closes the listener,
// including on an expired graceful shutdown.
func Serve(ctx context.Context, socket, host, credentials string, audit *log.Logger, server *mcp.Server) error {
	if !ValidHost(host) {
		return errors.New("invalid pilot hostname")
	}
	listener, err := net.ListenUnix("unix", &net.UnixAddr{Name: socket, Net: "unix"})
	if err != nil {
		return err
	}
	defer listener.Close()
	if err := os.Chmod(socket, 0o660); err != nil {
		return err
	}
	next := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return server }, &mcp.StreamableHTTPOptions{
		Stateless:                    true,
		JSONResponse:                 true,
		MaxRequestBodyBytes:          maxRequestBytes,
		PropagateRequestCancellation: true,
	})
	var connections atomic.Int32
	httpServer := &http.Server{
		Handler:           newEndpoint(host, credentials, audit, next),
		ReadHeaderTimeout: 2 * time.Second,
		ReadTimeout:       4 * time.Second,
		WriteTimeout:      8 * time.Second,
		IdleTimeout:       15 * time.Second,
		MaxHeaderBytes:    8 * 1024,
		ErrorLog:          log.New(io.Discard, "", 0),
		ConnState: func(conn net.Conn, state http.ConnState) {
			switch state {
			case http.StateNew:
				if connections.Add(1) > maxConnections {
					conn.Close()
				}
			case http.StateClosed, http.StateHijacked:
				connections.Add(-1)
			}
		},
	}
	done := make(chan error, 1)
	go func() { done <- httpServer.Serve(listener) }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 6*time.Second)
		defer cancel()
		if err := httpServer.Shutdown(shutdown); err != nil {
			httpServer.Close()
			<-done
			return err
		}
		<-done
		return nil
	}
}
