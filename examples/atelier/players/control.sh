#!/usr/bin/env bash
# Run from the repository root. Only two historical input files are needed.
set -euo pipefail
dest=examples/atelier/players/work/v2
mkdir -p "$dest"
git show a7d6edf2c7ecfa340683d06983bd8c280ac10718:examples/atelier/pack/Aster.ara-pack.json > "$dest/control.ara-pack.json"
git show a7d6edf2c7ecfa340683d06983bd8c280ac10718:examples/atelier/modelo/Atelier.params.json > "$dest/control.params.json"
node --import tsx examples/atelier/players/v2.mts --control
