// VolumeCapabilities.swift — what a volume says it can do.
//
// In DriveSharkCore rather than beside the `probe` subcommand it grew from,
// because `hello` reports `capabilities.cloneMapping` on EVERY invocation and
// `volumes` reports the sealed-snapshot flag the picker filters on. Those are
// contract-level facts, not command-layer conveniences, and keeping them here
// is also what makes them reachable from the test target.
//
// Uses getattrlist, never an open: no file is ever materialized to ask a volume
// a question about itself.

import Foundation

/// A volume capability bit is not a boolean. The kernel reports which bits it
/// has an opinion about (`valid`) separately from which are set
/// (`capabilities`), so "no" and "the volume did not say" are different facts —
/// and for CLONE_MAPPING, treating the second as the first is how a scanner
/// ends up trusting clone identity it was never promised (§3).
public enum CapabilityState: String {
    case yes
    case no
    case unknown
}

public struct VolumeCapabilityReport {
    public let path: String
    public let cloneMapping: CapabilityState
    public let volumeGroups: CapabilityState
    public let sealed: CapabilityState
    public let sparseFiles: CapabilityState
    public let hardlinks: CapabilityState
    /// Non-zero when the capability query itself failed.
    public let errorCode: Int32

    /// True on the sealed system root, false on an ordinary volume, and NIL
    /// when the volume did not say.
    ///
    /// The picker filters on this (with `readOnly` and `local`), so the fact
    /// that `/` is a sealed read-only snapshot — reporting about 12 GB, which is
    /// meaningless as disk usage, while the user's bytes are on
    /// /System/Volumes/Data — travels beside the data instead of living in
    /// prose somebody has to have read (FILESYSTEM-SEMANTICS.md section 1).
    ///
    /// Optional rather than a plain Bool because `sealed` is a TRI-STATE: the
    /// kernel reports which capability bits it has an opinion about separately
    /// from which are set, and "the volume did not say" is a third answer. On
    /// this machine /dev and an autofs mount both report unknown. Collapsing
    /// that to `false` would be the same mistake as trusting an unadvertised
    /// CLONE_MAPPING. Consumers wanting the tri-state read `sealed` directly.
    public var sealedSnapshot: Bool? {
        switch sealed {
        case .yes: return true
        case .no: return false
        case .unknown: return nil
        }
    }
}

public enum VolumeCapabilities {
    // VOL_CAP_FMT_* from sys/attr.h. Spelled out here because the Swift
    // overlay does not export them, and taken from FILESYSTEM-SEMANTICS.md §3,
    // which read them out of the SDK headers [V].
    static let FMT_HARDLINKS: UInt32 = 0x00000004
    static let FMT_SPARSE_FILES: UInt32 = 0x00000040
    static let FMT_VOL_GROUPS: UInt32 = 0x01000000
    static let FMT_SEALED: UInt32 = 0x02000000
    static let FMT_CLONE_MAPPING: UInt32 = 0x04000000

    public static func query(path: String) -> VolumeCapabilityReport {
        var list = attrlist()
        list.bitmapcount = u_short(ATTR_BIT_MAP_COUNT)
        list.volattr = attrgroup_t(ATTR_VOL_INFO) | attrgroup_t(ATTR_VOL_CAPABILITIES)

        var buffer = [UInt8](repeating: 0, count: 512)
        let rc = buffer.withUnsafeMutableBytes { raw in
            getattrlist(path, &list, raw.baseAddress, raw.count, UInt32(FSOPT_NOFOLLOW))
        }
        guard rc == 0 else {
            return VolumeCapabilityReport(
                path: path, cloneMapping: .unknown, volumeGroups: .unknown, sealed: .unknown,
                sparseFiles: .unknown, hardlinks: .unknown, errorCode: errno
            )
        }

        // Layout: a u32 total length, then vol_capabilities_attr_t.
        let capabilities = buffer.withUnsafeBytes { raw in
            raw.loadUnaligned(fromByteOffset: 4, as: vol_capabilities_attr_t.self)
        }
        let format = capabilities.capabilities.0   // VOL_CAPABILITIES_FORMAT
        let valid = capabilities.valid.0

        func state(_ bit: UInt32) -> CapabilityState {
            guard valid & bit != 0 else { return .unknown }
            return format & bit != 0 ? .yes : .no
        }

        return VolumeCapabilityReport(
            path: path,
            cloneMapping: state(FMT_CLONE_MAPPING),
            volumeGroups: state(FMT_VOL_GROUPS),
            sealed: state(FMT_SEALED),
            sparseFiles: state(FMT_SPARSE_FILES),
            hardlinks: state(FMT_HARDLINKS),
            errorCode: 0
        )
    }
}
