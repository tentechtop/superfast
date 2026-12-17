package posnode

import (
	"superfast-node/p2p"
)

// transactionMessagePartitionKey 按交易 ID 串行同一交易的中继副本，避免重复验签和落盘。
func transactionMessagePartitionKey(message p2p.Message) string {
	transaction, _, err := decodeTransactionRouteMessage(message)
	if err != nil {
		return ""
	}
	transactionID, err := transaction.TxIDString()
	if err != nil {
		return ""
	}
	return transactionID
}

// voteMessagePartitionKey 按原始验证者串行投票，不让同一中继节点阻塞其他验证者的投票。
