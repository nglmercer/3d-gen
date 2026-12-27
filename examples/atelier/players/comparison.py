"""Comparable byte, load and plain GLB motion tables for the four Camelia exports."""
import json
import struct


def breakdown(path, pack):
    with path.open('rb') as src:
        magic, version, size, length, tag = struct.unpack('<4sIII4s', src.read(20))
        assert (magic, version, size, tag) == (b'glTF', 2, path.stat().st_size, b'JSON')
        doc = json.loads(src.read(length))
        binary, tag = struct.unpack('<I4s', src.read(8))
        assert tag == b'BIN\0' and size == 28 + length + binary
    # Count shared samplers and images only once, even if multiple tracks use them.
    images = {img['bufferView'] for img in doc['images']}
    motion = {doc['accessors'][sampler[field]]['bufferView']
              for anim in doc['animations'] for sampler in anim['samplers'] for field in ('input', 'output')}
    assert not (images & motion)
    views = doc['bufferViews']
    spans = sorted((view.get('byteOffset', 0), view['byteLength']) for view in views)
    assert all(start + n <= next_start for (start, n), (next_start, _) in zip(spans, spans[1:]))
    assert sum(spans[-1]) <= binary
    tracks = sum(views[i]['byteLength'] for i in motion)
    textures = sum(views[i]['byteLength'] for i in images)
    atlas = pack['atlasBytes']
    assert atlas in {views[i]['byteLength'] for i in images}
    return dict(headersJson=28 + length, atlas=atlas, otherImages=textures - atlas,
                animation=tracks, geometryAndPadding=binary - textures - tracks)


