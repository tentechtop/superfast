"""Acquire only pinned public source archives into an explicit .build directory."""
from pathlib import Path, PurePosixPath
import hashlib
import json
import sys
import tarfile
import urllib.request

ROOT = Path(__file__).resolve().parents[3]
OUT = (ROOT / (sys.argv[1] if len(sys.argv) > 1 else ".build/recovery-provider-ci/deps")).resolve()
if not OUT.is_relative_to((ROOT / ".build").resolve()):
    raise RuntimeError("BUILD_DIRECTORY_REQUIRED")
LOCK = json.loads((ROOT / "native/wallet-custody/recovery/provider-lock.json").read_text(encoding="utf-8"))
SOURCE = {
    "secp256k1": ("https://codeload.github.com/bitcoin-core/secp256k1/tar.gz/6e2c8bc4ecdc6e71dbe7a368f360d8d453ce435d", "secp256k1-6e2c8bc4ecdc6e71dbe7a368f360d8d453ce435d"),
    "mbedtls": ("https://github.com/Mbed-TLS/mbedtls/releases/download/mbedtls-3.6.7/mbedtls-3.6.7.tar.bz2", "mbedtls-3.6.7"),
    "keccak": ("https://codeload.github.com/chfast/ethash/tar.gz/83bd5ad51acf7d7fdba215347cc805d51a194d2b", "ethash-83bd5ad51acf7d7fdba215347cc805d51a194d2b"),
}
OUT.mkdir(parents=True, exist_ok=True)
result = {}
for key, (url, name) in SOURCE.items():
    target = OUT / name
    archive = OUT / (key + ".archive")
    if not target.exists():
        data = archive.read_bytes() if archive.exists() else urllib.request.urlopen(url, timeout=30).read()
        if hashlib.sha256(data).hexdigest() != LOCK[key]["archiveSha256"]:
            raise RuntimeError("ARCHIVE_DIGEST:" + key)
        if not archive.exists():
            archive.write_bytes(data)
        with tarfile.open(archive) as tar:
            for member in tar.getmembers():
                relative = PurePosixPath(member.name)
                if (relative.is_absolute() or ".." in relative.parts or
                        not relative.parts or relative.parts[0] != name or
                        not (member.isfile() or member.isdir()) or
                        not (OUT / member.name).resolve().is_relative_to(OUT)):
                    raise RuntimeError("UNSAFE_ARCHIVE")
            tar.extractall(OUT)
    for file in LOCK[key]["files"]:
        if hashlib.sha256((target / file["path"]).read_bytes()).hexdigest() != file["sha256"]:
            raise RuntimeError("SOURCE_DRIFT:" + key + ":" + file["path"])
    result[key] = str(target)
print(json.dumps(result))
