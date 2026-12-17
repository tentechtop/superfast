package structure

import "testing"

func TestReceiptProofAuthenticatesIndexCountAndOddLeaves(t *testing.T) {
	for count := 1; count <= 65; count++ {
		hashes := make([]Hash, count)
		for i := range hashes {
			hashes[i][0] = byte(i + 1)
		}
		root := ReceiptCommitment(hashes)
		for i, h := range hashes {
			proof, err := ReceiptProof(hashes, i)
			if err != nil {
				t.Fatal(err)
			}
			if err := VerifyReceiptProof(h, i, count, proof, root); err != nil {
				t.Fatalf("count=%d index=%d: %v", count, i, err)
			}
			mutated := h
			mutated[1]++
			if err := VerifyReceiptProof(mutated, i, count, proof, root); err == nil {
				t.Fatal("accepted different receipt")
			}
			if err := VerifyReceiptProof(h, i, count+1, proof, root); err == nil {
				t.Fatal("accepted different count")
			}
			if err := VerifyReceiptProof(h, i, count, append(proof, Hash{}), root); err == nil {
				t.Fatal("accepted excess proof")
			}
			if len(proof) > 0 {
				copy := append([]Hash(nil), proof...)
				copy[0][0] ^= 1
				if err := VerifyReceiptProof(h, i, count, copy, root); err == nil {
					t.Fatal("accepted altered sibling")
				}
			}
		}
	}
}
