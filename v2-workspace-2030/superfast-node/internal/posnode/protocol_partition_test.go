package posnode

import (
	"testing"

	"superfast-node/p2p"
)

func TestProtocolPartitionKeyRejectsMalformedPayload(t *testing.T) {
	message := p2p.Message{Payload: []byte("invalid")}
	if key := transactionMessagePartitionKey(message); key != "" {
		t.Fatalf("transaction partition key = %q, want empty", key)
	}
}
