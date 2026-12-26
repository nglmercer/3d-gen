"""Comprueba desde Blender que se conservan todos los triángulos del archivo exportado."""
import json
from pathlib import Path
import struct


def triangulos_glb():
    ruta = Path(__file__).resolve().parents[1] / 'modelo' / 'Atelier.glb'
    with ruta.open('rb') as f:
        magic, version, total, longitud, tipo = struct.unpack('<4sIII4s', f.read(20))
        assert (magic, version, tipo) == (b'glTF', 2, b'JSON')
        assert total == ruta.stat().st_size
        doc = json.loads(f.read(longitud))
    assert len(doc['meshes']) == 1
    indices = 0
    for pieza in doc['meshes'][0]['primitives']:
        assert pieza.get('mode', 4) == 4
        cantidad = doc['accessors'][pieza['indices']]['count']
        assert cantidad and cantidad % 3 == 0
        indices += cantidad
    return indices // 3
