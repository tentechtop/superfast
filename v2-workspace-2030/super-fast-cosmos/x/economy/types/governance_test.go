package types

import "testing"

func TestStrictGovernancePayload(t *testing.T) {
	for _, raw := range []string{`{"voting_blocks":1,"voting_blocks":2,"waiting_blocks":1}`, `{"voting_blocks":1,"waiting_blocks":1,"unknown":true}`, `{"voting_blocks":1,"waiting_blocks":1} {}`, `{"voting_blocks":1.5,"waiting_blocks":1}`} {
		var p Periods
		if DecodeStrict(raw, &p) == nil {
			t.Fatalf("accepted ambiguous periods %s", raw)
		}
	}
	for _, p := range []Periods{{0, 1}, {1, 0}, {-1, 1}, {10000001, 1}} {
		if p.Validate() == nil {
			t.Fatal("invalid period accepted")
		}
	}
	if (Periods{DefaultVotingBlocks, DefaultWaitingBlocks}).Validate() != nil {
		t.Fatal("default invalid")
	}
	var i Intent
	if DecodeStrict(`{"kind":"periods","title":"title","reason":"reason","periods":{"voting_blocks":1,"voting_blocks":2,"waiting_blocks":1}}`, &i) == nil {
		t.Fatal("nested duplicate accepted")
	}
}
