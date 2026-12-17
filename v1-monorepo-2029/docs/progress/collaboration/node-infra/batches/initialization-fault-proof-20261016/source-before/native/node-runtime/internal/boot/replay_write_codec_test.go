//go:build linux

package boot

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"os"
	"testing"
)

func TestReplayWriteIndependentOperationBytes(t *testing.T) {
	b, err := os.ReadFile("testdata/replay-write-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		PublicTestDataOnly bool
		First, Second      string
		Invalid            []struct{ Name, Hex string }
	}
	if err := json.Unmarshal(b, &f); err != nil || !f.PublicTestDataOnly {
		t.Fatal(err)
	}
	var previous replayWrite
	for i, h := range []string{f.First, f.Second} {
		raw, err := hex.DecodeString(h)
		if err != nil {
			t.Fatal(err)
		}
		op, err := decodeReplayWrite(raw)
		if err != nil || !bytes.Equal(encodeReplayWrite(op), raw) {
			t.Fatal("independent bytes differ", i, err)
		}
		if op.run.Network != network() || op.run.Boot != 7 || op.run.StorageID != [32]byte(bytes.Repeat([]byte{0x44}, 32)) || op.run.RunID != [32]byte(bytes.Repeat([]byte{0x55}, 32)) || op.run.Clean {
			t.Fatal("incomplete run binding")
		}
		if op.after.Revision != uint64(i+1) || op.after.FileBytes != uint64(680+542*i) || op.after.JournalID != [32]byte(bytes.Repeat([]byte{0x66}, 32)) || op.after.BootstrapID != [32]byte(bytes.Repeat([]byte{0x77}, 32)) {
			t.Fatal("incomplete target")
		}
		if i == 0 && (op.exists || op.before != (ReplayPoint{})) || i == 1 && (!op.exists || op.before != previous.after) {
			t.Fatal("before binding")
		}
		previous = op
	}
	for _, bad := range f.Invalid {
		t.Run(bad.Name, func(t *testing.T) {
			raw, _ := hex.DecodeString(bad.Hex)
			if op, err := decodeReplayWrite(raw); err == nil || op != (replayWrite{}) {
				t.Fatal("invalid operation accepted")
			}
		})
	}
}
