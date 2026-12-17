// Isolated acceptance fixture, never shipped as a node or signing API.
// It signs one conflicting vote using only this run's disposable test identity.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	cmtjson "github.com/cometbft/cometbft/libs/json"
	"github.com/cometbft/cometbft/privval"
	rpchttp "github.com/cometbft/cometbft/rpc/client/http"
	"github.com/cometbft/cometbft/types"
)

func run() error {
	home := flag.String("home", "", "Disposable node directory in a newly created public acceptance stage")
	rpc := flag.String("rpc", "", "Loopback RPC of an active test node")
	height := flag.Int64("height", 0, "Existing signed block height")
	flag.Parse()
	root, err := os.Getwd()
	if err != nil {
		return err
	}
	base, err := filepath.EvalSymlinks(filepath.Join(root, "..", "superfast-node", "tmp"))
	if err != nil {
		return err
	}
	resolved, err := filepath.EvalSymlinks(*home)
	if err != nil {
		return err
	}
	rel, err := filepath.Rel(base, resolved)
	parts := strings.Split(rel, string(filepath.Separator))
	if err != nil || len(parts) != 2 || !strings.HasPrefix(parts[0], "superfast-stage-cosmos-public-") || parts[1] != "node4" {
		return fmt.Errorf("fixture only accepts node4 in a new isolated public acceptance stage")
	}
	if !strings.HasPrefix(*rpc, "http://127.0.0.1:") || *height < 2 {
		return fmt.Errorf("invalid local test endpoint or height")
	}
	client, err := rpchttp.New(*rpc, "/websocket")
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	commit, err := client.Commit(ctx, height)
	if err != nil {
		return err
	}
	if !strings.HasPrefix(commit.Header.ChainID, "superfast-testnet-") {
		return fmt.Errorf("fixture requires testnet chain ID")
	}
	page, count := 1, 100
	vs, err := client.Validators(ctx, height, &page, &count)
	if err != nil {
		return err
	}
	pv := privval.LoadFilePV(filepath.Join(resolved, "config", "priv_validator_key.json"), filepath.Join(resolved, "data", "priv_validator_state.json"))
	var vote *types.Vote
	for index, sig := range commit.Commit.Signatures {
		if bytes.Equal(sig.ValidatorAddress, pv.Key.Address) && sig.BlockIDFlag == types.BlockIDFlagCommit {
			vote = commit.Commit.GetVote(int32(index))
			break
		}
	}
	if vote == nil {
		return fmt.Errorf("test validator did not sign this block")
	}
	conflict := vote.Copy()
	conflict.BlockID.Hash = bytes.Repeat([]byte{0x42}, 32)
	conflict.Signature, err = pv.Key.PrivKey.Sign(types.VoteSignBytes(commit.Header.ChainID, conflict.ToProto()))
	if err != nil {
		return err
	}
	evidence, err := types.NewDuplicateVoteEvidence(vote, conflict, commit.Header.Time, types.NewValidatorSet(vs.Validators))
	if err != nil {
		return err
	}
	if err = evidence.ValidateBasic(); err != nil {
		return err
	}
	encoded, err := cmtjson.Marshal(evidence)
	if err != nil {
		return err
	}
	// First exercise actual consensus signature rejection without changing the chain.
	bad := *evidence
	bad.VoteB = evidence.VoteB.Copy()
	bad.VoteB.Signature = bytes.Repeat([]byte{0}, 64)
	if _, err = client.BroadcastEvidence(ctx, &bad); err == nil {
		return fmt.Errorf("invalid evidence signature accepted")
	}
	result, err := client.BroadcastEvidence(ctx, evidence)
	if err != nil {
		return err
	}
	return json.NewEncoder(os.Stdout).Encode(map[string]any{"evidence_hash": fmt.Sprintf("%X", result.Hash), "evidence": json.RawMessage(encoded), "invalid_signature_rejected": true, "height": *height})
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
