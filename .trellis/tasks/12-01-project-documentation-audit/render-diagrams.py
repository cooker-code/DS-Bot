"""Render repository diagrams with existing mmdc; isolate and clean owned profiles."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[3]
TASK = Path(__file__).parent
SOURCES = [
    'specs/project-understanding.md', 'specs/code-structure.md', 'specs/runtime-flows.md',
    'specs/database-design.md', 'specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md',
    'specs/features/engineering/2026-11-19-team-sqlite-storage.md',
    'specs/implementation-comparison.md',
]


def owned_processes(directory):
    raw = subprocess.check_output(['ps', '-axo', 'pid=,command='], text=True)
    return [int(line.strip().split(None, 1)[0]) for line in raw.splitlines() if directory in line]


def main():
    requested = set(sys.argv[1:] or SOURCES)
    if requested - set(SOURCES):
        raise ValueError('Unknown diagram source')
    candidates = sorted((Path.home() / '.cache/puppeteer/chrome').glob('*/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'))
    if not candidates:
        raise RuntimeError('No existing isolated Chrome for Testing executable was found')
    executable = candidates[-1]
    scratch = Path(tempfile.mkdtemp(prefix='dsbot-doc-diagrams-'))
    report_path = TASK / 'evidence/diagram-rendering.json'
    previous = json.loads(report_path.read_text()).get('results', []) if report_path.exists() else []
    results = [result for result in previous if result['source'] not in requested]
    out = TASK / 'evidence/diagrams'
    out.mkdir(exist_ok=True)
    try:
        for index, source in enumerate(SOURCES, 1):
            if source not in requested:
                continue
            profile = scratch / f'profile-{index}'
            config = scratch / f'puppeteer-{index}.json'
            config.write_text(json.dumps({'headless': True, 'userDataDir': str(profile), 'executablePath': str(executable)}))
            output = out / f'{index}.png'
            command = ['mmdc', '-q', '-i', str(ROOT / source), '-o', str(output),
                       '-w', '1600', '-H', '2000', '-p', str(config)]
            process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            try:
                stdout, stderr = process.communicate(timeout=90)
            finally:
                if process.poll() is None:
                    process.terminate()
                    try:
                        process.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait()
            remaining = owned_processes(str(profile))
            if remaining:
                raise RuntimeError('Renderer left owned browser processes: ' + str(remaining))
            shutil.rmtree(profile, ignore_errors=True)
            record = {'source': source, 'exit_code': process.returncode,
                      'images': sorted(str(p.relative_to(ROOT)) for p in out.glob(f'{index}-*.png')),
                      'owned_processes_remaining': remaining, 'profile_removed': not profile.exists()}
            if process.returncode:
                record['error'] = (stderr or stdout)[-8000:]
            results.append(record)
            print(json.dumps(record, ensure_ascii=False), flush=True)
            if process.returncode:
                raise RuntimeError('Diagram render failed: ' + source)
        if any(item['exit_code'] for item in results):
            raise RuntimeError('One or more diagram sources failed to render')
    finally:
        remaining = owned_processes(str(scratch))
        if not remaining:
            shutil.rmtree(scratch)
        summary = {'renderer': 'mmdc 11.12.0 / Puppeteer', 'results': results,
                   'owned_processes_remaining': remaining, 'scratch_removed': not scratch.exists(),
                   'used_system_chrome': False, 'application_or_team_started': False}
        (TASK / 'evidence/diagram-rendering.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n')
        if remaining:
            raise RuntimeError('Owned browser resources require cleanup: ' + str(remaining))


if __name__ == '__main__':
    main()
