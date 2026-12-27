"""Reduce pose traces with the same geometry tests in every player. NumPy only."""
import csv
import hashlib
import json
import shutil
import sys
import struct
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
V2 = '--v2' in sys.argv
WORK = HERE / ('work/v2' if V2 else 'work')
SHOTS = (WORK if V2 else HERE) / 'shots'
SPEC = json.loads((WORK / 'cases.json').read_text())
RUN = [i for i, (clip, _) in enumerate(SPEC['frames']) if clip == 'Run']
TOLERANCE_MM = 0.01


def rounded(value, digits=4):
    return round(float(value), digits)


def length(delta):
    return np.linalg.norm(delta, axis=-1)


def clearance(points, joints, radii):
    """Radial clearance from the nearer tapered thigh proxy at a clamped axial projection."""
    sides = []
    for offset, side in ((0, 'L'), (3, 'R')):
        a = joints[offset]
        ab = joints[offset + 1] - a
        t = np.clip((points - a) @ ab / (ab @ ab), 0, 1)
        r = np.interp(t * 3, np.arange(4), radii[side][:4])
        sides.append(length(points - a - t[:, None] * ab) - r)
    return np.minimum(*sides) * 1000


class Panel:
    def __init__(self, case):
        self.key = case['key']
        self.case = case
        self.rest = self.array('rest', '<f4').astype(float)
        self.count = len(self.rest)
        assert self.count == case['vertices']
        tri = self.array('tri', '<u4')
        assert len(tri) == case['triangles']
        edges = np.unique(np.sort(np.vstack([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), axis=1), axis=0)
        # Original Camelia A used Y < .760 m. Scale the depth of that band from each actual hem.
        self.limit = self.rest[:, 1].min() + case.get('hemBand', (.760 - .6679185) * case['height'] / 1.68163857)
        edges = edges[(self.rest[edges, 1].max(1) < self.limit) &
                      (length(self.rest[edges[:, 0]] - self.rest[edges[:, 1]]) > .001)]
        self.a, self.b = edges.T
        self.before = self.rest[self.a] - self.rest[self.b]
        self.distance = length(self.before)
        hip, knee = np.array(case['restJoints'])[:2, 1]
        # Cuff distortion and thigh clearance have different regions, particularly for trousers.
        self.thigh = (self.rest[:, 1] < hip) & (self.rest[:, 1] >= knee)
        assert self.thigh.sum() > 100 and len(edges) > 30

    def file(self, suffix):
        return WORK / (self.key + '.' + suffix)

    def array(self, suffix, dtype):
        return np.fromfile(self.file(suffix), dtype=dtype).reshape(-1, 3)

    def trace(self, player):
        data = self.array(player, '<f4').reshape(-1, self.count + 6, 3)
        assert len(data) == (len(RUN) if player == 'proxy' else len(SPEC['frames']))
        assert np.isfinite(data).all()
        return data

    def metrics(self, pose):
        p, j = pose[:self.count], pose[self.count:]
        delta = p[self.a] - p[self.b]
        ratio = length(delta) / self.distance
        gap = clearance(p[self.thigh], j, self.case['radii'])
        return dict(stretchMax=rounded(ratio.max(), 5), stretchP99=rounded(np.quantile(ratio, .99), 5),
                    verticalDeltaMm=rounded(np.max(np.abs(delta[:, 1] - self.before[:, 1])) * 1000),
                    gapMinMm=rounded(gap.min()), gapP05Mm=rounded(np.quantile(gap, .05)),
                    insidePct=rounded(np.mean(gap < 0) * 100))


def compare(a, b):
    gap = length(a - b)
    return dict(panelMaxMm=rounded(gap[:, :-6].max() * 1000, 6), jointsMaxMm=rounded(gap[:, -6:].max() * 1000, 6))


def timing(measure):
    values = np.array(measure['frameMs'])
    assert (values > 0).all()
    count = len(values)
    if 'rendersMs' in measure:
        assert count == len(SPEC['frames'])
        values = values[RUN]
        renders = np.array(list(measure['rendersMs'].values()))
        measure['renderFps'] = rounded(1000 / renders.mean())
    assert len(values) == len(RUN) or (SPEC.get('draft') and len(values) == 2)
    return {**measure, 'runMedianMs': rounded(np.median(values)), 'runP95Ms': rounded(np.quantile(values, .95)),
            'runFps': rounded(1000 / values.mean())}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def sample_summary(rows):
    return {name: (min if name.startswith('gap') else max)(row[name] for row in rows)
            for name in ['stretchMax', 'stretchP99', 'verticalDeltaMm', 'gapMinMm', 'gapP05Mm', 'insidePct']}


def analyze(case, motion, samples):
    panel = Panel(case)
    key = panel.key
    assert digest(panel.file('glb')) == case['sha256']
    if case.get('sidecarBytes'):
        assert panel.file('ara-cloth.json').stat().st_size == case['sidecarBytes']
    times, traces, shots = {}, {}, {}
    variants = ['builder', 'three', 'blender']
    if case.get('sidecarBytes'):
        assert motion['cases'][key]['sha256'] == case['sha256']
        variants += ['adjusted', 'proxy']
    for player in variants:
        traces[player] = panel.trace(player)
        if player == 'proxy':
            continue
        data = json.loads(panel.file(player + '.json').read_text())
        assert data.pop('sha256') == case['sha256']
        times[player] = timing(data)
        for frame in ([12, 21, 'reference'] if V2 else [12, 21]):
            file = SHOTS / f'{key}-{player}-{frame}.png'
            assert struct.unpack('>II', file.read_bytes()[16:24]) == (SPEC['camera']['width'], SPEC['camera']['height'])
            shots[file.name] = digest(file)
    if case.get('body') == 'A':
        file = HERE / 'shots' / f'{key}-editor.png'
        shots[file.name] = digest(file)
    raw = panel.trace('raw')
    parity = dict(builderRawVsThree=compare(raw, traces['three']),
                  blenderVsThree=compare(traces['blender'], traces['three']))
    if 'adjusted' in traces:
        parity['adjustedVsBuilder'] = compare(traces['adjusted'], traces['builder'])
    elif not case.get('hasHang'):
        parity['noCorrection'] = compare(traces['builder'], raw)
    for name, error in parity.items():
        assert max(error.values()) < TOLERANCE_MM, (key, name, error)
    correction = compare(traces['builder'], raw)
    totals = {}
    for player, trace in traces.items():
        rows = []
        for i, pose in zip(RUN if player == 'proxy' else range(len(trace)), trace):
            clip, frame = SPEC['frames'][i]
            metrics = panel.metrics(pose.astype(float))
            metrics['fromPlainMaxMm'] = rounded(1000 * length(pose[:-6] - traces['three'][i, :-6]).max())
            row = dict(case=key, player=player, clip=clip, frame=frame, timeS=rounded(frame / 30, 6), **metrics)
            rows.append(row)
        samples.extend(rows)
        totals[player] = {clip: sample_summary([row for row in rows if row['clip'] == clip])
                          for clip in (['Run'] if player == 'proxy' else SPEC['clips'])}
    print(key, 'max error mm', max(max(e.values()) for e in parity.values()), 'correction mm', correction['panelMaxMm'])
    extra = {k: case[k] for k in ('sidecarBytes', 'hangBytes') if k in case}
    return dict(sha256=case['sha256'], glbBytes=panel.file('glb').stat().st_size,
                **extra, bones=len(case['bones']), material=case['material'],
                heightM=rounded(case['height']), vertices=panel.count, triangles=case['triangles'],
                thighVertices=int(panel.thigh.sum()), hemEdges=len(panel.a), hemCeilingM=rounded(panel.limit, 6),
                radii=case['radii'], rest=panel.metrics(np.vstack([panel.rest, case['restJoints']])),
                parity=parity, maxCorrectionMm=correction['panelMaxMm'],
                worstByClip=totals, timings=times, screenshots=shots)


def paired_loads(player):
    data = json.loads((WORK / (player + '-cost.json')).read_text())
    series = data['loads']
    assert len(series) == 20
    summary = {}
    for file in SPEC['files']:
        rows = [s for s in series if s['key'] == file['key']]
        assert all(s['sha256'] == file['sha256'] for s in rows)
        assert [s.get('passIndex', s.get('pass')) for s in rows] == list(range(5))
        assert sorted([j % 4 for j, s in enumerate(series) if j >= 4 and s['key'] == file['key']]) == [0, 1, 2, 3]
        summary[file['key']] = {
            field: rounded(np.median([s[field] for s in rows[1:]]), 2)
            for field in ['loadMs', 'downloadMs', 'parseMs'] if field in rows[0]
        }
    data['median'] = summary
    return data


def controls():
    """Both four-clip GLBs get the same 117 mm lower panel band as the two releases."""
    rows = []
    for case in SPEC['controls']:
        panel = Panel(case)
        key = case['key']
        actual = json.loads(panel.file('three.json').read_text())
        assert actual['sha256'] == case['sha256'] == digest(panel.file('glb'))
        assert case['hemBand'] == 0.117
        poses = panel.array('three', '<f4').reshape(len(RUN), panel.count + 6, 3)
        assert np.isfinite(poses).all()
        for i, pose in zip(RUN, poses):
            clip, frame = SPEC['frames'][i]
            rows.append(dict(case=key, player='three', clip=clip, frame=frame, timeS=rounded(frame / 30, 6),
                             **panel.metrics(pose.astype(float)), fromPlainMaxMm=0.0))
    assert len(rows) == 44
    return rows


def write_rows(path, rows):
    with path.open('w', newline='') as fp:
        writer = csv.DictWriter(fp, fieldnames=list(rows[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)
    return digest(path)


def main():
    assert bool(SPEC.get('v2')) == V2
    motion = {} if V2 else json.loads((WORK / 'motion.json').read_text())
    cases = SPEC['cases']
    assert len(cases) == (2 if V2 else 6) and len(RUN) == 22
    pack_hash = SPEC['inventory']['v2']['packSHA256'] if V2 else SPEC['packSHA256']
    targets = cases[0]['targets']
    assert len(targets) == 34 and all(c['targets'] == targets for c in cases)
    pack = WORK / 'v2/control.ara-pack.json' if SPEC.get('historical') else HERE.parent / 'pack/Aster.ara-pack.json'
    assert digest(pack) == pack_hash
    samples = []
    result = dict(camera=SPEC['camera'], clips=SPEC['clips'], targets=targets, packSHA256=pack_hash,
                  fps=30, framesPerCase=len(SPEC['frames']), toleranceMM=TOLERANCE_MM,
                  motion=motion, cases={c['key']: analyze(c, motion, samples) for c in cases})
    dest = HERE
    if V2:
        from comparison import breakdown, table, visibility
        result.pop('motion')
        result.update(inventory=SPEC['inventory'], files=SPEC['files'],
                      imports={player: paired_loads(player) for player in ('three', 'blender')})
        dest = WORK if SPEC['draft'] else HERE / 'v2'
        if dest != WORK:
            (dest / 'shots').mkdir(parents=True, exist_ok=True)
            for case in result['cases'].values():
                for image in case['screenshots']:
                    shutil.copyfile(SHOTS / image, dest / 'shots' / image)
        for file in result['files']:
            inventory = result['inventory']['v1' if file['key'] == 'Control' else 'v2']
            file['bytesByType'] = breakdown(WORK / (file['key'] + '.glb'), inventory)
            assert sum(file['bytesByType'].values()) == file['glbBytes']
        rows = controls() + [r for r in samples if r['player'] == 'three' and r['clip'] == 'Run']
        assert len(rows) == 88
        result['runSHA256'] = write_rows(dest / 'run.csv', rows)
        feedback = json.loads((dest / 'feedback.json').read_text())
        for c in cases:
            assert feedback[c['key']]['sha256'] == c['sha256']
        result['feedbackSHA256'] = digest(dest / 'feedback.json')
        (dest / 'comparison.md').write_text(table(result, rows) + '\n' + visibility(feedback))
        result['comparisonSHA256'] = digest(dest / 'comparison.md')
    result['samplesSHA256'] = write_rows(dest / 'samples.csv', samples)
    (dest / 'report.json').write_text(json.dumps(result, indent=2, allow_nan=False) + '\n')
    print(len(samples), 'pose records')


if __name__ == '__main__':
    main()
