// Command account-envelope-interop receives the wallet candidate's actual
// public packet output in a separate Linux process. No chain, secrets or writes.
package main

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"regexp"

	proof "superfast.local/node/account-proof-candidate"
)

const format = "superfast.f8.account-envelope-client-packets.v1"
const maximumInput = 1024 * 1024

type packet struct {
	CaseID           string          `json:"caseID"`
	MaxEnvelopeBytes int             `json:"maxEnvelopeBytes"`
	EnvelopeHex      string          `json:"envelopeHex"`
	Origin           string          `json:"origin"`
	Codec            json.RawMessage `json:"codec"`
	ExpectedGoCode   string          `json:"expectedGoCode"`
	Expected         json.RawMessage `json:"expected"`
}

type input struct {
	Format     string          `json:"format"`
	Meaning    string          `json:"meaning"`
	StartedAt  string          `json:"startedAt"`
	FinishedAt string          `json:"finishedAt"`
	Result     string          `json:"result"`
	Runtime    json.RawMessage `json:"runtime"`
	Sources    json.RawMessage `json:"sources"`
	Counts     json.RawMessage `json:"counts"`
	Flags      json.RawMessage `json:"flags"`
	Packets    []packet        `json:"packets"`
}

type result struct {
	CaseID             string `json:"caseID"`
	ActualCode         string `json:"actualCode"`
	CryptographicMatch bool   `json:"cryptographicMatch"`
	PublicKeyHex       string `json:"publicKeyHex,omitempty"`
	AddressHex         string `json:"addressHex,omitempty"`
	SigningDigestHex   string `json:"signingDigestHex,omitempty"`
	CandidateTxIDHex   string `json:"candidateTxIDHex,omitempty"`
}

var idPattern = regexp.MustCompile(`^[A-Za-z0-9_.:/-]{1,100}$`)
var hexPattern = regexp.MustCompile(`^[0-9a-f]*$`)

func inspect() ([]result, error) {
	carrier, err := io.ReadAll(io.LimitReader(os.Stdin, maximumInput+1))
	if err != nil || len(carrier) > maximumInput {
		return nil, errors.New("INPUT")
	}
	decoder := json.NewDecoder(bytes.NewReader(carrier))
	decoder.DisallowUnknownFields()
	var in input
	if err := decoder.Decode(&in); err != nil {
		return nil, errors.New("INPUT")
	}
	var tail any
	if decoder.Decode(&tail) != io.EOF || in.Format != format || len(in.Packets) == 0 || len(in.Packets) > 128 {
		return nil, errors.New("INPUT")
	}
	seen := make(map[string]bool, len(in.Packets))
	// Validate the entire bounded public carrier before reporting any match.
	for _, p := range in.Packets {
		if !idPattern.MatchString(p.CaseID) || seen[p.CaseID] || len(p.EnvelopeHex) > 8192 || len(p.EnvelopeHex)%2 != 0 || !hexPattern.MatchString(p.EnvelopeHex) ||
			(p.Origin != "client-encoded" && p.Origin != "public-fixture-rejected-by-client") {
			return nil, errors.New("INPUT")
		}
		seen[p.CaseID] = true
	}
	results := make([]result, 0, len(in.Packets))
	for _, p := range in.Packets {
		// codec/expected are public evidence only and never drive VerifyEnvelope.
		bytes, err := hex.DecodeString(p.EnvelopeHex)
		if err != nil {
			return nil, errors.New("INPUT")
		}
		matched, err := proof.VerifyEnvelope(bytes, proof.Limits{MaxEnvelopeBytes: p.MaxEnvelopeBytes})
		r := result{CaseID: p.CaseID, ActualCode: "OK"}
		if err != nil {
			var refusal *proof.Error
			if !errors.As(err, &refusal) {
				return nil, errors.New("VERIFIER")
			}
			r.ActualCode = refusal.Code
			if _, present := matched.Snapshot(); present {
				return nil, errors.New("FAILED_MATCH")
			}
		} else {
			snapshot, present := matched.Snapshot()
			if !present {
				return nil, errors.New("MISSING_MATCH")
			}
			r.CryptographicMatch = true
			r.PublicKeyHex = hex.EncodeToString(snapshot.PublicKey[:])
			r.AddressHex = hex.EncodeToString(snapshot.Intent.Sender[:])
			r.SigningDigestHex = hex.EncodeToString(snapshot.SigningDigest[:])
			r.CandidateTxIDHex = hex.EncodeToString(snapshot.CandidateTxID[:])
		}
		results = append(results, r)
	}
	return results, nil
}

func main() {
	results, err := inspect()
	if err != nil {
		fmt.Fprintln(os.Stderr, "account-envelope-interop: INPUT_OR_VERIFIER_REFUSAL")
		os.Exit(1)
	}
	output := struct {
		Format              string   `json:"format"`
		Results             []result `json:"results"`
		AcceptedTransaction bool     `json:"acceptedTransaction"`
		FundsAuthorized     bool     `json:"fundsAuthorized"`
		Applied             bool     `json:"applied"`
	}{"superfast.f8.account-envelope-client-go-result.v1", results, false, false, false}
	if json.NewEncoder(os.Stdout).Encode(output) != nil {
		os.Exit(1)
	}
}
