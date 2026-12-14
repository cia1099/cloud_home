pub mod detector;
#[cfg(any(target_os = "linux", test))]
mod linux_mounts;
pub mod manager;
pub mod path_resolver;
pub mod select;

pub use manager::DriveManager;
