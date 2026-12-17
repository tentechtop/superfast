"""Read-only CLI refusal gate after the version-matched public enrollment cuts."""
import json
import pathlib
import subprocess
import sys

binary, workspace = sys.argv[1:]
root = pathlib.Path(workspace) / "enrollment_intent_synced"
if not (root / "infra-enrollment-intent-v1").is_file():
    raise RuntimeError("MISSING_ENROLLMENT_TEST_IMAGE")
command = [binary, "-data-dir", str(root), "-listen", "127.0.0.1:0",
           "-network-id", "11" * 32, "-chain-id-le", "22" * 32,
           "-genesis-hash", "33" * 32]
result = subprocess.run(command, capture_output=True, timeout=20, check=False)
if (result.returncode == 0 or result.stdout or
        b"development bootstrap is required for pending enrollment" not in result.stderr):
    raise RuntimeError("PENDING_ENROLLMENT_BYPASS")
print(json.dumps({"result": "passed", "actualExitCode": result.returncode,
                  "expectation": "pending enrollment refuses without bootstrap, no startup ACK"}))
