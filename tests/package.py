"""Build only from explicit source files. Never include local data or generated typings."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
from hashlib import sha256

root = Path(__file__).resolve().parent.parent
plugin = root / "agentvault"
output = root / "AgentVault-0.1.1.zip"
with ZipFile(output, "w", compression=ZIP_DEFLATED) as package:
    for name in ["README.md", "orca-plugin.json", "tsconfig.json",
                 "src/core.ts", "src/diff.ts", "src/github.ts", "src/worker.ts", "src/protocol.ts",
                 "src/panel.tsx", "src/panel.check.ts", "src/panel.test.tsx", "src/worker.test.ts"]:
        path = plugin / name
        assert path.is_file() and not path.is_symlink()
        package.write(path, "agentvault/" + name)
digest = sha256(output.read_bytes()).hexdigest() + "  " + output.name + "\n"
output.with_suffix(".zip.sha256").write_text(digest)
sums = root / "SHA256SUMS"
old = sums.read_text().splitlines(keepends=True) if sums.exists() else []
sums.write_text("".join(line for line in old if not line.rstrip().endswith("  "+output.name)) + digest)
