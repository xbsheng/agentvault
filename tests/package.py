"""Package the release allowlist with stable timestamps and permissions."""
import json
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
version = json.loads((root / "orca-plugin.json").read_bytes())["version"]
output = root / f"AgentVault-{version}.zip"
files = [
    ".gitattributes", ".gitignore", "LICENSE", "README.md", "orca-plugin.json", "tsconfig.json",
    "更新与升级-0.1.1.md",
    "src/core.ts", "src/diff.ts", "src/github.ts", "src/worker.ts", "src/protocol.ts",
    "src/panel.tsx", "src/panel.check.ts", "src/panel.test.tsx", "src/worker.test.ts",
    "tests/e2e.mjs", "tests/interaction.fixture.tsx", "tests/late.fixture.tsx",
    "tests/mock-gh.cjs", "tests/package.py", "tests/scenes.py", "tests/upgrade.mjs",
]

with ZipFile(output, "w") as package:
    for name in sorted(files):
        path = root / name
        if not path.is_file() or path.is_symlink() or path.parent.is_symlink():
            raise ValueError(name)
        entry = ZipInfo("agentvault/" + name)
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        package.writestr(entry, path.read_bytes(), compress_type=ZIP_DEFLATED)
digest = sha256(output.read_bytes()).hexdigest()
output.with_suffix(".zip.sha256").write_bytes(f"{digest}  {output.name}\n".encode())
