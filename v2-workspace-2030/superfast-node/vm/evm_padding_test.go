package vm

import (
	"encoding/binary"
	"testing"

	"github.com/ethereum/go-ethereum/common"
)

func TestEVMWorldPaddingCheckCoversWholeAllocation(t *testing.T) {
	data, err := (evmWorld{Root: common.Address{1}}).encode(128 * 1024)
	if err != nil {
		t.Fatal(err)
	}
	if _, initialized, err := decodeEVMWorld(data); err != nil || !initialized {
		t.Fatal("valid padded realm rejected", err)
	}
	start := 8 + int(binary.LittleEndian.Uint32(data[4:]))
	for _, index := range []int{start, start + 63, len(data) - 1} {
		bad := append([]byte(nil), data...)
		bad[index] = 1
		if _, _, err := decodeEVMWorld(bad); err == nil {
			t.Fatalf("nonzero padding at %d accepted", index)
		}
	}
	empty := make([]byte, 128*1024)
	if _, initialized, err := decodeEVMWorld(empty); err != nil || initialized {
		t.Fatal("empty realm changed", err)
	}
	empty[len(empty)-1] = 1
	if _, _, err := decodeEVMWorld(empty); err == nil {
		t.Fatal("nonempty allocation without header accepted")
	}
}
