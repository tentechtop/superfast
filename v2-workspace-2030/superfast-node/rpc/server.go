package rpc

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"superfast-node/internal/lifecycle"
	"superfast-node/internal/strictjson"
	"time"

	"superfast-node/utils"
)

const (
	defaultMaxBodyBytes = int64(1 << 20)
	defaultMaxBatchSize = 32
	defaultReadTimeout  = 5 * time.Second
	defaultWriteTimeout = 10 * time.Second
	defaultIdleTimeout  = 60 * time.Second
)

// ServerConfig 定义 HTTP RPC 配置 + 限制资源使用防止请求放大。
type ServerConfig struct {
	Address      string
	MaxBodyBytes int64
	MaxBatchSize int
	Logger       *slog.Logger
}

// Server 提供 HTTP JSON-RPC 服务 + 使用标准库减少外部依赖。
type Server struct {
	requests     lifecycle.Group
	router       *Router
	maxBodyBytes int64
	maxBatchSize int
	httpServer   *http.Server
	logger       *slog.Logger
}

// NewServer 创建 JSON-RPC HTTP 服务 + 归一化请求体和批量请求上限。
func NewServer(config ServerConfig, router *Router) *Server {
	if router == nil {
		router = NewDefaultRouter(nil)
	}
	if config.MaxBodyBytes <= 0 {
		config.MaxBodyBytes = defaultMaxBodyBytes
	}
	if config.MaxBatchSize <= 0 {
		config.MaxBatchSize = defaultMaxBatchSize
	}

	server := &Server{
		router:       router,
		maxBodyBytes: config.MaxBodyBytes,
		maxBatchSize: config.MaxBatchSize,
		logger:       utils.EnsureLogger(config.Logger),
	}
	server.httpServer = &http.Server{
		Addr:              config.Address,
		Handler:           server,
		ReadTimeout:       defaultReadTimeout,
		ReadHeaderTimeout: defaultReadTimeout,
		WriteTimeout:      defaultWriteTimeout,
		IdleTimeout:       defaultIdleTimeout,
	}
	return server
}

// ListenAndServe 启动 RPC 监听 + 将非正常关闭错误包装后返回。
func (s *Server) ListenAndServe() error {
	if s.httpServer == nil {
		return errors.New("rpc: http server is nil")
	}
	listener, err := net.Listen("tcp", s.httpServer.Addr)
	if err != nil {
		return fmt.Errorf("rpc: listen: %w", err)
	}
	return s.Serve(listener)
}

// Serve takes ownership of an already bound listener. Callers can report bind
// errors synchronously before announcing a ready node.
func (s *Server) Serve(listener net.Listener) error {
	if s.httpServer == nil {
		_ = listener.Close()
		return errors.New("rpc: http server is nil")
	}
	s.logger.Info("rpc server starting", slog.String("address", s.httpServer.Addr))
	if err := s.httpServer.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
		s.logger.Error("rpc server failed", slog.String("address", s.httpServer.Addr), slog.Any("error", err))
		return fmt.Errorf("rpc: listen and serve: %w", err)
	}
	s.logger.Info("rpc server stopped", slog.String("address", s.httpServer.Addr))
	return nil
}

// Close cancels active HTTP connections when graceful shutdown expires.
func (s *Server) Close() error {
	s.requests.Stop()
	if s.httpServer == nil {
		return nil
	}
	return s.httpServer.Close()
}
func (s *Server) RequestsDone() <-chan struct{} { return s.requests.Stop() }

// Shutdown 优雅关闭 RPC 服务 + 由调用方上下文控制最大等待时间。
func (s *Server) Shutdown(ctx context.Context) error {
	s.requests.Stop()
	if s.httpServer == nil {
		return nil
	}
	s.logger.Info("rpc server shutdown started", slog.String("address", s.httpServer.Addr))
	if err := s.httpServer.Shutdown(ctx); err != nil {
		s.logger.Error("rpc server shutdown failed", slog.String("address", s.httpServer.Addr), slog.Any("error", err))
		return fmt.Errorf("rpc: shutdown server: %w", err)
	}
	s.logger.Info("rpc server shutdown completed", slog.String("address", s.httpServer.Addr))
	return nil
}

