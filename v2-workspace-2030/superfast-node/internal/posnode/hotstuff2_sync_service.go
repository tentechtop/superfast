package posnode

import (
	"context"
	"log/slog"

	"superfast-node/consensus"
	"superfast-node/internal/chainsync"
	"superfast-node/structure"
)

// This adapter exposes finalized tips and authenticated transport only. All
// committee/proof/execution work remains on the consensus owner via Apply.
func (node *posNode) newHistoricalSynchronizer(
	status func(context.Context, string) (statusResponseEnvelope, error),
	fetch func(context.Context, string, hotStuff2SyncRequest) (hotStuff2SyncResponse, error),
	apply func(context.Context, hotStuff2SyncRequest, hotStuff2SyncResponse) error,
) (*chainsync.Service[hotStuff2SyncResponse], error) {
	identity := chainsync.Identity{Chain: node.config.ChainID, Network: node.config.ChainIdentityHash, Genesis: node.config.GenesisHash}
	head := func() chainsync.Tip {
		tip := node.ledger.Head()
		return chainsync.Tip{Height: tip.Height, Finalized: tip.FinalizedHeight, Hash: tip.BlockHash}
	}
	query := func(request chainsync.Request) hotStuff2SyncRequest {
		return hotStuff2SyncRequest{ChainID: request.Identity.Chain, Identity: request.Identity.Network, Genesis: request.Identity.Genesis, Height: request.Height, Parent: request.Parent}
	}
	return chainsync.New(identity, consensus.HotStuff2Protocol, chainsync.DefaultLimits(), chainsync.Ports[hotStuff2SyncResponse]{
		Head: head,
		Peers: func() []string {
			if node.host == nil || !node.host.SecureSessionEnabled() {
				return nil
			}
			var peers []string
			for _, peer := range node.syncPeerIDsSnapshot() {
				connection, connected := node.host.ConnectionState(peer)
				if connected && connection.Encrypted {
					peers = append(peers, peer)
				}
			}
			return peers
		},
		Status: func(ctx context.Context, peer string) (chainsync.Status, error) {
			remote, err := status(ctx, peer)
			if err != nil {
				return chainsync.Status{}, err
			}
			hash, err := structure.HashFromBase58(remote.FinalizedHash)
			if err != nil {
				return chainsync.Status{}, err
			}
			return chainsync.Status{Identity: chainsync.Identity{Chain: remote.ChainID, Network: remote.ChainIdentityHash, Genesis: remote.GenesisHash}, Protocol: remote.Consensus.Protocol, Finalized: remote.FinalizedHeight, Hash: hash}, nil
		},
		Fetch: func(ctx context.Context, peer string, request chainsync.Request) (chainsync.Response[hotStuff2SyncResponse], error) {
			node.metrics.syncRequests.Add(1)
			response, err := fetch(ctx, peer, query(request))
			if err != nil {
				return chainsync.Response[hotStuff2SyncResponse]{}, err
			}
			bytes := response.WireBytes
			if bytes == 0 {
				// Local test/embedded transports may not have wire metadata. The
				// real decoder records bytes directly, avoiding a second encoding.
				wire, err := marshalHotStuff2SyncResponse(response)
				if err != nil {
					return chainsync.Response[hotStuff2SyncResponse]{}, err
				}
				bytes = len(wire)
			}
			return chainsync.Response[hotStuff2SyncResponse]{Value: response, Bytes: bytes}, nil
		},
		Apply: func(ctx context.Context, request chainsync.Request, response hotStuff2SyncResponse) (chainsync.Tip, error) {
			if err := apply(ctx, query(request), response); err != nil {
				return head(), err
			}
			return head(), nil
		},
		Observe: func(result chainsync.Result, err error) {
			fields := []any{slog.String("peer_id", result.Peer), slog.Uint64("before_height", result.Before.Finalized), slog.Uint64("after_height", result.After.Finalized), slog.Int("requests", result.Requests), slog.Int64("wire_bytes", result.Bytes), slog.Bool("limited", result.Limited)}
			if err != nil {
				node.metrics.syncFailures.Add(1)
				node.logger.Debug("HotStuff-2 historical sync deferred", append(fields, slog.Any("error", err))...)
			} else if result.Advanced {
				node.logger.Info("HotStuff-2 historical finalized prefix advanced", fields...)
			}
		},
	})
}
