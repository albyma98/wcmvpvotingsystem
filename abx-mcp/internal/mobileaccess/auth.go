package mobileaccess

import (
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/albyma98/wcmvpvotingsystem/abx-mcp/internal/mobilepilot"
	"github.com/golang-jwt/jwt/v5"
)

const scope = "abx:snapshot:read"

type OAuth struct {
	Issuer    string `json:"issuer"`
	ClientID  string `json:"client_id"`
	FounderID string `json:"founder_id"`
}

type verifier struct {
	config   OAuth
	resource string
	jwks     string
	disabled string
}

type accessClaims struct {
	jwt.RegisteredClaims
	ClientID string `json:"azp"`
	Scope    string `json:"scope"`
}

func LoadOAuth(path string) (OAuth, error) {
	file, err := os.Open(path)
	if err != nil {
		return OAuth{}, err
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, 4097))
	if err != nil || len(data) > 4096 {
		return OAuth{}, errors.New("invalid OAuth configuration")
	}
	var config OAuth
	if err := json.Unmarshal(data, &config); err != nil {
		return OAuth{}, err
	}
	issuer, err := url.Parse(config.Issuer)
	if err != nil || !mobilepilot.ValidHost(issuer.Host) || !strings.HasSuffix(issuer.Host, ".auth0.com") ||
		config.Issuer != "https://"+issuer.Host+"/" || config.ClientID == "" ||
		!strings.HasPrefix(config.FounderID, "google-oauth2|") || len(config.FounderID) <= len("google-oauth2|") {
		return OAuth{}, errors.New("invalid Auth0 issuer, client or founder identifier")
	}
	return config, nil
}

func (v verifier) allows(r *http.Request) bool {
	if _, err := os.Lstat(v.disabled); !errors.Is(err, os.ErrNotExist) {
		return false
	}
	headers := r.Header.Values("Authorization")
	if len(headers) != 1 {
		return false
	}
	scheme, raw, ok := strings.Cut(headers[0], " ")
	if !ok || !strings.EqualFold(scheme, "Bearer") || len(raw) > 8*1024 || strings.ContainsAny(raw, " \t,") {
		return false
	}
	var claims accessClaims
	token, err := jwt.ParseWithClaims(raw, &claims, v.key,
		jwt.WithValidMethods([]string{"RS256"}),
		jwt.WithIssuer(v.config.Issuer),
		jwt.WithAudience(v.resource),
		jwt.WithSubject(v.config.FounderID),
		jwt.WithExpirationRequired(),
		jwt.WithIssuedAt(),
		jwt.WithLeeway(5*time.Second),
	)
	return err == nil && token.Valid && claims.IssuedAt != nil && claims.ClientID == v.config.ClientID &&
		strings.Contains(" "+claims.Scope+" ", " "+scope+" ")
}

func (v verifier) key(token *jwt.Token) (any, error) {
	kid, ok := token.Header["kid"].(string)
	if !ok || kid == "" {
		return nil, errors.New("missing key ID")
	}
	file, err := os.Open(v.jwks)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, 65537))
	if err != nil || len(raw) > 65536 {
		return nil, errors.New("invalid public key set")
	}
	var set struct {
		Keys []struct {
			ID        string `json:"kid"`
			Type      string `json:"kty"`
			Use       string `json:"use"`
			Algorithm string `json:"alg"`
			Modulus   string `json:"n"`
			Exponent  string `json:"e"`
		} `json:"keys"`
	}
	if err := json.Unmarshal(raw, &set); err != nil {
		return nil, err
	}
	for _, k := range set.Keys {
		if k.ID != kid || k.Type != "RSA" || (k.Use != "" && k.Use != "sig") ||
			(k.Algorithm != "" && k.Algorithm != "RS256") {
			continue
		}
		n, nErr := base64.RawURLEncoding.DecodeString(k.Modulus)
		e, eErr := base64.RawURLEncoding.DecodeString(k.Exponent)
		modulus, exponent := new(big.Int).SetBytes(n), new(big.Int).SetBytes(e)
		if nErr != nil || eErr != nil || modulus.BitLen() < 2048 || modulus.BitLen() > 4096 ||
			!exponent.IsInt64() || exponent.Int64() < 3 || exponent.Int64() > 1<<31-1 || exponent.Bit(0) == 0 {
			return nil, errors.New("invalid RSA key")
		}
		return &rsa.PublicKey{N: modulus, E: int(exponent.Int64())}, nil
	}
	return nil, errors.New("unknown signing key")
}
