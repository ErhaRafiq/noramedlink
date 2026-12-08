"""Downloads the official google/medgemma-1.5-4b-it weights (BF16 safetensors, about 8.6 GB) from Hugging Face.

The model is gated: accept the Health AI Developer Foundations terms on the model page with your Hugging Face account,
then put HF_TOKEN in the project's root .env (or the environment). The token is only read here and handed to the
download; it is never printed, logged or written anywhere, and the files go to backend/models/medgemma/hf, which git
ignores. Run:

    backend\\venv\\Scripts\\python.exe scripts\\medgemma\\download_model.py
"""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REPO = sys.argv[1] if len(sys.argv) > 1 else "google/medgemma-1.5-4b-it"
TARGET = ROOT / "backend" / "models" / "medgemma" / REPO.split("/")[-1] / "hf"
PATTERNS = ["*.json", "*.safetensors", "*.model", "*.txt", "*.jinja"]


def read_token() -> str:
    token = (os.environ.get("HF_TOKEN") or "").strip()
    if not token:
        from dotenv import dotenv_values

        token = (dotenv_values(ROOT / ".env").get("HF_TOKEN") or "").strip().strip('"').strip("'")
    return token


def main() -> None:
    token = read_token()
    if not token:
        sys.exit("ABORT: HF_TOKEN is not set (root .env or the environment).")
    os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")
    from huggingface_hub import snapshot_download

    TARGET.mkdir(parents=True, exist_ok=True)
    try:
        path = snapshot_download(repo_id=REPO, local_dir=str(TARGET), token=token, allow_patterns=PATTERNS)
    except Exception as exc:  # never let a library message carry the token into a log
        message = str(exc).replace(token, "[token]")
        sys.exit(f"ABORT: the download failed ({type(exc).__name__}): {message[:300]}")
    files = sorted(p for p in Path(path).rglob("*") if p.is_file() and ".cache" not in p.parts)
    total = sum(p.stat().st_size for p in files)
    print(f"Downloaded {len(files)} files, {total / 1e9:.2f} GB, to {TARGET}")
    for p in files:
        print(f"  {p.relative_to(TARGET)}  {p.stat().st_size / 1e6:,.1f} MB")


if __name__ == "__main__":
    main()
