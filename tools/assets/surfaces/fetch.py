#!/usr/bin/env python3
"""Download the 2K scans named in sets.py and what marks.py cuts its marks from.  fetch.py <raw dir>"""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sets import SETS

AGENT = 'game-asset-fetch/1.0'
MARKS = [f'Leaking00{i}' for i in range(1, 10)] + ['Fingerprints001', 'GraffitiSet001', 'RoadLines013']


def curl(url, to):
    if os.path.exists(to) and os.path.getsize(to) > 0:
        return
    subprocess.run(['curl', '-sfL', '-A', AGENT, '-o', to + '.part', url], check=True)
    os.replace(to + '.part', to)


def poly_haven(name, raw, res='2k'):
    d = os.path.join(raw, name)
    os.makedirs(d, exist_ok=True)
    curl(f'https://api.polyhaven.com/files/{name}', f'{d}/files.json')
    files = json.load(open(f'{d}/files.json'))
    color = next(k for k in files if k.lower() in ('diffuse', 'col', 'color', 'col_01', 'col_1', 'coll1'))
    for key, out in ((color, 'color'), ('nor_gl', 'normal'), ('Displacement', 'height'), ('arm', 'arm'), ('AO', 'ao'), ('Rough', 'rough')):
        if key in files:
            curl(files[key][res]['jpg']['url'], f'{d}/{out}.jpg')


MAPS = {'Color': 'color', 'NormalGL': 'normal', 'Displacement': 'height', 'AmbientOcclusion': 'ao', 'Roughness': 'rough', 'Metalness': 'metal', 'Opacity': 'opacity'}


def ambient_cg(name, raw, res='2K-JPG'):
    d = os.path.join(raw, name)
    os.makedirs(d, exist_ok=True)
    if os.path.exists(f'{d}/color.jpg') or os.path.exists(f'{d}/color.png'):
        return
    curl(f'https://ambientcg.com/get?file={name}_{res}.zip', f'{d}/set.zip')
    names = subprocess.run(['unzip', '-Z1', f'{d}/set.zip'], check=True, capture_output=True, text=True).stdout.split('\n')
    for n in names:
        kind = os.path.splitext(n)[0].rsplit('_', 1)[-1]
        if kind in MAPS and n.startswith(name):
            with open(f'{d}/{MAPS[kind]}{os.path.splitext(n)[1]}', 'wb') as f:
                f.write(subprocess.run(['unzip', '-p', f'{d}/set.zip', n], check=True, capture_output=True).stdout)
    os.remove(f'{d}/set.zip')


def fetch(name, raw, *res):
    try:
        (ambient_cg if name[0].isupper() else poly_haven)(name, raw, *res)
    except Exception as e:
        return f'{name}: {e}'


if __name__ == '__main__':
    raw = os.path.abspath(sys.argv[1])
    jobs = [(n, f'{raw}/src') for n in sorted({s['src'] for s in SETS.values()})] + [(n, f'{raw}/decals', '2K-PNG') for n in MARKS]
    with ThreadPoolExecutor(8) as pool:
        for problem in pool.map(lambda job: fetch(*job), jobs):
            if problem:
                print(problem)
