"""Observe the current AppFrame source map and the APK's actual Hermes bytes."""

import argparse
import hashlib
import json
from pathlib import Path
import zipfile

parser = argparse.ArgumentParser()
parser.add_argument("product", choices=("wallet", "admin"))
parser.add_argument("architecture", choices=("arm64-v8a", "x86_64"))
arguments = parser.parse_args()
evidence_directory = Path(__file__).resolve().parent
workspace = evidence_directory.parents[3]
application = workspace / ("superfast-" + arguments.product)
generated = application / "android/app/build/generated"
source_map_path = generated / "sourcemaps/react/preview/index.android.bundle.map"
source_map = json.loads(source_map_path.read_text(encoding="utf-8"))
source_index = next(
    index
    for index, name in enumerate(source_map["sources"])
    if name.replace("\\", "/").endswith("/packages/wallet-ui/src/AppFrame.tsx")
)
mapped_source = source_map["sourcesContent"][source_index].replace("\r\n", "\n")
current_source = (workspace / "packages/wallet-ui/src/AppFrame.tsx").read_text(
    encoding="utf-8"
).replace("\r\n", "\n")
artifact_name = (
    "superfast-" + arguments.product + "-0.0.1-preview-" + arguments.architecture + ".apk"
)
artifact_path = workspace / ".build/releases" / artifact_name
receipt = json.loads(Path(str(artifact_path) + ".json").read_text(encoding="utf-8-sig"))
artifact_sha256 = hashlib.sha256(artifact_path.read_bytes()).hexdigest()
with zipfile.ZipFile(artifact_path) as artifact:
    packed_bytecode = artifact.read("assets/index.android.bundle")
generated_bytecode = (generated / "assets/react/preview/index.android.bundle").read_bytes()
checks = {
    "currentSourceMatchesMappedSource": current_source == mapped_source,
    "mappedSourceContainsStatusBar": "<StatusBar" in mapped_source,
    "actualApkMatchesReceipt": artifact_sha256 == receipt["sha256"],
    "actualApkBytecodeMatchesGeneratedBundle": packed_bytecode == generated_bytecode,
}
result = {
    "result": "passed" if all(checks.values()) else "failed",
    "scope": "Actual source-map content, generated Hermes bytecode and packaged bytecode; not device validation",
    "product": arguments.product,
    "architecture": arguments.architecture,
    "source": "packages/wallet-ui/src/AppFrame.tsx",
    "sourceSha256": hashlib.sha256(current_source.encode()).hexdigest(),
    "mappedSourceSha256": hashlib.sha256(mapped_source.encode()).hexdigest(),
    "apkSha256": artifact_sha256,
    "bytecodeSha256": hashlib.sha256(packed_bytecode).hexdigest(),
    "checks": checks,
}
output_path = evidence_directory / (
    arguments.product + "-" + arguments.architecture + "-bundled-source.json"
)
output_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
print(json.dumps(result, indent=2))
raise SystemExit(0 if result["result"] == "passed" else 1)
