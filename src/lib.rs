//! Cairn: a local, auditable workspace for coding agents and their humans.

pub mod api;
pub mod client;
pub mod harness;
pub mod mcp;
pub mod model;
pub mod storage;
pub mod desktop;

pub use client::AgentClient;
pub use model::*;
pub use storage::Store;

/// Display and protocol version. Agents can use it for feature detection.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