// ServeHTTP 处理 HTTP JSON-RPC 请求 + 限制方法、请求体大小和响应格式。
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	r = r.WithContext(withRequestID(r.Context()))
	w.Header().Set("X-Request-ID", RequestID(r.Context()))
	release, ok := s.requests.Enter()
	if !ok {
		http.Error(w, "RPC shutting down", http.StatusServiceUnavailable)
		return
	}
	defer release()
	startedAt := time.Now()
	responseWriter := &statusResponseWriter{ResponseWriter: w, statusCode: http.StatusOK}
	defer func() { s.logHTTPRequest(r, responseWriter.statusCode, startedAt) }()

	w.Header().Set("Content-Type", "application/json")
	if r.URL.Path != "/" {
		responseWriter.WriteHeader(http.StatusNotFound)
		_ = json.NewEncoder(responseWriter).Encode(errorResponse(nil, methodNotFoundError(r.URL.Path)))
		return
	}
	if r.Method != http.MethodPost {
		responseWriter.WriteHeader(http.StatusMethodNotAllowed)
		_ = json.NewEncoder(responseWriter).Encode(errorResponse(nil, ErrInvalidRequest))
		return
	}

	body, err := readRequestBody(responseWriter, r, s.maxBodyBytes)
	if err != nil {
		responseWriter.WriteHeader(http.StatusRequestEntityTooLarge)
		_ = json.NewEncoder(responseWriter).Encode(errorResponse(nil, ErrRequestBodyTooLarge))
		return
	}

	response, batch := s.handleBody(r.Context(), body)
	if response == nil {
		responseWriter.WriteHeader(http.StatusNoContent)
		return
	}
	if batch {
		_ = json.NewEncoder(responseWriter).Encode(response.([]Response))
		return
	}
	_ = json.NewEncoder(responseWriter).Encode(response.(Response))
}

// logHTTPRequest 输出结构化访问日志 + 记录状态码和耗时用于排障。
func (s *Server) logHTTPRequest(r *http.Request, statusCode int, startedAt time.Time) {
	if s.logger == nil {
		return
	}
	s.logger.Info("rpc http request completed",
		slog.String("event", "rpc.http.completed"),
		slog.String("request_id", RequestID(r.Context())),
		slog.String("method", r.Method),
		slog.String("path", r.URL.Path),
		slog.String("remote_addr", r.RemoteAddr),
		slog.Int("status", statusCode),
		slog.Int64("duration_ms", time.Since(startedAt).Milliseconds()),
	)
}

// handleBody 分发单请求或批量请求 + 通过首个非空白字符快速判定 JSON 形态。
func (s *Server) handleBody(ctx context.Context, body []byte) (any, bool) {
	trimmed := bytes.TrimSpace(body)
	if !json.Valid(trimmed) {
		return errorResponse(nil, ErrParseError), false
	}
	if trimmed[0] == '[' {
		var entries []json.RawMessage
		_ = json.Unmarshal(trimmed, &entries)
		if len(entries) == 0 {
			return errorResponse(nil, ErrInvalidRequest), false
		}
		if len(entries) > s.maxBatchSize {
			return errorResponse(nil, ErrBatchSizeExceeded), false
		}
		responses := s.handleBatch(ctx, entries)
		if len(responses) == 0 {
			return nil, true
		}
		return responses, true
	}
	response := s.handleSingle(ctx, trimmed)
	if response == nil {
		return nil, false
	}
	return *response, false
}

