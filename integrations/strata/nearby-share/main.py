"""Strata action: hand the selected files to the Nearby Share panel.

The panel opens on its device list; the files go to whichever device is chosen.
"""
import json
import os
import subprocess
import sys

ANSWERS = {
    "invalid": "Nearby could not read the selection.",
    "busy": "Nearby is busy with another transfer. Try again when it finishes.",
    "unknown": "The Nearby Share panel could not be opened. Is it on the bar?",
}

with open(os.environ["STRATA_ACTION_PATHS"], "rb") as handle:
    raw = handle.read().split(b"\0")
paths = [os.fsdecode(p) for p in raw if p]
if not paths:
    sys.exit(0)

try:
    result = subprocess.run(
        ["haseen", "shell", "ipc", "haseen.nearby-share", "sendFiles", json.dumps({"paths": paths})],
        capture_output=True, text=True, timeout=15,
    )
except (OSError, subprocess.TimeoutExpired) as error:
    print(f"Nearby Share did not answer: {error}", file=sys.stderr)
    sys.exit(1)

answer = result.stdout.strip()
if result.returncode != 0 or answer != "ok":
    print(ANSWERS.get(answer, result.stderr.strip() or answer or "Nearby Share did not answer."), file=sys.stderr)
    sys.exit(1)
