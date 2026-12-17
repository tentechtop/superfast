package posnode

import (
	"context"
	"fmt"

	"superfast-node/codec/borsh"
	"superfast-node/database"
	"superfast-node/internal/consensusapp"
	"superfast-node/p2p"
)

const hotStuff2SyncMaxBodies = 129 // Same 128-descendant limit as commitProof.

type hotStuff2SyncRequest = consensusapp.SyncRequest
type hotStuff2SyncResponse = consensusapp.SyncResponse

func (node *posNode) syncIdentity(chain, identity, genesis string) error {
	if chain == "" || identity == "" || genesis == "" || chain != node.config.ChainID || identity != node.config.ChainIdentityHash || genesis != node.config.GenesisHash {
		return fmt.Errorf("hotstuff2 sync: chain/genesis identity mismatch")
	}
	return nil
}

func writeSyncIdentity(w *borsh.Writer, chain, identity, genesis string) error {
	for _, value := range []string{chain, identity, genesis} {
		if len(value) == 0 || len(value) > 256 {
			return fmt.Errorf("hotstuff2 sync: invalid identity length")
		}
		if err := w.WriteString(value); err != nil {
			return err
		}
	}
	return nil
}

func readSyncIdentity(r *borsh.Reader) (string, string, string, error) {
	var fields [3]string
	for index := range fields {
		value, err := r.ReadString()
		if err != nil || len(value) == 0 || len(value) > 256 {
			return "", "", "", fmt.Errorf("hotstuff2 sync: invalid identity")
		}
		fields[index] = value
	}
	return fields[0], fields[1], fields[2], nil
}

func marshalHotStuff2SyncRequest(request hotStuff2SyncRequest) ([]byte, error) {
	w := borsh.NewWriter(1024)
	w.WriteUint32(0x31535948)
	if err := writeSyncIdentity(w, request.ChainID, request.Identity, request.Genesis); err != nil {
		return nil, err
	}
	w.WriteUint64(request.Height)
	w.WriteFixedBytes(request.Parent[:])
	return w.Bytes(), nil
}

func unmarshalHotStuff2SyncRequest(data []byte) (hotStuff2SyncRequest, error) {
	var request hotStuff2SyncRequest
	if len(data) > 1024 {
		return request, fmt.Errorf("hotstuff2 sync: oversized request")
	}
	r := borsh.NewReader(data, 1024)
	magic, err := r.ReadUint32()
	if err != nil || magic != 0x31535948 {
		return request, fmt.Errorf("hotstuff2 sync: invalid request magic")
	}
	request.ChainID, request.Identity, request.Genesis, err = readSyncIdentity(r)
	if err != nil {
		return request, err
	}
	request.Height, err = r.ReadUint64()
	if err != nil || request.Height == 0 {
		return request, fmt.Errorf("hotstuff2 sync: invalid height")
	}
	if err := readHotStuff2Hash(r, &request.Parent); err != nil {
		return request, err
	}
	return request, r.EnsureEOF()
}

func marshalHotStuff2SyncResponse(response hotStuff2SyncResponse) ([]byte, error) {
	if len(response.Packets) == 0 || len(response.Packets) > hotStuff2SyncMaxBodies {
		return nil, fmt.Errorf("hotstuff2 sync: invalid body count")
	}
	w := borsh.NewWriter(p2p.DefaultMaxMessageSize)
	w.WriteUint32(0x31535248)
	if err := writeSyncIdentity(w, response.ChainID, response.Identity, response.Genesis); err != nil {
		return nil, err
	}
	w.WriteUint64(response.Height)
	if err := writeHotStuff2Proof(w, response.Proof); err != nil {
		return nil, err
	}
	w.WriteUint32(uint32(len(response.Packets)))
	for _, packet := range response.Packets {
		data, err := marshalHotStuff2Packet(packet)
		if err != nil {
			return nil, err
		}
		if err := w.WriteBytes(data); err != nil {
			return nil, err
		}
		if len(w.BytesView()) > p2p.DefaultMaxMessageSize {
			return nil, fmt.Errorf("hotstuff2 sync: response exceeds transport limit")
		}
	}
	return w.Bytes(), nil
}

