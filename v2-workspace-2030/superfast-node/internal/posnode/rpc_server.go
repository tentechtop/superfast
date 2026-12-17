package posnode

import (
	"fmt"
	"log/slog"
	"net"
	"strconv"
	"superfast-node/rpc"
)

func (node *posNode) startRPC() error {
	if !node.config.RPCEnabled {
		return nil
	}
	address := net.JoinHostPort(node.config.RPCListenIP, strconv.Itoa(node.config.RPCPort))
	router := rpc.NewDefaultRouter(node)
	if node.config.publicRPCMode() {
		router = rpc.NewPublicRouter(node)
	}
	if node.config.BootstrapCoordinator.Enabled {
		router = rpc.NewBootstrapRouter(node)
	}
	server := rpc.NewServer(rpc.ServerConfig{Address: address, Logger: node.logger}, router)
	listener, err := net.Listen("tcp", address)
	if err != nil {
		return fmt.Errorf("posnode: bind rpc: %w", err)
	}
	node.rpcServer = server
	if !node.startWorker(func() {
		if err := server.Serve(listener); err != nil {
			node.logger.Error("posnode rpc server failed", slog.Any("error", err))
			node.reportFailure(err)
		}
	}) {
		_ = listener.Close()
		return fmt.Errorf("posnode: shutdown in progress")
	}
	return nil
}
