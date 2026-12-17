package consensuscore

import (
	"bytes"
	"math/big"
	"sort"

	"superfast.local/bls-point-candidate/verify"
	"superfast.local/node/internal/protocol/certwire"
	"superfast.local/node/internal/protocol/contextbinding"
	"superfast.local/node/internal/protocol/contextid"
	"superfast.local/node/internal/protocol/contextwire"
	"superfast.local/node/internal/protocol/quorumbitmap"
)

const certificateTrust = "UnverifiedDevelopment"

// GivenMember is an unauthenticated historical-set input. Positive weights and
// valid PoPs do not establish its membership, stake, context or chain history.
type GivenMember struct {
	ID        [32]byte
	KeyID     [32]byte
	Weight    *big.Int
	PublicKey []byte
	PoP       []byte
}

// CertificateError reports a bounded category without exposing input bytes.
type CertificateError struct{ Code string }

func (e *CertificateError) Error() string { return "consensuscore certificates: " + e.Code }
func certificateError(code string) error  { return &CertificateError{Code: code} }

// GivenCertificates checks QC1/TC cryptography and weight against one complete
// given set and all seven context fields. It confers no signing or finality
// authority. Retained inputs are copied and immutable; concurrent read-only
// calls are safe. Callers must not mutate inputs concurrently with a call.
type GivenCertificates struct {
	context  contextwire.Context
	snapshot *quorumbitmap.Snapshot
	verifier *verify.Verifier
	keys     []verify.VerifiedKey // Canonical ascending member-ID bitmap order.
}

type ownedCertificateMember struct {
	id, keyID [32]byte
	weight    *big.Int
	publicKey [48]byte
	pop       [96]byte
}

func NewGivenCertificates(ctx contextwire.Context, members []GivenMember) (*GivenCertificates, error) {
	// This is the existing verifier's local work budget, never a protocol set
	// limit. An oversized set is rejected whole, never shortened or reweighted.
	if len(members) == 0 || uint64(len(members)) > uint64(verify.HardMaxSigners) {
		return nil, certificateError("MEMBERS")
	}
	owned := make([]ownedCertificateMember, len(members))
	ids := make(map[[32]byte]struct{}, len(members))
	keyIDs := make(map[[32]byte]struct{}, len(members))
	publicKeys := make(map[[48]byte]struct{}, len(members))
	for i, member := range members {
		if member.Weight == nil || member.Weight.Sign() <= 0 {
			return nil, certificateError("WEIGHT")
		}
		if len(member.PublicKey) != 48 || len(member.PoP) != 96 {
			return nil, certificateError("KEY_SHAPE")
		}
		if _, duplicate := ids[member.ID]; duplicate {
			return nil, certificateError("DUPLICATE_ID")
		}
		if _, duplicate := keyIDs[member.KeyID]; duplicate {
			return nil, certificateError("DUPLICATE_KEY_ID")
		}
		entry := &owned[i]
		entry.id, entry.keyID = member.ID, member.KeyID
		entry.weight = new(big.Int).Set(member.Weight)
		copy(entry.publicKey[:], member.PublicKey)
		copy(entry.pop[:], member.PoP)
		if _, duplicate := publicKeys[entry.publicKey]; duplicate {
			return nil, certificateError("DUPLICATE_PUBLIC_KEY")
		}
		ids[entry.id] = struct{}{}
		keyIDs[entry.keyID] = struct{}{}
		publicKeys[entry.publicKey] = struct{}{}
	}
	sort.Slice(owned, func(i, j int) bool { return bytes.Compare(owned[i].id[:], owned[j].id[:]) < 0 })
	weighted := make([]quorumbitmap.Member, len(owned))
	for i, member := range owned {
		weighted[i] = quorumbitmap.Member{
			ID: quorumbitmap.ID(member.id), KeyID: quorumbitmap.ID(member.keyID), Weight: member.weight,
		}
	}
	snapshot, err := quorumbitmap.NewSnapshot(ctx, weighted)
	if err != nil {
		return nil, certificateError("SET")
	}
	verifier, err := verify.New(verify.Limits{
		MaxSigners: verify.HardMaxSigners, MaxMessageBytes: contextwire.PrepareBytes,
	})
	if err != nil {
		return nil, certificateError("VERIFIER")
	}
	keys := make([]verify.VerifiedKey, len(owned))
	for i, member := range owned {
		// Every supplied member needs a valid PoP, including unselected members.
		key, err := verifier.VerifyPoP(member.publicKey[:], member.pop[:])
		if err != nil {
			return nil, certificateError("POP")
		}
		keys[i] = key
	}
	return &GivenCertificates{context: ctx, snapshot: snapshot, verifier: verifier, keys: keys}, nil
}

type QC1Snapshot struct {
	Prepare          contextwire.Prepare
	ID               contextid.ID
	PrepareBytes     []byte
	CertificateBytes []byte
	Trust            string
}

type TCSnapshot struct {
	Exit             contextwire.Exit
	ID               contextid.ID
	ExitBytes        []byte
	CertificateBytes []byte
	Trust            string
}

type candidateQC1Data struct {
	prepare          contextwire.Prepare
	id               contextid.ID
	prepareBytes     []byte
	certificateBytes []byte
}

type candidateTCData struct {
	exit             contextwire.Exit
	id               contextid.ID
	exitBytes        []byte
	certificateBytes []byte
}

