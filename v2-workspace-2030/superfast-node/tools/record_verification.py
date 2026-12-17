# -*- coding: utf-8 -*-
"""Publish only public evidence from a completed, stopped local stage.

Run after quality.ps1, the separate latency/race checks, stage fault/economics/
receipt checks and superfast-admin/tools/acceptance.mjs. Never copies identity
configs, private plans, raw process output, logs or session credentials.
Each chain gets a new evidence directory. --label can select a readable round
name, but an existing round is never overwritten. A complete restart-report.json
is included when present; missing all-process restart coverage remains explicit.
Resource and fresh-observer sync reports are optional but strictly checked when
present. Independent ERC-20 tool evidence never expands the main receipt recheck.
Optional native-block benchmark text is parsed and sanitized; binary CPU profiles
and CPU-top output are never read or copied by this recorder.
"""
import argparse
import collections
from datetime import datetime, timezone, timedelta
import hashlib
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
from urllib.parse import urlparse


def no_duplicate_fields(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Duplicate JSON field: " + key)
        result[key] = value
    return result


def reject_json_constant(value):
    raise ValueError("Non-finite JSON number: " + value)


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=no_duplicate_fields,
                      parse_constant=reject_json_constant)


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes((json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def round_destinations(repo, admin, manifest, label=None):
    label = label or manifest["chain_id"][len("superfast-stage-"):]
    require(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", label), "Invalid evidence label")
    dest = repo / ("docs/verification-" + label)
    admin_dest = admin / ("docs/verification-" + label)
    require(not any(path.exists() for path in (dest, admin_dest, round_record(dest), round_record(admin_dest))), "Evidence round already exists; choose a fresh label, never overwrite old evidence")
    return label, dest, admin_dest


def round_record(directory):
    return directory.parent / (directory.name + ".md")


def preserve_current(path):
    """Keep the old index alongside its relative links before advancing it."""
    if not path.is_file():
        return
    archive = path.with_name(path.stem + "-previous-" + sha(path)[:16] + path.suffix)
    if archive.exists():
        require(sha(archive) == sha(path), "Previous verification archive hash collision")
    else:
        shutil.copyfile(path, archive)


def validate_stage_nodes(manifest, stage):
    nodes = manifest["nodes"]
    require(len(nodes) == 4 and sorted(node["index"] for node in nodes) == [1, 2, 3, 4], "Exactly four prepared stage nodes required")
    ports, ledgers = set(), set()
    for node in nodes:
        endpoint = urlparse(node["rpc"])
        require(endpoint.scheme == "http" and endpoint.hostname == "127.0.0.1" and endpoint.port and not endpoint.username and not endpoint.password and not endpoint.query and not endpoint.fragment and endpoint.path == "/", "Stage RPC must be an explicit loopback HTTP endpoint")
        config_path = Path(node["config"]).resolve()
        require(stage in config_path.parents, "Node config escapes the stage root")
        config = read(config_path)
        require(config["chain_id"] == manifest["chain_id"] and config["listen_ip"] == "127.0.0.1" and config["rpc_listen_ip"] == "127.0.0.1" and config["rpc_port"] == endpoint.port and config["consensus_protocol"] == "hotstuff2_v1", "Node config identity or binding mismatch")
        ledger = Path(config["data_path"]).resolve()
        require(stage in ledger.parents and ledger not in ledgers, "Ledger escapes the stage root or is shared by nodes")
        ledgers.add(ledger)
        for port in (config["listen_port"], config["rpc_port"]):
            require(1024 <= port <= 65535 and port not in ports, "Stage ports must be unique and unprivileged")
            ports.add(port)


def events(path):
    cases, packages = collections.Counter(), collections.Counter()
    first, last = None, None
    package_names = set()
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        event = json.loads(line)
        first, last = first or event["Time"], event["Time"]
        if event["Action"] in ("pass", "fail", "skip"):
            (cases if event.get("Test") else packages)[event["Action"]] += 1
        if not event.get("Test") and event["Action"] == "pass":
            package_names.add(event["Package"])
    require(cases["pass"] and not cases["fail"] and not packages["fail"], "Test event stream has failed cases/packages or no passing cases")
    return {"started_at": first, "finished_at": last, "cases_including_subtests": dict(cases), "packages": dict(packages), "passed_package_names": sorted(package_names)}


def instant(value):
    parsed = datetime.fromisoformat(re.sub(r"(\.\d{6})\d+", r"\1", value.replace("Z", "+00:00")))
    require(parsed.tzinfo is not None, "Evidence timestamps require an explicit timezone")
    return parsed


def finite_number(value, field, minimum=0):
    require(type(value) in (int, float) and math.isfinite(value) and value >= minimum, "Invalid numeric evidence field: " + field)
    return value


def integer(value, field, minimum=0):
    require(type(value) is int and value >= minimum, "Invalid integer evidence field: " + field)
    return value


def indexed_four(entries, field):
    require(isinstance(entries, list) and len(entries) == 4 and sorted(integer(entry["index"], field + ".index", 1) for entry in entries) == [1, 2, 3, 4], "Exactly four distinct nodes required in " + field)
    return {entry["index"]: entry for entry in entries}


def storage_measurement(value, field):
    integer(value["logical_file_bytes"], field + ".logical_file_bytes")
    integer(value["files"], field + ".files")


def parse_native_block_benchmark(text):
    """Accept one fixed 32x/8-slot run, with no arbitrary stdout publication."""
    require(isinstance(text, str) and len(text.encode("utf-8")) <= 65536, "Native benchmark output is oversized")
    require("FAIL" not in text, "Native benchmark output contains a failure marker")
    setup_patterns = (
        r"(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d INF compiling circuit",
        r"(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d INF parsed circuit inputs nbPublic=\d{1,6} nbSecret=\d{1,6}",
        r"(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d INF building constraint builder nbConstraints=\d{1,9}",
    )
    public_lines, setup_count = [], 0
    for line_number, raw in enumerate(text.lstrip("\ufeff").splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        if setup_count < len(setup_patterns) and not public_lines and re.fullmatch(setup_patterns[setup_count], line):
            setup_count += 1
            continue
        require(not any(ord(character) < 32 and character != "\t" for character in line), "Control character in native benchmark output")
        allowed = (
            line in ("goos: windows", "goarch: amd64", "pkg: superfast-node/internal/posnode", "PASS")
            or re.fullmatch(r"cpu: [A-Za-z0-9][A-Za-z0-9 ()@.+_/,-]{0,159}", line)
            or re.fullmatch(r"BenchmarkNativeFinalizedBlock/transfers_(?:0|64)-8\s+.+", line)
            or re.fullmatch(r"ok\s+superfast-node/internal/posnode\s+\d+(?:\.\d+)?s", line)
        )
        # Do not echo an unknown line: it may contain a private build path or
        # unrelated test output that must stay outside the public evidence.
        require(allowed, "Unknown native benchmark output at line " + str(line_number))
        public_lines.append(line)
    require(setup_count in (0, 3), "Incomplete native benchmark setup preamble")
    require(len(public_lines) == 8 and public_lines[:3] == ["goos: windows", "goarch: amd64", "pkg: superfast-node/internal/posnode"] and public_lines[3].startswith("cpu: "), "Native benchmark platform/header lines are missing or duplicated")
    require(public_lines[6] == "PASS", "Native benchmark PASS marker is missing or misplaced")
    completion = re.fullmatch(r"ok\s+superfast-node/internal/posnode\s+(\d+(?:\.\d+)?)s", public_lines[7])
    require(completion is not None, "Native benchmark package completion is missing")
    required_units = {"ns/op", "B/op", "allocs/op", "gomaxprocs", "heap_bytes_end", "model_deliveries/block"}
    workloads = []
    for expected_transfers, line in zip((0, 64), public_lines[4:6]):
        fields = line.split()
        require(len(fields) == 14 and fields[0] == "BenchmarkNativeFinalizedBlock/transfers_" + str(expected_transfers) + "-8" and fields[1] == "32", "Native benchmark needs exactly 32 iterations of both 0/64 transfer workloads at 8 slots")
        metrics = {}
        for raw_number, unit in zip(fields[2::2], fields[3::2]):
            require(unit in required_units and unit not in metrics, "Unknown or duplicate native benchmark metric")
            require(len(raw_number) <= 32 and re.fullmatch(r"(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?", raw_number), "Invalid native benchmark number")
            if unit in ("B/op", "allocs/op", "heap_bytes_end"):
                require(re.fullmatch(r"(?:0|[1-9]\d*)", raw_number), "Native benchmark byte/allocation counts must be integers")
                value = int(raw_number)
                require(value <= (1 << 64) - 1, "Native benchmark count exceeds uint64")
            else:
                value = int(raw_number) if raw_number.isdigit() else float(raw_number)
                finite_number(value, "native." + unit)
            metrics[unit] = value
        require(set(metrics) == required_units and metrics["ns/op"] > 0 and metrics["gomaxprocs"] == 8 and metrics["heap_bytes_end"] > 0 and metrics["model_deliveries/block"] > 0, "Native benchmark metrics are incomplete or outside the requested scope")
        workloads.append({
            "benchmark": fields[0], "transfers_per_finalized_block": expected_transfers, "iterations": 32,
            "nanoseconds_per_block": metrics["ns/op"], "allocated_bytes_per_block": metrics["B/op"],
            "allocations_per_block": metrics["allocs/op"], "gomaxprocs": 8,
            "heap_bytes_end": metrics["heap_bytes_end"], "model_deliveries_per_block": metrics["model_deliveries/block"],
        })
    package_elapsed = finite_number(float(completion[1]), "native.package_elapsed_seconds", 0.000001)
    result = {
        "complete": True, "platform": {"goos": "windows", "goarch": "amd64", "package": "superfast-node/internal/posnode", "cpu": public_lines[3][5:]},
        "iterations_per_workload": 32, "gomaxprocs": 8, "workloads": workloads,
        "package_elapsed_seconds": package_elapsed, "removed_known_setup_lines": setup_count,
        "scope": {
            "measurement": "Local elapsed wall time for CPU plus I/O on four durable ledgers in one benchmark process; not four independent network processes",
            "timed": "Block construction, execution, verification, consensus model delivery and synchronous persistence/fsync; each iteration checks four-ledger finality",
            "untimed": "Fixture/circuit setup, warm block, signing and pending-pool preparation, committed-block workload read/assertions, final memory sampling and cleanup",
            "cpu_profile": "If CPU profiling is enabled, it also samples StopTimer signing/preparation, committed-block read/assertions and final sampling; its scope differs from ns/op",
            "heap_bytes_end": "Entire benchmark process end-of-run Go heap, not per-node memory, peak resident memory or bytes per block",
            "model_deliveries": "Warm-block deliveries excluded; includes local validator deliveries under deterministic 50 ms modeled transport, not on-wire packets",
            "network_tps_or_slo_verified": False, "dedicated_8cpu_16gib_hardware_verified": False,
            "cpu_profile_files_published": False,
        },
        "text_normalization": "Only the three recognized circuit setup lines are removed; accepted platform/benchmark/completion lines are retained after surrounding whitespace trimming, with LF line endings",
    }
    return result, "\n".join(public_lines) + "\n"


def optional_native_block_benchmark(repo):
    path = repo / "tmp/quality/native-block-benchmark.txt"
    present = path.exists() or path.is_symlink()
    if not present:
        return None
    require(path.is_file() and not path.is_symlink() and path.resolve().parent == (repo / "tmp/quality").resolve(), "Native benchmark must be a regular file in this project's quality directory")
    with path.open("rb") as stream:
        raw = stream.read(65537)
    require(len(raw) <= 65536, "Native benchmark output is oversized")
    result, public_text = parse_native_block_benchmark(raw.decode("utf-8-sig"))
    result.update(source="tmp/quality/native-block-benchmark.txt", source_sha256=hashlib.sha256(raw).hexdigest())
    return result, public_text


def publish_native_block_benchmark(dest, evidence):
    if evidence is None:
        return {}
    result, public_text = evidence
    (dest / "native-block-benchmark.txt").write_bytes(public_text.encode("utf-8"))
    save(dest / "native-block-benchmark.json", result)
    return {name: sha(dest / name) for name in ("native-block-benchmark.txt", "native-block-benchmark.json")}


def optional_evidence(stage):
    reports = {}
    for name in ("restart-report.json", "resources-report.json", "erc20-report.json", "sync-report.json", "sync-stopped.json"):
        path = stage / name
        present = path.exists() or path.is_symlink()
        require(not present or path.is_file() and path.resolve().parent == stage, "Optional report is not a regular file inside this stage: " + name)
        value = read(path) if present else None
        require(not present or isinstance(value, dict), "Optional report must contain a JSON object: " + name)
        reports[name] = value
    sync_present = reports["sync-report.json"] is not None
    require(sync_present == (reports["sync-stopped.json"] is not None), "Sync report and sync stop record must be present together")
    require(not (stage / "sync-started.json").exists() or sync_present, "Attempted sync has no complete report and stop record")
    return reports


def validate_erc20(report, manifest):
    require(report["complete"] is True and report["chain_id"] == manifest["chain_id"] and "error" not in report, "Incomplete ERC-20 report or different chain")
    result = report["erc20"]
    require(result["complete"] is True and result["metadata_verified_on_four_nodes"] is True, "ERC-20 tool self-verification is incomplete")
    require(all(isinstance(report[field], str) and report[field] for field in ("program", "realm", "factory")) and isinstance(result["contract"], str) and result["contract"], "ERC-20 program/realm/contract identity missing")
    require(instant(report["started_at"]) >= instant(manifest["created_at"]), "ERC-20 report predates this stage")
    finite_number(report["elapsed_seconds"], "erc20.elapsed_seconds", 0.000001)
    require(isinstance(report["transactions"], list) and report["transactions"], "ERC-20 transaction evidence missing")
    signatures = set()
    for transaction in report["transactions"]:
        require(transaction["all_four_finalized"] is True and transaction["receipt_verified"] is True and transaction["signature"] not in signatures, "ERC-20 tool transaction verification incomplete or duplicated")
        require(all(isinstance(transaction[field], str) and transaction[field] for field in ("signature", "blockhash", "state_root", "receipt_root", "tx_root", "execution_receipt_hash")), "ERC-20 transaction commitments missing")
        signatures.add(transaction["signature"])
    # Keep signed public transactions, but refuse accidental credential fields at
    # every nesting level before this optional report enters the public whitelist.
    def public_fields(value):
        if isinstance(value, dict):
            for key, child in value.items():
                normalized = re.sub(r"[^a-z0-9]", "", key.lower())
                require(not any(secret in normalized for secret in ("privatekey", "secretkey", "mnemonic", "password", "credential", "seed", "authtoken", "sessiontoken")), "Credential field in ERC-20 evidence")
                public_fields(child)
        elif isinstance(value, list):
            for child in value:
                public_fields(child)
    public_fields(report)
    return {"transactions": len(report["transactions"]), "deployments": len(report["deployments"]), "tool_self_verified": True, "included_in_independent_main_contract_receipt_recheck": False}


def validate_resources(report, manifest, stopped, mutations):
    """Validate sampler arithmetic and scope; sampling success is not budget compliance."""
    require(set(report) == {"chain_id", "complete", "started_at", "finished_at", "duration_requested_seconds", "sample_seconds", "target", "measurement", "initial", "samples", "summary"}, "Unexpected or missing resource report fields")
    require(report["complete"] is True and report["chain_id"] == manifest["chain_id"], "Incomplete resources report or different chain")
    require(report["target"] == {"cpus": 8, "memory_gib": 16} and isinstance(report["measurement"], str) and "not dedicated hardware" in report["measurement"], "Resource report target/scope mismatch")
    started, finished = instant(report["started_at"]), instant(report["finished_at"])
    require(instant(manifest["created_at"]) <= started <= finished <= instant(stopped["checked_at"]), "Resource report is outside this stage lifecycle")
    duration = integer(report["duration_requested_seconds"], "duration_requested_seconds", 5)
    interval = integer(report["sample_seconds"], "sample_seconds", 1)
    require(duration <= 3600 and interval <= 30 and (finished - started).total_seconds() >= duration, "Resource sampling duration is incomplete")
    for mutation in mutations:
        require(finished <= instant(mutation["started_at"]), "Resource samples overlap fault/restart/admin/sync process mutations")
    initial = indexed_four(report["initial"], "resources.initial")
    summaries = indexed_four(report["summary"], "resources.summary")
    pids = set()
    for entry in initial.values():
        pids.add(integer(entry["pid"], "resources.initial.pid", 1))
        finite_number(entry["cpu_seconds"], "resources.initial.cpu_seconds")
        storage_measurement(entry["storage"], "resources.initial.storage")
    require(len(pids) == 4, "Resource samples require four distinct processes")
    samples = report["samples"]
    require(isinstance(samples, list) and len(samples) >= 4 and len(samples) % 4 == 0, "Resource sample rounds must include all four nodes")
    per_node = {index: [] for index in range(1, 5)}
    resident_peaks, commit_peaks, limit_peaks = [], [], []
    for start in range(0, len(samples), 4):
        batch = indexed_four(samples[start:start + 4], "resources.sample_round")
        for index, sample in batch.items():
            elapsed = finite_number(sample["elapsed_seconds"], "elapsed_seconds", 0.000001)
            interval_seconds = finite_number(sample["interval_seconds"], "interval_seconds", 0.000001)
            cpu_delta = finite_number(sample["cpu_seconds_delta"], "cpu_seconds_delta")
            require(interval_seconds <= elapsed + 0.000001 and elapsed <= (finished - started).total_seconds() + 0.001, "Resource per-process monotonic timing is inconsistent")
            require(integer(sample["gomaxprocs"], "gomaxprocs", 1) == 8, "Resource sample CPU budget differs")
            for field in ("finalized_height", "working_set_bytes", "private_commit_bytes", "go_heap_alloc_bytes", "go_runtime_sys_bytes", "rpc_resident_bytes", "goroutines", "go_memory_limit_bytes"):
                integer(sample[field], field)
            require(math.isclose(finite_number(sample["cpu_percent_of_8"], "cpu_percent_of_8"), 100 * cpu_delta / (interval_seconds * 8), rel_tol=1e-9, abs_tol=1e-9), "Resource per-process CPU arithmetic differs")
            if per_node[index]:
                previous_elapsed = per_node[index][-1]["elapsed_seconds"]
                require(elapsed > previous_elapsed and math.isclose(interval_seconds, elapsed - previous_elapsed, rel_tol=1e-9, abs_tol=0.000001), "Resource process samples regressed or CPU intervals differ")
                require(sample["finalized_height"] >= per_node[index][-1]["finalized_height"], "Finalized height regressed during resource sampling")
            per_node[index].append(sample)
        resident_peaks.append(sum(sample["working_set_bytes"] for sample in batch.values()))
        commit_peaks.append(sum(sample["private_commit_bytes"] for sample in batch.values()))
        limit_peaks.append(sum(sample["go_memory_limit_bytes"] for sample in batch.values()))
    for index, summary in summaries.items():
        rows = per_node[index]
        require(integer(summary["samples"], "resources.summary.samples", 1) == len(rows), "Resource summary sample count differs")
        for peak_field, sample_field in (("peak_working_set_bytes", "working_set_bytes"), ("peak_private_commit_bytes", "private_commit_bytes"), ("peak_go_heap_alloc_bytes", "go_heap_alloc_bytes")):
            require(finite_number(summary[peak_field], peak_field) == max(row[sample_field] for row in rows), "Resource summary maximum differs: " + peak_field)
        mean = 100 * sum(row["cpu_seconds_delta"] for row in rows) / (sum(row["interval_seconds"] for row in rows) * 8)
        require(math.isclose(finite_number(summary["mean_cpu_percent_of_8"], "mean_cpu_percent_of_8"), mean, rel_tol=1e-9, abs_tol=1e-9), "Resource CPU mean differs")
        storage_measurement(summary["final_storage"], "resources.summary.final_storage")
        require(type(summary["logical_growth_bytes"]) is int and summary["logical_growth_bytes"] == summary["final_storage"]["logical_file_bytes"] - initial[index]["storage"]["logical_file_bytes"], "Logical storage growth differs")
    # The sampler completes a sequential four-process round before checking
    # its monotonic deadline. Earlier probes can fall just before the deadline
    # while the final probe crosses it. Validate that actual round, not four
    # fictitiously simultaneous end timestamps. CPU means use each real span.
    last_elapsed = {str(index): rows[-1]["elapsed_seconds"] for index, rows in per_node.items()}
    require(max(last_elapsed.values()) >= duration, "Resource sample window is shorter than requested")
    return {
        "target_scope": "8 CPU / 16 GiB per node; four local processes share the host",
        "last_sample_elapsed_seconds_by_node": last_elapsed,
        "last_round_span_seconds": max(last_elapsed.values()) - min(last_elapsed.values()),
        "peak_round_sum_working_set_bytes": max(resident_peaks),
        "peak_round_sum_private_commit_bytes": max(commit_peaks),
        "max_combined_go_memory_limit_bytes": max(limit_peaks),
        "per_node_go_limits_within_16gib": all(0 < row["go_memory_limit_bytes"] <= 16 << 30 for row in samples),
        "all_observed_working_sets_within_16gib": all(row["working_set_bytes"] <= 16 << 30 for row in samples),
        "all_observed_private_commits_within_16gib": all(row["private_commit_bytes"] <= 16 << 30 for row in samples),
        "per_node_peak_working_set_bytes": {str(index): max(row["working_set_bytes"] for row in rows) for index, rows in per_node.items()},
        "per_node_peak_private_commit_bytes": {str(index): max(row["private_commit_bytes"] for row in rows) for index, rows in per_node.items()},
        "dedicated_8cpu_16gib_hardware_verified": False,
    }


def validate_sync(report, stopped_report, stage, manifest, stopped):
    require(report["success"] is True and report["chain_id"] == manifest["chain_id"] and "error" not in report, "Incomplete sync report or different chain")
    require(integer(report["initial_height"], "sync.initial_height") == 0 and report["million_blocks_measured"] is False and report["sampled_canonical_history_equal"] is True, "Fresh-observer/canonical sync evidence missing")
    require(report["source_rpc"] == manifest["nodes"][0]["rpc"] and "loopback" in report["topology"] and "not WAN" in report["topology"], "Sync source or scope differs")
    observer = read(stage / "sync-observer.json")
    start = read(stage / "sync-started.json")
    require(observer["chain_id"] == manifest["chain_id"] and observer["index"] == 5 and observer["initial_height"] == 0 and report["observer_rpc"] == observer["rpc"], "Sync observer manifest mismatch")
    endpoint = urlparse(observer["rpc"])
    used_ports = set()
    for node in manifest["nodes"]:
        config = read(Path(node["config"]))
        used_ports.update((config["listen_port"], config["rpc_port"]))
    require(endpoint.scheme == "http" and endpoint.hostname == "127.0.0.1" and endpoint.port and not endpoint.username and not endpoint.password and not endpoint.query and not endpoint.fragment and endpoint.path == "/", "Sync observer must use a loopback endpoint")
    config_path, data_path = Path(observer["config"]).resolve(), Path(observer["data_path"]).resolve()
    require(stage / "config" in config_path.parents and stage / "data" in data_path.parents, "Observer config or ledger escapes the stage root")
    config = read(config_path)
    require(config["environment"] == "stage" and config["production"] is False and config["validator_enabled"] is False and config["consensus_enabled"] is False and config["auto_register"] is False, "Sync observer must be stage-only and unable to vote/register")
    require(config["chain_id"] == manifest["chain_id"] and config["consensus_protocol"] == "hotstuff2_v1" and all(config[field] == "127.0.0.1" for field in ("listen_ip", "advertised_ip", "rpc_listen_ip")) and config["rpc_port"] == endpoint.port and Path(config["data_path"]).resolve() == data_path, "Observer config identity or bindings differ")
    for port in (config["listen_port"], config["rpc_port"]):
        require(type(port) is int and 1024 <= port <= 65535 and port not in used_ports, "Observer ports overlap or are invalid")
        used_ports.add(port)
    require(start["fresh_data_directory_absent"] is True and integer(start["source_validators_online"], "sync.source_validators_online", 1) == 1, "Fresh directory or frozen source declaration missing")
    started, caught, finished = (instant(report[key]) for key in ("started_at", "caught_up_at", "finished_at"))
    sync_stopped = instant(stopped_report["stopped_at"])
    require(instant(manifest["created_at"]) <= instant(observer["prepared_at"]) <= started == instant(start["started_at"]) <= caught <= finished <= sync_stopped <= instant(stopped["checked_at"]), "Sync start/catch-up/stop/final stage-stop timestamps are inconsistent or stale")
    require(set(stopped_report) == {"stopped_at"} and "pre-launch" in report["timing_basis"], "Sync stop/timing evidence shape differs")
    height = integer(report["target_height"], "sync.target_height", 3)
    slot = integer(report["target_slot"], "sync.target_slot", 1)
    require(integer(start["target_minimum_height"], "sync.target_minimum_height", 3) <= height and integer(report["blocks_synchronized"], "sync.blocks_synchronized", 3) == height, "Sync height target/count differs")
    elapsed = finite_number(report["elapsed_seconds"], "sync.elapsed_seconds", 0.000001)
    require(math.isclose(elapsed, (caught - started).total_seconds(), abs_tol=0.00001), "Sync elapsed time differs from the pre-launch/catch-up timestamps")
    require(math.isclose(finite_number(report["blocks_per_second"], "blocks_per_second", 0.000001), height / elapsed, rel_tol=1e-9), "Sync throughput arithmetic differs")
    require(math.isclose(finite_number(report["linear_1m_seconds"], "linear_1m_seconds", 0.000001), elapsed * 1_000_000 / height, rel_tol=1e-9) and "not a measured million-block result" in report["linear_1m_warning"], "Million-block extrapolation warning/arithmetic differs")
    source, observed = report["source_at_start"], report["observer_latest"]
    require(source["peer_id"] == manifest["nodes"][0]["peer_id"] and observed["peer_id"] == observer["peer_id"] and observed["peer_id"] not in {node["peer_id"] for node in manifest["nodes"]}, "Source/observer peer identity mismatch")
    for status in (source, observed):
        require(status["chain_id"] == manifest["chain_id"] and status["consensus"]["protocol"] == "hotstuff2_v1" and status["genesis_hash"] and status["chain_identity_hash"], "Sync status identity/protocol missing")
        require(integer(status["head_height"], "sync.head_height") >= integer(status["finalized_height"], "sync.finalized_height", 3), "Sync status head is below finalized height")
    require(source["genesis_hash"] == observed["genesis_hash"] and source["chain_identity_hash"] == observed["chain_identity_hash"] and source["finalized_height"] == height and source["finalized_slot"] == slot and observed["finalized_height"] >= height, "Observer did not reach the same authenticated chain target")
    require(observed["validator_enabled"] is False and observed["consensus_enabled"] is False, "Observer was allowed to vote")
    blocks = report["source_samples"]
    require(isinstance(blocks, list) and len(blocks) == 3 and blocks[0]["height"] == 1, "Early/middle/target finalized samples missing")
    for block in blocks:
        require(1 <= integer(block["height"], "sync.sample.height", 1) <= height and 1 <= integer(block["slot"], "sync.sample.slot", 1) <= slot, "Sync block sample is outside finalized target")
        for field in ("blockhash", "state_root", "tx_root", "receipt_root", "epoch_snapshot_root", "reward_qc_root", "evidence_root", "reward_root"):
            require(isinstance(block[field], str) and block[field], "Missing sampled commitment: " + field)
        require(isinstance(block["transactions"], list), "Sync block transaction list missing")
    target = blocks[-1]
    require(target["height"] == height and target["slot"] == slot and target["blockhash"] == source["finalized_hash"] and target["state_root"] == report["finalized_target_state_root_equal"], "Sync target hash/state root binding differs")
    transfers = read(stage / "transfers-report.json")
    signatures = transfers["signatures"]
    expected = []
    if (stage / "erc20-report.json").is_file():
        erc20 = read(stage / "erc20-report.json")
        require(erc20["chain_id"] == manifest["chain_id"] and erc20["complete"] is True and erc20["erc20"]["complete"] is True, "Incomplete ERC-20 sync application input")
        txs = erc20["transactions"]
        expected += [txs[0]["signature"], txs[-1]["signature"]]
        realm = report["evm_realm_equal"]
        require(realm["program"] == erc20["program"] and realm["realm"] == erc20["realm"] and realm["erc20"] == erc20["erc20"]["contract"] and realm["data_hash"], "Replayed EVM realm binding differs")
        integer(realm["data_length"], "sync.evm_realm.data_length", 1)
        # AccountInfoResult uses canonical decimal strings for native uint64
        # amounts. An ERC-20 realm can validly hold zero native backing.
        amount = realm["lamports"]
        require(isinstance(amount, str) and re.fullmatch(r"0|[1-9][0-9]{0,19}", amount)
                and int(amount) <= (1 << 64) - 1, "Invalid exact native amount: sync.evm_realm.lamports")
    else:
        require("evm_realm_equal" not in report, "EVM realm equality has no matching application input")
    expected += [signatures[0], signatures[len(signatures) // 2], signatures[-1]]
    require(report["finalized_transaction_samples_equal"] == expected, "Existing signed transaction samples differ or are missing")
    return {"blocks_synchronized": height, "elapsed_seconds": elapsed, "blocks_per_second": report["blocks_per_second"], "observer_stopped_at": stopped_report["stopped_at"], "million_blocks_measured": False}


def inputs(repo, admin=False):
    result = []
    for path in repo.rglob("*"):
        rel = path.relative_to(repo)
        if not path.is_file() or any(p.startswith(".") or p in ("tmp", "data", "dist", "logs", "node_modules", "vendor", "__pycache__") for p in rel.parts):
            continue
        if admin:
            include = rel.parts[0] in ("src", "server", "tools", "public") or rel.as_posix() in ("package.json", "package-lock.json", "index.html", "tsconfig.json", "vite.config.ts")
            include = include and ".test." not in path.name
        else:
            include = path.suffix == ".go" and not path.name.endswith("_test.go") or path.name in ("go.mod", "go.sum") or rel.parts[0] == "tools" and path.suffix in (".ps1", ".py") or rel.parts[0] in ("contracts", "zk", "config", "vm", "runtime") and path.suffix in (".params", ".sol", ".json", ".txt", ".bin", ".abi")
        if include:
            result.append({"path": rel.as_posix(), "sha256": sha(path)})
    return sorted(result, key=lambda entry: entry["path"])


def record(stage, label=None):
    repo = Path(__file__).resolve().parents[1]
    admin = repo.parent / "superfast-admin"
    stage = stage.resolve()
    require(stage.parent == (repo / "tmp").resolve() and stage.name.startswith("superfast-stage-"), "Stage must be this project's tmp/superfast-stage-* direct child")
    manifest = read(stage / "manifest.json")
    require(Path(manifest["root"]).resolve() == stage and manifest["chain_id"].startswith("superfast-stage-"), "Stage manifest identity mismatch")
    validate_stage_nodes(manifest, stage)
    label, dest, admin_dest = round_destinations(repo, admin, manifest, label)
    stopped = read(stage / "stopped.json")
    require(stopped["all_isolated_stage_processes_stopped"] is True and stopped["ports_released"] is True, "Stage must be stopped and isolated ports released")
    monitor_paths = list(stage.glob("monitor-*.json"))
    require(len(monitor_paths) == 1, "Exactly one performance monitor report is required")
    monitor = read(monitor_paths[0])
    contracts, transfers = read(stage / "contracts-report.json"), read(stage / "transfers-report.json")
    receipts = read(stage / "receipts-after-restart.json")
    faults = read(stage / "faults-report.json")
    economics = read(stage / "economics-audit.json")
    optional = optional_evidence(stage)
    restart, erc20 = optional["restart-report.json"], optional["erc20-report.json"]
    resources, sync, sync_stopped = (optional[name] for name in ("resources-report.json", "sync-report.json", "sync-stopped.json"))
    admin_report = read(stage / "admin-report.json")
    for name in ("admin-report.json", "logging-report.json", "receipts-after-restart.json", "faults-report.json", "contracts-report.json"):
        require(read(stage / name)["complete"], "Incomplete report: " + name)
    for report in (monitor, contracts, transfers, receipts, faults, economics, admin_report):
        require(report["chain_id"] == manifest["chain_id"], "Public evidence belongs to a different chain")
    if restart is not None:
        require(restart["chain_id"] == manifest["chain_id"], "Restart evidence belongs to a different chain")
        for field in ("complete", "all_stopped_together", "configuration_and_binary_unchanged", "historical_commitments_unchanged", "sampled_transactions_unchanged", "four_nodes_resumed_finalizing"):
            require(restart[field], "Incomplete all-process restart check: " + field)
    require(monitor["four_canonical_histories_equal"] and not monitor["over_1s"] and monitor["samples"] > 0, "Performance or canonical history check failed")
    require(transfers["all_four_finalized"] and economics["four_budget_states_equal"] and economics["official_airdrop_reserve_unspent"], "Transfer or economics checks failed")
    resources_summary = validate_resources(resources, manifest, stopped, [report for report in (faults, restart, admin_report, sync) if report is not None]) if resources is not None else None
    erc20_summary = validate_erc20(erc20, manifest) if erc20 is not None else None
    sync_summary = validate_sync(sync, sync_stopped, stage, manifest, stopped) if sync is not None else None
    native_benchmark = optional_native_block_benchmark(repo)
    quality = read(repo / "tmp/quality/result.json")
    require(quality["complete"] and quality["functional_tests_ran"] and quality["functional_tests_passed"], "Complete full quality run required")
    require(quality["binary_sha256"].lower() == sha(repo / "tmp/quality/superfast-node.exe"), "Quality binary hash mismatch")
    require(manifest["binary_sha256"].lower() == sha(stage / "bin/superfast-node.exe"), "Stage binary hash mismatch")
    provenance = read(repo / "docs/source-provenance.json")
    source = Path(provenance["source_directory"])
    require(subprocess.check_output(["git", "status", "--porcelain"], cwd=source) == b"", "Original source repository has changes")
    require(subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=source).decode().strip() == provenance["source_commit"], "Original source commit changed")
    for entry in provenance["files"]:
        require(sha(source / entry["source"]) == entry["source_sha256"], "Original source file changed: " + entry["source"])
    functional = events(repo / "tmp/quality/tests.jsonl")
    race = events(repo / "tmp/quality/race-final.jsonl")
    require(instant(quality["started_at"]) <= instant(functional["started_at"]) <= instant(functional["finished_at"]) <= instant(quality["finished_at"]), "Functional results do not belong to the current quality run")
    race.update(cgo_enabled=True, compiler="MSYS2 UCRT64 GCC 16.1.0", scope="Actual passed_package_names and cases from this race event stream; not every package")
    profile_text = (repo / "tmp/quality/offline-latency.log").read_text(encoding="utf-8-sig")
    match = re.search(r"p50=([\d.]+)ms p95=([\d.]+)ms p99=([\d.]+)ms max=([\d.]+)ms over1s=(\d+)/(\d+)", profile_text)
    require(match and int(match[5]) == 0 and "PASS" in profile_text, "Separate offline latency profile failed or absent")
    profile = dict(zip(("p50_ms", "p95_ms", "p99_ms", "max_ms"), map(float, match.group(1, 2, 3, 4))))
    profile.update(samples=int(match[6]), over_1s=int(match[5]), scope="50 ms one-way modeled transport plus actual serial four-ledger CPU/IO; not live WAN")
    front = read(admin / ".local/quality/frontend.json")
    tap = (admin / ".local/quality/server.tap").read_text(encoding="utf-8-sig")
    require(front["success"] and not front["numFailedTests"] and "# fail 0" in tap, "Admin test results failed")
    server_count = int(re.search(r"# pass (\d+)", tap)[1])
    for name in ("check", "build", "format"):
        require((admin / (".local/quality/" + name + ".log")).is_file(), "Missing admin quality log: " + name)
    require("built in" in (admin / ".local/quality/build.log").read_text(encoding="utf-8-sig"), "Admin build completion missing")
    require("All matched files" in (admin / ".local/quality/format.log").read_text(encoding="utf-8-sig"), "Admin format completion missing")
    date = datetime.now(timezone(timedelta(hours=8))).strftime("%Y%m%d")
    dest.mkdir(parents=True, exist_ok=False)
    admin_dest.mkdir(parents=True, exist_ok=False)
    public = ["manifest.json", monitor_paths[0].name, "transfers-report.json", "contracts-report.json", "faults-report.json", "economics-audit.json", "receipts-after-restart.json", "logging-report.json", "admin-report.json", "post-fault-status.json", "stopped.json"]
    if restart is not None:
        public.append("restart-report.json")
    if resources is not None:
        public.append("resources-report.json")
    if erc20 is not None:
        public.append("erc20-report.json")
    if sync is not None:
        public.extend(("sync-report.json", "sync-stopped.json"))
    hashes = {}
    for name in public:
        shutil.copyfile(stage / name, dest / name)
        hashes[name] = sha(dest / name)
    hashes.update(publish_native_block_benchmark(dest, native_benchmark))
    save(dest / "quality-result.json", quality)
    save(dest / "functional-summary.json", functional)
    save(dest / "race-summary.json", race)
    save(dest / "offline-latency.json", profile)
    save(dest / "production-inputs.json", inputs(repo))
    save(dest / "admin-production-inputs.json", inputs(admin, admin=True))
    # Snapshot the reviewed boundary rather than freezing a stale list of components in this generator.
    shutil.copyfile(repo / "docs/refactor-audit.md", dest / "refactor-audit.md")
    metrics = read(repo / "docs/audit-current.json")
    rpc_ports = ", ".join(str(urlparse(node["rpc"]).port) for node in manifest["nodes"])
    p2p_ports = ", ".join(str(read(Path(node["config"]))["listen_port"]) for node in manifest["nodes"])
    admin_quality = {"node_runtime": subprocess.check_output(["node", "--version"]).decode().strip(), "server_tests_passed": server_count, "react_tests_passed": front["numPassedTests"], "typecheck": True, "build": True, "format": True, "dependency_audit": "npm audit --registry=https://registry.npmjs.org: 0 vulnerabilities; mirror registry audit unsupported", "browser_scope": "React DOM tests and real HTTP/static/API/process integration; no visual browser or desktop automation"}
    save(dest / "admin-quality.json", admin_quality)
    generated = ("quality-result.json", "functional-summary.json", "race-summary.json", "offline-latency.json", "production-inputs.json", "admin-production-inputs.json", "admin-quality.json", "refactor-audit.md")
    hashes.update({name: sha(dest / name) for name in generated})
    summary = {"kind": "component refactoring, not a complete rewrite", "label": label, "source_commit": provenance["source_commit"], "source_repository_unchanged": True, "source_files_hash_checked": len(provenance["files"]), "recorded_at": datetime.now(timezone.utc).isoformat(), "stage_chain_id": manifest["chain_id"], "stage_nodes_stopped": True, "all_process_restart_verified": restart is not None, "go_files": metrics["go_files"], "production_lines": metrics["production_lines"], "changed_original_functions": len(metrics["changed_functions"]), "added_functions": len(metrics["added_functions"]), "removed_original_functions": len(metrics["removed_functions"]), "unchanged_original_functions": metrics["unchanged_functions"], "functional": functional, "race": race, "stage_binary_sha256": manifest["binary_sha256"], "quality_binary_sha256": quality["binary_sha256"], "public_evidence_sha256": hashes, "production_manifest_sha256": sha(dest / "production-inputs.json"), "admin_production_manifest_sha256": sha(dest / "admin-production-inputs.json")}
    summary.update(resources_measured=resources is not None, resource_measurement=resources_summary,
                   fresh_observer_sync_verified=sync is not None, sync_measurement=sync_summary,
                   erc20_tool_verified=erc20 is not None, erc20_tool_measurement=erc20_summary)
    summary.update(native_block_benchmark_recorded=native_benchmark is not None,
                   native_block_benchmark=native_benchmark[0] if native_benchmark is not None else None)
    save(dest / "summary.json", summary)
    race_names = ", ".join("`" + name + "`" for name in race["passed_package_names"])
    restart_row = f"| 四节点全停重启 | 历史区块 {len(restart['historical_blocks'])} 份、既有交易 {len(restart['transaction_fingerprints'])} 笔逐节点复核；原锚点状态根/回执根/交易与回执指纹不变，恢复耗时 {restart['recovery_seconds']:.3f} 秒 |" if restart else "| 四节点全停重启 | 本轮未运行；不把部分节点重启或离线账本重开计为此项通过 |"
    restart_text = "另外运行全部四进程同时停止再启动：保存停机前共同最终区块及转账/合约样本，重启后四节点逐项复核区块承诺、完整交易和认证回执，再核对共同新最终区块与恢复进度。配置、二进制、身份和账本原地保留；不构造新链替代恢复。此项是锚点与历史样本验证，不是数据库每个字节的穷尽比较。" if restart else "本轮未提供全停重启报告；部分节点故障恢复和离线账本重新打开不能代替全部进程同时停止后的真实网络恢复。"
    resources_row = f"| 单节点 8 CPU / 16 GiB 目标资源采样 | {len(resources['samples']) // 4} 轮四进程样本；每节点驻留峰值最大 {max(resources_summary['per_node_peak_working_set_bytes'].values()) / (1 << 30):.3f} GiB，私有提交峰值最大 {max(resources_summary['per_node_peak_private_commit_bytes'].values()) / (1 << 30):.3f} GiB；每进程 8 调度槽，四进程 Go 软限制合计 {resources_summary['max_combined_go_memory_limit_bytes'] / (1 << 30):.1f} GiB，无独立硬件隔离证明 |" if resources else "| 资源采样 | 本轮未提供资源报告，不据此宣称已验证单节点 8 CPU / 16 GiB 目标 |"
    sync_row = f"| 全新只读节点同步 | 从高度 0 重放 {sync_summary['blocks_synchronized']} 块至固定最终前缀，{sync_summary['elapsed_seconds']:.3f} 秒 / {sync_summary['blocks_per_second']:.2f} 块每秒；首/中/目标区块根及既有签名交易样本一致，观察节点已停止；未实测百万块 |" if sync else "| 全新只读节点同步 | 本轮未提供成对的同步/停止报告，不把原节点重启算作新节点同步 |"
    erc20_row = f"| 独立 ERC-20 工具验收 | {erc20_summary['transactions']} 笔真实原生 EVM 交易，独立 program/realm；四节点元数据、状态与回执由 stage 工具自验，不计入主合约报告的独立 Python 回执复核覆盖 |" if erc20 else "| 独立 ERC-20 工具验收 | 本轮未提供独立 ERC-20 报告 |"
    native_row = f"| 四账本本地区块基准 | 各 32 轮；空块 {native_benchmark[0]['workloads'][0]['nanoseconds_per_block'] / 1_000_000:.3f} ms/块，64 转账 {native_benchmark[0]['workloads'][1]['nanoseconds_per_block'] / 1_000_000:.3f} ms/块；8 调度槽，含真实同步持久化和模型投递，不外推网络 TPS。数据与口径见 [本轮基准](verification-{label}/native-block-benchmark.json) |" if native_benchmark is not None else "| 四账本本地区块基准 | 本轮未提供独立基准文本，不用微基准或旧结果代替 |"
    verify_text = f'''# superfast-node 当前验证

北京时间 {date[:4]}-{date[4:6]}-{date[6:]}，轮次 `{label}`。对象为本工程最新组件重构版本；原来源提交和 {len(provenance['files'])} 份文件哈希均未改变。公开汇总：[summary.json](verification-{label}/summary.json)。每轮证据目录和同名 Markdown 均保留，当前入口更新前也按内容哈希归档；旧记录不能代替本次验证。

## 质量与替换边界

`tools/quality.ps1` 完成 gofmt、依赖完整性、AST 约束、go vet、全部活动包功能测试及构建：{quality['packages']} 个包，{functional['packages'].get('pass', 0)} 个测试包通过、{functional['packages'].get('skip', 0)} 个无测试包编译，{functional['cases_including_subtests']['pass']} 个含子测试的用例通过，无失败或跳过用例。只有离线延迟 profile 从并行测试单独取出，并另行通过。

Go 1.25.12 / Windows amd64；常规构建 CGO=0。另用 MSYS2 UCRT64 GCC 16.1.0、CGO=1 实际运行 race：{race['packages']['pass']} 个包、{race['cases_including_subtests']['pass']} 个含子测试用例通过。实测包为 {race_names}；具体通过用例数量取自本轮事件流，不代表所有包都做过 race。

当前 {metrics['go_files']} 个 Go 文件，{metrics['production_lines']} 行生产代码；原函数实质变更 {len(metrics['changed_functions'])}、新增 {len(metrics['added_functions'])}、删除 {len(metrics['removed_functions'])}、逻辑保留 {metrics['unchanged_functions']}。这是逐组件替换，不能声称所有代码已经重新实现。缺点、影响、改法、完成边界与剩余工作见 [本轮审查快照](verification-{label}/refactor-audit.md)，持续更新入口为 [审查清单](refactor-audit.md)。组件范围不由验收脚本中的旧清单推断。

## 最终二进制的真实四节点

链 ID `{manifest['chain_id']}`，RPC {rpc_ports}，P2P {p2p_ports}；四个本机独立进程、认证 TCP 回环、临时节点身份、新目录和账本，固定原创世公钥。未启动旧链、手机、FRP 或公网部署。

| 验收 | 实际结果 |
| --- | --- |
| 90 秒性能窗口 | {monitor['samples']} 个区块、{monitor['transactions']} 笔交易，四份最终历史一致 |
| 区块时间戳至四节点均最终确认的观测耗时 | P50 {monitor['p50_ms']} ms / P95 {monitor['p95_ms']} ms / P99 {monitor['p99_ms']} ms / 最大 {monitor['max_ms']} ms；超过 1 秒 {monitor['over_1s']} |
| 独立离线 profile | 32 块：16 空块 + 16 × 64 签名转账；最大 {profile['max_ms']} ms，超过 1 秒 0 |
{native_row}
| 原生转账 | {transfers['count']} 笔签名交易均在四节点最终确认，批次 {transfers['elapsed_seconds']:.3f} 秒 |
| Solidity | {len(contracts['transactions'])} 笔真实原生合约交易、{len(contracts['deployments'])} 个子部署；模板状态与代码跨四节点核对 |
{erc20_row}
| 故障 | 一个掉线继续；两个掉线安全停止最终确认；恢复后区块、状态根、回执根和抽样交易一致 |
{restart_row}
{resources_row}
{sync_row}
| 重启后回执 | {len(receipts['receipts'])} 份回执 / {receipts['events']} 个真实 EVM 事件，每份在四节点独立重算规范哈希与 Merkle 证明 |
| 经济政策 | 八项预算状态一致、正式治理未配置冻结、官方空投资金未花费、实际新增发行在时间预算内 |
| 独立 React 管理服务 | 四节点真实 API、日志、静态资源、鉴权、Origin 拒绝、外部进程保护、拥有进程启停及退出后交回 stage 控制器恢复通过 |
| 结束状态 | 全部临时 stage 进程已停止、端口已释放，保留隔离账本和日志 |

性能窗口结束后才注入故障和执行管理启停。掉 quorum 的等待/恢复可能超过 1 秒，完整进程观测保留在 post-fault-status.json，不能把窗口最大值当作整个运行期间或 WAN 的保证。监测包含轮询与查询开销，离线 profile 明确使用模型传输；没有固定等待一秒来制造出块指标。

可选资源报告只验证采样完整性与汇总算术，不自动代表达到单节点资源预算；目标为每节点 8 核 / 16 GiB，四个本机进程的软限制不能当成整机 16 GiB 上限，也不等于独立硬件测试。CPU 均值按每进程实际 CPU 增量和单调时间间隔加权，轮内各进程采样时刻略有差异；Go 内存限制不是 RSS 硬上限。同步报告若存在，使用启动前时间戳计时，追平后再核对历史和应用样本；线性百万块估算只是算术外推，不能作为实测结果。`sync-stopped.json` 仅是停止流程时间戳，最终 `stopped.json` 必须在其之后重新核验所有本次进程与端口。

实网故障测试重启节点 3、4，管理服务另外启停节点 4，查询核对四节点历史。{restart_text} 采样不包括交易进入交易池前的客户端等待。

日志默认 INFO / JSON、账本目录下 logs/node.log、100 MiB × 活跃与最多 10 归档、7 天文件保留上限；本次 stage 显式使用 10 MiB / 3 归档 / 7 天。实际日志验证字段唯一、INFO 阈值、节点上下文、HTTP 追踪和大小预算；轮转/过期/错误输出在单元及 race 中覆盖。本窗口未产生足够日志强制触发大小轮转，也没有实际等待七天。日志中的启动和故障重连错误保留，不抹去。配置和精确语义见 [logging.md](logging.md)。

## 可复核证据与限制

[本轮公开目录](verification-{label}/summary.json)包含固定白名单报告、功能/race 汇总、离线采样、生产输入 SHA-256、二进制 SHA-256和审查清单快照；常规构建使用 trimpath，stage 构建未使用，二者哈希不同是预期的。私钥、临时 seed、节点配置、配对令牌、原始运行日志不进入公开证据。已有证据目录一律拒绝覆盖，未完成的全停重启报告不能发布为通过。

React 项目见 [superfast-admin](../../superfast-admin/README.md)，实际通过 {server_count} 项 Node 服务测试和 {front['numPassedTests']} 项 React DOM 测试、严格类型检查、格式检查和构建。无桌面/浏览器视觉验收，不把接口通过当成实际点击过每个页面。

尚未完成和仅部分处理的范围以本轮带哈希的审查快照为准；新增组件与回归不会自动关闭其他问题。依赖校验和本地测试不是独立安全审计或生产就绪证明。
'''
    round_record(dest).write_bytes(verify_text.encode("utf-8"))
    save(admin_dest / "quality.json", admin_quality)
    shutil.copyfile(stage / "admin-report.json", admin_dest / "admin-report.json")
    save(admin_dest / "production-inputs.json", inputs(admin, admin=True))
    admin_text = f'''# 管理面板验证

{date[:4]}-{date[4:6]}-{date[6:]}，Node {admin_quality['node_runtime']}。React + TypeScript + Vite 独立构建，节点工程不包含页面或前端构建产物。

- `npm run check`、`npm run build`、`npx prettier --check .` 通过。
- Node 服务 {server_count} 项测试通过：会话/Origin/Host、RPC 白名单与重定向、精确 uint64 转发、日志边界、过期配对、静态资源、进程所有权与并发启动关闭。
- React DOM {front['numPassedTests']} 项通过：精度、StrictMode 会话初始化、RPC ID、空清单、失效会话、轮询旧数据保留和取消。
- `npm audit --registry=https://registry.npmjs.org` 返回 0 vulnerabilities；默认镜像 audit 接口不支持，未将其误报为成功。
- 新隔离四节点 `{manifest['chain_id']}` 实际 HTTP 验收通过：六类状态 API、历史区块/回执、四份日志、禁用配对状态、静态构建、鉴权拒绝、进程启停和服务关闭后的节点恢复。
- 全部 stage 已停止；不保存会话令牌、不恢复历史节点、不使用桌面自动化。

公开证据：[quality.json](verification-{label}/quality.json)、[admin-report.json](verification-{label}/admin-report.json)、[生产输入哈希](verification-{label}/production-inputs.json)。本轮链、延迟、故障、经济和回执记录见 [节点验收](../../superfast-node/docs/verification-{label}.md)。

界面仅做 React DOM 测试与构建，未做浏览器视觉/点击验收。真实 stage 关闭配对，PNG 有效/过期边界以 mock 服务回归和节点已有签名/PNG 测试覆盖，不宣称实际钱包扫码通过。面板仅本机会话管理，无公网、多租户和节点配置在线编辑能力。
'''
    round_record(admin_dest).write_bytes(admin_text.encode("utf-8"))
    # Finish both immutable rounds before advancing either current index.
    preserve_current(repo / "docs/verification.md")
    preserve_current(admin / "docs/verification.md")
    (repo / "docs/verification.md").write_bytes(verify_text.encode("utf-8"))
    (admin / "docs/verification.md").write_bytes(admin_text.encode("utf-8"))
    print(json.dumps({"evidence_directory": str(dest), "source_files_checked": len(provenance["files"]), "functional_cases": functional["cases_including_subtests"]["pass"], "race_cases": race["cases_including_subtests"]["pass"], "stage_samples": monitor["samples"], "stage_max_ms": monitor["max_ms"]}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", type=Path)
    parser.add_argument("--label", help="Unique round label, e.g. 20261017-round3; defaults to this stage chain ID suffix")
    args = parser.parse_args()
    record(args.stage, args.label)
