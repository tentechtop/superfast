package structure

import (
	"crypto/sha256"
	"encoding/binary"
	"fmt"
)

func receiptLeaf(h Hash) Hash {
	return Hash(sha256.Sum256(append([]byte("superfast.receipt.leaf.v1\x00"), h[:]...)))
}
func receiptBranch(a, b Hash) Hash {
	data := append([]byte("superfast.receipt.node.v1\x00"), a[:]...)
	return Hash(sha256.Sum256(append(data, b[:]...)))
}
func receiptTreeRoot(h Hash, count int) Hash {
	data := []byte("superfast.receipt.root.v1\x00")
	data = binary.LittleEndian.AppendUint64(data, uint64(count))
	return Hash(sha256.Sum256(append(data, h[:]...)))
}

// ReceiptCommitment binds ordering and the exact number of leaves. A proof
// contains O(log n) sibling hashes instead of every transaction in the block.
func ReceiptCommitment(hashes []Hash) Hash {
	if len(hashes) == 0 {
		return Hash{}
	}
	level := make([]Hash, len(hashes))
	for i, h := range hashes {
		level[i] = receiptLeaf(h)
	}
	for len(level) > 1 {
		level = receiptNextLevel(level)
	}
	return receiptTreeRoot(level[0], len(hashes))
}
func receiptNextLevel(level []Hash) []Hash {
	next := make([]Hash, (len(level)+1)/2)
	for i := range next {
		a := i * 2
		b := a + 1
		if b >= len(level) {
			b = a
		}
		next[i] = receiptBranch(level[a], level[b])
	}
	return next
}
func ReceiptProof(hashes []Hash, index int) ([]Hash, error) {
	if index < 0 || index >= len(hashes) || len(hashes) > MaxTransactionsPerBlock {
		return nil, fmt.Errorf("invalid receipt proof index/count")
	}
	level := make([]Hash, len(hashes))
	for i, h := range hashes {
		level[i] = receiptLeaf(h)
	}
	proof := make([]Hash, 0)
	for len(level) > 1 {
		sibling := index ^ 1
		if sibling >= len(level) {
			sibling = index
		}
		proof = append(proof, level[sibling])
		index /= 2
		level = receiptNextLevel(level)
	}
	return proof, nil
}
func VerifyReceiptProof(hash Hash, index, count int, proof []Hash, root Hash) error {
	if count < 1 || count > MaxTransactionsPerBlock || index < 0 || index >= count {
		return fmt.Errorf("invalid receipt proof bounds")
	}
	current := receiptLeaf(hash)
	width, at := count, 0
	for width > 1 {
		if at >= len(proof) {
			return fmt.Errorf("short receipt proof")
		}
		sibling := proof[at]
		if index^1 >= width && sibling != current {
			return fmt.Errorf("invalid odd receipt proof")
		}
		if index%2 == 0 {
			current = receiptBranch(current, sibling)
		} else {
			current = receiptBranch(sibling, current)
		}
		at++
		index /= 2
		width = (width + 1) / 2
	}
	if at != len(proof) || receiptTreeRoot(current, count) != root {
		return fmt.Errorf("receipt proof root mismatch")
	}
	return nil
}
