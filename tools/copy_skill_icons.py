"""Copy only the supported allied skills from the local SWARFARM snapshot."""
import json
import sqlite3
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT.parent / 'SW Ticks Data'
DEST = ROOT / 'public' / 'skill-icons'


def main():
    skills = json.loads(subprocess.check_output(['node', '-e', """
        const { allySkillsFor } = require('./public/battle');
        const ids = new Set(require('./public/skills').map(s => s.monsterId));
        console.log(JSON.stringify([...ids].flatMap(allySkillsFor)));
    """], cwd=ROOT))
    copies = {}
    with sqlite3.connect((DATA / 'sw-ticks.sqlite').as_uri() + '?mode=ro', uri=True) as db:
        for skill in skills:
            row = db.execute("""
                SELECT i.path FROM skills s JOIN icons i ON i.file_name = 'skills/' || s.icon_filename
                WHERE s.id = ? AND s.com2us_id = ?
            """, (skill['swarfarmId'], skill['skillId'])).fetchone()
            if not row:
                raise ValueError(f"Missing skill icon for {skill['skillId']}")
            copies[skill['skillId']] = (DATA / row[0]).read_bytes()
    DEST.mkdir(exist_ok=True)
    for skill_id, data in copies.items():
        (DEST / f'{skill_id}.png').write_bytes(data)
    print(f'{len(copies)} skill icons')


if __name__ == '__main__':
    main()
