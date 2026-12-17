package architecture_test

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"testing"
)

const module = "superfast-node/"

type source struct {
	path    string
	file    *ast.File
	imports map[string]string
}

// Parse production source across build tags, rather than importing the node or
// executing a process. Test-only historical decoders remain outside this rule.
func productionSources(t *testing.T) []source {
	t.Helper()
	_, name, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("cannot locate repository")
	}
	root := filepath.Clean(filepath.Join(filepath.Dir(name), "..", ".."))
	var sources []source
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			switch entry.Name() {
			case ".git", "tmp", "data", ".work", "node_modules", "vendor":
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		file, err := parser.ParseFile(token.NewFileSet(), path, nil, 0)
		if err != nil {
			return err
		}
		relative, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		item := source{path: filepath.ToSlash(relative), file: file, imports: make(map[string]string)}
		for _, spec := range file.Imports {
			path, err := strconv.Unquote(spec.Path.Value)
			if err != nil {
				return err
			}
			alias := filepath.Base(path)
			if spec.Name != nil {
				alias = spec.Name.Name
			}
			item.imports[alias] = path
		}
		sources = append(sources, item)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return sources
}

func TestRuntimePackageImportBoundaries(t *testing.T) {
	// Explicit direct-import contracts. Protocol value types in consensus still
	// share the native proposal model; this is not a claim of transitive isolation.
	allowed := map[string]map[string]bool{
		"internal/consensusapp":  {"consensus": true, "structure": true, "internal/outbound": true, "internal/replayqueue": true},
		"internal/chainsync":     {"structure": true},
		"internal/txpool":        {"structure": true},
		"internal/replayqueue":   {},
		"internal/outbound":      {},
		"internal/lifecycle":     {},
		"internal/committeeview": {"consensus": true, "structure": true},
	}
	seen := make(map[string]bool)
	for _, source := range productionSources(t) {
		directory := filepath.ToSlash(filepath.Dir(source.path))
		contract, scoped := allowed[directory]
		if !scoped {
			continue
		}
		seen[directory] = true
		for _, dependency := range source.imports {
			if strings.HasPrefix(dependency, module) {
				if !contract[strings.TrimPrefix(dependency, module)] {
					t.Errorf("%s imports forbidden implementation %s", source.path, dependency)
				}
			} else if strings.Contains(strings.Split(dependency, "/")[0], ".") {
				t.Errorf("%s acquires external implementation dependency %s", source.path, dependency)
			}
		}
	}
	for directory := range allowed {
		if !seen[directory] {
			t.Errorf("missing protected package %s", directory)
		}
	}
}

func TestProductionConsumersUseScopedDatabasePorts(t *testing.T) {
	for _, source := range productionSources(t) {
		if strings.HasPrefix(source.path, "database/") {
			continue
		}
		for alias, path := range source.imports {
			if path != module+"database" {
				continue
			}
			if alias == "." {
				t.Errorf("%s dot-imports database and bypasses scoped port review", source.path)
				continue
			}
			ast.Inspect(source.file, func(node ast.Node) bool {
				selector, ok := node.(*ast.SelectorExpr)
				if !ok || selector.Sel.Name != "Database" {
					return true
				}
				if identifier, ok := selector.X.(*ast.Ident); ok && identifier.Name == alias {
					t.Errorf("%s consumes database.Database; declare a scoped port", source.path)
				}
				return true
			})
		}
	}
}

func selectorName(expression ast.Expr) string {
	switch expression := expression.(type) {
	case *ast.Ident:
		return expression.Name
	case *ast.SelectorExpr:
		return expression.Sel.Name
	}
	return ""
}

