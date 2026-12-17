; Generated from the clean payload by tools/nsis-program-files.mjs.
!macro superfastRemovePackagedFiles
  IfFileExists "$INSTDIR\chrome_100_percent.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\chrome_200_percent.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\d3dcompiler_47.dll\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\dxcompiler.dll\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\dxil.dll\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\ffmpeg.dll\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\icudtl.dat\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\LICENSE.electron.txt\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\LICENSES.chromium.html\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\af.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\am.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\ar.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\bg.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\bn.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\ca.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\cs.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\da.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\de.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\el.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\en-GB.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\en-US.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\es-419.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\es.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\et.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\fa.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\fi.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\fil.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\fr.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\gu.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\he.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\hi.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\hr.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\hu.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\id.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\it.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\ja.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\kn.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\ko.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\lt.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\lv.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\ml.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\mr.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\ms.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\nb.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\nl.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\pl.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\pt-BR.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\pt-PT.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\ro.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\ru.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\sk.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\sl.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\sr.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\sv.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\sw.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\ta.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\te.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\th.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\tr.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\uk.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\ur.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\vi.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\zh-CN.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\locales\zh-TW.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\resources.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\resources\app.asar\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\resources\elevate.exe\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\resources\network\default-network.json\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\resources\runtime\build-info.json\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\resources\runtime\superfast-node.exe\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\snapshot_blob.bin\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\superfast Node.exe\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\v8_context_snapshot.bin\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\vk_swiftshader_icd.json\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\vk_swiftshader.dll\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  IfFileExists "$INSTDIR\vulkan-1.dll\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Keep it and contact support."
  ClearErrors
  GetTempFileName $superfastTransaction "$INSTDIR"
  ${if} ${Errors}
    SetErrorLevel 2
    Abort "Cannot create rollback directory. Program files and data are preserved."
  ${endif}
  Delete "$superfastTransaction"
  CreateDirectory "$superfastTransaction"
  CreateDirectory "$superfastTransaction\locales"
  CreateDirectory "$superfastTransaction\resources"
  CreateDirectory "$superfastTransaction\resources\network"
  CreateDirectory "$superfastTransaction\resources\runtime"
  ${if} ${FileExists} "$INSTDIR\chrome_100_percent.pak"
    ClearErrors
    Rename "$INSTDIR\chrome_100_percent.pak" "$superfastTransaction\chrome_100_percent.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\chrome_200_percent.pak"
    ClearErrors
    Rename "$INSTDIR\chrome_200_percent.pak" "$superfastTransaction\chrome_200_percent.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\d3dcompiler_47.dll"
    ClearErrors
    Rename "$INSTDIR\d3dcompiler_47.dll" "$superfastTransaction\d3dcompiler_47.dll"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\dxcompiler.dll"
    ClearErrors
    Rename "$INSTDIR\dxcompiler.dll" "$superfastTransaction\dxcompiler.dll"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\dxil.dll"
    ClearErrors
    Rename "$INSTDIR\dxil.dll" "$superfastTransaction\dxil.dll"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\ffmpeg.dll"
    ClearErrors
    Rename "$INSTDIR\ffmpeg.dll" "$superfastTransaction\ffmpeg.dll"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\icudtl.dat"
    ClearErrors
    Rename "$INSTDIR\icudtl.dat" "$superfastTransaction\icudtl.dat"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\LICENSE.electron.txt"
    ClearErrors
    Rename "$INSTDIR\LICENSE.electron.txt" "$superfastTransaction\LICENSE.electron.txt"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\LICENSES.chromium.html"
    ClearErrors
    Rename "$INSTDIR\LICENSES.chromium.html" "$superfastTransaction\LICENSES.chromium.html"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\af.pak"
    ClearErrors
    Rename "$INSTDIR\locales\af.pak" "$superfastTransaction\locales\af.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\am.pak"
    ClearErrors
    Rename "$INSTDIR\locales\am.pak" "$superfastTransaction\locales\am.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ar.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ar.pak" "$superfastTransaction\locales\ar.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\bg.pak"
    ClearErrors
    Rename "$INSTDIR\locales\bg.pak" "$superfastTransaction\locales\bg.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\bn.pak"
    ClearErrors
    Rename "$INSTDIR\locales\bn.pak" "$superfastTransaction\locales\bn.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ca.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ca.pak" "$superfastTransaction\locales\ca.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\cs.pak"
    ClearErrors
    Rename "$INSTDIR\locales\cs.pak" "$superfastTransaction\locales\cs.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\da.pak"
    ClearErrors
    Rename "$INSTDIR\locales\da.pak" "$superfastTransaction\locales\da.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\de.pak"
    ClearErrors
    Rename "$INSTDIR\locales\de.pak" "$superfastTransaction\locales\de.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\el.pak"
    ClearErrors
    Rename "$INSTDIR\locales\el.pak" "$superfastTransaction\locales\el.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\en-GB.pak"
    ClearErrors
    Rename "$INSTDIR\locales\en-GB.pak" "$superfastTransaction\locales\en-GB.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\en-US.pak"
    ClearErrors
    Rename "$INSTDIR\locales\en-US.pak" "$superfastTransaction\locales\en-US.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\es-419.pak"
    ClearErrors
    Rename "$INSTDIR\locales\es-419.pak" "$superfastTransaction\locales\es-419.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\es.pak"
    ClearErrors
    Rename "$INSTDIR\locales\es.pak" "$superfastTransaction\locales\es.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\et.pak"
    ClearErrors
    Rename "$INSTDIR\locales\et.pak" "$superfastTransaction\locales\et.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\fa.pak"
    ClearErrors
    Rename "$INSTDIR\locales\fa.pak" "$superfastTransaction\locales\fa.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\fi.pak"
    ClearErrors
    Rename "$INSTDIR\locales\fi.pak" "$superfastTransaction\locales\fi.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\fil.pak"
    ClearErrors
    Rename "$INSTDIR\locales\fil.pak" "$superfastTransaction\locales\fil.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\fr.pak"
    ClearErrors
    Rename "$INSTDIR\locales\fr.pak" "$superfastTransaction\locales\fr.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\gu.pak"
    ClearErrors
    Rename "$INSTDIR\locales\gu.pak" "$superfastTransaction\locales\gu.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\he.pak"
    ClearErrors
    Rename "$INSTDIR\locales\he.pak" "$superfastTransaction\locales\he.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\hi.pak"
    ClearErrors
    Rename "$INSTDIR\locales\hi.pak" "$superfastTransaction\locales\hi.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\hr.pak"
    ClearErrors
    Rename "$INSTDIR\locales\hr.pak" "$superfastTransaction\locales\hr.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\hu.pak"
    ClearErrors
    Rename "$INSTDIR\locales\hu.pak" "$superfastTransaction\locales\hu.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\id.pak"
    ClearErrors
    Rename "$INSTDIR\locales\id.pak" "$superfastTransaction\locales\id.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\it.pak"
    ClearErrors
    Rename "$INSTDIR\locales\it.pak" "$superfastTransaction\locales\it.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ja.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ja.pak" "$superfastTransaction\locales\ja.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\kn.pak"
    ClearErrors
    Rename "$INSTDIR\locales\kn.pak" "$superfastTransaction\locales\kn.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ko.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ko.pak" "$superfastTransaction\locales\ko.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\lt.pak"
    ClearErrors
    Rename "$INSTDIR\locales\lt.pak" "$superfastTransaction\locales\lt.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\lv.pak"
    ClearErrors
    Rename "$INSTDIR\locales\lv.pak" "$superfastTransaction\locales\lv.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ml.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ml.pak" "$superfastTransaction\locales\ml.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\mr.pak"
    ClearErrors
    Rename "$INSTDIR\locales\mr.pak" "$superfastTransaction\locales\mr.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ms.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ms.pak" "$superfastTransaction\locales\ms.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\nb.pak"
    ClearErrors
    Rename "$INSTDIR\locales\nb.pak" "$superfastTransaction\locales\nb.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\nl.pak"
    ClearErrors
    Rename "$INSTDIR\locales\nl.pak" "$superfastTransaction\locales\nl.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\pl.pak"
    ClearErrors
    Rename "$INSTDIR\locales\pl.pak" "$superfastTransaction\locales\pl.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\pt-BR.pak"
    ClearErrors
    Rename "$INSTDIR\locales\pt-BR.pak" "$superfastTransaction\locales\pt-BR.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\pt-PT.pak"
    ClearErrors
    Rename "$INSTDIR\locales\pt-PT.pak" "$superfastTransaction\locales\pt-PT.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ro.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ro.pak" "$superfastTransaction\locales\ro.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ru.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ru.pak" "$superfastTransaction\locales\ru.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\sk.pak"
    ClearErrors
    Rename "$INSTDIR\locales\sk.pak" "$superfastTransaction\locales\sk.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\sl.pak"
    ClearErrors
    Rename "$INSTDIR\locales\sl.pak" "$superfastTransaction\locales\sl.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\sr.pak"
    ClearErrors
    Rename "$INSTDIR\locales\sr.pak" "$superfastTransaction\locales\sr.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\sv.pak"
    ClearErrors
    Rename "$INSTDIR\locales\sv.pak" "$superfastTransaction\locales\sv.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\sw.pak"
    ClearErrors
    Rename "$INSTDIR\locales\sw.pak" "$superfastTransaction\locales\sw.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ta.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ta.pak" "$superfastTransaction\locales\ta.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\te.pak"
    ClearErrors
    Rename "$INSTDIR\locales\te.pak" "$superfastTransaction\locales\te.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\th.pak"
    ClearErrors
    Rename "$INSTDIR\locales\th.pak" "$superfastTransaction\locales\th.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\tr.pak"
    ClearErrors
    Rename "$INSTDIR\locales\tr.pak" "$superfastTransaction\locales\tr.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\uk.pak"
    ClearErrors
    Rename "$INSTDIR\locales\uk.pak" "$superfastTransaction\locales\uk.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ur.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ur.pak" "$superfastTransaction\locales\ur.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\vi.pak"
    ClearErrors
    Rename "$INSTDIR\locales\vi.pak" "$superfastTransaction\locales\vi.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\zh-CN.pak"
    ClearErrors
    Rename "$INSTDIR\locales\zh-CN.pak" "$superfastTransaction\locales\zh-CN.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\zh-TW.pak"
    ClearErrors
    Rename "$INSTDIR\locales\zh-TW.pak" "$superfastTransaction\locales\zh-TW.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources.pak"
    ClearErrors
    Rename "$INSTDIR\resources.pak" "$superfastTransaction\resources.pak"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\app.asar"
    ClearErrors
    Rename "$INSTDIR\resources\app.asar" "$superfastTransaction\resources\app.asar"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\elevate.exe"
    ClearErrors
    Rename "$INSTDIR\resources\elevate.exe" "$superfastTransaction\resources\elevate.exe"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\network\default-network.json"
    ClearErrors
    Rename "$INSTDIR\resources\network\default-network.json" "$superfastTransaction\resources\network\default-network.json"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\runtime\build-info.json"
    ClearErrors
    Rename "$INSTDIR\resources\runtime\build-info.json" "$superfastTransaction\resources\runtime\build-info.json"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\runtime\superfast-node.exe"
    ClearErrors
    Rename "$INSTDIR\resources\runtime\superfast-node.exe" "$superfastTransaction\resources\runtime\superfast-node.exe"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\snapshot_blob.bin"
    ClearErrors
    Rename "$INSTDIR\snapshot_blob.bin" "$superfastTransaction\snapshot_blob.bin"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\superfast Node.exe"
    ClearErrors
    Rename "$INSTDIR\superfast Node.exe" "$superfastTransaction\superfast Node.exe"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\v8_context_snapshot.bin"
    ClearErrors
    Rename "$INSTDIR\v8_context_snapshot.bin" "$superfastTransaction\v8_context_snapshot.bin"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\vk_swiftshader_icd.json"
    ClearErrors
    Rename "$INSTDIR\vk_swiftshader_icd.json" "$superfastTransaction\vk_swiftshader_icd.json"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\vk_swiftshader.dll"
    ClearErrors
    Rename "$INSTDIR\vk_swiftshader.dll" "$superfastTransaction\vk_swiftshader.dll"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  ${if} ${FileExists} "$INSTDIR\vulkan-1.dll"
    ClearErrors
    Rename "$INSTDIR\vulkan-1.dll" "$superfastTransaction\vulkan-1.dll"
    ${if} ${Errors}
      !insertmacro superfastRestorePackagedFiles
      SetErrorLevel 2
      Abort "Program files are busy. Data is preserved. If restoration was blocked, keep and restore the backup at $superfastTransaction before starting."
    ${endif}
  ${endif}
  Delete "$superfastTransaction\chrome_100_percent.pak"
  Delete "$superfastTransaction\chrome_200_percent.pak"
  Delete "$superfastTransaction\d3dcompiler_47.dll"
  Delete "$superfastTransaction\dxcompiler.dll"
  Delete "$superfastTransaction\dxil.dll"
  Delete "$superfastTransaction\ffmpeg.dll"
  Delete "$superfastTransaction\icudtl.dat"
  Delete "$superfastTransaction\LICENSE.electron.txt"
  Delete "$superfastTransaction\LICENSES.chromium.html"
  Delete "$superfastTransaction\locales\af.pak"
  Delete "$superfastTransaction\locales\am.pak"
  Delete "$superfastTransaction\locales\ar.pak"
  Delete "$superfastTransaction\locales\bg.pak"
  Delete "$superfastTransaction\locales\bn.pak"
  Delete "$superfastTransaction\locales\ca.pak"
  Delete "$superfastTransaction\locales\cs.pak"
  Delete "$superfastTransaction\locales\da.pak"
  Delete "$superfastTransaction\locales\de.pak"
  Delete "$superfastTransaction\locales\el.pak"
  Delete "$superfastTransaction\locales\en-GB.pak"
  Delete "$superfastTransaction\locales\en-US.pak"
  Delete "$superfastTransaction\locales\es-419.pak"
  Delete "$superfastTransaction\locales\es.pak"
  Delete "$superfastTransaction\locales\et.pak"
  Delete "$superfastTransaction\locales\fa.pak"
  Delete "$superfastTransaction\locales\fi.pak"
  Delete "$superfastTransaction\locales\fil.pak"
  Delete "$superfastTransaction\locales\fr.pak"
  Delete "$superfastTransaction\locales\gu.pak"
  Delete "$superfastTransaction\locales\he.pak"
  Delete "$superfastTransaction\locales\hi.pak"
  Delete "$superfastTransaction\locales\hr.pak"
  Delete "$superfastTransaction\locales\hu.pak"
  Delete "$superfastTransaction\locales\id.pak"
  Delete "$superfastTransaction\locales\it.pak"
  Delete "$superfastTransaction\locales\ja.pak"
  Delete "$superfastTransaction\locales\kn.pak"
  Delete "$superfastTransaction\locales\ko.pak"
  Delete "$superfastTransaction\locales\lt.pak"
  Delete "$superfastTransaction\locales\lv.pak"
  Delete "$superfastTransaction\locales\ml.pak"
  Delete "$superfastTransaction\locales\mr.pak"
  Delete "$superfastTransaction\locales\ms.pak"
  Delete "$superfastTransaction\locales\nb.pak"
  Delete "$superfastTransaction\locales\nl.pak"
  Delete "$superfastTransaction\locales\pl.pak"
  Delete "$superfastTransaction\locales\pt-BR.pak"
  Delete "$superfastTransaction\locales\pt-PT.pak"
  Delete "$superfastTransaction\locales\ro.pak"
  Delete "$superfastTransaction\locales\ru.pak"
  Delete "$superfastTransaction\locales\sk.pak"
  Delete "$superfastTransaction\locales\sl.pak"
  Delete "$superfastTransaction\locales\sr.pak"
  Delete "$superfastTransaction\locales\sv.pak"
  Delete "$superfastTransaction\locales\sw.pak"
  Delete "$superfastTransaction\locales\ta.pak"
  Delete "$superfastTransaction\locales\te.pak"
  Delete "$superfastTransaction\locales\th.pak"
  Delete "$superfastTransaction\locales\tr.pak"
  Delete "$superfastTransaction\locales\uk.pak"
  Delete "$superfastTransaction\locales\ur.pak"
  Delete "$superfastTransaction\locales\vi.pak"
  Delete "$superfastTransaction\locales\zh-CN.pak"
  Delete "$superfastTransaction\locales\zh-TW.pak"
  Delete "$superfastTransaction\resources.pak"
  Delete "$superfastTransaction\resources\app.asar"
  Delete "$superfastTransaction\resources\elevate.exe"
  Delete "$superfastTransaction\resources\network\default-network.json"
  Delete "$superfastTransaction\resources\runtime\build-info.json"
  Delete "$superfastTransaction\resources\runtime\superfast-node.exe"
  Delete "$superfastTransaction\snapshot_blob.bin"
  Delete "$superfastTransaction\superfast Node.exe"
  Delete "$superfastTransaction\v8_context_snapshot.bin"
  Delete "$superfastTransaction\vk_swiftshader_icd.json"
  Delete "$superfastTransaction\vk_swiftshader.dll"
  Delete "$superfastTransaction\vulkan-1.dll"
  RMDir "$superfastTransaction\resources\runtime"
  RMDir "$superfastTransaction\resources\network"
  RMDir "$superfastTransaction\resources"
  RMDir "$superfastTransaction\locales"
  RMDir "$superfastTransaction"
  RMDir "$INSTDIR\resources\runtime"
  RMDir "$INSTDIR\resources\network"
  RMDir "$INSTDIR\resources"
  RMDir "$INSTDIR\locales"
