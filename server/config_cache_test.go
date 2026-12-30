package server

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/adams549659584/nav-hub/internal/store"
)

func TestIfNoneMatchMatches(t *testing.T) {
	etag := `"0123456789abcdef"`
	cases := []struct {
		name    string
		headers []string
		want    bool
	}{
		{name: "empty", headers: nil, want: false},
		{name: "exact match", headers: []string{etag}, want: true},
		{name: "weak match", headers: []string{`W/` + etag}, want: true},
		{name: "wildcard", headers: []string{"*"}, want: true},
		{name: "comma list match", headers: []string{`"aaa", W/` + etag + `, "bbb"`}, want: true},
		{name: "comma inside quoted tag", headers: []string{`"a,b", ` + etag}, want: true},
		{name: "multiple header lines", headers: []string{`"other"`, etag}, want: true},
		{name: "non-matching", headers: []string{`"other", W/"different"`}, want: false},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := ifNoneMatchMatches(tc.headers, etag); got != tc.want {
				t.Fatalf("ifNoneMatchMatches(%v, %s) = %v, want %v", tc.headers, etag, got, tc.want)
			}
		})
	}
}

func TestAcceptsGzip(t *testing.T) {
	cases := []struct {
		name    string
		headers []string
		want    bool
	}{
		{name: "empty", headers: nil, want: false},
		{name: "gzip", headers: []string{"gzip"}, want: true},
		{name: "br and gzip", headers: []string{"br, gzip, deflate"}, want: true},
		{name: "uppercase", headers: []string{"GZIP"}, want: true},
		{name: "x-gzip", headers: []string{"x-gzip"}, want: true},
		{name: "gzip with positive q", headers: []string{"gzip;q=0.5"}, want: true},
		{name: "gzip with zero q", headers: []string{"gzip;q=0"}, want: false},
		{name: "gzip with 0.0 q", headers: []string{"br, gzip;q=0.0"}, want: false},
		{name: "deflate only", headers: []string{"deflate, br"}, want: false},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := acceptsGzip(tc.headers); got != tc.want {
				t.Fatalf("acceptsGzip(%v) = %v, want %v", tc.headers, got, tc.want)
			}
		})
	}
}

func TestAppendVary(t *testing.T) {
	h := http.Header{}
	appendVary(h, "Accept-Encoding")
	if got := h.Get("Vary"); got != "Accept-Encoding" {
		t.Fatalf("got %q, want %q", got, "Accept-Encoding")
	}

	h2 := http.Header{}
	h2.Add("Vary", "Origin")
	appendVary(h2, "Accept-Encoding")
	if got := h2.Get("Vary"); got != "Origin, Accept-Encoding" {
		t.Fatalf("got %q, want %q", got, "Origin, Accept-Encoding")
	}

	// Idempotent when already present.
	appendVary(h2, "accept-encoding")
	if got := h2.Get("Vary"); got != "Origin, Accept-Encoding" {
		t.Fatalf("got %q, want %q", got, "Origin, Accept-Encoding")
	}
}