func unmarshalHotStuff2SyncResponse(data []byte) (hotStuff2SyncResponse, error) {
	var response hotStuff2SyncResponse
	response.WireBytes = len(data)
	if len(data) > p2p.DefaultMaxMessageSize {
		return response, fmt.Errorf("hotstuff2 sync: oversized response")
	}
	r := borsh.NewReader(data, p2p.DefaultMaxMessageSize)
	magic, err := r.ReadUint32()
	if err != nil || magic != 0x31535248 {
		return response, fmt.Errorf("hotstuff2 sync: invalid response magic")
	}
	response.ChainID, response.Identity, response.Genesis, err = readSyncIdentity(r)
	if err != nil {
		return response, err
	}
	response.Height, err = r.ReadUint64()
	if err != nil {
		return response, err
	}
	response.Proof, err = readHotStuff2Proof(r)
	if err != nil {
		return response, err
	}
	count, err := r.ReadUint32()
	if err != nil || count == 0 || count > hotStuff2SyncMaxBodies {
		return response, fmt.Errorf("hotstuff2 sync: invalid response body count")
	}
	for index := uint32(0); index < count; index++ {
		payload, err := r.ReadBytes()
		if err != nil {
			return response, err
		}
		packet, err := unmarshalHotStuff2Packet(payload)
		if err != nil {
			return response, err
		}
		response.Packets = append(response.Packets, packet)
	}
	return response, r.EnsureEOF()
}

// Reads only finalized canonical history. The peer never supplies an epoch
// snapshot: the receiving node derives each committee from its verified prefix.
func (node *posNode) buildHotStuff2SyncResponse(request hotStuff2SyncRequest) (hotStuff2SyncResponse, error) {
	response := hotStuff2SyncResponse{ChainID: node.config.ChainID, Identity: node.config.ChainIdentityHash, Genesis: node.config.GenesisHash, Height: request.Height}
	if err := node.syncIdentity(request.ChainID, request.Identity, request.Genesis); err != nil {
		return response, err
	}
	head := node.ledger.Head()
	if request.Height == 0 || request.Height > head.FinalizedHeight {
		return response, fmt.Errorf("hotstuff2 sync: requested height is not finalized")
	}
	first, hash, found, err := node.ledger.BlockByHeight(request.Height)
	if err != nil || !found || first.Header.ParentHash != request.Parent {
		return response, fmt.Errorf("hotstuff2 sync: canonical parent mismatch or history missing: %v", err)
	}
	finality, found, err := node.ledger.HotStuff2FinalityByHash(hash)
	if err != nil || !found {
		return response, fmt.Errorf("hotstuff2 sync: finality unavailable: %v", err)
	}
	response.Proof = finality.Proof
	lastHeight := response.Proof.Commit.Height
	if lastHeight < request.Height || lastHeight-request.Height >= hotStuff2SyncMaxBodies || lastHeight > head.FinalizedHeight {
		return response, fmt.Errorf("hotstuff2 sync: certificate ancestry exceeds limit")
	}
	// Leave room for the fixed identity/proof framing, before allocating or
	// decoding any of the historical payloads in an indirect certified branch.
	payloadBudget := p2p.DefaultMaxMessageSize - 4096
	for height := request.Height; height <= lastHeight; height++ {
		proposal, hash, found, err := node.ledger.BlockByHeight(height)
		if err != nil || !found || proposal.Header.EpochID != first.Header.EpochID {
			return response, fmt.Errorf("hotstuff2 sync: certified history unavailable: %v", err)
		}
		payload, err := node.db.Get(database.TableCheckpoint, hotStuff2PacketKey(hash))
		if err != nil || len(payload) == 0 {
			return response, fmt.Errorf("hotstuff2 sync: native packet unavailable: %v", err)
		}
		if len(payload)+4 > payloadBudget {
			return response, fmt.Errorf("hotstuff2 sync: certified history exceeds transport limit")
		}
		payloadBudget -= len(payload) + 4
		packet, err := unmarshalHotStuff2Packet(payload)
		if err != nil {
			return response, err
		}
		packet.Kind = "block"
		response.Packets = append(response.Packets, packet)
		if height == lastHeight { // No uint64 wrap at the final valid height.
			break
		}
	}
	return response, nil
}

