// sourceaudit measures source structure; its findings are not a security proof.
package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"go/ast"
	"go/format"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

type function struct {
	Name       string `json:"name"`
	File       string `json:"file"`
	Line       int    `json:"line"`
	Lines      int    `json:"lines"`
	Complexity int    `json:"complexity"`
	ASTHash    string `json:"ast_sha256"`
}
type fileMetric struct {
	Path  string `json:"path"`
	Lines int    `json:"lines"`
	Test  bool   `json:"test"`
}
type report struct {
	Root            string       `json:"root"`
	GoFiles         int          `json:"go_files"`
	TestFiles       int          `json:"test_files"`
	ProductionLines int          `json:"production_lines"`
	TestLines       int          `json:"test_lines"`
	Functions       []function   `json:"functions"`
	Files           []fileMetric `json:"files"`
	Changed         []string     `json:"changed_functions,omitempty"`
	Added           []string     `json:"added_functions,omitempty"`
	Removed         []string     `json:"removed_functions,omitempty"`
	Unchanged       int          `json:"unchanged_functions"`
}

func inspect(root string) (report, error) {
	r := report{Root: root}
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() {
			if path != root {
				if strings.HasPrefix(entry.Name(), ".") || entry.Name() == "tmp" || entry.Name() == "data" || entry.Name() == "dist" || entry.Name() == "vendor" {
					return filepath.SkipDir
				}
				if _, err := os.Stat(filepath.Join(path, "go.mod")); err == nil {
					return filepath.SkipDir
				}
			}
			return nil
		}
		if !strings.HasSuffix(path, ".go") {
			return nil
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, path)
		rel = filepath.ToSlash(rel)
		lines := bytes.Count(data, []byte{'\n'})
		if len(data) > 0 && data[len(data)-1] != '\n' {
			lines++
		}
		isTest := strings.HasSuffix(path, "_test.go")
		r.GoFiles++
		r.Files = append(r.Files, fileMetric{rel, lines, isTest})
		if isTest {
			r.TestFiles++
			r.TestLines += lines
			return nil
		}
		r.ProductionLines += lines
		fset := token.NewFileSet()
		file, err := parser.ParseFile(fset, path, data, 0)
		if err != nil {
			return err
		}
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok {
				continue
			}
			name := fn.Name.Name
			if fn.Recv != nil {
				var receiver bytes.Buffer
				_ = format.Node(&receiver, fset, fn.Recv.List[0].Type)
				name = receiver.String() + "." + name
			}
			metric := function{Name: filepath.ToSlash(filepath.Dir(rel)) + "/" + name, File: rel, Line: fset.Position(fn.Pos()).Line, Lines: fset.Position(fn.End()).Line - fset.Position(fn.Pos()).Line + 1, Complexity: 1}
			ast.Inspect(fn.Body, func(n ast.Node) bool {
				switch x := n.(type) {
				case *ast.IfStmt, *ast.ForStmt, *ast.RangeStmt:
					metric.Complexity++
				case *ast.CaseClause:
					if x.List != nil {
						metric.Complexity++
					}
				case *ast.CommClause:
					if x.Comm != nil {
						metric.Complexity++
					}
				case *ast.BinaryExpr:
					if x.Op == token.LAND || x.Op == token.LOR {
						metric.Complexity++
					}
				}
				return true
			})
			var canonical bytes.Buffer
			if err := format.Node(&canonical, fset, fn); err != nil {
				return err
			}
			// Module renaming is a porting operation, not a changed function.
			normalized := bytes.ReplaceAll(canonical.Bytes(), []byte("github.com/tentechtop/solana_golang"), []byte("superfast-node"))
			hash := sha256.Sum256(normalized)
			metric.ASTHash = hex.EncodeToString(hash[:])
			r.Functions = append(r.Functions, metric)
		}
		return nil
	})
	sort.Slice(r.Files, func(i, j int) bool {
		if r.Files[i].Lines == r.Files[j].Lines {
			return r.Files[i].Path < r.Files[j].Path
		}
		return r.Files[i].Lines > r.Files[j].Lines
	})
	sort.Slice(r.Functions, func(i, j int) bool { return r.Functions[i].Name < r.Functions[j].Name })
	return r, err
}

func run() error {
	root := flag.String("root", ".", "source directory")
	out := flag.String("out", "", "JSON report path")
	baseline := flag.String("baseline", "", "optional baseline source directory")
	baselineJSON := flag.String("baseline-json", "", "optional saved baseline report")
	maxLines := flag.Int("max-file-lines", 0, "reject production files exceeding this line count; 0 measures only")
	flag.Parse()
	r, err := inspect(filepath.Clean(*root))
	if err != nil {
		return err
	}
	if *baseline != "" || *baselineJSON != "" {
		var old report
		var err error
		if *baselineJSON != "" {
			var data []byte
			data, err = os.ReadFile(*baselineJSON)
			if err == nil {
				err = json.Unmarshal(data, &old)
			}
		} else {
			old, err = inspect(filepath.Clean(*baseline))
		}
		if err != nil {
			return err
		}
		previous := make(map[string]string)
		for _, fn := range old.Functions {
			previous[fn.Name] = fn.ASTHash
		}
		for _, fn := range r.Functions {
			hash, exists := previous[fn.Name]
			if !exists {
				r.Added = append(r.Added, fn.Name)
			} else if hash != fn.ASTHash {
				r.Changed = append(r.Changed, fn.Name)
			} else {
				r.Unchanged++
			}
			delete(previous, fn.Name)
		}
		for name := range previous {
			r.Removed = append(r.Removed, name)
		}
		sort.Strings(r.Removed)
	}
	data, err := json.MarshalIndent(r, "", "  ")
	if err != nil {
		return err
	}
	if *out != "" {
		if err := os.MkdirAll(filepath.Dir(*out), 0755); err != nil {
			return err
		}
		if err := os.WriteFile(*out, append(data, '\n'), 0644); err != nil {
			return err
		}
	}
	fmt.Printf("Go files=%d, tests=%d, production lines=%d, changed functions=%d, unchanged functions=%d\n", r.GoFiles, r.TestFiles, r.ProductionLines, len(r.Changed), r.Unchanged)
	if *maxLines > 0 {
		for _, f := range r.Files {
			if !f.Test && f.Lines > *maxLines {
				return fmt.Errorf("%s: %d lines exceeds %d", f.Path, f.Lines, *maxLines)
			}
		}
	}
	return nil
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
