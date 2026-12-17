package structure

import (
	"errors"
	"testing"
)

func TestUnsignedTransactionsRejectedAcrossWireAndSignatureAPIs(t *testing.T) {
	base, err := newTestTransaction(t).SuperfastMessage()
	if err != nil {
		t.Fatal(err)
	}
	for _, versioned := range []bool{false, true} {
		name := "legacy"
		if versioned {
			name = "v0"
		}
		t.Run(name, func(t *testing.T) {
			message := base.Clone()
			message.Header.NumRequiredSignatures = 0
			message.Header.NumReadonlySignedAccounts = 0
			message.UsesAddressTable = versioned
			message.Version = 0
			transaction := Transaction{Message: message}
			if err := transaction.Validate(); !errors.Is(err, ErrMissingRequiredSignature) {
				t.Fatalf("unsigned validation = %v", err)
			}
			if _, err := transaction.TxID(); !errors.Is(err, ErrMissingRequiredSignature) {
				t.Fatalf("unsigned transaction ID = %v", err)
			}
			if valid, err := transaction.HasValidSignatures(); valid || !errors.Is(err, ErrMissingRequiredSignature) {
				t.Fatalf("unsigned signature check = %v / %v", valid, err)
			}
			if _, err := transaction.Sign(nil); !errors.Is(err, ErrMissingRequiredSignature) {
				t.Fatalf("unsigned signing = %v", err)
			}
			if _, err := transaction.MarshalBinary(); !errors.Is(err, ErrMissingRequiredSignature) {
				t.Fatalf("unsigned serialization = %v", err)
			}
			messageBytes, err := message.MarshalBinary()
			if err != nil {
				t.Fatal(err)
			}
			// Construct the untrusted wire directly so client validation cannot hide
			// an unsigned-authorization bypass in the decoder.
			wire := append([]byte{0}, messageBytes...)
			if _, err := UnmarshalTransactionBinary(wire); !errors.Is(err, ErrMissingRequiredSignature) {
				t.Fatalf("unsigned wire decode = %v", err)
			}
		})
	}
}

func TestFailedTransactionCannotProduceIncludedOutcome(t *testing.T) {
	transaction := newTestTransaction(t)
	if err := (TransactionOutcome{Status: TransactionStatusConfirmed}).Validate(transaction); err != nil {
		t.Fatal(err)
	}
	if err := (TransactionOutcome{Status: TransactionStatusFailed, Error: "execution reverted"}).Validate(transaction); err == nil {
		t.Fatal("failed execution accepted as an included transaction")
	}
}
