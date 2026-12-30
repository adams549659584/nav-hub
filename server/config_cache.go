package server

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"

	"github.com/adams549659584/nav-hub/internal/store"
)

type configSnapshot struct {
	raw  []byte
	gzip []byte
	etag string
}

func buildConfigSnapshot(cfg *store.SiteConfig) (*configSnapshot, error) {
	raw, err := json.Marshal(cfg)
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(raw)
	etag := fmt.Sprintf(`"%x"`, sum)

	var gzBuf bytes.Buffer
	gz := gzip.NewWriter(&gzBuf)
	if _, err := gz.Write(raw); err != nil {
		_ = gz.Close()
		return nil, err
	}
	if err := gz.Close(); err != nil {
		return nil, err
	}

	return &configSnapshot{
		raw:  raw,
		gzip: gzBuf.Bytes(),
		etag: etag,
	}, nil
}

type configCache struct {
	mu         sync.RWMutex
	loadMu     sync.Mutex
	snapshot   *configSnapshot
	generation uint64
}

func newConfigCache() *configCache {
	return &configCache{}
}

func (c *configCache) Get(ctx context.Context, load func(context.Context) (*store.SiteConfig, error)) (*configSnapshot, error) {
	c.mu.RLock()
	if snap := c.snapshot; snap != nil {
		c.mu.RUnlock()
		return snap, nil
	}
	c.mu.RUnlock()

	c.loadMu.Lock()
	defer c.loadMu.Unlock()

	c.mu.RLock()
	if snap := c.snapshot; snap != nil {
		c.mu.RUnlock()
		return snap, nil
	}
	gen := c.generation
	c.mu.RUnlock()

	cfg, err := load(ctx)
	if err != nil {
		return nil, err
	}
	snap, err := buildConfigSnapshot(cfg)
	if err != nil {
		return nil, err
	}

	c.mu.Lock()
	if c.generation == gen {
		c.snapshot = snap
	}
	c.mu.Unlock()

	return snap, nil
}

func (c *configCache) Invalidate() {
	c.mu.Lock()
	c.snapshot = nil
	c.generation++
	c.mu.Unlock()
}

// ifNoneMatchMatches checks whether any If-None-Match header value matches the strong ETag.
// Supports '*', comma-separated entity tags, multiple header lines, and weak 'W/' prefixes.
func ifNoneMatchMatches(headers []string, etag string) bool {
	for _, h := range headers {
		for _, token := range splitHeaderTokens(h) {
			if token == "*" {
				return true
			}
			tag := strings.TrimPrefix(token, "W/")
			if tag == etag {
				return true
			}
		}
	}
	return false
}

// splitHeaderTokens splits a comma-separated HTTP header value while respecting double-quoted strings.
func splitHeaderTokens(s string) []string {
	var tokens []string
	inQuotes := false
	start := 0
	for i := 0; i < len(s); i++ {
		switch s[i] {
		case '"':
			if !inQuotes || (i > 0 && s[i-1] != '\\') {
				inQuotes = !inQuotes
			}
		case ',':
			if !inQuotes {
				if tok := strings.TrimSpace(s[start:i]); tok != "" {
					tokens = append(tokens, tok)
				}
				start = i + 1
			}
		}
	}
	if tok := strings.TrimSpace(s[start:]); tok != "" {
		tokens = append(tokens, tok)
	}
	return tokens
}

// acceptsGzip reports whether Accept-Encoding allows gzip with a positive quality weight.
func acceptsGzip(headers []string) bool {
	for _, h := range headers {
		for _, part := range strings.Split(h, ",") {
			segs := strings.Split(part, ";")
			enc := strings.ToLower(strings.TrimSpace(segs[0]))
			if enc != "gzip" && enc != "x-gzip" {
				continue
			}
			q := 1.0
			for _, param := range segs[1:] {
				kv := strings.SplitN(strings.TrimSpace(param), "=", 2)
				if len(kv) == 2 && strings.EqualFold(strings.TrimSpace(kv[0]), "q") {
					if parsed, err := strconv.ParseFloat(strings.TrimSpace(kv[1]), 64); err == nil {
						q = parsed
					}
				}
			}
			if q > 0 {
				return true
			}
		}
	}
	return false
}

// appendVary appends value to the Vary response header without overwriting existing values or duplicating.
func appendVary(h http.Header, value string) {
	var existing []string
	for _, v := range h.Values("Vary") {
		for _, tok := range strings.Split(v, ",") {
			tok = strings.TrimSpace(tok)
			if tok == "" {
				continue
			}
			if strings.EqualFold(tok, value) {
				return
			}
			existing = append(existing, tok)
		}
	}
	existing = append(existing, value)
	h.Set("Vary", strings.Join(existing, ", "))
}
