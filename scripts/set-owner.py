"""Set the local owner password without putting it in shell history or argv."""
from getpass import getpass
from pathlib import Path
import json
import subprocess

project = Path(__file__).resolve().parents[1] / "api" / "Reader.Api.csproj"
password = getpass("New local owner password (16+ characters): ")
if len(password) < 16 or getpass("Confirm password: ") != password:
    raise SystemExit("Use a matching password of at least 16 characters.")
subprocess.run(
    ["dotnet", "user-secrets", "set", "--project", str(project)],
    input=json.dumps({"Reader:OwnerPassword": password}),
    text=True,
    check=True,
)
