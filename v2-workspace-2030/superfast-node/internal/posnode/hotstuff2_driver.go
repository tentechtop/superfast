package posnode

import (
	"context"
	"fmt"
	"superfast-node/consensus"
	"superfast-node/internal/consensusapp"
	"superfast-node/p2p"
	"superfast-node/structure"
	"time"
)

const (
	hotStuff2MaxTransactionsPerBlock = consensusapp.MaxTransactionsPerBlock
	hotStuff2MaxFutureTimestampDrift = 2 * time.Second
)

type hotStuff2Packet = consensusapp.Packet

// The node owns wiring and transport adapters. All protocol state, recovery,
// scheduling, replay and retries belong to the independent application.
type hotStuff2Driver struct {
	app      *consensusapp.Service
	binding  *hotStuff2Bindings
	send     func(context.Context, []consensus.ValidatorID, hotStuff2Packet) error
	sendPeer func(context.Context, string, hotStuff2Packet) error
}

func newHotStuff2Driver(node *posNode, now time.Time) (*hotStuff2Driver, error) {
	if node.db == nil {
		return nil, fmt.Errorf("hotstuff2: durable database is required")
	}
	if err := node.ledger.EnableHotStuff2Finality(); err != nil {
		return nil, err
	}
	driver := &hotStuff2Driver{}
	binding := &hotStuff2Bindings{node: node, driver: driver}
	driver.binding = binding
	signer, err := newHotStuff2Signer(node.blsKeyPair)
	if err != nil {
		return nil, err
	}
	app, err := consensusapp.New(consensusapp.Config{
		ChainID: node.config.ChainID, Identity: node.config.ChainIdentityHash, Genesis: node.config.GenesisHash,
		GenesisStartMillis: node.config.GenesisStartMs, EpochSlots: node.config.EpochSlots,
		LocalID: consensus.NewValidatorID(node.consensusKeyPair.PublicKey), Observer: !node.config.consensusEnabled(),
		NetworkDelayBound: time.Duration(node.config.HotStuff2DelayMillis) * time.Millisecond, ViewTimeout: time.Duration(node.config.HotStuff2ViewTimeoutMillis) * time.Millisecond, MaxWireBytes: p2p.DefaultMaxMessageSize,
	}, consensusapp.Ports{History: binding, Journal: binding, Committer: binding, Committee: binding, Signer: signer, Transactions: binding, Execution: binding, Codec: hotStuff2WireCodec{}, Transport: binding, Observer: binding}, now)
	if err != nil {
		return nil, err
	}
	driver.app = app
	return driver, nil
}

func (driver *hotStuff2Driver) View() uint64                  { return driver.app.View() }
func (driver *hotStuff2Driver) Latency() consensusapp.Latency { return driver.app.Latency() }
func (driver *hotStuff2Driver) rebind(node *posNode)          { driver.binding.node = node }
func (driver *hotStuff2Driver) run(ctx context.Context)       { driver.app.Run(ctx) }
func (driver *hotStuff2Driver) tick(ctx context.Context, now time.Time) error {
	return driver.app.Tick(ctx, now)
}
func (driver *hotStuff2Driver) handle(ctx context.Context, packet hotStuff2Packet, now time.Time) error {
	return driver.app.Handle(ctx, packet, now)
}
func (driver *hotStuff2Driver) enqueue(packet hotStuff2Packet) error {
	return driver.app.Enqueue(packet)
}
func (driver *hotStuff2Driver) applySyncResponse(ctx context.Context, query hotStuff2SyncRequest, response hotStuff2SyncResponse, now time.Time) error {
	return driver.app.ApplySync(ctx, query, response, now)
}
func hotStuff2TransactionPrefix(transactions []structure.Transaction, resolvers ...structure.ProgramBudgetResolver) []structure.Transaction {
	return consensusapp.TransactionPrefix(transactions, resolvers...)
}

func hotStuff2EpochKey(epoch uint64) []byte {
	return []byte(fmt.Sprintf("posnode:hotstuff2:epoch:v1/%020d", epoch))
}
func hotStuff2PacketKey(hash structure.Hash) []byte {
	return append([]byte("posnode:hotstuff2:payload:v1/"), hash[:]...)
}
func hotStuff2ProposalKey(view uint64) []byte {
	return []byte(fmt.Sprintf("posnode:hotstuff2:proposal:v1/%020d", view))
}

func (node *posNode) registerHotStuff2Protocols() error {
	if err := node.registerHotStuff2SyncProtocol(); err != nil {
		return err
	}
	spec := p2p.ProtocolSpec{ID: p2p.ProtocolPoSHotStuff2V1, Name: "/superfast/hotstuff2/1.0.0", Priority: p2p.MessagePriorityHigh, Class: p2p.ProtocolClassConsensus}
	if err := node.host.RegisterVoidHandler(spec, func(ctx context.Context, message p2p.Message) error {
		received := time.Now()
		packet, err := unmarshalHotStuff2Packet(message.Payload)
		if err != nil {
			return err
		}
		packet.From = message.FromPeerID
		packet.ReceivedAt = received
		return node.hotStuff2.enqueue(packet)
	}); err != nil {
		return err
	}
	if err := node.host.RegisterVoidHandler(p2p.ProtocolSpec{ID: p2p.ProtocolPoSTransactionV1, Name: "/pos/transaction/1.0.0", Class: p2p.ProtocolClassData}, node.handleTransactionMessage); err != nil {
		return err
	}
	if err := node.host.RegisterVoidHandler(p2p.ProtocolSpec{ID: p2p.ProtocolPoSNativeTransferBatchV1, Name: "/superfast/native-transfer-batch/1.0.0", Class: p2p.ProtocolClassData, Priority: p2p.MessagePriorityLow}, node.handleNativeBatchMessage); err != nil {
		return err
	}
	if err := node.host.RegisterVoidHandler(p2p.ProtocolSpec{ID: p2p.ProtocolPoSSignedTransactionBatchV1, Name: "/superfast/signed-transaction-batch/1.0.0", Class: p2p.ProtocolClassData, Priority: p2p.MessagePriorityLow}, node.handleSignedBatchMessage); err != nil {
		return err
	}
	return node.host.RegisterResultHandler(p2p.ProtocolSpec{ID: p2p.ProtocolPoSStatusV1, Name: "/pos/status/1.0.0", HasResponse: true, Class: p2p.ProtocolClassControl}, node.handleStatusRequest)
}