// handleSingle 处理单个 JSON-RPC 请求 + 使用严格解码拒绝未知字段和尾随 JSON。
func (s *Server) handleSingle(ctx context.Context, body []byte) *Response {
	failure := func(rpcError *Error) *Response { response := errorResponse(nil, rpcError); return &response }
	if len(body) == 0 || body[0] != '{' {
		return failure(ErrInvalidRequest)
	}
	var request Request
	if err := strictjson.DecodeLimit(body, &request, int64(len(body))); err != nil {
		return failure(ErrInvalidRequest)
	}
	if request.JSONRPC != jsonRPCVersion || request.Method == "" {
		return failure(ErrInvalidRequest)
	}
	if len(request.ID) > 0 {
		id := bytes.TrimSpace(request.ID)
		if id[0] != '"' && id[0] != 'n' && id[0] != '-' && (id[0] < '0' || id[0] > '9') {
			return failure(ErrInvalidRequest)
		}
	}
	if len(request.Params) > 0 {
		params := bytes.TrimSpace(request.Params)
		if params[0] != '[' && params[0] != '{' {
			return failure(ErrInvalidRequest)
		}
	}
	started := time.Now()
	response := s.router.Handle(ctx, request)
	code := 0
	level := slog.LevelDebug
	if response.Error != nil {
		code = response.Error.Code
		level = slog.LevelWarn
	}
	if s.logger != nil {
		s.logger.Log(ctx, level, "rpc method completed", "event", "rpc.method.completed", "request_id", RequestID(ctx), "rpc_method", request.Method, "error_code", code, "duration_ms", time.Since(started).Milliseconds())
	}
	if len(request.ID) == 0 {
		return nil
	}
	return &response
}

// handleBatch 处理批量 JSON-RPC 请求 + 限制批量大小防止资源放大。
func (s *Server) handleBatch(ctx context.Context, requests []json.RawMessage) []Response {
	responses := make([]Response, 0, len(requests))
	for _, request := range requests {
		if response := s.handleSingle(ctx, bytes.TrimSpace(request)); response != nil {
			responses = append(responses, *response)
		}
	}
	return responses
}

// readRequestBody 读取请求体 + 使用 MaxBytesReader 在入口限制内存占用。
// HandleRawRequest 处理内存中的 JSON-RPC 请求体 + 让 P2P RPC 转发复用 HTTP 服务的严格解析和批量上限。
func HandleRawRequest(ctx context.Context, router *Router, body []byte, maxBatchSize int) ([]byte, error) {
	server := &Server{
		router:       router,
		maxBatchSize: maxBatchSize,
	}
	if server.router == nil {
		server.router = NewDefaultRouter(nil)
	}
	if server.maxBatchSize <= 0 {
		server.maxBatchSize = defaultMaxBatchSize
	}
	response, batch := server.handleBody(ctx, body)
	if response == nil {
		return nil, nil
	}
	if response == nil {
		return []byte("null"), nil
	}
	if batch {
		encoded, err := json.Marshal(response.([]Response))
		if err != nil {
			return nil, fmt.Errorf("rpc: marshal batch response: %w", err)
		}
		return encoded, nil
	}
	encoded, err := json.Marshal(response.(Response))
	if err != nil {
		return nil, fmt.Errorf("rpc: marshal response: %w", err)
	}
	return encoded, nil
}

func readRequestBody(w http.ResponseWriter, r *http.Request, maxBodyBytes int64) ([]byte, error) {
	reader := http.MaxBytesReader(w, r.Body, maxBodyBytes)
	defer reader.Close()
	body, err := io.ReadAll(reader)
	if err != nil {
		return nil, err
	}
	return body, nil
}

// decodeStrict 严格解码 JSON + 禁止未知字段和多个顶层 JSON 值。
func decodeStrict(data []byte, value any) error {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(value); err != nil {
		return err
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		return errors.New("rpc: trailing json values")
	}
	return nil
}

type statusResponseWriter struct {
	http.ResponseWriter
	statusCode  int
	wroteHeader bool
}

// WriteHeader 记录响应状态码 + 防止重复写头覆盖首个真实状态。
func (w *statusResponseWriter) WriteHeader(statusCode int) {
	if w.wroteHeader {
		return
	}
	w.wroteHeader = true
	w.statusCode = statusCode
	w.ResponseWriter.WriteHeader(statusCode)
}
