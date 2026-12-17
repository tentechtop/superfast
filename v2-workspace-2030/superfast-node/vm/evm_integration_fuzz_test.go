package vm

import (
	"bytes"
	"crypto/sha256"
	"math/big"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"superfast-node/structure"
)

func FuzzEVMERC1155TransferSequence(f *testing.F) {
	f.Add([]byte{0, 1, 2, 3, 4, 5, 255})
	f.Add([]byte{255, 255, 255, 0, 0, 0, 100, 200})
	f.Add([]byte{42})
	f.Fuzz(func(t *testing.T, operations []byte) {
		if len(operations) > 24 {
			operations = operations[:24]
		}
		r := newIntegrationRealm(t)
		a, b, c := testAddress(183), testAddress(184), testAddress(185)
		owner, bob, operator := EVMCallerAddress(a), EVMCallerAddress(b), EVMCallerAddress(c)
		token := r.deployFixture("MultiToken")
		r.must(a, "MultiToken", token, "mint", 0, owner, big.NewInt(1), big.NewInt(1000))
		balances := [2]int64{1000, 0}
		approved := false
		for _, op := range operations {
			if op%5 == 0 {
				approved = !approved
				r.must(a, "MultiToken", token, "setApprovalForAll", 0, operator, approved)
				continue
			}
			from, to, actor, index := owner, bob, a, 0
			if op%5 == 2 {
				from, to, actor, index = bob, owner, b, 1
			}
			if op%5 == 3 {
				actor = c
			}
			amount := int64(op) * 7
			if balances[index] < amount || (actor == c && !approved) {
				r.rejectFixture(actor, "MultiToken", token, "safeTransferFrom", from, to, big.NewInt(1), big.NewInt(amount), []byte{})
			} else {
				r.must(actor, "MultiToken", token, "safeTransferFrom", 0, from, to, big.NewInt(1), big.NewInt(amount), []byte{})
				balances[index] -= amount
				balances[1-index] += amount
			}
		}
		requireNumber(t, r.number("MultiToken", token, "balanceOf", owner, big.NewInt(1)), balances[0])
		requireNumber(t, r.number("MultiToken", token, "balanceOf", bob, big.NewInt(1)), balances[1])
		requireNumber(t, r.number("MultiToken", token, "totalSupply0", big.NewInt(1)), 1000)
	})
}

func FuzzEVMPrecompileNativeReturnBoundary(f *testing.F) {
	f.Add(uint8(1), []byte("superfast"))
	f.Add(uint8(4), make([]byte, 1024))
	f.Add(uint8(4), make([]byte, 1025))
	f.Fuzz(func(t *testing.T, selector uint8, input []byte) {
		if len(input) > 2048 {
			input = input[:2048]
		}
		inv := newEVMTestInvocation(t, "Counter", big.NewInt(0))
		mustEVMInstruction(t, &inv, structure.EVMInstruction{Operation: structure.EVMOperationCreate})
		before := append([]byte(nil), inv.Accounts[0].Data...)
		address := byte(2)
		expected := input
		if selector%2 == 0 {
			address = 4
		} else {
			sum := sha256.Sum256(input)
			expected = sum[:]
		}
		result, err := runEVMTestInstruction(t, &inv, structure.EVMInstruction{Operation: structure.EVMOperationCall, To: [20]byte(common.BytesToAddress([]byte{address})), Data: input})
		if len(expected) > MaxReturnDataSize {
			if err == nil || len(result.Accounts) != 0 || !bytes.Equal(before, inv.Accounts[0].Data) {
				t.Fatal("oversized output escaped native limit")
			}
		} else if err != nil || !bytes.Equal(result.ReturnData.Data, expected) {
			t.Fatalf("precompile output mismatch: %v", err)
		}
	})
}
