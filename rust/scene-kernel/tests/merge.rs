use scene_kernel::{Batch, Fault};

const IDENTITY: [f32; 16] = [
    1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1.,
];

// The same analytical fixture runs through both JS entry points in scripts/scene-kernel-check.ts.
fn fixture() -> Batch {
    let mut batch = Batch::default();
    for _ in 0..2 {
        batch.counts.push([5, 9]);
        batch.matrices.push(IDENTITY);
        batch.positions.extend([
            [7., 7., 7.],
            [0., 0., 0.],
            [1., 0., 0.],
            [2., 0., 0.],
            [0., 1., 1.],
        ]);
        batch.normals.extend([[0., -1., 1.]; 5]);
        batch
            .uv
            .extend([[8., 8.], [0., 0.], [1., 0.], [2., 0.], [0., 1.]]);
        batch.indices.extend([1, 2, 4, 1, 2, 3, 1, 1, 0]);
    }
    batch.matrices[1][0] = -2.;
    batch.matrices[1][5] = 3.;
    batch.matrices[1][10] = 0.5;
    batch.matrices[1][12] = 10.;
    batch
}

#[test]
fn compacts_each_source_and_reverses_reflections() {
    let mut batch = fixture();
    batch.merge().unwrap();
    assert_eq!(batch.indices, [0, 1, 2, 3, 5, 4]);
    assert_eq!(
        batch.positions,
        [
            [0., 0., 0.],
            [1., 0., 0.],
            [0., 1., 1.],
            [10., 0., 0.],
            [8., 0., 0.],
            [10., 3., 0.5],
        ]
    );
    assert_eq!(batch.uv, [[0., 0.], [1., 0.], [0., 1.]].repeat(2));
    let length = 37.0_f64.sqrt();
    assert_eq!(
        batch.normals[3..],
        [[0., (-1. / length) as f32, (6. / length) as f32]; 3]
    );
}

#[test]
fn removes_faces_that_collapse_after_float32_rounding() {
    let mut batch = fixture();
    batch.matrices[0][12] = 1e9;
    batch.indices[9..].fill(3);
    batch.normals.fill([0.; 3]);
    batch.merge().unwrap();
    assert!(
        batch.positions.is_empty()
            && batch.normals.is_empty()
            && batch.uv.is_empty()
            && batch.indices.is_empty()
    );
}

#[test]
fn source_local_bounds_and_batch_limits() {
    let mut batch = fixture();
    batch.indices[0] = 5; // Inside the combined buffer but outside source zero.
    let err = batch.merge().unwrap_err();
    assert_eq!((err.fault, err.source), (Fault::Index, Some(0)));
    let mut batch = fixture();
    batch.counts[1][0] = u32::MAX;
    let err = batch.merge().unwrap_err();
    assert_eq!((err.fault, err.source), (Fault::Layout, Some(1)));
    assert_eq!(
        batch.resize(1, usize::MAX, 0).unwrap_err().fault,
        Fault::TooLarge
    );
    assert_eq!(
        batch.resize(65_537, 0, 0).unwrap_err().fault,
        Fault::TooLarge
    );
    assert_eq!(
        batch.resize(1, 3, 12_000_001).unwrap_err().fault,
        Fault::TooLarge
    );
}

#[test]
fn rejects_invalid_transforms_normals_and_nonfinite_data() {
    let mut batch = fixture();
    batch.matrices[0][0] = 0.;
    assert_eq!(batch.merge().unwrap_err().fault, Fault::Transform);
    let mut batch = fixture();
    batch.matrices[0][3] = 1.;
    assert_eq!(batch.merge().unwrap_err().fault, Fault::Transform);
    let mut batch = fixture();
    batch.positions[2][0] = f32::INFINITY;
    assert_eq!(batch.merge().unwrap_err().fault, Fault::NonFinite);
    let mut batch = fixture();
    batch.normals[1] = [0.; 3];
    assert_eq!(batch.merge().unwrap_err().fault, Fault::ZeroNormal);
}
