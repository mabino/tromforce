#!/usr/bin/env python3
"""Package a self-contained static app from the score source and web UI."""
import hashlib
import json
import shutil
from pathlib import Path
from generate_booklet import GAMES, PITCH, EXPANDED_MELODIES, OUT, stem

ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'dist'


def main():
    DIST.mkdir(exist_ok=True)
    for source in (ROOT / 'web').iterdir():
        if source.is_file():
            shutil.copy2(source, DIST / source.name)
    assets = DIST / 'assets'
    assets.mkdir(exist_ok=True)
    songs = []
    for game in GAMES:
        for i, s in enumerate(game['songs'], 1):
            name = stem(game, i, s[0])
            # Expanded melodies exist only for the Ocarina of Time edition.
            exp = EXPANDED_MELODIES.get(s[0], []) if game['key'] == 'oot' else []
            songs.append(dict(id=len(songs)+1, game=game['key'], gameTitle=game['title'],
                              section=game['sections'][(i-1) >= 6],
                              title=s[0], mood=s[1], tempo=s[2], meter=s[3],
                              notes=[dict(pitch=p, midi=PITCH[p], beats=d) for p, d in s[4]],
                              expandedNotes=[dict(pitch=p, midi=PITCH[p], beats=d) for p, d in exp],
                              dynamic=s[5], tip=s[6], audio=name+'.wav', score=name+'.musicxml',
                              pdf=game['pdf']+'.pdf', folded=game['pdf']+'_folded.pdf',
                              archive=game['zip']+'.zip'))
            for suffix in ['.wav', '.musicxml', '.mid']:
                shutil.copy2(OUT / (name+suffix), assets)
        for name in [game['pdf']+'.pdf', game['pdf']+'_folded.pdf', game['zip']+'.zip']:
            shutil.copy2(OUT / name, assets)
    data = json.dumps(songs, indent=2)+'\n'
    (assets / 'songs.json').write_text(data)
    # Cache-bust every versioned URL with a hash of the web sources and song data,
    # so a redeploy never pairs new code with a browser's stale copy of the data.
    digest = hashlib.sha256(data.encode())
    for source in sorted((ROOT / 'web').iterdir()):
        if source.is_file():
            digest.update(source.read_bytes())
    build = digest.hexdigest()[:12]
    for name in ['index.html', 'app.js']:
        page = DIST / name
        page.write_text(page.read_text().replace('__BUILD__', build))
    print(f'Packaged {len(songs)} songs into {DIST}')


if __name__ == '__main__':
    main()
