package contextid

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"superfast.local/node/internal/protocol/contextwire"
)

type hashVector struct {
	ID, Purpose, SHA256 string
}
type linkVector struct {
	ID, PrepareRef, PrepareID, CommitHex, CommitID string
}
type idVectors struct {
	Format, Version, ContextVectorsSHA256LF string
	HashVectors                             []hashVector
	CommitLinks                             []linkVector
}
type preimageVector struct {
	ID, Purpose, Hex string
}

func parseHex(t *testing.T, value string) []byte {
	t.Helper()
	b, err := hex.DecodeString(value)
	if err != nil || hex.EncodeToString(b) != value {
		t.Fatalf("invalid canonical fixture hex %q", value)
	}
	return b
}

func expectedID(t *testing.T, value string) ID {
	t.Helper()
	b := parseHex(t, value)
	if len(b) != 32 {
		t.Fatal("fixture ID width")
	}
	var id ID
	copy(id[:], b)
	return id
}

func corpus(t *testing.T) (idVectors, map[string]preimageVector) {
	t.Helper()
	file := os.Getenv("SUPERFAST_CONTEXT_ID_VECTORS")
	if file == "" {
		file = "../../../../tests/vectors/encoding/context-ids-v0.1.json"
	}
	raw, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	var doc idVectors
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&doc); err != nil {
		t.Fatal(err)
	}
	if doc.Format != "superfast.f2.context-id-vectors.v1" || doc.Version != Version || len(doc.HashVectors) != 10 || len(doc.CommitLinks) != 4 {
		t.Fatal("fixture metadata/corpus")
	}
	old, err := os.ReadFile(filepath.Join(filepath.Dir(file), "context-v0.1.json"))
	if err != nil {
		t.Fatal(err)
	}
	oldLF := strings.ReplaceAll(strings.ReplaceAll(string(old), "\r\n", "\n"), "\r", "\n")
	if ID(sha256.Sum256([]byte(oldLF))) != expectedID(t, doc.ContextVectorsSHA256LF) {
		t.Fatal("old fixture source binding")
	}
	var prior struct {
		Format, Version string
		Vectors         []preimageVector
	}
	if err := json.Unmarshal(old, &prior); err != nil {
		t.Fatal(err)
	}
	if prior.Format != "superfast.f2.context-vectors.v1" || prior.Version != "0.1.0" || len(prior.Vectors) != 10 {
		t.Fatal("old fixture metadata")
	}
	values := make(map[string]preimageVector)
	for _, v := range prior.Vectors {
		if _, duplicate := values[v.ID]; duplicate {
			t.Fatal("duplicate old fixture")
		}
		values[v.ID] = v
	}
	seen := make(map[string]bool)
	for _, v := range doc.HashVectors {
		old, exists := values[v.ID]
		if !exists || seen[v.ID] || old.Purpose != v.Purpose {
			t.Fatal("exact hash corpus")
		}
		seen[v.ID] = true
	}
	seen = make(map[string]bool)
	linkIDs := make(map[string]bool)
	for _, v := range doc.CommitLinks {
		old, exists := values[v.PrepareRef]
		if !exists || old.Purpose != "prepare" || seen[v.PrepareRef] || linkIDs[v.ID] {
			t.Fatal("exact unique link corpus")
		}
		seen[v.PrepareRef], linkIDs[v.ID] = true, true
	}
	return doc, values
}

func mustPrepare(t *testing.T, v preimageVector) contextwire.Prepare {
	t.Helper()
	p, err := contextwire.DecodePrepare(parseHex(t, v.Hex))
	if err != nil {
		t.Fatal(err)
	}
	return p
}

func TestGoldenIDs(t *testing.T) {
	doc, values := corpus(t)
	for _, vector := range doc.HashVectors {
		t.Run(vector.ID, func(t *testing.T) {
			b := parseHex(t, values[vector.ID].Hex)
			var actual ID
			var err error
			switch vector.Purpose {
			case "prepare":
				p, e := contextwire.DecodePrepare(b)
				if e != nil {
					t.Fatal(e)
				}
				actual, err = PrepareID(p)
			case "commit":
				p, e := contextwire.DecodeCommit(b)
				if e != nil {
					t.Fatal(e)
				}
				actual, err = CommitID(p)
			case "exit":
				p, e := contextwire.DecodeExit(b)
				if e != nil {
					t.Fatal(e)
				}
				actual, err = ExitID(p)
			default:
				t.Fatal("unknown fixture purpose")
			}
			if err != nil || actual != expectedID(t, vector.SHA256) {
				t.Fatalf("fixed hash mismatch: %x, %v", actual, err)
			}
		})
	}
}

