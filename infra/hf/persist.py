"""Keep the Space's node keys and channel state in a private HF dataset repo.

  persist.py restore            download state.tar.gz and unpack into ~/state
  persist.py backup [--final]   pack ~/state and upload it if anything changed
  persist.py seed <nodes_dir>   (laptop) pack infra/nodes and upload as the first state

The repo is $STATE_REPO, or <space author>/aldgate-state. Needs $HF_TOKEN
(a Space secret) or a local `hf auth login` for seed.
"""

import hashlib
import io
import os
import sys
import tarfile
import tempfile
from pathlib import Path

from huggingface_hub import HfApi, hf_hub_download
from huggingface_hub.utils import EntryNotFoundError, RepositoryNotFoundError

# A token pasted into a dashboard often carries a stray space or newline.
if os.environ.get("HF_TOKEN"):
    os.environ["HF_TOKEN"] = os.environ["HF_TOKEN"].strip()

STATE = Path(os.environ.get("STATE_DIR", Path.home() / "state"))
FILE = "state.tar.gz"
SKIP_NAMES = {"node.log", ".stopping", "LOCK", ".restored", ".last"}
SKIP_PREFIX = ("LOG",)  # RocksDB info logs change all the time
NODES = ("hub", "ani", "budi", "citra")


def repo_id() -> str:
    if os.environ.get("STATE_REPO"):
        return os.environ["STATE_REPO"]
    author = os.environ.get("SPACE_AUTHOR_NAME")
    if not author:
        author = HfApi().whoami()["name"]
    return f"{author}/aldgate-state"


def keep(path: Path) -> bool:
    return path.name not in SKIP_NAMES and not path.name.startswith(SKIP_PREFIX)


def files(root: Path):
    return sorted(p for p in root.rglob("*") if p.is_file() and keep(p))


def digest(root: Path) -> str:
    h = hashlib.sha256()
    for p in files(root):
        h.update(str(p.relative_to(root)).encode())
        h.update(p.read_bytes())
    return h.hexdigest()


def pack(root: Path, arc_prefix: str = "") -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for p in files(root):
            info = tar.gettarinfo(str(p), arcname=arc_prefix + str(p.relative_to(root)).replace("\\", "/"))
            info.mtime = 0
            with p.open("rb") as f:
                tar.addfile(info, f)
    return buf.getvalue()


def upload(data: bytes, message: str) -> None:
    api = HfApi()
    api.create_repo(repo_id(), repo_type="dataset", private=True, exist_ok=True)
    api.upload_file(path_or_fileobj=data, path_in_repo=FILE, repo_id=repo_id(), repo_type="dataset", commit_message=message)


def restore() -> int:
    try:
        path = hf_hub_download(repo_id(), FILE, repo_type="dataset", force_download=True)
    except Exception as e:  # noqa: BLE001 - bad token, no repo, network: start without nodes
        cause = e.__cause__ or e.__context__ or e
        print(f"[persist] RESTORE FAILED ({cause.__class__.__name__}): {' '.join(str(cause).split())[:300]}")
        print(f"[persist] repo={repo_id()} token_set={bool(os.environ.get('HF_TOKEN'))} token_len={len(os.environ.get('HF_TOKEN', '').strip())}")
        try:
            print(f"[persist] token belongs to: {HfApi().whoami()['name']}")
        except Exception as w:  # noqa: BLE001
            print(f"[persist] token check failed: {' '.join(str(w).split())[:200]}")
        print("[persist] check the HF_TOKEN setting; nodes will not start and nothing will be backed up")
        return 1
    STATE.mkdir(parents=True, exist_ok=True)
    with tarfile.open(path, "r:gz") as tar:
        tar.extractall(STATE, filter="data")
    (STATE / ".last").write_text(digest(STATE))
    (STATE / ".restored").write_text("ok")
    print(f"[persist] restored {len(files(STATE))} files from {repo_id()}")
    return 0


def backup(final: bool) -> int:
    if not STATE.exists():
        return 0
    # Never overwrite the saved nodes with a state that did not come from them.
    if not (STATE / ".restored").exists() or not (STATE / "nodes" / "hub" / "config.yml").exists():
        print("[persist] skip backup: state was not restored")
        return 0
    d = digest(STATE)
    last = STATE / ".last"
    if last.exists() and last.read_text() == d:
        return 0
    upload(pack(STATE), "final backup on stop" if final else "periodic backup")
    last.write_text(digest(STATE))
    print(f"[persist] backed up to {repo_id()}")
    return 0


def seed(nodes_dir: str) -> int:
    src = Path(nodes_dir)
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        for n in NODES:
            node = src / n
            for p in files(node):
                rel = p.relative_to(node)
                dest = root / "nodes" / n / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(p.read_bytes())
        data = pack(root)
    upload(data, "seed from laptop nodes")
    print(f"[persist] seeded {repo_id()} with {len(data) // 1024} KB")
    return 0


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "restore":
        sys.exit(restore())
    if cmd == "backup":
        sys.exit(backup("--final" in sys.argv))
    if cmd == "seed" and len(sys.argv) > 2:
        sys.exit(seed(sys.argv[2]))
    print(__doc__)
    sys.exit(2)