func TestConfigCacheConcurrentReadsAndInvalidation(t *testing.T) {
	cache := newConfigCache()
	var version atomic.Int64
	version.Store(1)
	var loads atomic.Int64

	loadFn := func(_ context.Context) (*store.SiteConfig, error) {
		loads.Add(1)
		v := version.Load()
		return &store.SiteConfig{
			Categories: []store.Category{{ID: 1, Code: "common", Name: fmt.Sprintf("v%d", v), Icon: "Star"}},
			Shortcuts:  []store.Shortcut{},
			Settings:   json.RawMessage(fmt.Sprintf(`{"v":%d}`, v)),
		}, nil
	}

	// Warm cache and verify zero additional loads on repeated hits.
	snap1, err := cache.Get(context.Background(), loadFn)
	if err != nil {
		t.Fatalf("initial Get: %v", err)
	}
	if loads.Load() != 1 {
		t.Fatalf("expected 1 load, got %d", loads.Load())
	}
	for i := 0; i < 20; i++ {
		s, err := cache.Get(context.Background(), loadFn)
		if err != nil {
			t.Fatalf("cached Get %d: %v", i, err)
		}
		if s.etag != snap1.etag {
			t.Fatalf("unexpected etag drift on cache hit")
		}
	}
	if loads.Load() != 1 {
		t.Fatalf("expected still 1 load after cache hits, got %d", loads.Load())
	}

	// Concurrent readers and invalidators under -race.
	var wg sync.WaitGroup
	for g := 0; g < 16; g++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; i < 100; i++ {
				snap, err := cache.Get(context.Background(), loadFn)
				if err != nil {
					t.Errorf("concurrent Get: %v", err)
					return
				}
				var decoded store.SiteConfig
				if err := json.Unmarshal(snap.raw, &decoded); err != nil {
					t.Errorf("corrupt raw json: %v", err)
					return
				}
				if len(decoded.Categories) != 1 || snap.etag == "" {
					t.Errorf("unexpected snapshot content")
					return
				}
			}
		}()
	}

	wg.Add(1)
	go func() {
		defer wg.Done()
		for i := 2; i <= 30; i++ {
			version.Store(int64(i))
			cache.Invalidate()
		}
	}()

	wg.Wait()

	// Final read after all invalidations must reflect the latest version.
	finalSnap, err := cache.Get(context.Background(), loadFn)
	if err != nil {
		t.Fatalf("final Get: %v", err)
	}
	if !bytes.Contains(finalSnap.raw, []byte(`"v":30`)) {
		t.Fatalf("expected final snapshot to contain v:30, got %s", string(finalSnap.raw))
	}
}

func TestConfigCacheStaleLoadDoesNotPoisonAfterInvalidate(t *testing.T) {
	cache := newConfigCache()
	loadStarted := make(chan struct{})
	releaseLoad := make(chan struct{})

	var version atomic.Int64
	version.Store(1)

	slowLoad := func(_ context.Context) (*store.SiteConfig, error) {
		v := version.Load()
		if v == 1 {
			close(loadStarted)
			<-releaseLoad
		}
		return &store.SiteConfig{
			Categories: []store.Category{{ID: 1, Code: "common", Name: fmt.Sprintf("v%d", v), Icon: "Star"}},
			Shortcuts:  []store.Shortcut{},
			Settings:   json.RawMessage(fmt.Sprintf(`{"v":%d}`, v)),
		}, nil
	}

	errCh := make(chan error, 1)
	go func() {
		_, err := cache.Get(context.Background(), slowLoad)
		errCh <- err
	}()

	<-loadStarted
	version.Store(2)
	cache.Invalidate()
	close(releaseLoad)

	if err := <-errCh; err != nil {
		t.Fatalf("slowLoad Get: %v", err)
	}

	// Next Get must NOT see stale v1; it must load v2.
	snap, err := cache.Get(context.Background(), slowLoad)
	if err != nil {
		t.Fatalf("post-invalidate Get: %v", err)
	}
	if !bytes.Contains(snap.raw, []byte(`"v":2`)) {
		t.Fatalf("expected v:2 after invalidation during in-flight load, got %s", string(snap.raw))
	}
}

func newTestServer(t *testing.T) http.Handler {
	t.Helper()
	dsn := "file:" + filepath.Join(t.TempDir(), "app.db") + "?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)"
	h, err := New(Options{
		DatabaseDSN:   dsn,
		AdminUser:     "admin",
		AdminPassword: "secret-password",
		SessionSecret: "test-session-secret",
	})
	if err != nil {
		t.Fatalf("server.New: %v", err)
	}
	return h
}

func loginAdminCookie(t *testing.T, h http.Handler) *http.Cookie {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/auth/login", strings.NewReader(`{"username":"admin","password":"secret-password"}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("login failed: %d %s", rec.Code, rec.Body.String())
	}
	for _, c := range rec.Result().Cookies() {
		if c.Value != "" {
			return c
		}
	}
	t.Fatalf("no session cookie returned from login")
	return nil
}

func gunzipBytes(t *testing.T, data []byte) []byte {
	t.Helper()
	r, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("gzip.NewReader: %v", err)
	}
	defer r.Close()
	out, err := io.ReadAll(r)
	if err != nil {
		t.Fatalf("gzip ReadAll: %v", err)
	}
	return out
}

