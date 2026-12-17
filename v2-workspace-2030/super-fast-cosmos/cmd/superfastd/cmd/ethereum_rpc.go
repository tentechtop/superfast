package cmd

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/cometbft/cometbft/rpc/client/local"
	"github.com/cosmos/cosmos-sdk/client"
	"github.com/cosmos/cosmos-sdk/crypto/keyring"
	"github.com/cosmos/cosmos-sdk/server"
	evmrpc "github.com/cosmos/evm/rpc"
	"github.com/cosmos/evm/rpc/stream"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/crypto"
	gethrpc "github.com/ethereum/go-ethereum/rpc"
	"golang.org/x/net/netutil"
	"golang.org/x/sync/errgroup"
	"superfast.local/cosmos/app"
)

// Only queries and submission of externally signed transactions are exposed.
// This also prevents new upstream wallet methods from being exposed implicitly.
var rpcMethods = strings.Fields(`web3_clientVersion web3_sha3 net_version net_listening net_peerCount
 eth_protocolVersion eth_chainId eth_syncing eth_coinbase eth_mining eth_hashrate eth_accounts
 eth_blockNumber eth_getBalance eth_getStorageAt eth_getTransactionCount eth_getCode eth_call
 eth_estimateGas eth_gasPrice eth_maxPriorityFeePerGas eth_feeHistory eth_sendRawTransaction
 eth_getBlockByHash eth_getBlockByNumber eth_getBlockTransactionCountByHash eth_getBlockTransactionCountByNumber
 eth_getTransactionByHash eth_getTransactionByBlockHashAndIndex eth_getTransactionByBlockNumberAndIndex
 eth_getTransactionReceipt eth_getBlockReceipts eth_getProof eth_getLogs eth_newFilter eth_newBlockFilter
 eth_newPendingTransactionFilter eth_getFilterChanges eth_getFilterLogs eth_uninstallFilter`)

type publicAccounts struct{}

func (publicAccounts) Accounts() []common.Address { return []common.Address{} }

type publicWeb3 struct{}

func (publicWeb3) ClientVersion() string { return app.Name + "/" + app.Version + "/cosmos-evm-0.6.3" }

// hexutil.Bytes decodes JSON hex data before hashing; a string-to-byte cast
// would incorrectly hash the ASCII characters of the 0x-prefixed input.
func (publicWeb3) Sha3(data hexutil.Bytes) hexutil.Bytes { return crypto.Keccak256(data) }

func localHost(host string) bool {
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(strings.Trim(host, "[]"))
	return ip != nil && ip.IsLoopback()
}

func rpcBoundary(next http.Handler) http.Handler {
	return rpcBoundaryWithPolicy(next, RPCPolicy{})
}

func rpcBoundaryWithPolicy(next http.Handler, policy RPCPolicy) http.Handler {
	allowed := map[string]bool{}
	for _, method := range rpcMethods {
		allowed[method] = true
	}
	return rpcAdmission(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "JSON-RPC requires POST", http.StatusMethodNotAllowed)
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 4<<20))
		if err != nil {
			http.Error(w, "request too large", http.StatusRequestEntityTooLarge)
			return
		}
		if !json.Valid(body) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, `{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}`)
			return
		}
		// Filter each object independently, including batches with invalid elements.
		// encoding/json accepts case-insensitive struct fields; normalize all spellings
		// of method so no alternate casing can bypass this boundary.
		rewrite := func(raw json.RawMessage) json.RawMessage {
			var msg map[string]json.RawMessage
			if json.Unmarshal(raw, &msg) != nil || msg == nil {
				return raw
			}
			var call struct{ Method string }
			if json.Unmarshal(raw, &call) != nil {
				return json.RawMessage(`null`)
			}
			for key := range msg {
				if strings.EqualFold(key, "method") {
					delete(msg, key)
				}
			}
			if !allowed[call.Method] {
				call.Method = "disabled_method"
			}
			msg["method"], _ = json.Marshal(call.Method)
			result, _ := json.Marshal(msg)
			return result
		}
		if bytes.TrimSpace(body)[0] == '[' {
			var batch []json.RawMessage
			_ = json.Unmarshal(body, &batch)
			if len(batch) > 100 {
				http.Error(w, "batch exceeds 100 requests", http.StatusRequestEntityTooLarge)
				return
			}
			for i := range batch {
				batch[i] = rewrite(batch[i])
			}
			body, _ = json.Marshal(batch)
		} else {
			body = rewrite(body)
		}
		r.Body = io.NopCloser(bytes.NewReader(body))
		r.ContentLength = int64(len(body))
		next.ServeHTTP(w, r)
	}), policy)
}

func startEthereumRPC(srv *server.Context, cc client.Context, application *app.App, address string, policy RPCPolicy, group *errgroup.Group) (func() error, error) {
	listener, err := net.Listen("tcp", address)
	if err != nil {
		return nil, err
	}
	// The RPC backend must never obtain the CLI's persistent wallet keyring.
	cc = cc.WithKeyring(keyring.NewInMemory(cc.Codec))
	streams := stream.NewRPCStreams(closingEvents{cc.Client.(*local.Local).EventBus}, srv.Logger, cc.TxConfig.TxDecoder())
	// Initialize subscriptions before serving concurrent filter requests.
	streams.HeaderStream()
	application.SetPendingTxListener(streams.ListenPendingTx)
	rpcServer := gethrpc.NewServer()
	rpcServer.SetBatchLimits(100, 8<<20)
	for _, api := range evmrpc.GetRPCAPIs(srv, cc, streams, false, nil, []string{"eth", "net"}, nil) {
		if err := rpcServer.RegisterName(api.Namespace, api.Service); err != nil {
			listener.Close()
			rpcServer.Stop()
			_ = streams.Close()
			return nil, err
		}
	}
	if err := rpcServer.RegisterName("eth", publicAccounts{}); err != nil {
		listener.Close()
		rpcServer.Stop()
		_ = streams.Close()
		return nil, err
	}
	if err := rpcServer.RegisterName("web3", publicWeb3{}); err != nil {
		listener.Close()
		rpcServer.Stop()
		_ = streams.Close()
		return nil, err
	}
	listener = netutil.LimitListener(listener, 128)
	httpServer := &http.Server{Handler: rpcBoundaryWithPolicy(rpcServer, policy), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 30 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 << 10}
	done := make(chan struct{})
	group.Go(func() error {
		defer close(done)
		err := httpServer.Serve(listener)
		if errors.Is(err, http.ErrServerClosed) {
			err = nil
		}
		return err
	})
	srv.Logger.Info("Ethereum HTTP JSON-RPC listening", "address", address, "chain", app.Name)
	return func() error {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		shutdownErr := httpServer.Shutdown(ctx)
		if shutdownErr != nil {
			_ = httpServer.Close()
		}
		rpcServer.Stop()
		<-done
		return errors.Join(shutdownErr, streams.Close())
	}, nil
}