func TestNativeCompositionCannotSelectLegacyConsensus(t *testing.T) {
	legacyCalls := map[string]bool{
		"NewEngine": true, "NewVoteCollector": true, "NewVoteCollectorWithQuorums": true,
		"slotLoop": true, "blockSyncLoop": true, "livenessGateLoop": true,
		"voteForProposal": true, "voteForPreparedBlock": true,
		"handleProposalMessage": true, "handleVoteMessage": true, "handleQCMessage": true,
		"broadcastVoteEnvelope": true, "broadcastProposal": true, "broadcastQC": true,
		"installEpochSnapshotLocked": true, "replaceEpochLocked": true, "rebuildEpoch": true,
	}
	required := map[string]string{"newPosNode": "newHotStuff2Driver", "startLedgerWorkers": "hotStuff2SyncLoop", "registerProtocols": "registerHotStuff2Protocols"}
	seen := make(map[string]bool)
	protocolGuardSeen := false
	for _, source := range productionSources(t) {
		if !strings.HasPrefix(source.path, "internal/posnode/") {
			continue
		}
		for _, declaration := range source.file.Decls {
			function, ok := declaration.(*ast.FuncDecl)
			if !ok || function.Body == nil {
				continue
			}
			calls := make(map[string]bool)
			ast.Inspect(function.Body, func(node ast.Node) bool {
				if call, ok := node.(*ast.CallExpr); ok {
					name := selectorName(call.Fun)
					calls[name] = true
					if legacyCalls[name] {
						t.Errorf("%s: %s calls legacy runtime %s", source.path, function.Name, name)
					}
				}
				// Archived wire codecs may retain old protocol IDs, registration may not.
				if strings.HasPrefix(function.Name.Name, "register") {
					if selector, ok := node.(*ast.SelectorExpr); ok && strings.HasPrefix(selector.Sel.Name, "ProtocolPoS") {
						name := selector.Sel.Name
						if name != "ProtocolPoSHotStuff2V1" && name != "ProtocolPoSHotStuff2SyncV1" && name != "ProtocolPoSStatusV1" && name != "ProtocolPoSTransactionV1" && name != "ProtocolPoSNativeTransferBatchV1" && name != "ProtocolPoSSignedTransactionBatchV1" {
							t.Errorf("%s: %s registers historical protocol %s", source.path, function.Name, name)
						}
					}
				}
				return true
			})
			if call, protected := required[function.Name.Name]; protected {
				seen[function.Name.Name] = true
				if !calls[call] {
					t.Errorf("%s must wire %s", function.Name, call)
				}
			}
			if function.Name.Name == "newPosNode" || function.Name.Name == "validateNativeRuntimeOptions" {
				if len(function.Body.List) == 0 {
					t.Fatal("empty native constructor")
				}
				guard, ok := function.Body.List[0].(*ast.IfStmt)
				if !ok {
					t.Errorf("native constructor must reject non-HotStuff-2 before allocating resources")
					continue
				}
				if function.Name.Name == "newPosNode" {
					initialization, ok := guard.Init.(*ast.AssignStmt)
					if !ok || len(initialization.Rhs) != 1 || len(initialization.Lhs) != 1 {
						t.Errorf("native constructor must validate runtime options before allocating resources")
					} else if call, ok := initialization.Rhs[0].(*ast.CallExpr); !ok || selectorName(call.Fun) != "validateNativeRuntimeOptions" {
						t.Errorf("native constructor must invoke the native runtime guard first")
					} else {
						condition, ok := guard.Cond.(*ast.BinaryExpr)
						if !ok || condition.Op != token.NEQ || selectorName(condition.X) != selectorName(initialization.Lhs[0]) || selectorName(condition.Y) != "nil" {
							t.Errorf("constructor must propagate a failed native protocol guard")
						}
						if len(guard.Body.List) == 1 {
							if statement, ok := guard.Body.List[0].(*ast.ReturnStmt); ok && (len(statement.Results) != 2 || selectorName(statement.Results[1]) != selectorName(initialization.Lhs[0])) {
								t.Errorf("constructor discards native protocol rejection")
							}
						}
					}
				} else {
					protocolGuardSeen = true
					condition, ok := guard.Cond.(*ast.BinaryExpr)
					if !ok || condition.Op != token.NEQ || selectorName(condition.X) != "ConsensusProtocol" || selectorName(condition.Y) != "HotStuff2Protocol" {
						t.Errorf("native runtime guard must explicitly reject every other consensus protocol")
					}
				}
				if len(guard.Body.List) != 1 {
					t.Errorf("native protocol rejection must immediately return")
				} else if _, ok := guard.Body.List[0].(*ast.ReturnStmt); !ok {
					t.Errorf("native protocol rejection must return")
				}
			}
		}
	}
	for function := range required {
		if !seen[function] {
			t.Errorf("missing protected native composition entry %s", function)
		}
	}
	if !protocolGuardSeen {
		t.Error("missing native protocol guard")
	}
}