!macroend

!macro superfastRestorePackagedFiles
  ${if} ${FileExists} "$superfastTransaction\chrome_100_percent.pak"
    Rename "$superfastTransaction\chrome_100_percent.pak" "$INSTDIR\chrome_100_percent.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\chrome_200_percent.pak"
    Rename "$superfastTransaction\chrome_200_percent.pak" "$INSTDIR\chrome_200_percent.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\d3dcompiler_47.dll"
    Rename "$superfastTransaction\d3dcompiler_47.dll" "$INSTDIR\d3dcompiler_47.dll"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\dxcompiler.dll"
    Rename "$superfastTransaction\dxcompiler.dll" "$INSTDIR\dxcompiler.dll"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\dxil.dll"
    Rename "$superfastTransaction\dxil.dll" "$INSTDIR\dxil.dll"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\ffmpeg.dll"
    Rename "$superfastTransaction\ffmpeg.dll" "$INSTDIR\ffmpeg.dll"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\icudtl.dat"
    Rename "$superfastTransaction\icudtl.dat" "$INSTDIR\icudtl.dat"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\LICENSE.electron.txt"
    Rename "$superfastTransaction\LICENSE.electron.txt" "$INSTDIR\LICENSE.electron.txt"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\LICENSES.chromium.html"
    Rename "$superfastTransaction\LICENSES.chromium.html" "$INSTDIR\LICENSES.chromium.html"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\af.pak"
    Rename "$superfastTransaction\locales\af.pak" "$INSTDIR\locales\af.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\am.pak"
    Rename "$superfastTransaction\locales\am.pak" "$INSTDIR\locales\am.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\ar.pak"
    Rename "$superfastTransaction\locales\ar.pak" "$INSTDIR\locales\ar.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\bg.pak"
    Rename "$superfastTransaction\locales\bg.pak" "$INSTDIR\locales\bg.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\bn.pak"
    Rename "$superfastTransaction\locales\bn.pak" "$INSTDIR\locales\bn.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\ca.pak"
    Rename "$superfastTransaction\locales\ca.pak" "$INSTDIR\locales\ca.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\cs.pak"
    Rename "$superfastTransaction\locales\cs.pak" "$INSTDIR\locales\cs.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\da.pak"
    Rename "$superfastTransaction\locales\da.pak" "$INSTDIR\locales\da.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\de.pak"
    Rename "$superfastTransaction\locales\de.pak" "$INSTDIR\locales\de.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\el.pak"
    Rename "$superfastTransaction\locales\el.pak" "$INSTDIR\locales\el.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\en-GB.pak"
    Rename "$superfastTransaction\locales\en-GB.pak" "$INSTDIR\locales\en-GB.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\en-US.pak"
    Rename "$superfastTransaction\locales\en-US.pak" "$INSTDIR\locales\en-US.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\es-419.pak"
    Rename "$superfastTransaction\locales\es-419.pak" "$INSTDIR\locales\es-419.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\es.pak"
    Rename "$superfastTransaction\locales\es.pak" "$INSTDIR\locales\es.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\et.pak"
    Rename "$superfastTransaction\locales\et.pak" "$INSTDIR\locales\et.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\fa.pak"
    Rename "$superfastTransaction\locales\fa.pak" "$INSTDIR\locales\fa.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\fi.pak"
    Rename "$superfastTransaction\locales\fi.pak" "$INSTDIR\locales\fi.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\fil.pak"
    Rename "$superfastTransaction\locales\fil.pak" "$INSTDIR\locales\fil.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\fr.pak"
    Rename "$superfastTransaction\locales\fr.pak" "$INSTDIR\locales\fr.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\gu.pak"
    Rename "$superfastTransaction\locales\gu.pak" "$INSTDIR\locales\gu.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\he.pak"
    Rename "$superfastTransaction\locales\he.pak" "$INSTDIR\locales\he.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\hi.pak"
    Rename "$superfastTransaction\locales\hi.pak" "$INSTDIR\locales\hi.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\hr.pak"
    Rename "$superfastTransaction\locales\hr.pak" "$INSTDIR\locales\hr.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\hu.pak"
    Rename "$superfastTransaction\locales\hu.pak" "$INSTDIR\locales\hu.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\id.pak"
    Rename "$superfastTransaction\locales\id.pak" "$INSTDIR\locales\id.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\it.pak"
    Rename "$superfastTransaction\locales\it.pak" "$INSTDIR\locales\it.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\ja.pak"
    Rename "$superfastTransaction\locales\ja.pak" "$INSTDIR\locales\ja.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\kn.pak"
    Rename "$superfastTransaction\locales\kn.pak" "$INSTDIR\locales\kn.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\ko.pak"
    Rename "$superfastTransaction\locales\ko.pak" "$INSTDIR\locales\ko.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\lt.pak"
    Rename "$superfastTransaction\locales\lt.pak" "$INSTDIR\locales\lt.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\lv.pak"
    Rename "$superfastTransaction\locales\lv.pak" "$INSTDIR\locales\lv.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\ml.pak"
    Rename "$superfastTransaction\locales\ml.pak" "$INSTDIR\locales\ml.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\mr.pak"
    Rename "$superfastTransaction\locales\mr.pak" "$INSTDIR\locales\mr.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\ms.pak"
    Rename "$superfastTransaction\locales\ms.pak" "$INSTDIR\locales\ms.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\nb.pak"
    Rename "$superfastTransaction\locales\nb.pak" "$INSTDIR\locales\nb.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\nl.pak"
    Rename "$superfastTransaction\locales\nl.pak" "$INSTDIR\locales\nl.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\pl.pak"
    Rename "$superfastTransaction\locales\pl.pak" "$INSTDIR\locales\pl.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\pt-BR.pak"
    Rename "$superfastTransaction\locales\pt-BR.pak" "$INSTDIR\locales\pt-BR.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\pt-PT.pak"
    Rename "$superfastTransaction\locales\pt-PT.pak" "$INSTDIR\locales\pt-PT.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\ro.pak"
    Rename "$superfastTransaction\locales\ro.pak" "$INSTDIR\locales\ro.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\ru.pak"
    Rename "$superfastTransaction\locales\ru.pak" "$INSTDIR\locales\ru.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\sk.pak"
    Rename "$superfastTransaction\locales\sk.pak" "$INSTDIR\locales\sk.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\sl.pak"
    Rename "$superfastTransaction\locales\sl.pak" "$INSTDIR\locales\sl.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\sr.pak"
    Rename "$superfastTransaction\locales\sr.pak" "$INSTDIR\locales\sr.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\sv.pak"
    Rename "$superfastTransaction\locales\sv.pak" "$INSTDIR\locales\sv.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\sw.pak"
    Rename "$superfastTransaction\locales\sw.pak" "$INSTDIR\locales\sw.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\ta.pak"
    Rename "$superfastTransaction\locales\ta.pak" "$INSTDIR\locales\ta.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\te.pak"
    Rename "$superfastTransaction\locales\te.pak" "$INSTDIR\locales\te.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\th.pak"
    Rename "$superfastTransaction\locales\th.pak" "$INSTDIR\locales\th.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\tr.pak"
    Rename "$superfastTransaction\locales\tr.pak" "$INSTDIR\locales\tr.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\uk.pak"
    Rename "$superfastTransaction\locales\uk.pak" "$INSTDIR\locales\uk.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\ur.pak"
    Rename "$superfastTransaction\locales\ur.pak" "$INSTDIR\locales\ur.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\vi.pak"
    Rename "$superfastTransaction\locales\vi.pak" "$INSTDIR\locales\vi.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\zh-CN.pak"
    Rename "$superfastTransaction\locales\zh-CN.pak" "$INSTDIR\locales\zh-CN.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\locales\zh-TW.pak"
    Rename "$superfastTransaction\locales\zh-TW.pak" "$INSTDIR\locales\zh-TW.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\resources.pak"
    Rename "$superfastTransaction\resources.pak" "$INSTDIR\resources.pak"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\resources\app.asar"
    Rename "$superfastTransaction\resources\app.asar" "$INSTDIR\resources\app.asar"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\resources\elevate.exe"
    Rename "$superfastTransaction\resources\elevate.exe" "$INSTDIR\resources\elevate.exe"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\resources\network\default-network.json"
    Rename "$superfastTransaction\resources\network\default-network.json" "$INSTDIR\resources\network\default-network.json"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\resources\runtime\build-info.json"
    Rename "$superfastTransaction\resources\runtime\build-info.json" "$INSTDIR\resources\runtime\build-info.json"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\resources\runtime\superfast-node.exe"
    Rename "$superfastTransaction\resources\runtime\superfast-node.exe" "$INSTDIR\resources\runtime\superfast-node.exe"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\snapshot_blob.bin"
    Rename "$superfastTransaction\snapshot_blob.bin" "$INSTDIR\snapshot_blob.bin"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\superfast Node.exe"
    Rename "$superfastTransaction\superfast Node.exe" "$INSTDIR\superfast Node.exe"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\v8_context_snapshot.bin"
    Rename "$superfastTransaction\v8_context_snapshot.bin" "$INSTDIR\v8_context_snapshot.bin"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\vk_swiftshader_icd.json"
    Rename "$superfastTransaction\vk_swiftshader_icd.json" "$INSTDIR\vk_swiftshader_icd.json"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\vk_swiftshader.dll"
    Rename "$superfastTransaction\vk_swiftshader.dll" "$INSTDIR\vk_swiftshader.dll"
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\vulkan-1.dll"
    Rename "$superfastTransaction\vulkan-1.dll" "$INSTDIR\vulkan-1.dll"
  ${endif}
!macroend
