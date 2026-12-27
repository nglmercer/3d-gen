/** Adaptador para el ensayo independiente de los tres GLB de inercia.py. */
import { readFileSync } from 'node:fs';
import { apoyo, type Joint } from '../src/apoyo.mts';
import type { Q } from '../../../src/core/anim/quat';

const { joints, frames }: { joints: Joint[]; frames: [Q, Q][] } = JSON.parse(readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(apoyo(joints, frames)));
