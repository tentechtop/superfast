"""Independent integer pacemaker-window facts from the written new contract.

Only stdlib runs. Prior C02/C04 weights are fixed inputs, not old model execution.
No new JavaScript implementation/output is read to derive any expected report.
This analyzes declared bounds and assumptions, never real votes or certificates.
"""

from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[3]
CORPUS = Path(__file__).with_name("pacemaker-window-v0.1.json")
CONTRACT = ROOT / "docs/protocol-freeze/pacemaker-window-analysis.md"
OLD_WEIGHTS = ROOT / "tests/models/consensus/configs.json"
STAGES = ("tcEntry", "statusReturn", "proposeToVoter", "vote1Return", "qc1ToVoter", "vote2Return", "decideToVoter")
PREMISES = {"tc": "authenticated_tc_assumed", "leader": "honest_stable_window_assumed",
            "reports": "responsive_status_contents_valid_assumed", "voteSafety": "safe1_admissible_for_responsive_votes_assumed"}


def binding(path: Path) -> dict:
    data = path.read_bytes()
    return {"path": str(path.resolve()), "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def derive(i: dict) -> dict:
    weights = {m["id"]: int(m["weight"]) for m in i["members"]}
    byz, responsive = set(i["byzantine"]), set(i["responsiveHonest"])
    total = sum(weights.values())
    faulty = sum(weights[x] for x in byz)
    if 3 * faulty >= total:
        return {"ok": False, "errorCode": "FAULT_BOUND", "report": None}
    rweight = sum(weights[x] for x in responsive)
    strict_r = 3 * rweight > 2 * total
    leader = i["leader"]
    lb, le, age = int(leader["budget"]), int(leader["epsilon"]), int(leader["entryAge"])
    gate, timeout, deadline = 2 * lb + le, 6 * lb + 3 * le, 6 * lb + 3 * le - age
    deltas = {k: sum(int(v) for v in i["stages"][k].values()) for k in STAGES}
    v1sign = gate + deltas["proposeToVoter"]
    qc1 = v1sign + deltas["vote1Return"]
    v2sign = qc1 + deltas["qc1ToVoter"]
    qc2 = v2sign + deltas["vote2Return"]
    decide = qc2 + deltas["decideToVoter"]
    locals_by_id = {row["id"]: row for row in i["responsiveLocals"]}
    rows = []
    for mid in sorted(responsive):
        if mid == leader["id"]:
            budget, epsilon, entry, status = lb, le, -age, 0
        else:
            given = locals_by_id[mid]
            budget, epsilon, entry = int(given["budget"]), int(given["epsilon"]), int(given["entryOffset"])
            status = entry + deltas["statusReturn"]
        duration = 6 * budget + 3 * epsilon
        stop = entry + duration
        rows.append({"id": mid, "weight": str(weights[mid]), "budget": str(budget), "epsilon": str(epsilon),
            "entryOffset": str(entry), "timeoutDuration": str(duration), "deadline": str(stop),
            "statusUpperBound": str(status), "statusEmissionConservativeUpper": str(status),
            "vote1SignUpperBound": str(v1sign), "vote2SignUpperBound": str(v2sign), "decideUpperBound": str(decide),
            "entryBeforeProposal": entry < gate, "statusBeforeSlowGate": status < gate,
            "statusEmissionBeforeDeadline": status < stop, "vote1BeforeDeadline": v1sign < stop,
            "vote2BeforeDeadline": v2sign < stop, "decideCouldArriveAtOrAfterDeadline": decide >= stop})
    reports_bound = max([0, *(int(row["statusUpperBound"]) for row in rows)])
    first_ids = [row["id"] for row in rows if row["entryBeforeProposal"] and row["vote1BeforeDeadline"]]
    second_ids = [row["id"] for row in rows if row["entryBeforeProposal"] and row["vote2BeforeDeadline"]]
    first_weight, second_weight = sum(weights[x] for x in first_ids), sum(weights[x] for x in second_ids)
    common = all(int(row["budget"]) == lb and int(row["epsilon"]) == le for row in rows)
    dominates = lb >= max(deltas[k] for k in STAGES[:6])
    common_premises = common and dominates and strict_r and age == 0 and all(int(row["entryOffset"]) >= 0 for row in rows if row["id"] != leader["id"])
    all_reports = all(row["statusBeforeSlowGate"] for row in rows)
    all_status = all(row["statusEmissionBeforeDeadline"] for row in rows)
    all_entries = all(row["entryBeforeProposal"] for row in rows)
    all_first = all(row["vote1BeforeDeadline"] for row in rows)
    all_second = all(row["vote2BeforeDeadline"] for row in rows)
    qc2_before = qc2 < deadline
    event_data = [
        ("TC_BROADCAST", 0, "given_origin"),
        ("RESPONSIVE_ENTRY_BOUND", deltas["tcEntry"], "upper_bound"),
        ("STATUS_RETURN_BOUND", reports_bound, "upper_bound"),
        ("SLOW_GATE", gate, "timer_bound"),
        ("PROPOSE_BROADCAST", gate, "conditional_on_model_premises"),
        ("VOTE1_SIGN_BOUND", v1sign, "upper_bound"),
        ("VOTE1_RETURN_BOUND", qc1, "upper_bound"),
        ("QC1_BROADCAST_BOUND", qc1, "upper_bound"),
        ("VOTE2_SIGN_BOUND", v2sign, "upper_bound"),
        ("VOTE2_RETURN_BOUND", qc2, "upper_bound"),
        ("QC2_FORMATION_BOUND", qc2, "upper_bound"),
        ("DECIDE_RETURN_BOUND", decide, "upper_bound"),
    ]
    disclosures = []
    for d in i["disclosures"]:
        mid, at = d["memberID"], int(d["atOffset"])
        disclosures.append({**deepcopy(d), "source": "byzantine" if mid in byz else "responsive_honest" if mid in responsive else "offline_honest",
            "notBeforeSlowGate": at >= gate, "notBeforeQC2Bound": at >= qc2, "creditedToResponsiveWeight": False,
            "certificateVerified": False, "effectOnSafe1Analysed": False})
    report = {"version": "0.1.0", "meaning": "finite_pacemaker_window_analysis", "authority": "none",
        "weights": {"total": str(total), "byzantine": str(faulty), "responsiveHonest": str(rweight),
            "offlineHonest": str(total - faulty - rweight), "strictFaultBound": True,
            "strictResponsiveQuorum": strict_r, "allHonestResponsive": rweight == total - faulty},
        "leader": {"id": leader["id"], "budget": str(lb), "epsilon": str(le), "entryAge": str(age), "entryOffset": str(-age),
            "slowGate": str(gate), "timeoutDuration": str(timeout), "deadline": str(deadline), "qc2UpperBound": str(qc2), "qc2BeforeDeadline": qc2_before},
        "stages": {key: {**deepcopy(i["stages"][key]), "effectiveDelta": str(deltas[key])} for key in STAGES},
        "events": [{"name": name, "atOffset": str(at), "nature": nature} for name, at, nature in event_data],
        "responsive": rows,
        "timelyWeights": {"vote1IDs": first_ids, "vote2IDs": second_ids, "vote1Weight": str(first_weight), "vote2Weight": str(second_weight),
            "vote1StrictQuorum": 3 * first_weight > 2 * total, "vote2StrictQuorum": 3 * second_weight > 2 * total},
        "window": {"responsiveQuorum": strict_r, "allResponsiveReportsByGate": all_reports,
            "allResponsiveStatusEmissionTimely": all_status, "allResponsiveEnteredBeforeProposal": all_entries,
            "allResponsiveVote1Timely": all_first, "allResponsiveVote2Timely": all_second, "leaderQC2BeforeDeadline": qc2_before,
            "commonBudgets": common, "commonBudgetDominatesEffectiveDelta": dominates, "commonSufficientPremises": common_premises,
            "timingSufficient": strict_r and all_reports and all_status and all_entries and all_first and all_second and qc2_before,
            "decideRequiredBeforeTimeout": False, "protocolLivenessProved": False, "authenticationVerified": False, "lateProofsRejectedByAnalysis": False},
        "disclosures": disclosures,
        "limits": {"modelOnly": True, "inputsAreMeasured": False, "fullSetAuthenticated": False,
            "tcStatusSignaturesVerified": False, "safe1Evaluated": False, "allHonestLockReportsGuaranteed": False,
            "hiddenQCAbsenceProved": False, "lateRecoveryIncludedAutomatically": False,
            "budgetGrowthAndGSTDetectionModelled": False, "clockSkewModelled": False,
            "insufficientBoundIsProtocolFailure": False, "validFinalProofMayBeAcceptedAfterExit": True}}
    return {"ok": True, "errorCode": None, "report": report}


def build_cases() -> list[dict]:
    old = json.loads(OLD_WEIGHTS.read_text(encoding="utf-8"))
    profiles = {p["id"]: p for p in old["configurations"]}

    def seed(profile="C02", response=(1, 2, 3), leader=1, delta=100, budget=100, epsilon=1):
        p = profiles[profile]
        stage = {"transport": str(max(0, delta - 3)), "verify": "1" if delta >= 3 else "0",
                 "persist": "1" if delta >= 3 else "0", "process": "1" if delta >= 3 else "0"}
        if delta < 3: stage["transport"] = str(delta)
        return {"members": [{"id": "n" + str(index + 1), "weight": weight} for index, weight in enumerate(p["weights"])],
            "byzantine": ["n" + str(index) for index in p["byzantine"]], "responsiveHonest": ["n" + str(index) for index in response],
            "leader": {"id": "n" + str(leader), "budget": str(budget), "epsilon": str(epsilon), "entryAge": "0"},
            "responsiveLocals": [{"id": "n" + str(index), "budget": str(budget), "epsilon": str(epsilon),
                "entryOffset": str(delta if index == 2 else 0)} for index in response if index != leader],
            "stages": {key: deepcopy(stage) for key in STAGES}, "premises": deepcopy(PREMISES), "disclosures": []}

    cases = []
    def add(cid, input_value):
        cases.append({"id": cid, "input": input_value, "expected": derive(input_value)})
    add("common-b-equals-delta-late-decide", seed())
    add("responsive-quorum-with-offline-honest-denominator", seed(response=(1, 2)))
    add("exact-two-thirds-responsive-not-strict", seed("C04", response=(1, 2)))
    x = seed("C04", response=(1, 2)); x["byzantine"] = ["n3", "n4"]
    add("fault-weight-exact-one-third-outside-premise", x)
    x = seed(); x["leader"]["entryAge"] = "2"
    add("leader-qc2-exact-deadline-no-friendly-tie", x)
    x = seed(); x["leader"]["entryAge"] = "1"
    add("leader-entry-age-one-unit-still-strict", x)
    x = seed(); x["leader"]["entryAge"] = "604"
    add("leader-already-expired-no-timer-reset", x)
    add("common-budget-below-effective-delay", seed(budget=50))
    x = seed(); x["responsiveLocals"][0].update(budget="50", entryOffset="0")
    add("high-weight-local-expiry-loses-timely-quorum", x)
    x = seed(); x["responsiveLocals"][1]["budget"] = "50"
    add("low-weight-local-expiry-quorum-remains-strong-window-insufficient", x)
    x = seed(); x["stages"]["statusReturn"]["transport"] = "98"
    add("status-at-exact-slow-gate-insufficient-ordering", x)
    x = seed(); x["responsiveLocals"][0].update(budget="83", entryOffset="0")
    add("vote2-at-exact-local-deadline-insufficient-ordering", x)
    x = seed(); x["responsiveLocals"][1]["entryOffset"] = "-100"
    add("early-local-entry-budget-not-reset-by-broadcast", x)
    x = seed(); x["stages"]["decideToVoter"]["transport"] = "997"
    add("long-decide-leg-does-not-prevent-qc2-window", x)
    x = seed(response=(1, 2)); x["disclosures"] = [{"kind": "qc1_disclosure", "memberID": "n4", "atOffset": "202"},
        {"kind": "honest_recovery", "memberID": "n3", "atOffset": "1000"}]
    add("late-hidden-qc-and-recovery-not-certified-or-credited", x)
    scale = 2**64; x = seed(delta=scale, budget=scale)
    for member in x["members"]: member["weight"] = str(int(member["weight"]) * scale)
    add("weights-and-time-beyond-u64-exact", x)
    add("zero-leg-mathematical-boundary-not-a-measurement", seed(delta=0, budget=1))
    add("honest-member-majority-with-insufficient-stake", seed(response=(2, 3), leader=2))
    return cases


def anchors(cases: list[dict]) -> None:
    rows = {case["id"]: case["expected"] for case in cases}
    main = rows["common-b-equals-delta-late-decide"]["report"]
    assert main["leader"]["slowGate"] == "201" and main["leader"]["timeoutDuration"] == "603"
    assert main["leader"]["qc2UpperBound"] == "601" and main["window"]["timingSufficient"] is True
    assert main["events"][-1]["atOffset"] == "701" and main["responsive"][-1]["decideCouldArriveAtOrAfterDeadline"] is True
    offline = rows["responsive-quorum-with-offline-honest-denominator"]["report"]
    assert offline["weights"]["total"] == "10" and offline["weights"]["offlineHonest"] == "2"
    assert offline["limits"]["allHonestLockReportsGuaranteed"] is False and offline["limits"]["hiddenQCAbsenceProved"] is False
    assert rows["exact-two-thirds-responsive-not-strict"]["report"]["weights"]["strictResponsiveQuorum"] is False
    assert rows["fault-weight-exact-one-third-outside-premise"]["errorCode"] == "FAULT_BOUND"
    assert rows["leader-qc2-exact-deadline-no-friendly-tie"]["report"]["leader"]["qc2BeforeDeadline"] is False
    low = rows["low-weight-local-expiry-quorum-remains-strong-window-insufficient"]["report"]
    assert low["timelyWeights"]["vote2StrictQuorum"] is True and low["window"]["timingSufficient"] is False


def exclusive(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf-8", newline="\n") as handle:
        handle.write(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def utc() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def main() -> None:
    parser = argparse.ArgumentParser(); parser.add_argument("--generate", action="store_true")
    parser.add_argument("--output", type=Path, required=True); args = parser.parse_args()
    started, clock = utc(), time.perf_counter_ns()
    if args.generate:
        cases = build_cases(); anchors(cases)
        corpus = {"format": "superfast.f1.pacemaker-window-vectors.v1", "version": "0.1.0", "generatedAtUtc": utc(),
            "sourceInputs": [binding(CONTRACT), binding(OLD_WEIGHTS), binding(ROOT / "docs/protocol-freeze/consensus-state-machine.md"),
                binding(ROOT / "docs/protocol-freeze/consensus-source-map.md")], "cases": cases}
        exclusive(CORPUS, corpus)
    else:
        corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
    for case in corpus["cases"]:
        original = deepcopy(case["input"]); assert derive(case["input"]) == case["expected"]
        assert original == case["input"]
    anchors(corpus["cases"])
    report = {"format": "superfast.f1.pacemaker-window-reference.v1", "status": "passed", "startedAtUtc": started,
        "completedAtUtc": utc(), "durationNs": str(time.perf_counter_ns() - clock),
        "counts": {"cases": len(corpus["cases"]), "completeReports": 17, "faultPremiseRefusals": 1, "literalAssertions": 9},
        "bindings": [binding(Path(__file__)), binding(CORPUS), *corpus["sourceInputs"]],
        "runtime": {"python": sys.version, "executable": sys.executable, "executableBinding": binding(Path(sys.executable))},
        "scope": {"newJSRead": False, "newJSExecuted": False, "oldModelsOrSuitesExecuted": False,
            "realMessagesOrClocksMeasured": False, "qcOrFinalProofVerified": False, "wholeProtocolLivenessProved": False}}
    exclusive(args.output.resolve(), report)
    print(json.dumps({"status": "passed", "counts": report["counts"], "corpusSha256": binding(CORPUS)["sha256"]}))


if __name__ == "__main__":
    main()