// CandidateQC1 and CandidateTC have private immutable provenance. Their zero
// values are invalid. Neither is a production certificate, vote or permit.
type CandidateQC1 struct{ data *candidateQC1Data }
type CandidateTC struct{ data *candidateTCData }

func (candidate CandidateQC1) Snapshot() (QC1Snapshot, bool) {
	if candidate.data == nil {
		return QC1Snapshot{}, false
	}
	data := candidate.data
	return QC1Snapshot{
		Prepare: data.prepare, ID: data.id,
		PrepareBytes:     append([]byte(nil), data.prepareBytes...),
		CertificateBytes: append([]byte(nil), data.certificateBytes...), Trust: certificateTrust,
	}, true
}

func (candidate CandidateTC) Snapshot() (TCSnapshot, bool) {
	if candidate.data == nil {
		return TCSnapshot{}, false
	}
	data := candidate.data
	return TCSnapshot{
		Exit: data.exit, ID: data.id,
		ExitBytes:        append([]byte(nil), data.exitBytes...),
		CertificateBytes: append([]byte(nil), data.certificateBytes...), Trust: certificateTrust,
	}, true
}

func (given *GivenCertificates) initialized() bool {
	return given != nil && given.snapshot != nil && given.verifier != nil && len(given.keys) > 0
}

// verifyCertificateStage consumes a bitmap only after the existing decoder and
// Tally have checked its canonical layout against the full supplied snapshot.
// The bit order here only selects the already PoP-verified keys; weight and
// quorum arithmetic remain exclusively in quorumbitmap.Tally.
func (given *GivenCertificates) verifyCertificateStage(bitmap, message, signature []byte) error {
	summary, err := quorumbitmap.Tally(given.snapshot, given.context, bitmap, certwire.DefaultLimits().MaxBitmapWireBytes)
	if err != nil || !summary.MeetsWeightThreshold {
		return certificateError("QUORUM")
	}
	selected := make([]verify.VerifiedKey, 0, summary.SignerCount)
	bits := bitmap[4:]
	for i, key := range given.keys {
		if bits[i/8]&(byte(1)<<uint(i%8)) != 0 {
			selected = append(selected, key)
		}
	}
	if uint64(len(selected)) != summary.SignerCount {
		return certificateError("SIGNER_SELECTION")
	}
	if err := given.verifier.FastAggregateVerify(selected, message, signature); err != nil {
		return certificateError("BLS")
	}
	return nil
}

func (given *GivenCertificates) InspectQC1(raw []byte) (CandidateQC1, error) {
	if !given.initialized() {
		return CandidateQC1{}, certificateError("UNINITIALIZED")
	}
	limits := certwire.DefaultLimits()
	if uint64(len(raw)) > uint64(limits.MaxCertificateBytes) {
		return CandidateQC1{}, certificateError("CERTIFICATE_SIZE")
	}
	owned := append([]byte(nil), raw...)
	qc, err := certwire.DecodeQC1(owned, given.snapshot, given.context, limits)
	if err != nil {
		return CandidateQC1{}, certificateError("QC1_DECODE")
	}
	preimage := owned[certwire.HeaderBytes : certwire.HeaderBytes+contextwire.PrepareBytes]
	bound, err := contextbinding.BindPrepare(given.context, preimage)
	if err != nil {
		return CandidateQC1{}, certificateError("QC1_CONTEXT")
	}
	projection, ok := bound.Snapshot()
	if !ok || projection.Value != qc.Prepare || !bytes.Equal(projection.ValueBytes, preimage) {
		return CandidateQC1{}, certificateError("QC1_CONTEXT")
	}
	if err := given.verifyCertificateStage(qc.BitmapWire, projection.ValueBytes, qc.AggregateSignature[:]); err != nil {
		return CandidateQC1{}, err
	}
	return CandidateQC1{data: &candidateQC1Data{
		prepare: projection.Value, id: projection.PropositionID,
		prepareBytes: projection.ValueBytes, certificateBytes: owned,
	}}, nil
}

func (given *GivenCertificates) InspectTC(raw []byte) (CandidateTC, error) {
	if !given.initialized() {
		return CandidateTC{}, certificateError("UNINITIALIZED")
	}
	limits := certwire.DefaultLimits()
	if uint64(len(raw)) > uint64(limits.MaxCertificateBytes) {
		return CandidateTC{}, certificateError("CERTIFICATE_SIZE")
	}
	owned := append([]byte(nil), raw...)
	tc, err := certwire.DecodeTC(owned, given.snapshot, given.context, limits)
	if err != nil {
		return CandidateTC{}, certificateError("TC_DECODE")
	}
	preimage := owned[certwire.HeaderBytes : certwire.HeaderBytes+contextwire.ExitBytes]
	bound, err := contextbinding.BindExit(given.context, preimage)
	if err != nil {
		return CandidateTC{}, certificateError("TC_CONTEXT")
	}
	projection, ok := bound.Snapshot()
	if !ok || projection.Value != tc.Exit || !bytes.Equal(projection.ValueBytes, preimage) {
		return CandidateTC{}, certificateError("TC_CONTEXT")
	}
	if err := given.verifyCertificateStage(tc.BitmapWire, projection.ValueBytes, tc.AggregateSignature[:]); err != nil {
		return CandidateTC{}, err
	}
	return CandidateTC{data: &candidateTCData{
		exit: projection.Value, id: projection.PropositionID,
		exitBytes: projection.ValueBytes, certificateBytes: owned,
	}}, nil
}
