import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";

const quote = (name) => {
  // NSIS interpolation and control characters cannot come from payload names.
  if (/[\r\n$";]/.test(name)) throw new Error("Unsupported payload filename");
  return name;
};

export async function programFilesManifest(directory, additionalFiles = []) {
  const files = [],
    directories = [];
  async function walk(parts) {
    const entries = await readdir(join(directory, ...parts), {
      withFileTypes: true,
    });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const relative = [...parts, quote(entry.name)];
      if (!parts.length && entry.name.toLowerCase() === "data")
        throw new Error("Runtime data must never be included in a package");
      if (entry.isDirectory()) {
        directories.push(relative.join("\\"));
        await walk(relative);
      } else if (entry.isFile()) files.push(relative.join("\\"));
      else throw new Error("Payload contains a link or unsupported file");
    }
  }
  await walk([]);
  for (const name of additionalFiles) {
    if (!/^resources\\[a-zA-Z0-9_.-]+$/.test(name))
      throw new Error("Invalid installer-owned additional file");
    if (!files.includes(name)) files.push(name);
  }
  files.sort((a, b) => a.localeCompare(b));
  const lines = [
    "; Generated from the clean payload by tools/nsis-program-files.mjs.",
    "!macro superfastRemovePackagedFiles",
    ...files.flatMap((name) => [
      `  IfFileExists "$INSTDIR\\${name}\\*.*" 0 +3`,
      "    SetErrorLevel 2",
      '    Abort "A program file was replaced by a directory. Keep it and contact support."',
    ]),
    "  ClearErrors",
    '  GetTempFileName $superfastTransaction "$INSTDIR"',
    "  ${if} ${Errors}",
    "    SetErrorLevel 2",
    '    Abort "Cannot create rollback directory. Program files and data are preserved."',
    "  ${endif}",
    '  Delete "$superfastTransaction"',
    '  CreateDirectory "$superfastTransaction"',
  ];
  for (const name of directories)
    lines.push(`  CreateDirectory "$superfastTransaction\\${name}"`);
  for (const name of files) {
    lines.push(
      `  \${if} \${FileExists} "$INSTDIR\\${name}"`,
      "    ClearErrors",
      `    Rename "$INSTDIR\\${name}" "$superfastTransaction\\${name}"`,
      "    ${if} ${Errors}",
      "      !insertmacro superfastRestorePackagedFiles",
      "      SetErrorLevel 2",
      '      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."',
      "    ${endif}",
      "  ${endif}",
    );
  }
  for (const name of files)
    lines.push(`  Delete "$superfastTransaction\\${name}"`);
  for (const name of [...directories].reverse())
    lines.push(`  RMDir "$superfastTransaction\\${name}"`);
  lines.push('  RMDir "$superfastTransaction"');
  for (const name of [...directories].reverse())
    lines.push(`  RMDir "$INSTDIR\\${name}"`);
  lines.push("!macroend", "");
  lines.push("!macro superfastRestorePackagedFiles");
  for (const name of files)
    lines.push(
      `  \${if} \${FileExists} "$superfastTransaction\\${name}"`,
      `    Rename "$superfastTransaction\\${name}" "$INSTDIR\\${name}"`,
      "  ${endif}",
    );
  lines.push("!macroend", "");
  const hashes = {};
  for (const name of files) {
    if (!additionalFiles.includes(name))
      hashes[name] = createHash("sha256")
        .update(await readFile(join(directory, ...name.split("\\"))))
        .digest("hex");
  }
  return { files, directories, hashes, source: lines.join("\n") };
}

export default async function afterSign(context) {
  // The pinned builder calls afterSign after EXE resource editing even when
  // signExecutable=false. Its elevation helper is added later by the NSIS target.
  const manifest = await programFilesManifest(context.appOutDir, [
    "resources\\elevate.exe",
  ]);
  await writeFile(
    join(context.packager.projectDir, "build", "program-files.nsh"),
    manifest.source,
  );
  await writeFile(
    join(context.packager.projectDir, "build", "program-install.nsh"),
    installManifest(manifest),
  );
}

// Only current package paths can be swapped. Data, external ledgers and other
// user files are never traversed. Stage and rollback are on the install volume.
export function installManifest({ files, directories, hashes }) {
  const owned = [...files, "${UNINSTALL_FILENAME}"];
  const lines = [
    "; Generated, pinned to this payload. Included at CHECK_APP_RUNNING expansion.",
    "!ifndef SUPERFAST_SAFE_INSTALL",
    "!define SUPERFAST_SAFE_INSTALL",
    "; The stock uninstallOldVersion function is deliberately unused: no destructive pre-uninstall.",
    "!pragma warning disable 6010",
    "!macroundef uninstallOldVersion",
    "!macro uninstallOldVersion ROOT_KEY",
    "  ; Same-location upgrade: retain old files until the new payload is verified.",
    "  StrCpy $R0 0",
    "  ClearErrors",
    "!macroend",
    "!macroundef extractUsing7za",
    "!macro extractUsing7za FILE",
    '  Nsis7z::Extract "${FILE}"',
    "!macroend",
    "!macroundef installApplicationFiles",
    "!macro installApplicationFiles",
    "  ClearErrors",
    '  GetTempFileName $superfastTransaction "$INSTDIR"',
    "  ${if} ${Errors}",
    "    SetErrorLevel 2",
    '    Abort "Cannot create staging directory. Program files and data are preserved."',
    "  ${endif}",
    '  Delete "$superfastTransaction"',
    '  CreateDirectory "$superfastTransaction\\new"',
    '  CreateDirectory "$superfastTransaction\\old"',
    '  SetOutPath "$superfastTransaction\\new"',
    "  !insertmacro extractEmbeddedAppPackage",
    '  File "/oname=$superfastTransaction\\new\\${UNINSTALL_FILENAME}" "${UNINSTALLER_OUT_FILE}"',
    ...owned.flatMap((name) => [
      `  IfFileExists "$INSTDIR\\${name}\\*.*" 0 +3`,
      "    SetErrorLevel 2",
      '    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."',
    ]),
  ];
  for (const name of owned) {
    lines.push(
      `  IfFileExists "$superfastTransaction\\new\\${name}" +2 0`,
      "    Goto superfastStageFailed",
    );
    if (hashes[name])
      lines.push(
        `  \${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\\new\\${name}"`,
        `  StrCmp $R0 "${hashes[name]}" +2 0`,
        "    Goto superfastStageFailed",
      );
  }
  for (const name of directories)
    lines.push(`  CreateDirectory "$superfastTransaction\\old\\${name}"`);
  for (const name of owned)
    lines.push(
      `  \${if} \${FileExists} "$INSTDIR\\${name}"`,
      "    ClearErrors",
      `    Rename "$INSTDIR\\${name}" "$superfastTransaction\\old\\${name}"`,
      "    IfErrors superfastBackupFailed",
      "  ${endif}",
    );
  for (const name of directories)
    lines.push(`  CreateDirectory "$INSTDIR\\${name}"`);
  for (const name of owned)
    lines.push(
      "  ClearErrors",
      `  Rename "$superfastTransaction\\new\\${name}" "$INSTDIR\\${name}"`,
      "  IfErrors superfastDeployFailed",
    );
  lines.push("  Goto superfastInstallDone", "  superfastDeployFailed:");
  for (const name of owned)
    lines.push(
      `  \${ifNot} \${FileExists} "$superfastTransaction\\new\\${name}"`,
      `    Delete "$INSTDIR\\${name}"`,
      "  ${endif}",
    );
  lines.push("  superfastBackupFailed:");
  for (const name of owned)
    lines.push(
      `  \${if} \${FileExists} "$superfastTransaction\\old\\${name}"`,
      "    ClearErrors",
      `    Rename "$superfastTransaction\\old\\${name}" "$INSTDIR\\${name}"`,
      "    IfErrors superfastRestoreFailed",
      "  ${endif}",
    );
  lines.push(
    "  superfastStageFailed:",
    "  SetErrorLevel 2",
    '  Abort "Installation failed. Old program files and data are preserved. Retry after checking free space and permissions. Staging: $superfastTransaction"',
    "  superfastRestoreFailed:",
    "  SetErrorLevel 3",
    '  Abort "Rollback was blocked. Keep $superfastTransaction and restore its old folder before starting. Data was preserved."',
    "  superfastInstallDone:",
    '  SetOutPath "$INSTDIR"',
  );
  for (const name of owned)
    lines.push(`  Delete "$superfastTransaction\\old\\${name}"`);
  for (const tree of ["old", "new"]) {
    for (const name of [...directories].reverse())
      lines.push(`  RMDir "$superfastTransaction\\${tree}\\${name}"`);
    lines.push(`  RMDir "$superfastTransaction\\${tree}"`);
  }
  lines.push('  RMDir "$superfastTransaction"', "!macroend", "!endif", "");
  return lines.join("\n");
}
