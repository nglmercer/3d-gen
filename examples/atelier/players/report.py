"""Reduce pose traces with the same geometry tests in every player. NumPy only."""
import csv
import hashlib
import json
import struct
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
WORK = HERE / 'work'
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
        self.limit = self.rest[:, 1].min() + (.760 - .6679185) * case['height'] / 1.68163857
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
    assert len(values) == len(RUN)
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
    if case['sidecarBytes']:
        assert panel.file('ara-cloth.json').stat().st_size == case['sidecarBytes']
    times, traces, shots = {}, {}, {}
    variants = ['builder', 'three', 'blender']
    if case['sidecarBytes']:
        assert motion['cases'][key]['sha256'] == case['sha256']
        variants += ['adjusted', 'proxy']
    for player in variants:
        traces[player] = panel.trace(player)
        if player == 'proxy':
            continue
        data = json.loads(panel.file(player + '.json').read_text())
        assert data.pop('sha256') == case['sha256']
        times[player] = timing(data)
        for frame in [12, 21]:
            file = HERE / 'shots' / f'{key}-{player}-{frame}.png'
            assert struct.unpack('>II', file.read_bytes()[16:24]) == (SPEC['camera']['width'], SPEC['camera']['height'])
            shots[file.name] = digest(file)
    if case['body'] == 'A':
        file = HERE / 'shots' / f'{key}-editor.png'
        shots[file.name] = digest(file)
    raw = panel.trace('raw')
    parity = dict(builderRawVsThree=compare(raw, traces['three']),
                  blenderVsThree=compare(traces['blender'], traces['three']))
    if 'adjusted' in traces:
        parity['adjustedVsBuilder'] = compare(traces['adjusted'], traces['builder'])
    else:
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
    return dict(sha256=case['sha256'], glbBytes=case['bytes'], sidecarBytes=case['sidecarBytes'],
                hangBytes=case['hangBytes'], bones=len(case['bones']), material=case['material'],
                heightM=rounded(case['height']), vertices=panel.count, triangles=case['triangles'],
                thighVertices=int(panel.thigh.sum()), hemEdges=len(panel.a), hemCeilingM=rounded(panel.limit, 6),
                radii=case['radii'], rest=panel.metrics(np.vstack([panel.rest, case['restJoints']])),
                parity=parity, maxCorrectionMm=correction['panelMaxMm'],
                worstByClip=totals, timings=times, screenshots=shots)


def main():
    motion = json.loads((WORK / 'motion.json').read_text())
    cases = SPEC['cases']
    assert len(cases) == 6 and len(RUN) == 22
    targets = cases[0]['targets']
    assert len(targets) == 34 and all(c['targets'] == targets for c in cases)
    assert digest(HERE.parent / 'pack' / 'Aster.ara-pack.json') == SPEC['packSHA256']
    samples = []
    result = dict(camera=SPEC['camera'], clips=SPEC['clips'], targets=targets, packSHA256=SPEC['packSHA256'],
                  fps=30, framesPerCase=len(SPEC['frames']), toleranceMM=TOLERANCE_MM,
                  motion=motion, cases={c['key']: analyze(c, motion, samples) for c in cases})
    with (HERE / 'samples.csv').open('w', newline='') as fp:
        writer = csv.DictWriter(fp, fieldnames=list(samples[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(samples)
    result['samplesSHA256'] = digest(HERE / 'samples.csv')
    (HERE / 'report.json').write_text(json.dumps(result, indent=2, allow_nan=False) + '\n')
    print(len(samples), 'pose records')


if __name__ == '__main__':
    main()