func (node *posNode) registerHotStuff2SyncProtocol() error {
	return node.host.RegisterResultHandler(p2p.ProtocolSpec{ID: p2p.ProtocolPoSHotStuff2SyncV1, Name: "/superfast/hotstuff2/sync/1.0.0", HasResponse: true, Priority: p2p.MessagePriorityLow, Class: p2p.ProtocolClassData}, func(ctx context.Context, message p2p.Message) (p2p.Message, error) {
		connection, connected := node.host.ConnectionState(message.FromPeerID)
		if !connected || !connection.Encrypted {
			return p2p.Message{}, fmt.Errorf("hotstuff2 sync: authenticated session required")
		}
		request, err := unmarshalHotStuff2SyncRequest(message.Payload)
		if err != nil {
			return p2p.Message{}, err
		}
		response, err := node.buildHotStuff2SyncResponse(request)
		if err != nil {
			return p2p.Message{}, err
		}
		payload, err := marshalHotStuff2SyncResponse(response)
		if err != nil {
			return p2p.Message{}, err
		}
		return p2p.NewResponseMessage(node.peerKeyPair.peerID, p2p.ProtocolPoSHotStuff2SyncV1, message.ID, payload)
	})
}

func (node *posNode) requestHotStuff2Sync(ctx context.Context, peer string, query hotStuff2SyncRequest) (hotStuff2SyncResponse, error) {
	payload, err := marshalHotStuff2SyncRequest(query)
	if err != nil {
		return hotStuff2SyncResponse{}, err
	}
	message, err := p2p.NewRequestMessage(node.peerKeyPair.peerID, p2p.ProtocolPoSHotStuff2SyncV1, payload)
	if err != nil {
		return hotStuff2SyncResponse{}, err
	}
	response, err := node.host.Request(ctx, peer, message)
	if err != nil {
		return hotStuff2SyncResponse{}, err
	}
	if response.Type != p2p.ProtocolPoSHotStuff2SyncV1 || response.FromPeerID != peer {
		return hotStuff2SyncResponse{}, fmt.Errorf("hotstuff2 sync: wrong response peer or protocol")
	}
	return unmarshalHotStuff2SyncResponse(response.Payload)
}

func (node *posNode) submitHotStuff2Sync(ctx context.Context, query hotStuff2SyncRequest, response hotStuff2SyncResponse) error {
	return node.hotStuff2.app.SubmitSync(ctx, query, response)
}

// Only this worker performs network I/O. No engine, committee, pending queue or
// candidate map is accessed outside the driver event loop. One request at a time
// is acknowledged before fetching the next locally determined height.
func (node *posNode) hotStuff2SyncLoop(ctx context.Context) {
	service, err := node.newHistoricalSynchronizer(node.requestStatus, node.requestHotStuff2Sync, node.submitHotStuff2Sync)
	if err != nil {
		node.reportFailure(err)
		return
	}
	if err := service.Run(ctx); err != nil && ctx.Err() == nil {
		node.reportFailure(err)
	}
}

func (node *posNode) hotStuff2SyncPeer(ctx context.Context, peer string,
	status func(context.Context, string) (statusResponseEnvelope, error),
	fetch func(context.Context, string, hotStuff2SyncRequest) (hotStuff2SyncResponse, error),
	apply func(context.Context, hotStuff2SyncRequest, hotStuff2SyncResponse) error,
) (bool, error) {
	service, err := node.newHistoricalSynchronizer(status, fetch, apply)
	if err != nil {
		return false, err
	}
	result, err := service.Round(ctx, peer)
	return result.Advanced, err
}