func TestNodeCannotOwnConsensusMutableState(t *testing.T) {
	for _, source := range productionSources(t) {
		if !strings.HasPrefix(source.path, "internal/posnode/") {
			continue
		}
		ast.Inspect(source.file, func(node ast.Node) bool {
			typeSpec, ok := node.(*ast.TypeSpec)
			if !ok || typeSpec.Name.Name != "posNode" {
				return true
			}
			structure, ok := typeSpec.Type.(*ast.StructType)
			if !ok {
				t.Errorf("posNode must be explicit composition")
				return true
			}
			for _, field := range structure.Fields.List {
				for _, name := range field.Names {
					value := strings.ToLower(name.Name)
					for _, forbidden := range []string{"engine", "votecollector", "round", "prepareqc", "acceptedqc", "seenproposal", "seenvote", "seenqc", "signedvote", "proposalchoices", "orphanproposal", "leaderSchedule", "epochsnapshot"} {
						if strings.Contains(value, strings.ToLower(forbidden)) {
							t.Errorf("posNode owns consensus mutable state %s", name)
						}
					}
				}
				ast.Inspect(field.Type, func(node ast.Node) bool {
					if selector, ok := node.(*ast.SelectorExpr); ok {
						switch selector.Sel.Name {
						case "HotStuff2Engine", "VoteCollector", "LeaderSchedule", "EpochSnapshot":
							t.Errorf("posNode holds consensus state type %s", selector.Sel)
						}
					}
					return true
				})
			}
			return true
		})
	}
}

func TestEVMProductionHasNoHistoricalExecutionBackend(t *testing.T) {
	removed := map[string]bool{
		"NewProgramWithInvoker": true, "attachAssetSyscall": true, "attachStakePoolSyscall": true,
		"executeAssetInstruction": true, "executeStablecoinInstruction": true, "executeFundraiserInstruction": true,
		"executeMarketInstruction": true, "executeRewardInstruction": true, "executeRWAInstruction": true,
	}
	for _, source := range productionSources(t) {
		if !strings.HasPrefix(source.path, "vm/") && !strings.HasPrefix(source.path, "programs/vm/") {
			continue
		}
		for _, declaration := range source.file.Decls {
			if function, ok := declaration.(*ast.FuncDecl); ok {
				if removed[function.Name.Name] {
					t.Errorf("%s restores removed historical bridge %s", source.path, function.Name)
				}
				if function.Name.Name == "Execute" && function.Recv != nil {
					receiver := function.Recv.List[0].Type
					if pointer, ok := receiver.(*ast.StarExpr); ok {
						receiver = pointer.X
					}
					name := selectorName(receiver)
					if name != "EVMExecutor" && name != "Runtime" && name != "Program" {
						t.Errorf("%s introduces another executable VM backend %s", source.path, name)
					}
				}
			}
		}
		ast.Inspect(source.file, func(node ast.Node) bool {
			if declaration, ok := node.(*ast.TypeSpec); ok {
				switch declaration.Name.Name {
				case "BytecodeExecutor", "SyscallRegistry", "CPIRuntime", "CPIInstruction", "contractCPIRuntime":
					t.Errorf("%s restores removed interpreter/CPI type %s", source.path, declaration.Name)
				}
			}
			return true
		})
	}
}