func TestPublicConfigEndpointGzipETagAndInvalidation(t *testing.T) {
	h := newTestServer(t)
	etagRe := regexp.MustCompile(`^"[0-9a-f]{64}"$`)

	// 1. Gzip request with Origin header.
	reqGz := httptest.NewRequest(http.MethodGet, "/api/public/config", nil)
	reqGz.Header.Set("Accept-Encoding", "gzip, deflate")
	reqGz.Header.Set("Origin", "https://example.com")
	recGz := httptest.NewRecorder()
	h.ServeHTTP(recGz, reqGz)

	if recGz.Code != http.StatusOK {
		t.Fatalf("gzip GET status = %d, want 200", recGz.Code)
	}
	if got := recGz.Header().Get("Content-Encoding"); got != "gzip" {
		t.Fatalf("Content-Encoding = %q, want gzip", got)
	}
	if got := recGz.Header().Get("Cache-Control"); got != "no-cache" {
		t.Fatalf("Cache-Control = %q, want no-cache", got)
	}
	etag := recGz.Header().Get("ETag")
	if !etagRe.MatchString(etag) {
		t.Fatalf("ETag = %q, want quoted 64-hex SHA-256", etag)
	}
	vary := strings.Join(recGz.Header().Values("Vary"), ", ")
	if !strings.Contains(vary, "Origin") || !strings.Contains(vary, "Accept-Encoding") {
		t.Fatalf("Vary = %q, want both Origin and Accept-Encoding", vary)
	}
	if exposed := recGz.Header().Get("Access-Control-Expose-Headers"); !strings.Contains(strings.ToLower(exposed), "etag") {
		t.Fatalf("Access-Control-Expose-Headers = %q, want ETag", exposed)
	}
	decompressed := gunzipBytes(t, recGz.Body.Bytes())

	// 2. Uncompressed request returns identical JSON and same ETag.
	reqPlain := httptest.NewRequest(http.MethodGet, "/api/public/config", nil)
	reqPlain.Header.Set("Origin", "https://example.com")
	recPlain := httptest.NewRecorder()
	h.ServeHTTP(recPlain, reqPlain)

	if recPlain.Code != http.StatusOK {
		t.Fatalf("plain GET status = %d, want 200", recPlain.Code)
	}
	if got := recPlain.Header().Get("Content-Encoding"); got != "" {
		t.Fatalf("plain Content-Encoding = %q, want empty", got)
	}
	if got := recPlain.Header().Get("ETag"); got != etag {
		t.Fatalf("plain ETag = %q, want %q", got, etag)
	}
	var gzJSON, plainJSON map[string]any
	if err := json.Unmarshal(decompressed, &gzJSON); err != nil {
		t.Fatalf("unmarshal decompressed: %v", err)
	}
	if err := json.Unmarshal(recPlain.Body.Bytes(), &plainJSON); err != nil {
		t.Fatalf("unmarshal plain: %v", err)
	}
	if !reflect.DeepEqual(gzJSON, plainJSON) {
		t.Fatalf("decompressed gzip payload differs from plain payload")
	}

	// 3. Conditional requests with matching If-None-Match return 304 and empty body.
	for _, inm := range []string{etag, "W/" + etag, `"other", ` + etag, "*"} {
		req304 := httptest.NewRequest(http.MethodGet, "/api/public/config", nil)
		req304.Header.Set("If-None-Match", inm)
		req304.Header.Set("Accept-Encoding", "gzip")
		req304.Header.Set("Origin", "https://example.com")
		rec304 := httptest.NewRecorder()
		h.ServeHTTP(rec304, req304)

		if rec304.Code != http.StatusNotModified {
			t.Fatalf("If-None-Match=%q status = %d, want 304", inm, rec304.Code)
		}
		if rec304.Body.Len() != 0 {
			t.Fatalf("If-None-Match=%q body len = %d, want 0", inm, rec304.Body.Len())
		}
		if rec304.Header().Get("ETag") != etag {
			t.Fatalf("304 ETag = %q, want %q", rec304.Header().Get("ETag"), etag)
		}
		if rec304.Header().Get("Cache-Control") != "no-cache" {
			t.Fatalf("304 Cache-Control = %q, want no-cache", rec304.Header().Get("Cache-Control"))
		}
		vary304 := strings.Join(rec304.Header().Values("Vary"), ", ")
		if !strings.Contains(vary304, "Origin") || !strings.Contains(vary304, "Accept-Encoding") {
			t.Fatalf("304 Vary = %q, want Origin and Accept-Encoding", vary304)
		}
	}

	// 4. CORS preflight allows If-None-Match.
	reqOpt := httptest.NewRequest(http.MethodOptions, "/api/public/config", nil)
	reqOpt.Header.Set("Origin", "https://example.com")
	reqOpt.Header.Set("Access-Control-Request-Method", "GET")
	reqOpt.Header.Set("Access-Control-Request-Headers", "If-None-Match")
	recOpt := httptest.NewRecorder()
	h.ServeHTTP(recOpt, reqOpt)
	if allowHdrs := strings.ToLower(recOpt.Header().Get("Access-Control-Allow-Headers")); !strings.Contains(allowHdrs, "if-none-match") {
		t.Fatalf("CORS preflight Allow-Headers = %q, want If-None-Match", allowHdrs)
	}

	// 5. Failed PUT /api/admin/config does NOT invalidate cached snapshot.
	cookie := loginAdminCookie(t, h)
	badPayload := `{"categories":[{"id":1,"code":"common","name":"A","icon":"Star"},{"id":1,"code":"dup","name":"B","icon":"Star"}],"shortcuts":[],"settings":{}}`
	reqBadPut := httptest.NewRequest(http.MethodPut, "/api/admin/config", strings.NewReader(badPayload))
	reqBadPut.Header.Set("Content-Type", "application/json")
	reqBadPut.AddCookie(cookie)
	recBadPut := httptest.NewRecorder()
	h.ServeHTTP(recBadPut, reqBadPut)
	if recBadPut.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500 on duplicate category id, got %d", recBadPut.Code)
	}

	// Old ETag still returns 304.
	reqStill304 := httptest.NewRequest(http.MethodGet, "/api/public/config", nil)
	reqStill304.Header.Set("If-None-Match", etag)
	recStill304 := httptest.NewRecorder()
	h.ServeHTTP(recStill304, reqStill304)
	if recStill304.Code != http.StatusNotModified {
		t.Fatalf("expected 304 after failed SaveConfig, got %d", recStill304.Code)
	}

	// 6. Successful PUT /api/admin/config invalidates snapshot; old ETag returns 200 with updated JSON and new ETag.
	updatedPayload := `{"categories":[{"id":1,"code":"common","name":"Updated Common","icon":"Star"}],"shortcuts":[{"id":1,"categoryIds":[1],"name":"Example","url":"https://example.com"}],"settings":{"siteTitle":"Updated Hub"}}`
	reqPut := httptest.NewRequest(http.MethodPut, "/api/admin/config", strings.NewReader(updatedPayload))
	reqPut.Header.Set("Content-Type", "application/json")
	reqPut.AddCookie(cookie)
	recPut := httptest.NewRecorder()
	h.ServeHTTP(recPut, reqPut)
	if recPut.Code != http.StatusOK {
		t.Fatalf("PUT /api/admin/config status = %d, body = %s", recPut.Code, recPut.Body.String())
	}

	reqAfter := httptest.NewRequest(http.MethodGet, "/api/public/config", nil)
	reqAfter.Header.Set("If-None-Match", etag)
	reqAfter.Header.Set("Accept-Encoding", "gzip")
	recAfter := httptest.NewRecorder()
	h.ServeHTTP(recAfter, reqAfter)
	if recAfter.Code != http.StatusOK {
		t.Fatalf("GET after PUT with old ETag status = %d, want 200", recAfter.Code)
	}
	newETag := recAfter.Header().Get("ETag")
	if !etagRe.MatchString(newETag) || newETag == etag {
		t.Fatalf("expected new ETag != %q, got %q", etag, newETag)
	}
	afterBody := gunzipBytes(t, recAfter.Body.Bytes())
	if !bytes.Contains(afterBody, []byte(`"Updated Common"`)) || !bytes.Contains(afterBody, []byte(`"Updated Hub"`)) {
		t.Fatalf("unexpected updated body: %s", string(afterBody))
	}

	// Revalidation with new ETag returns 304.
	reqNew304 := httptest.NewRequest(http.MethodGet, "/api/public/config", nil)
	reqNew304.Header.Set("If-None-Match", newETag)
	recNew304 := httptest.NewRecorder()
	h.ServeHTTP(recNew304, reqNew304)
	if recNew304.Code != http.StatusNotModified {
		t.Fatalf("GET with new ETag status = %d, want 304", recNew304.Code)
	}
}