def table(report, rows):
    files = report['files']
    old, new = report['inventory']['v1'], report['inventory']['v2']
    lines = ['# Camelia in the four exports', '',
             'Control and Matched share the body, face, hair and four-clip recipe. Only the garment pack changes. '
             'Atelier and Lirio are complete five-clip examples. Their total deltas also include the other design changes.',
             '', '## Pack and garment', '', '| Measurement | v1 | v2 | Change |', '| --- | ---: | ---: | ---: |']
    for key, label in [('points', 'Garment points'), ('remaining', 'Room below 120,000'), ('packedUVs', 'UV pairs'),
                       ('faces', 'Source faces'), ('meshBytes', 'Packed garment mesh bytes'),
                       ('atlasBytes', 'Garment PNG bytes'), ('packBytes', 'Complete pack bytes')]:
        lines.append(f'| {label} | {old[key]:,} | {new[key]:,} | {new[key] - old[key]:+,} |')
    def atlas(p):
        return f"{p['width']} × {p['height']}"
    pixels = new['width'] * new['height'] / (old['width'] * old['height'])
    lines.extend([f'| Atlas pixels | {atlas(old)} | {atlas(new)} | {pixels:g}× |',
                  '', '## GLB bytes', '',
                  '| File | Total | Δ vs Control | Headers + JSON | Dress PNG | Other images | Tracks | Other binary |',
                  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'])
    for f in files:
        b = f['bytesByType']
        delta = f['glbBytes'] - files[0]['glbBytes']
        change = f"{delta:+,} ({100 * delta / files[0]['glbBytes']:+.2f}%)" if delta else '—'
        lines.append(f"| {f['key']} | {f['glbBytes']:,} | {change} | {b['headersJson']:,} | {b['atlas']:,} | "
                     f"{b['otherImages']:,} | {b['animation']:,} | {b['geometryAndPadding']:,} |")
    lines.extend(['', 'Tracks include key times and values. Other binary includes mesh attributes, indices, '
                  'morph targets, inverse bind matrices and padding. The columns sum to the file on disk.',
                  '', '| File | Joints | Total vertices | Total triangles | Dress vertices | Dress triangles |',
                  '| --- | ---: | ---: | ---: | ---: | ---: |'])
    for f in files:
        lines.append(f"| {f['key']} | {f['skinJoints']} | {f['vertices']:,} | {f['triangles']:,} | "
                     f"{f['garmentVertices']:,} | {f['garmentTriangles']:,} |")
    lines.extend(['', '## Timed GLB imports in milliseconds', '',
                  '| File | Three total | Δ | Transfer | Parse | Blender | Δ |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: |'])
    def timing(player, name):
        data = report['imports'][player]
        baseline = data['median']['Control']['loadMs']
        med = data['median'][name]['loadMs']
        times = [r['loadMs'] for r in data['loads'] if r['key'] == name][1:]
        delta = f'{med-baseline:+.2f}' if name != 'Control' else '—'
        return f'{med:,.2f} ({min(times):,.2f}–{max(times):,.2f}) | {delta}'
    for f in files:
        name = f['key']
        t = report['imports']['three']['median'][name]
        lines.append(f"| {name} | {timing('three', name)} | {t['downloadMs']:.2f} | {t['parseMs']:.2f} | {timing('blender', name)} |")
    lines.extend(['', 'Totals show the median and observed range of four balanced loads after one warm-up. '
                  'Each delta compares medians against Control on the same host. Transfer and parse medians are independent. '
                  'See [all timed imports](report.json) for individual trials and [the protocol](README.md#timing-protocol) for limits.',
                  '', '## Frame cost for the two releases', '',
                  '| Body | Builder setup | Ara FPS | Three FPS | Blender pose ms | Blender still s |',
                  '| --- | ---: | ---: | ---: | ---: | ---: |'])
    for name, case in report['cases'].items():
        t = case['timings']
        renders = t['blender']['rendersMs'].values()
        lines.append(f"| {name} | {t['builder']['loadMs']/1000:.2f} s | {t['builder']['runFps']:.2f} | "
                     f"{t['three']['runFps']:.2f} | {t['blender']['runMedianMs']:.2f} | {sum(renders)/len(renders)/1000:.2f} |")
    lines.extend(['', 'Builder setup covers the recipe change, rebuild and texture readiness. Browser FPS include the '
                  'pose update, the 400 × 560 draw and a blocking read of one pixel on a single CPU with SwiftShader. '
                  'The Blender columns show median pose evaluation time during Run and mean CPU time per rendered still. '
                  'Both browser and Blender results depend on host load. The separate shader diagnostic is excluded.',
                  '', '## Run at the two reference times', '',
                  '| File | Time | Maximum stretch | p99 stretch | Minimum thigh gap | Inside proxy |',
                  '| --- | ---: | ---: | ---: | ---: | ---: |'])
    for r in rows:
        if r['frame'] in (12, 21):
            lines.append(f"| {r['case']} | {r['timeS']:.2f} s | {r['stretchMax']:.4f}× | {r['stretchP99']:.4f}× | "
                         f"{r['gapMinMm']:.2f} mm | {r['insidePct']:.2f}% |")
    lines.extend(['', '## Over all 22 Run samples', '',
                  '| File | Maximum stretch | Minimum thigh gap | Samples below zero |',
                  '| --- | ---: | ---: | ---: |'])
    for f in files:
        subset = [r for r in rows if r['case'] == f['key']]
        assert [r['frame'] for r in subset] == list(range(22))
        peak = max(r['stretchMax'] for r in subset)
        gap = min(r['gapMinMm'] for r in subset)
        crossed = sum(r['gapMinMm'] < 0 for r in subset)
        lines.append(f"| {f['key']} | {peak:.4f}× | {gap:.2f} mm | {crossed} |")
    lines.extend(['', '[All 88 samples](run.csv) use plain GLTFLoader skinning at 30 Hz. Stretch is relative to each '
                  "mesh's own rest edges over 1 mm long, with both ends in the lowest 117 mm of the panel. The thigh "
                  'measurement uses a tapered envelope and only points between hip and knee at rest. '
                  'See [triangle intersections](feedback.json) for direct surface tests on the two v2 releases.', ''])
    return '\n'.join(lines)


def visibility(feedback):
    lines = ['## WebGL2 readback and surface checks', '',
             'The builder ran in Chromium with ANGLE and SwiftShader. The table covers every sampled Run pose, '
             'two opposing Walk steps and one pose each from Idle, Wave and Reference. '
             'CPU error measures the distance from the final shader result to the builder CPU calculation on the outer panel. '
             'The next two columns give the maximum displacement caused by the shader, first on the panel, then across the '
             'complete set of tested cloth triangles.', '',
             '| Body | Frames | Cloth triangles | CPU error | Panel movement | All movement | Contacts before / after | Turned over 90° |',
             '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |']
    for name, result in feedback.items():
        traces = result['traces']
        def maximum(metric):
            return max(t[metric] for t in traces)
        def contacts(field):
            return sum(p[field] for t in traces for p in t['contacts'].values())
        lines.append(f"| {name} | {len(traces)} | {result['testedTriangles']:,} | {maximum('clothMaxMm'):.6f} mm | "
                     f"{maximum('movementMaxMm'):.3f} mm | {maximum('maxAllMm'):.3f} mm | "
                     f"{contacts('before')} / {contacts('after')} | {sum(t['turnedOver90'] for t in traces)} |")
    lines.extend(['', 'Contacts count triangle pairs summed over time against Skin, Briefs, Shoes and Gloves. '
                  'This test uses the rendered surfaces. A negative thigh proxy gap above can occur even with no detected '
                  'surface contact. [Readback method and limits](README.md#reading-back-the-shader-and-checking-occluded-surfaces).',
                  '', '## Lining and exterior pleats', '',
                  'Each pair of figures gives the skinned surface first, followed by the same surface after the cloth shader. '
                  'The two gap columns show the minimum over all frames. Counts are summed over those frames.',
                  '', '| Body | Clip | Samples | Point gap mm | Signed radial gap mm | Below 0.2 mm | Intersecting pairs |',
                  '| --- | --- | ---: | ---: | ---: | ---: | ---: |'])
    for name, result in feedback.items():
        for clip in ('Idle', 'Walk', 'Run', 'Wave', 'Reference'):
            layers = [t['layers'] for t in result['traces'] if t['clip'] == clip]
            def pair(key, reducer=min):
                values = [reducer(frame[stage][key] for frame in layers) for stage in ('before', 'after')]
                return ' / '.join(f'{n:.3f}' if reducer is min else str(n) for n in values)
            lines.append(f"| {name} | {clip} | {len(layers)} | {pair('minMm')} | {pair('signedMinMm')} | "
                         f"{pair('under02mm', sum)} | {pair('pairs', sum)} |")
    lines.extend(['', 'Point gaps measure the distance from each lining vertex to the nearest exterior triangle. '
                  'Signed radial gaps check that the shell lies farther out at the upper lining. '
                  'The [per-frame data](feedback.json) include the median separation and all individual counts.', ''])
    return '\n'.join(lines)
