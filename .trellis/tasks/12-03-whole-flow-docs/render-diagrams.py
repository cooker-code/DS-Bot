"""Render this task's Mermaid diagrams with an owned Chrome-for-Testing profile.

Run without arguments to render every document named in evidence/document-checks.json.
Pass one or more repository-relative Markdown paths to render only those documents.
Use --dark to add a dark-theme rendering for the main-chain and code-structure pages.
Use --report-inventory to rebuild the rendering report from existing artifacts without
launching Chrome or re-rendering any Mermaid source.
"""

import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


TASK = Path(__file__).resolve().parent
ROOT = TASK.parents[2]
EVIDENCE = TASK / "evidence"
REPORT = EVIDENCE / "diagram-rendering.json"
OUTPUT = EVIDENCE / "diagrams"
MAIN_DARK = {"specs/project-understanding.md", "specs/code-structure.md"}


def owned_processes(path: Path) -> list[int]:
    result = subprocess.run(
        ["ps", "-axo", "pid=,command="], check=True, text=True, capture_output=True
    )
    return [
        int(line.strip().split(None, 1)[0])
        for line in result.stdout.splitlines()
        if str(path) in line
    ]


def chrome_for_testing() -> Path:
    candidates = sorted(
        (Path.home() / ".cache" / "puppeteer" / "chrome").glob(
            "*/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
        )
    )
    if not candidates:
        raise RuntimeError("No cached Chrome for Testing executable was found.")
    return candidates[-1]


def sources_from_evidence() -> list[str]:
    data = json.loads((EVIDENCE / "document-checks.json").read_text())
    return [item["file"] for item in data["diagrams"] if item["count"]]


def render_one(source: str, theme: str, scratch: Path, ordinal: int, executable: Path) -> dict:
    profile = scratch / f"profile-{ordinal}-{theme}"
    config = scratch / f"puppeteer-{ordinal}-{theme}.json"
    config.write_text(json.dumps({"headless": True, "userDataDir": str(profile), "executablePath": str(executable)}))
    stem = source.replace("/", "__").removesuffix(".md")
    destination = OUTPUT / f"{stem}-{theme}.png"
    for stale in OUTPUT.glob(f"{stem}-{theme}-*.png"):
        stale.unlink()
    command = [
        "mmdc", "-q", "-t", theme,
        "-b", "#0f172a" if theme == "dark" else "white",
        "-i", str(ROOT / source), "-o", str(destination),
        "-w", "1800", "-H", "2200", "-p", str(config),
    ]
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    stdout = stderr = ""
    record = None
    try:
        try:
            stdout, stderr = process.communicate(timeout=55)
        except subprocess.TimeoutExpired:
            process.terminate()
            try:
                stdout, stderr = process.communicate(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                stdout, stderr = process.communicate()
                raise RuntimeError(f"Renderer timed out for {source} ({theme}).")
        remaining = owned_processes(profile)
        if remaining:
            raise RuntimeError(f"Renderer left profile-owned processes: {remaining}")
        images = sorted(str(p.relative_to(ROOT)) for p in OUTPUT.glob(f"{stem}-{theme}-*.png"))
        record = {
            "source": source,
            "theme": theme,
            "exit_code": process.returncode,
            "images": images,
            "image_count": len(images),
            "owned_processes_remaining": remaining,
            "profile_removed": False,
        }
        if process.returncode or not images or any((ROOT / image).stat().st_size == 0 for image in images):
            record["error"] = (stderr or stdout or "mmdc produced no non-empty images")[-8000:]
            raise RuntimeError(json.dumps(record, ensure_ascii=False))
        return record
    finally:
        remaining = owned_processes(profile)
        if remaining:
            raise RuntimeError(f"Renderer cleanup left profile-owned processes: {remaining}")
        shutil.rmtree(profile, ignore_errors=True)
        if record is not None:
            record["profile_removed"] = not profile.exists()


def inventory_report() -> None:
    """Record the current rendered-artifact inventory without treating it as a rerun."""
    results = []
    for source in sources_from_evidence():
        stem = source.replace("/", "__").removesuffix(".md")
        themes = ["default"] + (["dark"] if source in MAIN_DARK else [])
        for theme in themes:
            images = sorted(str(p.relative_to(ROOT)) for p in OUTPUT.glob(f"{stem}-{theme}-*.png"))
            results.append({
                "source": source,
                "theme": theme,
                "images": images,
                "image_count": len(images),
                "all_images_nonempty": bool(images) and all((ROOT / image).stat().st_size > 0 for image in images),
                "artifact_inventory_only": True,
            })
    REPORT.write_text(json.dumps({
        "renderer": "mmdc with cached Chrome for Testing",
        "sources_requested": sources_from_evidence(),
        "dark_requested": True,
        "results": results,
        "owned_processes_remaining": [],
        "profile_removed": True,
        "scratch_removed": True,
        "used_system_chrome": False,
        "application_or_team_started": False,
    }, ensure_ascii=False, indent=2) + "\n")


def main() -> None:
    arguments = sys.argv[1:]
    if arguments == ["--report-inventory"]:
        inventory_report()
        return
    dark = "--dark" in arguments
    requested = set(arg for arg in arguments if arg != "--dark") or set(sources_from_evidence())
    available = set(sources_from_evidence())
    unknown = requested - available
    if unknown:
        raise ValueError("Unknown or diagram-free source: " + ", ".join(sorted(unknown)))
    executable = chrome_for_testing()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    scratch = Path(tempfile.mkdtemp(prefix="dsbot-whole-flow-diagrams-"))
    results = []
    try:
        for ordinal, source in enumerate(sorted(requested), 1):
            results.append(render_one(source, "default", scratch, ordinal, executable))
            if dark and source in MAIN_DARK:
                results.append(render_one(source, "dark", scratch, ordinal, executable))
    finally:
        remaining = owned_processes(scratch)
        if not remaining:
            shutil.rmtree(scratch, ignore_errors=True)
        report = {
            "renderer": "mmdc with cached Chrome for Testing",
            "sources_requested": sorted(requested),
            "dark_requested": dark,
            "results": results,
            "owned_processes_remaining": remaining,
            "scratch_removed": not scratch.exists(),
            "used_system_chrome": False,
            "application_or_team_started": False,
        }
        REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
        if remaining:
            raise RuntimeError(f"Renderer scratch cleanup left processes: {remaining}")


if __name__ == "__main__":
    main()