func TestCommitteePublicationHasOneOwnerAndReadOnlyConsumers(t *testing.T) {
	publishers := map[string]bool{"hotStuff2Bindings.PublishSchedule": false, "posNode.adoptPairedValidatorRuntime": false}
	publicationSeen, readerSeen, snapshotSeen := false, false, false
	for _, source := range productionSources(t) {
		if strings.HasPrefix(source.path, "internal/committeeview/") {
			ast.Inspect(source.file, func(node ast.Node) bool {
				typeSpec, ok := node.(*ast.TypeSpec)
				if !ok {
					return true
				}
				structure, ok := typeSpec.Type.(*ast.StructType)
				if !ok {
					return true
				}
				switch typeSpec.Name.Name {
				case "View":
					publicationSeen = true
					if len(structure.Fields.List) != 1 {
						t.Errorf("committee view must retain one atomic publication")
						return true
					}
					field := structure.Fields.List[0]
					pointer, ok := field.Type.(*ast.IndexExpr)
					if !ok || selectorName(pointer.X) != "Pointer" || selectorName(pointer.Index) != "Snapshot" {
						t.Errorf("committee view must retain atomic.Pointer[Snapshot], without history or engines")
						return true
					}
					atomicType, ok := pointer.X.(*ast.SelectorExpr)
					if !ok || source.imports[selectorName(atomicType.X)] != "sync/atomic" || len(field.Names) != 1 || ast.IsExported(field.Names[0].Name) {
						t.Errorf("committee publication must be a private sync/atomic pointer")
					}
				case "Reader":
					readerSeen = true
					if len(structure.Fields.List) != 1 {
						t.Errorf("committee reader must only pin one private snapshot")
						return true
					}
					field := structure.Fields.List[0]
					pointer, ok := field.Type.(*ast.StarExpr)
					if !ok || selectorName(pointer.X) != "Snapshot" || len(field.Names) != 1 || ast.IsExported(field.Names[0].Name) {
						t.Errorf("committee reader exposes mutable publication or owns extra state")
					}
				case "Snapshot":
					snapshotSeen = true
					if len(structure.Fields.List) != 2 {
						t.Errorf("committee snapshot may contain only epoch and schedule")
						return true
					}
					fields := map[string]string{"Epoch": "EpochSnapshot", "Schedule": "LeaderSchedule"}
					for _, field := range structure.Fields.List {
						if len(field.Names) != 1 || fields[field.Names[0].Name] != selectorName(field.Type) {
							t.Errorf("committee snapshot acquired signing state/history/storage")
						}
					}
				}
				return true
			})
			for _, declaration := range source.file.Decls {
				function, ok := declaration.(*ast.FuncDecl)
				if !ok || !ast.IsExported(function.Name.Name) || function.Type.Results == nil {
					continue
				}
				ast.Inspect(function.Type.Results, func(node ast.Node) bool {
					if pointer, ok := node.(*ast.StarExpr); ok && selectorName(pointer.X) == "Snapshot" {
						t.Errorf("%s exposes a mutable published snapshot", function.Name)
					}
					return true
				})
			}
		}
		if !strings.HasPrefix(source.path, "internal/posnode/") {
			continue
		}
		for _, declaration := range source.file.Decls {
			function, ok := declaration.(*ast.FuncDecl)
			if !ok || function.Body == nil {
				continue
			}
			owner := function.Name.Name
			if function.Recv != nil && len(function.Recv.List) == 1 {
				typeExpr := function.Recv.List[0].Type
				if pointer, ok := typeExpr.(*ast.StarExpr); ok {
					typeExpr = pointer.X
				}
				owner = selectorName(typeExpr) + "." + owner
			}
			parents := make(map[ast.Node]ast.Node)
			var stack []ast.Node
			ast.Inspect(function.Body, func(node ast.Node) bool {
				if node == nil {
					stack = stack[:len(stack)-1]
					return true
				}
				if len(stack) > 0 {
					parents[node] = stack[len(stack)-1]
				}
				stack = append(stack, node)
				return true
			})
			ast.Inspect(function.Body, func(node ast.Node) bool {
				field, ok := node.(*ast.SelectorExpr)
				if !ok || field.Sel.Name != "committee" {
					return true
				}
				method, ok := parents[field].(*ast.SelectorExpr)
				if !ok || method.X != field || method.Sel.Name != "Load" && method.Sel.Name != "Read" && method.Sel.Name != "Publish" {
					t.Errorf("%s: %s copies or exposes committee view", source.path, owner)
					return true
				}
				call, ok := parents[method].(*ast.CallExpr)
				if !ok || call.Fun != method {
					t.Errorf("%s: %s exposes committee method outside owner", source.path, owner)
					return true
				}
				if method.Sel.Name == "Publish" {
					if _, allowed := publishers[owner]; !allowed {
						t.Errorf("%s: %s mutates the published signing committee", source.path, owner)
					} else {
						publishers[owner] = true
					}
				}
				return true
			})
		}
	}
	if !publicationSeen || !readerSeen || !snapshotSeen {
		t.Error("missing protected committee publication, reader or snapshot type")
	}
	for owner, seen := range publishers {
		if !seen {
			t.Errorf("missing explicit committee publisher/handoff %s", owner)
		}
	}
}
