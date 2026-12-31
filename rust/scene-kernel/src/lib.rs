//! Merge static indexed triangles sharing one material and destination frame.
//! Inputs and outputs use Float32, with Float64 intermediates to match JavaScript.
#[cfg(target_arch = "wasm32")]
mod wasm;

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
#[repr(u8)]
pub enum Fault {
    TooLarge = 1,
    Allocation,
    Layout,
    NonFinite,
    Transform,
    Index,
    ZeroNormal,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Error {
    pub fault: Fault,
    pub source: Option<usize>,
}

impl From<Fault> for Error {
    fn from(fault: Fault) -> Self {
        Self {
            fault,
            source: None,
        }
    }
}

#[derive(Default)]
pub struct Batch {
    /// [vertex count, index count] per source. Indices are local to each source.
    pub counts: Vec<[u32; 2]>,
    /// Column-major affine matrices, one per source.
    pub matrices: Vec<[f32; 16]>,
    pub positions: Vec<[f32; 3]>,
    pub normals: Vec<[f32; 3]>,
    pub uv: Vec<[f32; 2]>,
    pub indices: Vec<u32>,
    remap: Vec<u32>,
}

fn limits(sources: usize, vertices: usize, indices: usize) -> Result<(), Fault> {
    if sources > 65_536 || vertices > 2_000_000 || indices > 12_000_000 {
        return Err(Fault::TooLarge);
    }
    Ok(())
}

fn resize<T: Default + Copy>(v: &mut Vec<T>, len: usize) -> Result<(), Fault> {
    v.try_reserve_exact(len.saturating_sub(v.len()))
        .map_err(|_| Fault::Allocation)?;
    v.resize(len, T::default());
    Ok(())
}

type Vec3 = [f64; 3];

fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn degenerate(a: [f32; 3], b: [f32; 3], c: [f32; 3]) -> bool {
    let edge = |p: [f32; 3]| std::array::from_fn(|k| p[k] as f64 - a[k] as f64);
    let area = cross(edge(b), edge(c));
    // Twice the area in square metres, measured after rounding to the exported Float32 coordinates.
    dot(area, area) <= 1e-24
}

#[derive(Default)]
struct Cursor {
    vertex: usize,
    index: usize,
}

impl Batch {
    /// Reuse the same allocation for successive material groups. Fill every input after resizing.
    pub fn resize(&mut self, sources: usize, vertices: usize, indices: usize) -> Result<(), Error> {
        limits(sources, vertices, indices)?;
        resize(&mut self.counts, sources)?;
        resize(&mut self.matrices, sources)?;
        resize(&mut self.positions, vertices)?;
        resize(&mut self.normals, vertices)?;
        resize(&mut self.uv, vertices)?;
        resize(&mut self.indices, indices)?;
        resize(&mut self.remap, vertices)?;
        Ok(())
    }

    /// Consumes the transforms and counts, compacting the four output arrays in place.
    /// On failure discard the partial output and refill the batch before the next merge.
    pub fn merge(&mut self) -> Result<(), Error> {
        let vertices = self.positions.len();
        let indices = self.indices.len();
        limits(self.counts.len(), vertices, indices)?;
        if self.matrices.len() != self.counts.len()
            || self.normals.len() != vertices
            || self.uv.len() != vertices
        {
            return Err(Fault::Layout.into());
        }
        resize(&mut self.remap, vertices)?;
        let mut input = Cursor::default();
        let mut output = Cursor::default();
        for source in 0..self.counts.len() {
            self.merge_source(source, &mut input, &mut output)
                .map_err(|fault| Error {
                    fault,
                    source: Some(source),
                })?;
        }
        if input.vertex != vertices || input.index != indices {
            return Err(Fault::Layout.into());
        }
        self.positions.truncate(output.vertex);
        self.normals.truncate(output.vertex);
        self.uv.truncate(output.vertex);
        self.indices.truncate(output.index);
        self.counts.clear();
        self.matrices.clear();
        Ok(())
    }

    fn merge_source(
        &mut self,
        s: usize,
        input: &mut Cursor,
        output: &mut Cursor,
    ) -> Result<(), Fault> {
        let [vertices, indices] = self.counts[s].map(|n| n as usize);
        if vertices > self.positions.len() - input.vertex
            || indices > self.indices.len() - input.index
            || indices % 3 != 0
        {
            return Err(Fault::Layout);
        }
        let m = self.matrices[s].map(f64::from);
        if !m.iter().all(|x| x.is_finite()) {
            return Err(Fault::NonFinite);
        }
        // The cofactor matrix is det(M) * M^(-T). Only the sign of det survives normalization.
        let a = [m[0], m[1], m[2]];
        let b = [m[4], m[5], m[6]];
        let c = [m[8], m[9], m[10]];
        let cofactor = [cross(b, c), cross(c, a), cross(a, b)];
        let det = dot(a, cofactor[0]);
        if det == 0.0 || m[3] != 0.0 || m[7] != 0.0 || m[11] != 0.0 || m[15] != 1.0 {
            return Err(Fault::Transform);
        }
        let base = input.vertex;
        let first = output.index;
        let remap = &mut self.remap[..vertices];
        remap.fill(0);
        for k in base..base + vertices {
            let [x, y, z] = self.positions[k].map(f64::from);
            self.positions[k] =
                std::array::from_fn(|j| (a[j] * x + b[j] * y + c[j] * z + m[12 + j]) as f32);
            if !self.positions[k]
                .iter()
                .chain(&self.normals[k])
                .chain(&self.uv[k])
                .all(|x| x.is_finite())
            {
                return Err(Fault::NonFinite);
            }
        }
        for f in (input.index..input.index + indices).step_by(3) {
            let mut tri = [self.indices[f], self.indices[f + 1], self.indices[f + 2]];
            if tri.iter().any(|&i| i as usize >= vertices) {
                return Err(Fault::Index);
            }
            let [a, b, c] = tri.map(|i| self.positions[base + i as usize]);
            if degenerate(a, b, c) {
                continue;
            }
            if det < 0.0 {
                tri.swap(1, 2);
            }
            for i in tri {
                remap[i as usize] = 1;
                self.indices[output.index] = i;
                output.index += 1;
            }
        }
        // The output cursor never passes the input cursor, including across source boundaries.
        // Preserve split vertices at UV seams and sharp edges.
        for (local, id) in remap.iter_mut().enumerate() {
            if *id == 0 {
                continue;
            }
            let k = base + local;
            let [x, y, z] = self.normals[k].map(f64::from);
            let n: Vec3 = std::array::from_fn(|j| {
                cofactor[0][j] * x + cofactor[1][j] * y + cofactor[2][j] * z
            });
            let len = dot(n, n).sqrt().copysign(det);
            if len == 0.0 {
                return Err(Fault::ZeroNormal);
            }
            self.positions[output.vertex] = self.positions[k];
            self.normals[output.vertex] = n.map(|x| (x / len) as f32);
            self.uv[output.vertex] = self.uv[k];
            *id = output.vertex as u32;
            output.vertex += 1;
        }
        for index in &mut self.indices[first..output.index] {
            *index = remap[*index as usize];
        }
        input.vertex += vertices;
        input.index += indices;
        Ok(())
    }
}
