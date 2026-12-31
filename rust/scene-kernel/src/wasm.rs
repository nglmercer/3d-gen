//! ABI v1. Rust owns all allocations. JS fills the exposed buffers between resize and merge.
//! There are no host-supplied pointers and merge performs no additional allocations.
use super::{Batch, Error};
use std::cell::RefCell;

thread_local! {
    static BATCH: RefCell<Batch> = RefCell::new(Batch::default());
}

fn status(result: Result<(), Error>) -> u32 {
    match result {
        Ok(()) => 0,
        Err(error) => (error.source.map_or(0, |s| s as u32 + 1) << 8) | error.fault as u32,
    }
}

#[no_mangle]
pub extern "C" fn version() -> u32 {
    1
}

#[no_mangle]
pub extern "C" fn resize(sources: usize, vertices: usize, indices: usize) -> u32 {
    BATCH.with(|b| status(b.borrow_mut().resize(sources, vertices, indices)))
}

#[no_mangle]
pub extern "C" fn buffer(slot: u32) -> usize {
    BATCH.with(|b| {
        let mut batch = b.borrow_mut();
        match slot {
            0 => batch.counts.as_mut_ptr() as usize,
            1 => batch.matrices.as_mut_ptr() as usize,
            2 => batch.positions.as_mut_ptr() as usize,
            3 => batch.normals.as_mut_ptr() as usize,
            4 => batch.uv.as_mut_ptr() as usize,
            5 => batch.indices.as_mut_ptr() as usize,
            _ => 0,
        }
    })
}

#[no_mangle]
pub extern "C" fn merge() -> u32 {
    BATCH.with(|b| status(b.borrow_mut().merge()))
}

#[no_mangle]
pub extern "C" fn vertices() -> usize {
    BATCH.with(|b| b.borrow().positions.len())
}

#[no_mangle]
pub extern "C" fn indices() -> usize {
    BATCH.with(|b| b.borrow().indices.len())
}
