"""Create or update the Aldgate API Space from this folder (run on the laptop
after `hf auth login`).

  python infra/hf/deploy.py            # upload Dockerfile, start.sh, persist.py, README.md
"""

from pathlib import Path

from huggingface_hub import HfApi

HERE = Path(__file__).parent
api = HfApi()
user = api.whoami()["name"]
space = f"{user}/aldgate-api"
api.create_repo(space, repo_type="space", space_sdk="docker", exist_ok=True, private=False)
api.upload_folder(
    folder_path=str(HERE),
    repo_id=space,
    repo_type="space",
    allow_patterns=["Dockerfile", "start.sh", "persist.py", "README.md"],
    commit_message="Deploy Aldgate API",
)
print(f"Space: https://huggingface.co/spaces/{space}")
print(f"API:   https://{user.lower().replace('_', '-')}-aldgate-api.hf.space")
