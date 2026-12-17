package rpc

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestRequestTracingIgnoresClientHeadersAndDoesNotLogParams(t *testing.T) {
	var output bytes.Buffer
	router := NewRouter()
	var handlerID string
	_ = router.Register("test", func(ctx context.Context, _ json.RawMessage) (any, *Error) {
		handlerID = RequestID(ctx)
		return "ok", nil
	})
	s := NewServer(ServerConfig{Logger: slog.New(slog.NewJSONHandler(&output, &slog.HandlerOptions{Level: slog.LevelDebug}))}, router)
	r := httptest.NewRequest("POST", "/", strings.NewReader(`{"jsonrpc":"2.0","method":"test","id":1,"params":["secret-parameter"]}`))
	r.Header.Set("X-Request-ID", "injected")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if handlerID == "" || handlerID == "injected" || w.Header().Get("X-Request-ID") != handlerID {
		t.Fatal("trace not server controlled")
	}
	if strings.Contains(output.String(), "secret-parameter") || !strings.Contains(output.String(), handlerID) || !strings.Contains(output.String(), `"rpc_method":"test"`) {
		t.Fatal("bad trace log", output.String())
	}
}

func TestRequestDrainWaitsForHandlerIgnoringCancellation(t *testing.T) {
	started, release, finished := make(chan struct{}), make(chan struct{}), make(chan struct{})
	router := NewRouter()
	_ = router.Register("block", func(context.Context, json.RawMessage) (any, *Error) { close(started); <-release; return "ok", nil })
	s := NewServer(ServerConfig{}, router)
	go func() {
		defer close(finished)
		s.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("POST", "/", strings.NewReader(`{"jsonrpc":"2.0","method":"block","id":1}`)))
	}()
	<-started
	_ = s.Close()
	select {
	case <-s.RequestsDone():
		t.Fatal("storage could close while request is running")
	default:
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, httptest.NewRequest("POST", "/", strings.NewReader("{}")))
	if w.Code != 503 {
		t.Fatal("request admission not closed", w.Code)
	}
	close(release)
	select {
	case <-finished:
	case <-time.After(time.Second):
		t.Fatal("request did not finish")
	}
	select {
	case <-s.RequestsDone():
	case <-time.After(time.Second):
		t.Fatal("drain never completed")
	}
}
