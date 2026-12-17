package quoteset_test

import (
	"reflect"
	"strconv"
	"sync"
	"testing"

	quoteset "superfast.local/node/quote-set-candidate"
)

func extraZero(t *testing.T, a quoteset.UnverifiedAnalysis) {
	t.Helper()
	if a != (quoteset.UnverifiedAnalysis{}) {
		t.Fatal("failed analysis not zero")
	}
	s, err := a.Summary()
	code(t, err, "UNINITIALIZED_ANALYSIS")
	if !reflect.DeepEqual(s, quoteset.Summary{}) {
		t.Fatal("failed analysis leaked summary")
	}
}

func TestToolBudgetConfigurationAndCountEdges(t *testing.T) {
	in, baselineLimits := first(t)
	baseline, err := quoteset.Analyze(in, baselineLimits)
	if err != nil {
		t.Fatal(err)
	}
	want, err := baseline.Summary()
	if err != nil {
		t.Fatal(err)
	}
	setters := []struct {
		name string
		set  func(*quoteset.Limits, uint32)
	}{
		{"positions", func(l *quoteset.Limits, n uint32) { l.MaxPositions = n }},
		{"validators", func(l *quoteset.Limits, n uint32) { l.MaxValidators = n }},
		{"sources", func(l *quoteset.Limits, n uint32) { l.MaxSources = n }},
		{"reports", func(l *quoteset.Limits, n uint32) { l.MaxReports = n }},
	}
	for _, field := range setters {
		for _, n := range []uint32{0, 16385} {
			t.Run(field.name+"-config-"+strconv.FormatUint(uint64(n), 10), func(t *testing.T) {
				l := quoteset.DefaultLimits()
				field.set(&l, n)
				a, err := quoteset.Analyze(in, l)
				code(t, err, "LIMITS")
				extraZero(t, a)
			})
		}
	}
	exact := quoteset.Limits{MaxPositions: uint32(len(in.Positions)), MaxValidators: uint32(len(in.ValidatorDeclarations)), MaxSources: uint32(len(in.SourceDeclarations)), MaxReports: uint32(len(in.Matches))}
	a, err := quoteset.Analyze(in, exact)
	if err != nil {
		t.Fatal(err)
	}
	s, err := a.Summary()
	if err != nil || !reflect.DeepEqual(s, want) {
		t.Fatal("count equality did not preserve full result")
	}
	for _, field := range setters {
		t.Run(field.name+"-count-plus-one", func(t *testing.T) {
			more, _ := first(t)
			switch field.name {
			case "positions":
				more.Positions = append(more.Positions, more.Positions[0])
			case "validators":
				more.ValidatorDeclarations = append(more.ValidatorDeclarations, more.ValidatorDeclarations[0])
			case "sources":
				more.SourceDeclarations = append(more.SourceDeclarations, more.SourceDeclarations[0])
			case "reports":
				more.Matches = append(more.Matches, more.Matches[0])
			}
			a, err := quoteset.Analyze(more, exact)
			code(t, err, "RESOURCE")
			extraZero(t, a)
		})
	}
}

func TestConcurrentSummaryCopies(t *testing.T) {
	in, l := first(t)
	a, err := quoteset.Analyze(in, l)
	if err != nil {
		t.Fatal(err)
	}
	want, err := a.Summary()
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < 8; j++ {
				s, err := a.Summary()
				if err != nil || !reflect.DeepEqual(s, want) {
					t.Error("concurrent getter changed result")
					return
				}
				s.ValidatorWeights[0].SuppliedWeightDecimal = "mutated copy"
				s.Reports[0].ReportID[0] ^= 255
			}
		}()
	}
	wg.Wait()
	s, err := a.Summary()
	if err != nil || !reflect.DeepEqual(s, want) {
		t.Fatal("concurrent caller mutation affected retained state")
	}
}
