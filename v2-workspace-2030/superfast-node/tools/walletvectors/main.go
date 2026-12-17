// Generates public cross-language vectors using fixed synthetic test keys only.
package main

import (
	"bytes"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"os"
	"strconv"
	"superfast-node/blockchain"
	"superfast-node/structure"
)

func main() {
	source, _ := structure.KeyPairFromSeed(bytes.Repeat([]byte{1}, 32))
	destination, _ := structure.KeyPairFromSeed(bytes.Repeat([]byte{2}, 32))
	hash, _ := structure.NewHash(bytes.Repeat([]byte{3}, 32))
	values := []any{}
	for _, amount := range []uint64{1, 1234567891, 9007199254740993, ^uint64(0)} {
		tx, err := blockchain.NewTransferTransaction(source, destination.PublicKey, amount, hash)
		if err != nil {
			panic(err)
		}
		msg, err := tx.SuperfastMessage()
		if err != nil {
			panic(err)
		}
		message, err := msg.MarshalBinary()
		if err != nil {
			panic(err)
		}
		wire, err := tx.MarshalBinary()
		if err != nil {
			panic(err)
		}
		valid, err := tx.HasValidSignatures()
		if err != nil || !valid {
			panic("signature")
		}
		values = append(values, map[string]any{"from": source.PublicKey.String(), "to": destination.PublicKey.String(), "recentBlockhash": hash.String(), "amountLamports": strconv.FormatUint(amount, 10), "messageHex": hex.EncodeToString(message), "signatureHex": hex.EncodeToString(tx.Signatures[0][:]), "wireBase64": base64.StdEncoding.EncodeToString(wire)})
	}
	if err := json.NewEncoder(os.Stdout).Encode(values); err != nil {
		panic(err)
	}
}
