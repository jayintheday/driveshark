// Permissions.swift — the Full Disk Access probe.
//
// docs/scanner-contract.md: `capabilities.fullDiskAccess` has three states
// because "unknown" is honest — the scanner can be certain it was refused, or
// certain it read a protected path, and in between it should not guess.
//
// FILESYSTEM-SEMANTICS.md §6 is why this matters more than it looks: without
// FDA, ~/Library/Mail, Messages, Safari and Time Machine fail with EPERM, and
// the shortfall is what the whole `hidden space` bucket is made of. DriveShark
// does not demand the permission up front — it scans without it, attributes the
// shortfall visibly, and puts a "how to grant it" panel in Preferences. That
// only works if this probe is right about which of the three states it is in.
//
// The probe deliberately does no more than attempt to open three directories.
// It does not read a file, list a directory or stat anything inside one: the
// TCC boundary is crossed by the attempt itself, and anything further would be
// the scanner reading the user's mail to find out whether it is allowed to.

import Foundation

/// What happened when one protected directory was probed.
public enum ProbeOutcome: Equatable {
    /// The directory opened. Whatever else is true, this process is not being
    /// refused by TCC.
    case opened
    /// EPERM. On these paths that is TCC, not a mode bit.
    case refused
    /// ENOENT. The user has never run Mail, or the folder was removed. Says
    /// nothing either way about the permission.
    case absent
    /// Anything else, carried rather than collapsed so a surprise shows up in
    /// `probe` output instead of being folded into a verdict.
    case failed(Int32)
}

public struct PermissionsReport {
    /// One of `Wire.FDA_GRANTED`, `Wire.FDA_DENIED`, `Wire.FDA_UNKNOWN`.
    public let fullDiskAccess: String
    /// Per-path detail, in probe order, for the `probe` subcommand and for a
    /// bug report that has to explain a verdict.
    public let outcomes: [(path: String, outcome: ProbeOutcome)]
}

public enum Permissions {
    /// The three TCC-protected directories the probe uses. All three sit under
    /// the user's own Library, so none of them requires guessing at another
    /// account's layout, and all three are protected on every macOS 14 machine.
    public static func protectedPaths() -> [String] {
        let home = homeDirectory()
        return [
            home + "/Library/Mail",
            home + "/Library/Safari",
            home + "/Library/Messages",
        ]
    }

    /// The verdict, and how it was reached.
    ///
    /// The rule, in this order:
    ///
    ///   * EPERM on ANY of them  -> denied. One refusal is proof; the others
    ///     may be absent on a machine where the user never opened Mail.
    ///   * ENOENT on ALL of them -> unknown. Nothing was refused and nothing
    ///     was read, so there is no evidence either way. This is the case
    ///     "unknown" exists for.
    ///   * otherwise             -> granted.
    ///
    /// EACCES is NOT treated as a refusal here. TCC returns EPERM on these
    /// paths; EACCES would mean an ordinary mode bit, which is a different
    /// fact about a different problem. Folding it in would let a chmod on a
    /// home directory read as a missing system permission and send the user to
    /// the wrong settings pane. It is reported in `outcomes` and, on its own,
    /// leaves the verdict at whatever the other paths said.
    public static func probeFullDiskAccess() -> PermissionsReport {
        var outcomes: [(path: String, outcome: ProbeOutcome)] = []
        for path in protectedPaths() {
            outcomes.append((path, probeOne(path)))
        }

        if outcomes.contains(where: { $0.outcome == .refused }) {
            return PermissionsReport(fullDiskAccess: Wire.FDA_DENIED, outcomes: outcomes)
        }
        if outcomes.allSatisfy({ $0.outcome == .absent }) {
            return PermissionsReport(fullDiskAccess: Wire.FDA_UNKNOWN, outcomes: outcomes)
        }
        if outcomes.contains(where: { $0.outcome == .opened }) {
            return PermissionsReport(fullDiskAccess: Wire.FDA_GRANTED, outcomes: outcomes)
        }
        // Every path failed for some other reason. Nothing was refused and
        // nothing was read: that is the definition of unknown.
        return PermissionsReport(fullDiskAccess: Wire.FDA_UNKNOWN, outcomes: outcomes)
    }

    private static func probeOne(_ path: String) -> ProbeOutcome {
        do {
            let handle = try DirectoryHandle(path: path)
            handle.closeHandle()
            return .opened
        } catch let error as DirectoryOpenError {
            switch error.code {
            case EPERM: return .refused
            case ENOENT: return .absent
            default: return .failed(error.code)
            }
        } catch {
            return .failed(0)
        }
    }

    /// The real home directory, from the password database rather than from the
    /// environment. $HOME is inherited from whoever spawned this process and can
    /// be anything; the scanner is asking about a specific user's TCC-protected
    /// folders and needs the account's own answer.
    public static func homeDirectory() -> String {
        if let pw = getpwuid(getuid()), let dir = pw.pointee.pw_dir {
            return String(cString: dir)
        }
        return ProcessInfo.processInfo.environment["HOME"] ?? NSHomeDirectory()
    }
}
