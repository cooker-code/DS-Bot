#!/usr/bin/env python3
"""Apply this task's approved shared skill through the loaded local Backdoor."""
import json
import re
import sqlite3
import sys
import time
from pathlib import Path

repo = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(repo / ".agents/skills/ds-bot-doc/scripts"))
from request import LocalOperator, desktop_writer
from local_access import access_status

snapshot = json.loads(Path(sys.argv[1]).read_text())
source = (repo / ".agents/skills/ds-bot-task-slicing/SKILL.md").read_text()
header, content = source.split("---", 2)[1:]
description = re.search(r"^description: (.+)$", header, re.M).group(1).strip()
content = content.strip()
name = "ds-bot-task-slicing"
home = Path.home() / ".dsh/bot"

def persisted():
    with sqlite3.connect((home / "state/catalog.sqlite").as_uri() + "?mode=ro", uri=True, timeout=2) as db:
        item = json.loads(db.execute(
            "SELECT json_extract(capabilities_json, ?) FROM team_state",
            ('$.items."ds-bot-task-slicing"',),
        ).fetchone()[0])
    with sqlite3.connect((home / "state/bots.sqlite").as_uri() + "?mode=ro", uri=True, timeout=2) as db:
        bindings = dict(db.execute("SELECT bot_id,capabilities_json FROM bots"))
    return item, bindings

deadline = time.monotonic() + 1800
print("Waiting for the installed Backdoor text-skill operations to load.", flush=True)
while time.monotonic() < deadline:
    try:
        pid = desktop_writer()
        status = access_status(home, pid)
        if status.get("active") and "update-skill-text" in status.get("operations", []):
            break
    except (OSError, ValueError, RuntimeError):
        pass
    except Exception as error:
        if type(error).__name__ != "RequestError":
            raise
    time.sleep(2)
else:
    raise RuntimeError("The installed Backdoor operations have not loaded yet.")

api = LocalOperator(home, pid)
state = api.call("state", {})
assert state["workspaceId"] == snapshot["team"]["workspace_id"]
assert not state.get("readOnly")
current = api.call("skill-text", {"name": name})
assert current["content"] in (snapshot["skill"]["content"], content), "Skill changed since review"
before, bindings = persisted()
expected = {"name": name, "kind": "skill", "description": description, "content": content}
if current != expected:
    try:
        api.call("update-skill-text", {"name": name, "description": description, "content": content})
    except Exception:
        if api.call("skill-text", {"name": name}) != expected:
            raise
actual = api.call("skill-text", {"name": name})
assert actual == expected
after, latest_bindings = persisted()
assert after["content"] == content and after["description"] == description
assert all(after[k] == before[k] for k in ["name", "kind", "createdBy", "createdAt"])
assert latest_bindings == bindings
for obsolete in ["dsh-kanban", "board_dispatch", "reply_to=me", "Kanban"]:
    assert obsolete not in actual["content"]
result = {
    "sharedSkill": name,
    "backdoorWriteAndRuntimeReadback": "passed",
    "diskReadback": "passed",
    "metadataAndBotBindingsPreserved": True,
    "oldWorkflowRemoved": True,
    "bodyCharacters": len(content),
    "revision": api.call("state", {})["revision"],
}
path = repo / ".trellis/tasks/11-30-bot-handoff-profiles/evidence/shared-skill-applied.json"
path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
print(json.dumps(result, ensure_ascii=False), flush=True)
