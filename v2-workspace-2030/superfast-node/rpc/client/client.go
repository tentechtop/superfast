// Package client provides bounded, request-bound native JSON-RPC calls.
package client

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sync/atomic"
	"time"

	"superfast-node/internal/strictjson"
)

// Client is safe for concurrent calls. Native signatures and amount values are
// encoded by the caller, without conversion through float64.
type Client struct {
	http    *http.Client
	maxBody int64
	next    atomic.Uint64
}

func New(maxBody int64) *Client {
	if maxBody <= 0 {
		maxBody = 4 << 20
	}
	return &Client{http: &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}, maxBody: maxBody}
}

func (c *Client) Call(ctx context.Context, endpoint, method string, params, result any) error {
	if params == nil {
		params = []any{}
	}
	id := c.next.Add(1)
	body, err := json.Marshal(struct {
		Version string `json:"jsonrpc"`
		ID      uint64 `json:"id"`
		Method  string `json:"method"`
		Params  any    `json:"params"`
	}{"2.0", id, method, params})
	if err != nil {
		return fmt.Errorf("rpc client: encode: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("rpc client: request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	response, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("rpc client: transport: %w", err)
	}
	defer response.Body.Close()
	data, err := io.ReadAll(io.LimitReader(response.Body, c.maxBody+1))
	if err != nil {
		return fmt.Errorf("rpc client: read: %w", err)
	}
	if int64(len(data)) > c.maxBody {
		return fmt.Errorf("rpc client: response exceeds %d bytes", c.maxBody)
	}
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return fmt.Errorf("rpc client: HTTP status %d", response.StatusCode)
	}
	var envelope struct {
		Version string          `json:"jsonrpc"`
		ID      *uint64         `json:"id"`
		Result  json.RawMessage `json:"result"`
		Error   *struct {
			Code    int             `json:"code"`
			Message string          `json:"message"`
			Data    json.RawMessage `json:"data,omitempty"`
		} `json:"error"`
	}
	// The envelope can contain large account snapshots, so duplicate validation
	// shares the same byte bound as the response rather than the config limit.
	if err := strictjson.DecodeLimit(data, &envelope, c.maxBody); err != nil {
		return fmt.Errorf("rpc client: envelope: %w", err)
	}
	if envelope.Version != "2.0" || envelope.ID == nil || *envelope.ID != id {
		return fmt.Errorf("rpc client: response version or request id mismatch")
	}
	if envelope.Error != nil {
		if len(envelope.Result) > 0 {
			return fmt.Errorf("rpc client: response contains both result and error")
		}
		return fmt.Errorf("rpc error %d: %s: %s", envelope.Error.Code, envelope.Error.Message, envelope.Error.Data)
	}
	if len(envelope.Result) == 0 {
		return fmt.Errorf("rpc client: missing result")
	}
	if result == nil {
		return nil
	}
	if err := json.Unmarshal(envelope.Result, result); err != nil {
		return fmt.Errorf("rpc client: decode result: %w", err)
	}
	return nil
}