func TestLinkedCommitGolden(t *testing.T) {
	doc, values := corpus(t)
	for _, v := range doc.CommitLinks {
		t.Run(v.ID, func(t *testing.T) {
			p := mustPrepare(t, values[v.PrepareRef])
			c, err := LinkedCommit(p)
			if err != nil || c.PrepareID != [32]byte(expectedID(t, v.PrepareID)) {
				t.Fatal("linked ID", err)
			}
			b, err := contextwire.EncodeCommit(c)
			if err != nil || !bytes.Equal(b, parseHex(t, v.CommitHex)) {
				t.Fatal("linked bytes", err)
			}
			fromFixed, err := contextwire.DecodeCommit(parseHex(t, v.CommitHex))
			if err != nil || fromFixed != c || MatchCommit(fromFixed, p) != nil {
				t.Fatal("fixed commit match", err)
			}
			actual, err := CommitID(c)
			if err != nil || actual != expectedID(t, v.CommitID) {
				t.Fatal("linked commit hash", err)
			}
		})
	}
}

func TestLiteralAndByteBinding(t *testing.T) {
	p := contextwire.Prepare{Version: 1}
	id, err := PrepareID(p)
	if err != nil || id != expectedID(t, "250751ea681f87abb0207cb150cd8baebb3213ba076ecf3a64de19284bd64595") {
		t.Fatal("literal zero ID", err)
	}
	// Manual header and zeros: independent of codec output or JSON parsing.
	literal := append(parseHex(t, "5346435052453031010001"), make([]byte, 240)...)
	if len(literal) != 251 || ID(sha256.Sum256(literal)) != id {
		t.Fatal("manual exact preimage")
	}
	for offset := range literal {
		changed := bytes.Clone(literal)
		changed[offset] ^= 1
		decoded, err := contextwire.DecodePrepare(changed)
		if offset < 11 {
			if err == nil {
				t.Fatalf("changed header %d accepted", offset)
			}
			continue
		}
		if err != nil {
			t.Fatal(err)
		}
		actual, err := PrepareID(decoded)
		if err != nil || actual == id || actual != ID(sha256.Sum256(changed)) {
			t.Fatalf("byte %d not bound", offset)
		}
	}
	e := contextwire.Exit{Version: 1}
	other, err := ExitID(e)
	if err != nil || other == id {
		t.Fatal("purpose not bound", err)
	}
	c, err := LinkedCommit(p)
	if err != nil {
		t.Fatal(err)
	}
	other, err = CommitID(c)
	if err != nil || other == id {
		t.Fatal("commit purpose not bound", err)
	}
}

func checkLinkCode(t *testing.T, c contextwire.Commit, p contextwire.Prepare, code string) {
	t.Helper()
	err := MatchCommit(c, p)
	var link *Error
	if !errors.As(err, &link) || link.Code != code {
		t.Fatalf("want %s link error, got %v", code, err)
	}
}

func TestLinkRejectsFieldsEvenWithOriginalID(t *testing.T) {
	_, values := corpus(t)
	p := mustPrepare(t, values["prepare-distinct"])
	c, err := LinkedCommit(p)
	if err != nil {
		t.Fatal(err)
	}
	mutations := []struct {
		name, code string
		change     func(*contextwire.Commit)
	}{
		{"network", "CONTEXT", func(c *contextwire.Commit) { c.Context.NetworkID[0] ^= 1 }},
		{"chain-high-bit", "CONTEXT", func(c *contextwire.Commit) { c.Context.ChainIDLE[31] ^= 128 }},
		{"genesis", "CONTEXT", func(c *contextwire.Commit) { c.Context.GenesisHash[0] ^= 1 }},
		{"height", "CONTEXT", func(c *contextwire.Commit) { c.Context.Height ^= 1 << 63 }},
		{"rules", "CONTEXT", func(c *contextwire.Commit) { c.Context.RulesDigest[0] ^= 1 }},
		{"set", "CONTEXT", func(c *contextwire.Commit) { c.Context.SetDigest[0] ^= 1 }},
		{"parent", "CONTEXT", func(c *contextwire.Commit) { c.Context.ParentHash[0] ^= 1 }},
		{"view", "VIEW", func(c *contextwire.Commit) { c.View ^= 1 << 63 }},
		{"block", "BLOCK", func(c *contextwire.Commit) { c.BlockHash[0] ^= 1 }},
		{"prepare-id", "PREPARE_ID", func(c *contextwire.Commit) { c.PrepareID[0] ^= 1 }},
	}
	for _, m := range mutations {
		t.Run(m.name, func(t *testing.T) {
			bad := c
			m.change(&bad)
			checkLinkCode(t, bad, p, m.code)
			// Syntax still hashes; a hash alone must not be mistaken for a link.
			if _, err := CommitID(bad); err != nil {
				t.Fatal("syntax hash", err)
			}
		})
	}
	for _, purpose := range []string{"commit", "exit"} {
		t.Run("wrong-stage-id-"+purpose, func(t *testing.T) {
			var wrong ID
			if purpose == "commit" {
				wrong, err = CommitID(c)
			} else {
				wrong, err = ExitID(contextwire.Exit{Version: 1, Context: p.Context, TargetView: p.View})
			}
			if err != nil {
				t.Fatal(err)
			}
			bad := c
			bad.PrepareID = [32]byte(wrong)
			checkLinkCode(t, bad, p, "PREPARE_ID")
		})
	}
}

func TestVersionFailureAndPriority(t *testing.T) {
	for _, version := range []uint16{0, 2, 256, 65535} {
		p := contextwire.Prepare{Version: version}
		c := contextwire.Commit{Version: version}
		e := contextwire.Exit{Version: version}
		for _, calculate := range []func() (ID, error){func() (ID, error) { return PrepareID(p) }, func() (ID, error) { return CommitID(c) }, func() (ID, error) { return ExitID(e) }} {
			actual, err := calculate()
			var wire *contextwire.Error
			if actual != (ID{}) || !errors.As(err, &wire) || wire.Code != "VERSION" {
				t.Fatal("version ID fallback", err)
			}
		}
		constructed, err := LinkedCommit(p)
		if err == nil || constructed != (contextwire.Commit{}) {
			t.Fatal("partial linked output")
		}
		validP := contextwire.Prepare{Version: 1}
		validC, err := LinkedCommit(validP)
		if err != nil {
			t.Fatal(err)
		}
		for _, pair := range []struct {
			c contextwire.Commit
			p contextwire.Prepare
		}{{validC, p}, {c, validP}, {c, p}} {
			var wire *contextwire.Error
			if err := MatchCommit(pair.c, pair.p); !errors.As(err, &wire) || wire.Code != "VERSION" {
				t.Fatal("link version", err)
			}
		}
	}
	p := contextwire.Prepare{Version: 1}
	c, err := LinkedCommit(p)
	if err != nil {
		t.Fatal(err)
	}
	c.Context.Height, c.View, c.BlockHash[0], c.PrepareID[0] = 1, 1, 1, 1
	checkLinkCode(t, c, p, "CONTEXT")
	c.Context = p.Context
	checkLinkCode(t, c, p, "VIEW")
	c.View = p.View
	checkLinkCode(t, c, p, "BLOCK")
	c.BlockHash = p.BlockHash
	checkLinkCode(t, c, p, "PREPARE_ID")
}

func TestPrepareChangesAndCopy(t *testing.T) {
	_, values := corpus(t)
	p := mustPrepare(t, values["prepare-distinct"])
	original := p
	c, err := LinkedCommit(p)
	if err != nil {
		t.Fatal(err)
	}
	mutations := []func(*contextwire.Prepare){
		func(p *contextwire.Prepare) { p.Context.NetworkID[0] ^= 1 },
		func(p *contextwire.Prepare) { p.Context.ChainIDLE[31] ^= 128 },
		func(p *contextwire.Prepare) { p.Context.GenesisHash[0] ^= 1 },
		func(p *contextwire.Prepare) { p.Context.Height ^= 1 << 63 },
		func(p *contextwire.Prepare) { p.Context.RulesDigest[0] ^= 1 },
		func(p *contextwire.Prepare) { p.Context.SetDigest[0] ^= 1 },
		func(p *contextwire.Prepare) { p.Context.ParentHash[0] ^= 1 },
		func(p *contextwire.Prepare) { p.View ^= 1 << 63 },
		func(p *contextwire.Prepare) { p.BlockHash[0] ^= 1 },
	}
	for i, change := range mutations {
		bad := p
		change(&bad)
		id, err := PrepareID(bad)
		if err != nil || [32]byte(id) == c.PrepareID || MatchCommit(c, bad) == nil {
			t.Fatalf("prepare change %d", i)
		}
		fresh, err := LinkedCommit(bad)
		if err != nil || MatchCommit(fresh, bad) != nil {
			t.Fatalf("fresh link %d", i)
		}
	}
	if p != original {
		t.Fatal("input mutated")
	}
	copyC := c
	c.Context.ChainIDLE[0] ^= 1
	c.PrepareID[0] ^= 1
	if MatchCommit(copyC, p) != nil {
		t.Fatal("output alias")
	}
}

func TestReadOnlyConcurrency(t *testing.T) {
	_, values := corpus(t)
	p := mustPrepare(t, values["prepare-maximum"])
	want, err := PrepareID(p)
	if err != nil {
		t.Fatal(err)
	}
	c, err := LinkedCommit(p)
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for range 16 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 32 {
				got, err := PrepareID(p)
				if err != nil || got != want || MatchCommit(c, p) != nil {
					t.Error("concurrent read-only ID/link")
				}
			}
		}()
	}
	wg.Wait()
}
