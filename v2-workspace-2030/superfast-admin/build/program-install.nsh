; Generated, pinned to this payload. Included at CHECK_APP_RUNNING expansion.
!ifndef SUPERFAST_SAFE_INSTALL
!define SUPERFAST_SAFE_INSTALL
; The stock uninstallOldVersion function is deliberately unused: no destructive pre-uninstall.
!pragma warning disable 6010
!macroundef uninstallOldVersion
!macro uninstallOldVersion ROOT_KEY
  ; Same-location upgrade: retain old files until the new payload is verified.
  StrCpy $R0 0
  ClearErrors
!macroend
!macroundef extractUsing7za
!macro extractUsing7za FILE
  Nsis7z::Extract "${FILE}"
!macroend
!macroundef installApplicationFiles
!macro installApplicationFiles
  ClearErrors
  GetTempFileName $superfastTransaction "$INSTDIR"
  ${if} ${Errors}
    SetErrorLevel 2
    Abort "Cannot create staging directory. Program files and data are preserved."
  ${endif}
  Delete "$superfastTransaction"
  CreateDirectory "$superfastTransaction\new"
  CreateDirectory "$superfastTransaction\old"
  SetOutPath "$superfastTransaction\new"
  !insertmacro extractEmbeddedAppPackage
  File "/oname=$superfastTransaction\new\${UNINSTALL_FILENAME}" "${UNINSTALLER_OUT_FILE}"
  IfFileExists "$INSTDIR\chrome_100_percent.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\chrome_200_percent.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\d3dcompiler_47.dll\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\dxcompiler.dll\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\dxil.dll\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\ffmpeg.dll\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\icudtl.dat\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\LICENSE.electron.txt\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\LICENSES.chromium.html\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\af.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\am.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\ar.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\bg.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\bn.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\ca.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\cs.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\da.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\de.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\el.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\en-GB.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\en-US.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\es-419.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\es.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\et.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\fa.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\fi.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\fil.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\fr.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\gu.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\he.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\hi.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\hr.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\hu.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\id.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\it.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\ja.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\kn.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\ko.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\lt.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\lv.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\ml.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\mr.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\ms.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\nb.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\nl.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\pl.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\pt-BR.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\pt-PT.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\ro.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\ru.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\sk.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\sl.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\sr.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\sv.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\sw.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\ta.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\te.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\th.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\tr.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\uk.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\ur.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\vi.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\zh-CN.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\locales\zh-TW.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\resources.pak\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\resources\app.asar\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\resources\elevate.exe\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\resources\network\default-network.json\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\resources\runtime\build-info.json\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\resources\runtime\superfast-node.exe\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\snapshot_blob.bin\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\superfast Node.exe\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\v8_context_snapshot.bin\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\vk_swiftshader_icd.json\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\vk_swiftshader.dll\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\vulkan-1.dll\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$INSTDIR\${UNINSTALL_FILENAME}\*.*" 0 +3
    SetErrorLevel 2
    Abort "A program file was replaced by a directory. Data is preserved; keep the directory and contact support."
  IfFileExists "$superfastTransaction\new\chrome_100_percent.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\chrome_100_percent.pak"
  StrCmp $R0 "ab7c4b7b6cb8832a31d44b95ec50ce52294f49422a3bdde4e21968eca2930cbe" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\chrome_200_percent.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\chrome_200_percent.pak"
  StrCmp $R0 "30fa4a6e27c9ff2fb0f939f01158477e621a67d86e9ecb84cf11b3947db8eb9d" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\d3dcompiler_47.dll" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\d3dcompiler_47.dll"
  StrCmp $R0 "a05f99734f7c4822fefc12b367af21fd0976ed6608752fb1e1e80b6ece7ecbbb" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\dxcompiler.dll" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\dxcompiler.dll"
  StrCmp $R0 "ceb93e48f7759ebfadee4c7f26b4440957f1d50ef83519b266e16541216bc071" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\dxil.dll" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\dxil.dll"
  StrCmp $R0 "77e039c905030a641e53658a008b74e90635a5ea9b6b79eabd0f2003bdfca59a" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\ffmpeg.dll" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\ffmpeg.dll"
  StrCmp $R0 "0b7b23d16bf1ef722fb3c132e1e5a9f0973db0c287630f96122acd6660dc8f27" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\icudtl.dat" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\icudtl.dat"
  StrCmp $R0 "da53f0b69843aaa43315f0f210a67e4a874b0be338f3dae08ff57b8afe76ab0d" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\LICENSE.electron.txt" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\LICENSE.electron.txt"
  StrCmp $R0 "5154e165bd6c2cc0cfbcd8916498c7abab0497923bafcd5cb07673fe8480087d" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\LICENSES.chromium.html" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\LICENSES.chromium.html"
  StrCmp $R0 "e6e6b1f9cb0f32235412be113de7716333e88121f9159a0ea0ff3be652021af7" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\af.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\af.pak"
  StrCmp $R0 "3017b141bd16e24190d810f0748612f0fd4352ca8553002b9a63a7f77f7154f8" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\am.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\am.pak"
  StrCmp $R0 "67b938d162bc75db067120bb8366b5bafd9a75fa99a0ca9ad4f46b47d1d37634" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\ar.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\ar.pak"
  StrCmp $R0 "560244ecff0d522b6fbf97693bdde0a318c5bc516615cb15751ee2527a6eb730" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\bg.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\bg.pak"
  StrCmp $R0 "2eb9c74c67e4b13b45a73061fa978738e335bc245da71bab0ea9b205fe91074e" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\bn.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\bn.pak"
  StrCmp $R0 "415621a5c0b1546e6e447d43b76414425a8703cc7681d637ec1f283ad0c787e7" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\ca.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\ca.pak"
  StrCmp $R0 "6f28297c1ccb628f534d65dade167ae559f83eace359acf47e48ff890b9409d5" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\cs.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\cs.pak"
  StrCmp $R0 "799a789ce531991cb975425730db310f9a8fe74091eee568f3e65fcc7ef0cd57" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\da.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\da.pak"
  StrCmp $R0 "236b73e0bd8cf984609f03612b40d4583525b0293f994ef5bbddecfaa3aa1e7f" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\de.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\de.pak"
  StrCmp $R0 "52b9d92d2d09532a6016ce07a355e7acb385a9ea245436e0db188a76b8b7f622" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\el.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\el.pak"
  StrCmp $R0 "37d2e1ef69fea9bdb1e0902cbc61a458baa9009fc3761029bd1c1882a7a0c9b2" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\en-GB.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\en-GB.pak"
  StrCmp $R0 "56ea59d5f21fbd25dfc02a6de4504cb134464f388e64509b2ea1657e238aa427" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\en-US.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\en-US.pak"
  StrCmp $R0 "23b271e8009bfa14783700cd0712b4ecaa5b8f2ea28a4d81ae1d7e05bc0c96b1" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\es-419.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\es-419.pak"
  StrCmp $R0 "530e5b8edc93f95a64700178c2a3fbb55f4d4eadec8cabba25fd21bc5835c63e" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\es.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\es.pak"
  StrCmp $R0 "f0982c7ebc30101e609225e2011339378c96075e094e082b694a467eca1108cd" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\et.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\et.pak"
  StrCmp $R0 "1e3b4eb21d233e3adaab469310a8c6c61e045379771cbc381c4c000e1716ab28" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\fa.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\fa.pak"
  StrCmp $R0 "0e57a54b3be643b9f5e3c46d40a26d40e00915828b0ab9dfd39991cff1283240" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\fi.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\fi.pak"
  StrCmp $R0 "1f3123d7fb5c22a95b5250ea17450b665c3c6cd6a6dfd28bbdde15e1bf684a0e" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\fil.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\fil.pak"
  StrCmp $R0 "02e2c70d3d85b0deb677a9ae576ae3cf89e80774532cb3315c14f1e8ce64b310" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\fr.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\fr.pak"
  StrCmp $R0 "8bad7fd88072ac66649dd9307da9163962f8ab00313e627bf1c5ca4450a48b4a" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\gu.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\gu.pak"
  StrCmp $R0 "e86e8c240d4b6283abb03c49df9e8899607ef9def6d4933c7a541d63b5835271" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\he.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\he.pak"
  StrCmp $R0 "ddc1f304ab1f4489d19ae2b31e7f8e3ffb47dae439520159e8975422c65e4115" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\hi.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\hi.pak"
  StrCmp $R0 "015b3856dc05e8635a48e749e6970fe43f5d620b8dbd04e5abff586178213f6e" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\hr.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\hr.pak"
  StrCmp $R0 "d46c64ae8af3562e37eb80438aa2bee228fafda251d58ba4d0991291f1c72aab" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\hu.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\hu.pak"
  StrCmp $R0 "0a46fc8d50f74effd1cfe1979e677df3de6fc47e6b551267303d93d57bd83f50" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\id.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\id.pak"
  StrCmp $R0 "f567569c42a25bb2dfc5c33e13aac558c0e2a1d5d4b969592bbd0841b36438db" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\it.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\it.pak"
  StrCmp $R0 "0a4090fd79acda3b75ea4cbf59c299b7fbb2c8ed69696158c6f3620bf1901955" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\ja.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\ja.pak"
  StrCmp $R0 "65a19121dfdd2163072d104cfe71970d132e76847d6ead6a2c103212314e83b0" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\kn.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\kn.pak"
  StrCmp $R0 "af5fed2130102ecc0c878059c88faed9d6db2e8b147fb5ae9e15e3fe69706c8a" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\ko.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\ko.pak"
  StrCmp $R0 "56449cc28bc41af4ccbf35b98dd30019839e8cc193f7ecf4ccd8dacc26302303" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\lt.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\lt.pak"
  StrCmp $R0 "af969f4407c190dd01a426fa1244cb1ec7cdf2909d1c3ba5b87ff662ba567303" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\lv.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\lv.pak"
  StrCmp $R0 "4455ab7c06172c2c80796a99558e41f452cc3b33be76654d70440cf4ac7a2d34" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\ml.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\ml.pak"
  StrCmp $R0 "b5606265910e45098a88e989202a550531f6d00333c6b112ed4c5cbc07b2ff6a" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\mr.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\mr.pak"
  StrCmp $R0 "8465d4077ed5414cbcb7d9bdb00d85e515a1a069703cdc1d4d67c9d6e5623fb0" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\ms.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\ms.pak"
  StrCmp $R0 "af7021a00befa586aa067ae3ccb339079e6f13ee0cab1621836f6abb608b6f2a" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\nb.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\nb.pak"
  StrCmp $R0 "d97a2b0cbe6adc99add2ed3ce0d15d0bb124b778086c466c126634d60ea72608" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\nl.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\nl.pak"
  StrCmp $R0 "b642c8ab5ce11438e9a8fd4639244fa8f1d55cfd70269565490bc55ee907b048" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\pl.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\pl.pak"
  StrCmp $R0 "8a0969fc743d3e2f5111387d53c0d79e8c1d9f68256ad6553b87fca2bcaa7e6e" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\pt-BR.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\pt-BR.pak"
  StrCmp $R0 "8d893475afae1f579c7199f245aad184650b0224e697e80cfe700b4061f6c16d" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\pt-PT.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\pt-PT.pak"
  StrCmp $R0 "bdfa7264dddf70f936f1785737969559a577b51d1952c820a468c611d18b17ca" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\ro.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\ro.pak"
  StrCmp $R0 "1e6b5b0dac63a9e951daf523de310f6bd9e5c53e281f37706d41bd35d2a08bb5" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\ru.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\ru.pak"
  StrCmp $R0 "a9e76536472c45b39e7ae2af5f3ae1bc0e50a11646efdb6fb3ca373b5f2e2c70" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\sk.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\sk.pak"
  StrCmp $R0 "8eff7365eff78623cd26e40d40540f52b511df96c2824f62531da65f0d3a8087" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\sl.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\sl.pak"
  StrCmp $R0 "0e1c50e529821f318e4200e024d863daccd78e15de1a5658fa3fb1ebf6312bd1" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\sr.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\sr.pak"
  StrCmp $R0 "c42a674e3f43aa70cef005931915c8b7ceb34b29566fba3309f8da931dc7861f" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\sv.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\sv.pak"
  StrCmp $R0 "7b0399a206bfbebe77d1a4fc598c8a6636a1bd940d3ab56519cf4af0134b6edb" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\sw.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\sw.pak"
  StrCmp $R0 "bd41ea707a0d90d683ec8d5d0f0c79f3e925747bc4ea1982562dfb75080199b9" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\ta.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\ta.pak"
  StrCmp $R0 "91fb1460711df108d8d435a378c8be1d1e80b0886c0158d8c6ae92f35812681b" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\te.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\te.pak"
  StrCmp $R0 "fc8c2706c5dfd36e7af8e380a240e0f697cc5fe969b512092a2185896512c4af" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\th.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\th.pak"
  StrCmp $R0 "c1f4235c31bc05153230b0e55b7aabc9020d7460d5b0a025c386885e1e4bda3c" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\tr.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\tr.pak"
  StrCmp $R0 "3a3bc4efffaf53859a9b2d8488f2ea4862a6a082c2af68a125923cc01f69a79c" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\uk.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\uk.pak"
  StrCmp $R0 "ec5d0b426e289c064e8f2d63636ae2a544ff30fc1e99dde04fe1920971e4d060" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\ur.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\ur.pak"
  StrCmp $R0 "c218e21744df2ff0669a87d497d65d76333073577360d4c662c592de146bf82a" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\vi.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\vi.pak"
  StrCmp $R0 "b3171c4c3c1b7803c606eee280456b380d57984745f6719afeb8d95591071c25" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\zh-CN.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\zh-CN.pak"
  StrCmp $R0 "66c3984c1345b5aba722005458b9cc0af54496260ad06f2509c7afa011d4981f" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\locales\zh-TW.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\locales\zh-TW.pak"
  StrCmp $R0 "45f34b57f5b54ba521561d4f818e650430114a713de36b72603b880db939ad37" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\resources.pak" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\resources.pak"
  StrCmp $R0 "9611f9a65a37eea7d7f631eba0ed2cc49205f47aaa8a2937694ca2de2d821bd8" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\resources\app.asar" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\resources\app.asar"
  StrCmp $R0 "05c092f01721a1eaa36c65bbf52929e00fdf4c701ab3ad8b4cb90d5c375d98f2" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\resources\elevate.exe" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\resources\network\default-network.json" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\resources\network\default-network.json"
  StrCmp $R0 "c41b1a770c559d407f5d9478efe34fd73c4f82df924594a3c8b6a241afd7fbc0" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\resources\runtime\build-info.json" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\resources\runtime\build-info.json"
  StrCmp $R0 "7c835abda21231528a0b370a8475e6238c64db9c08c0fd914922de8253c7c36a" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\resources\runtime\superfast-node.exe" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\resources\runtime\superfast-node.exe"
  StrCmp $R0 "9ce8ad7f66f703ceef0a5e8b3c5833953f384277b356383a3b53ffcb9e15361a" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\snapshot_blob.bin" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\snapshot_blob.bin"
  StrCmp $R0 "8a4215c555b7f92a320cd9c273482195a34d35694c5e93bd0caf0535239a4ec0" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\superfast Node.exe" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\superfast Node.exe"
  StrCmp $R0 "c7a211a7ffe31ed53b141987322bb9167f8965483e615488736746b1edbb76df" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\v8_context_snapshot.bin" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\v8_context_snapshot.bin"
  StrCmp $R0 "32cf2769c5912fdbe791a972570c51488c96585c0835601b6c86237033ed37e2" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\vk_swiftshader_icd.json" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\vk_swiftshader_icd.json"
  StrCmp $R0 "32d83ff113fef532a9f97e0d2831f8656628ab1c99e9060f0332b1532839afd9" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\vk_swiftshader.dll" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\vk_swiftshader.dll"
  StrCmp $R0 "0d5e4ceb257513b1fbe06565767a53ea0c8f9b8b5ac1a48fd3ccbf3847000437" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\vulkan-1.dll" +2 0
    Goto superfastStageFailed
  ${StdUtils.HashFile} $R0 "SHA2-256" "$superfastTransaction\new\vulkan-1.dll"
  StrCmp $R0 "cdd64583d00765cc3df51b2b8d502e5ecfc7078fb7af1b1c985743a271bdef1e" +2 0
    Goto superfastStageFailed
  IfFileExists "$superfastTransaction\new\${UNINSTALL_FILENAME}" +2 0
    Goto superfastStageFailed
  CreateDirectory "$superfastTransaction\old\locales"
  CreateDirectory "$superfastTransaction\old\resources"
  CreateDirectory "$superfastTransaction\old\resources\network"
  CreateDirectory "$superfastTransaction\old\resources\runtime"
  ${if} ${FileExists} "$INSTDIR\chrome_100_percent.pak"
    ClearErrors
    Rename "$INSTDIR\chrome_100_percent.pak" "$superfastTransaction\old\chrome_100_percent.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\chrome_200_percent.pak"
    ClearErrors
    Rename "$INSTDIR\chrome_200_percent.pak" "$superfastTransaction\old\chrome_200_percent.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\d3dcompiler_47.dll"
    ClearErrors
    Rename "$INSTDIR\d3dcompiler_47.dll" "$superfastTransaction\old\d3dcompiler_47.dll"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\dxcompiler.dll"
    ClearErrors
    Rename "$INSTDIR\dxcompiler.dll" "$superfastTransaction\old\dxcompiler.dll"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\dxil.dll"
    ClearErrors
    Rename "$INSTDIR\dxil.dll" "$superfastTransaction\old\dxil.dll"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\ffmpeg.dll"
    ClearErrors
    Rename "$INSTDIR\ffmpeg.dll" "$superfastTransaction\old\ffmpeg.dll"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\icudtl.dat"
    ClearErrors
    Rename "$INSTDIR\icudtl.dat" "$superfastTransaction\old\icudtl.dat"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\LICENSE.electron.txt"
    ClearErrors
    Rename "$INSTDIR\LICENSE.electron.txt" "$superfastTransaction\old\LICENSE.electron.txt"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\LICENSES.chromium.html"
    ClearErrors
    Rename "$INSTDIR\LICENSES.chromium.html" "$superfastTransaction\old\LICENSES.chromium.html"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\af.pak"
    ClearErrors
    Rename "$INSTDIR\locales\af.pak" "$superfastTransaction\old\locales\af.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\am.pak"
    ClearErrors
    Rename "$INSTDIR\locales\am.pak" "$superfastTransaction\old\locales\am.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ar.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ar.pak" "$superfastTransaction\old\locales\ar.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\bg.pak"
    ClearErrors
    Rename "$INSTDIR\locales\bg.pak" "$superfastTransaction\old\locales\bg.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\bn.pak"
    ClearErrors
    Rename "$INSTDIR\locales\bn.pak" "$superfastTransaction\old\locales\bn.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ca.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ca.pak" "$superfastTransaction\old\locales\ca.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\cs.pak"
    ClearErrors
    Rename "$INSTDIR\locales\cs.pak" "$superfastTransaction\old\locales\cs.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\da.pak"
    ClearErrors
    Rename "$INSTDIR\locales\da.pak" "$superfastTransaction\old\locales\da.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\de.pak"
    ClearErrors
    Rename "$INSTDIR\locales\de.pak" "$superfastTransaction\old\locales\de.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\el.pak"
    ClearErrors
    Rename "$INSTDIR\locales\el.pak" "$superfastTransaction\old\locales\el.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\en-GB.pak"
    ClearErrors
    Rename "$INSTDIR\locales\en-GB.pak" "$superfastTransaction\old\locales\en-GB.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\en-US.pak"
    ClearErrors
    Rename "$INSTDIR\locales\en-US.pak" "$superfastTransaction\old\locales\en-US.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\es-419.pak"
    ClearErrors
    Rename "$INSTDIR\locales\es-419.pak" "$superfastTransaction\old\locales\es-419.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\es.pak"
    ClearErrors
    Rename "$INSTDIR\locales\es.pak" "$superfastTransaction\old\locales\es.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\et.pak"
    ClearErrors
    Rename "$INSTDIR\locales\et.pak" "$superfastTransaction\old\locales\et.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\fa.pak"
    ClearErrors
    Rename "$INSTDIR\locales\fa.pak" "$superfastTransaction\old\locales\fa.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\fi.pak"
    ClearErrors
    Rename "$INSTDIR\locales\fi.pak" "$superfastTransaction\old\locales\fi.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\fil.pak"
    ClearErrors
    Rename "$INSTDIR\locales\fil.pak" "$superfastTransaction\old\locales\fil.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\fr.pak"
    ClearErrors
    Rename "$INSTDIR\locales\fr.pak" "$superfastTransaction\old\locales\fr.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\gu.pak"
    ClearErrors
    Rename "$INSTDIR\locales\gu.pak" "$superfastTransaction\old\locales\gu.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\he.pak"
    ClearErrors
    Rename "$INSTDIR\locales\he.pak" "$superfastTransaction\old\locales\he.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\hi.pak"
    ClearErrors
    Rename "$INSTDIR\locales\hi.pak" "$superfastTransaction\old\locales\hi.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\hr.pak"
    ClearErrors
    Rename "$INSTDIR\locales\hr.pak" "$superfastTransaction\old\locales\hr.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\hu.pak"
    ClearErrors
    Rename "$INSTDIR\locales\hu.pak" "$superfastTransaction\old\locales\hu.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\id.pak"
    ClearErrors
    Rename "$INSTDIR\locales\id.pak" "$superfastTransaction\old\locales\id.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\it.pak"
    ClearErrors
    Rename "$INSTDIR\locales\it.pak" "$superfastTransaction\old\locales\it.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ja.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ja.pak" "$superfastTransaction\old\locales\ja.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\kn.pak"
    ClearErrors
    Rename "$INSTDIR\locales\kn.pak" "$superfastTransaction\old\locales\kn.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ko.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ko.pak" "$superfastTransaction\old\locales\ko.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\lt.pak"
    ClearErrors
    Rename "$INSTDIR\locales\lt.pak" "$superfastTransaction\old\locales\lt.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\lv.pak"
    ClearErrors
    Rename "$INSTDIR\locales\lv.pak" "$superfastTransaction\old\locales\lv.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ml.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ml.pak" "$superfastTransaction\old\locales\ml.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\mr.pak"
    ClearErrors
    Rename "$INSTDIR\locales\mr.pak" "$superfastTransaction\old\locales\mr.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ms.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ms.pak" "$superfastTransaction\old\locales\ms.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\nb.pak"
    ClearErrors
    Rename "$INSTDIR\locales\nb.pak" "$superfastTransaction\old\locales\nb.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\nl.pak"
    ClearErrors
    Rename "$INSTDIR\locales\nl.pak" "$superfastTransaction\old\locales\nl.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\pl.pak"
    ClearErrors
    Rename "$INSTDIR\locales\pl.pak" "$superfastTransaction\old\locales\pl.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\pt-BR.pak"
    ClearErrors
    Rename "$INSTDIR\locales\pt-BR.pak" "$superfastTransaction\old\locales\pt-BR.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\pt-PT.pak"
    ClearErrors
    Rename "$INSTDIR\locales\pt-PT.pak" "$superfastTransaction\old\locales\pt-PT.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ro.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ro.pak" "$superfastTransaction\old\locales\ro.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ru.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ru.pak" "$superfastTransaction\old\locales\ru.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\sk.pak"
    ClearErrors
    Rename "$INSTDIR\locales\sk.pak" "$superfastTransaction\old\locales\sk.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\sl.pak"
    ClearErrors
    Rename "$INSTDIR\locales\sl.pak" "$superfastTransaction\old\locales\sl.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\sr.pak"
    ClearErrors
    Rename "$INSTDIR\locales\sr.pak" "$superfastTransaction\old\locales\sr.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\sv.pak"
    ClearErrors
    Rename "$INSTDIR\locales\sv.pak" "$superfastTransaction\old\locales\sv.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\sw.pak"
    ClearErrors
    Rename "$INSTDIR\locales\sw.pak" "$superfastTransaction\old\locales\sw.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ta.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ta.pak" "$superfastTransaction\old\locales\ta.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\te.pak"
    ClearErrors
    Rename "$INSTDIR\locales\te.pak" "$superfastTransaction\old\locales\te.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\th.pak"
    ClearErrors
    Rename "$INSTDIR\locales\th.pak" "$superfastTransaction\old\locales\th.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\tr.pak"
    ClearErrors
    Rename "$INSTDIR\locales\tr.pak" "$superfastTransaction\old\locales\tr.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\uk.pak"
    ClearErrors
    Rename "$INSTDIR\locales\uk.pak" "$superfastTransaction\old\locales\uk.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\ur.pak"
    ClearErrors
    Rename "$INSTDIR\locales\ur.pak" "$superfastTransaction\old\locales\ur.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\vi.pak"
    ClearErrors
    Rename "$INSTDIR\locales\vi.pak" "$superfastTransaction\old\locales\vi.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\zh-CN.pak"
    ClearErrors
    Rename "$INSTDIR\locales\zh-CN.pak" "$superfastTransaction\old\locales\zh-CN.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\locales\zh-TW.pak"
    ClearErrors
    Rename "$INSTDIR\locales\zh-TW.pak" "$superfastTransaction\old\locales\zh-TW.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources.pak"
    ClearErrors
    Rename "$INSTDIR\resources.pak" "$superfastTransaction\old\resources.pak"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\app.asar"
    ClearErrors
    Rename "$INSTDIR\resources\app.asar" "$superfastTransaction\old\resources\app.asar"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\elevate.exe"
    ClearErrors
    Rename "$INSTDIR\resources\elevate.exe" "$superfastTransaction\old\resources\elevate.exe"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\network\default-network.json"
    ClearErrors
    Rename "$INSTDIR\resources\network\default-network.json" "$superfastTransaction\old\resources\network\default-network.json"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\runtime\build-info.json"
    ClearErrors
    Rename "$INSTDIR\resources\runtime\build-info.json" "$superfastTransaction\old\resources\runtime\build-info.json"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\resources\runtime\superfast-node.exe"
    ClearErrors
    Rename "$INSTDIR\resources\runtime\superfast-node.exe" "$superfastTransaction\old\resources\runtime\superfast-node.exe"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\snapshot_blob.bin"
    ClearErrors
    Rename "$INSTDIR\snapshot_blob.bin" "$superfastTransaction\old\snapshot_blob.bin"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\superfast Node.exe"
    ClearErrors
    Rename "$INSTDIR\superfast Node.exe" "$superfastTransaction\old\superfast Node.exe"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\v8_context_snapshot.bin"
    ClearErrors
    Rename "$INSTDIR\v8_context_snapshot.bin" "$superfastTransaction\old\v8_context_snapshot.bin"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\vk_swiftshader_icd.json"
    ClearErrors
    Rename "$INSTDIR\vk_swiftshader_icd.json" "$superfastTransaction\old\vk_swiftshader_icd.json"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\vk_swiftshader.dll"
    ClearErrors
    Rename "$INSTDIR\vk_swiftshader.dll" "$superfastTransaction\old\vk_swiftshader.dll"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\vulkan-1.dll"
    ClearErrors
    Rename "$INSTDIR\vulkan-1.dll" "$superfastTransaction\old\vulkan-1.dll"
    IfErrors superfastBackupFailed
  ${endif}
  ${if} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
    ClearErrors
    Rename "$INSTDIR\${UNINSTALL_FILENAME}" "$superfastTransaction\old\${UNINSTALL_FILENAME}"
    IfErrors superfastBackupFailed
  ${endif}
  CreateDirectory "$INSTDIR\locales"
  CreateDirectory "$INSTDIR\resources"
  CreateDirectory "$INSTDIR\resources\network"
  CreateDirectory "$INSTDIR\resources\runtime"
  ClearErrors
  Rename "$superfastTransaction\new\chrome_100_percent.pak" "$INSTDIR\chrome_100_percent.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\chrome_200_percent.pak" "$INSTDIR\chrome_200_percent.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\d3dcompiler_47.dll" "$INSTDIR\d3dcompiler_47.dll"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\dxcompiler.dll" "$INSTDIR\dxcompiler.dll"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\dxil.dll" "$INSTDIR\dxil.dll"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\ffmpeg.dll" "$INSTDIR\ffmpeg.dll"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\icudtl.dat" "$INSTDIR\icudtl.dat"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\LICENSE.electron.txt" "$INSTDIR\LICENSE.electron.txt"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\LICENSES.chromium.html" "$INSTDIR\LICENSES.chromium.html"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\af.pak" "$INSTDIR\locales\af.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\am.pak" "$INSTDIR\locales\am.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\ar.pak" "$INSTDIR\locales\ar.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\bg.pak" "$INSTDIR\locales\bg.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\bn.pak" "$INSTDIR\locales\bn.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\ca.pak" "$INSTDIR\locales\ca.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\cs.pak" "$INSTDIR\locales\cs.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\da.pak" "$INSTDIR\locales\da.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\de.pak" "$INSTDIR\locales\de.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\el.pak" "$INSTDIR\locales\el.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\en-GB.pak" "$INSTDIR\locales\en-GB.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\en-US.pak" "$INSTDIR\locales\en-US.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\es-419.pak" "$INSTDIR\locales\es-419.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\es.pak" "$INSTDIR\locales\es.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\et.pak" "$INSTDIR\locales\et.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\fa.pak" "$INSTDIR\locales\fa.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\fi.pak" "$INSTDIR\locales\fi.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\fil.pak" "$INSTDIR\locales\fil.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\fr.pak" "$INSTDIR\locales\fr.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\gu.pak" "$INSTDIR\locales\gu.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\he.pak" "$INSTDIR\locales\he.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\hi.pak" "$INSTDIR\locales\hi.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\hr.pak" "$INSTDIR\locales\hr.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\hu.pak" "$INSTDIR\locales\hu.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\id.pak" "$INSTDIR\locales\id.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\it.pak" "$INSTDIR\locales\it.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\ja.pak" "$INSTDIR\locales\ja.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\kn.pak" "$INSTDIR\locales\kn.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\ko.pak" "$INSTDIR\locales\ko.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\lt.pak" "$INSTDIR\locales\lt.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\lv.pak" "$INSTDIR\locales\lv.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\ml.pak" "$INSTDIR\locales\ml.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\mr.pak" "$INSTDIR\locales\mr.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\ms.pak" "$INSTDIR\locales\ms.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\nb.pak" "$INSTDIR\locales\nb.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\nl.pak" "$INSTDIR\locales\nl.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\pl.pak" "$INSTDIR\locales\pl.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\pt-BR.pak" "$INSTDIR\locales\pt-BR.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\pt-PT.pak" "$INSTDIR\locales\pt-PT.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\ro.pak" "$INSTDIR\locales\ro.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\ru.pak" "$INSTDIR\locales\ru.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\sk.pak" "$INSTDIR\locales\sk.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\sl.pak" "$INSTDIR\locales\sl.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\sr.pak" "$INSTDIR\locales\sr.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\sv.pak" "$INSTDIR\locales\sv.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\sw.pak" "$INSTDIR\locales\sw.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\ta.pak" "$INSTDIR\locales\ta.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\te.pak" "$INSTDIR\locales\te.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\th.pak" "$INSTDIR\locales\th.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\tr.pak" "$INSTDIR\locales\tr.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\uk.pak" "$INSTDIR\locales\uk.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\ur.pak" "$INSTDIR\locales\ur.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\vi.pak" "$INSTDIR\locales\vi.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\zh-CN.pak" "$INSTDIR\locales\zh-CN.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\locales\zh-TW.pak" "$INSTDIR\locales\zh-TW.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\resources.pak" "$INSTDIR\resources.pak"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\resources\app.asar" "$INSTDIR\resources\app.asar"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\resources\elevate.exe" "$INSTDIR\resources\elevate.exe"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\resources\network\default-network.json" "$INSTDIR\resources\network\default-network.json"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\resources\runtime\build-info.json" "$INSTDIR\resources\runtime\build-info.json"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\resources\runtime\superfast-node.exe" "$INSTDIR\resources\runtime\superfast-node.exe"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\snapshot_blob.bin" "$INSTDIR\snapshot_blob.bin"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\superfast Node.exe" "$INSTDIR\superfast Node.exe"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\v8_context_snapshot.bin" "$INSTDIR\v8_context_snapshot.bin"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\vk_swiftshader_icd.json" "$INSTDIR\vk_swiftshader_icd.json"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\vk_swiftshader.dll" "$INSTDIR\vk_swiftshader.dll"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\vulkan-1.dll" "$INSTDIR\vulkan-1.dll"
  IfErrors superfastDeployFailed
  ClearErrors
  Rename "$superfastTransaction\new\${UNINSTALL_FILENAME}" "$INSTDIR\${UNINSTALL_FILENAME}"
  IfErrors superfastDeployFailed
  Goto superfastInstallDone
  superfastDeployFailed:
  ${ifNot} ${FileExists} "$superfastTransaction\new\chrome_100_percent.pak"
    Delete "$INSTDIR\chrome_100_percent.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\chrome_200_percent.pak"
    Delete "$INSTDIR\chrome_200_percent.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\d3dcompiler_47.dll"
    Delete "$INSTDIR\d3dcompiler_47.dll"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\dxcompiler.dll"
    Delete "$INSTDIR\dxcompiler.dll"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\dxil.dll"
    Delete "$INSTDIR\dxil.dll"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\ffmpeg.dll"
    Delete "$INSTDIR\ffmpeg.dll"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\icudtl.dat"
    Delete "$INSTDIR\icudtl.dat"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\LICENSE.electron.txt"
    Delete "$INSTDIR\LICENSE.electron.txt"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\LICENSES.chromium.html"
    Delete "$INSTDIR\LICENSES.chromium.html"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\af.pak"
    Delete "$INSTDIR\locales\af.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\am.pak"
    Delete "$INSTDIR\locales\am.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\ar.pak"
    Delete "$INSTDIR\locales\ar.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\bg.pak"
    Delete "$INSTDIR\locales\bg.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\bn.pak"
    Delete "$INSTDIR\locales\bn.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\ca.pak"
    Delete "$INSTDIR\locales\ca.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\cs.pak"
    Delete "$INSTDIR\locales\cs.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\da.pak"
    Delete "$INSTDIR\locales\da.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\de.pak"
    Delete "$INSTDIR\locales\de.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\el.pak"
    Delete "$INSTDIR\locales\el.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\en-GB.pak"
    Delete "$INSTDIR\locales\en-GB.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\en-US.pak"
    Delete "$INSTDIR\locales\en-US.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\es-419.pak"
    Delete "$INSTDIR\locales\es-419.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\es.pak"
    Delete "$INSTDIR\locales\es.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\et.pak"
    Delete "$INSTDIR\locales\et.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\fa.pak"
    Delete "$INSTDIR\locales\fa.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\fi.pak"
    Delete "$INSTDIR\locales\fi.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\fil.pak"
    Delete "$INSTDIR\locales\fil.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\fr.pak"
    Delete "$INSTDIR\locales\fr.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\gu.pak"
    Delete "$INSTDIR\locales\gu.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\he.pak"
    Delete "$INSTDIR\locales\he.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\hi.pak"
    Delete "$INSTDIR\locales\hi.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\hr.pak"
    Delete "$INSTDIR\locales\hr.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\hu.pak"
    Delete "$INSTDIR\locales\hu.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\id.pak"
    Delete "$INSTDIR\locales\id.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\it.pak"
    Delete "$INSTDIR\locales\it.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\ja.pak"
    Delete "$INSTDIR\locales\ja.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\kn.pak"
    Delete "$INSTDIR\locales\kn.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\ko.pak"
    Delete "$INSTDIR\locales\ko.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\lt.pak"
    Delete "$INSTDIR\locales\lt.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\lv.pak"
    Delete "$INSTDIR\locales\lv.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\ml.pak"
    Delete "$INSTDIR\locales\ml.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\mr.pak"
    Delete "$INSTDIR\locales\mr.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\ms.pak"
    Delete "$INSTDIR\locales\ms.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\nb.pak"
    Delete "$INSTDIR\locales\nb.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\nl.pak"
    Delete "$INSTDIR\locales\nl.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\pl.pak"
    Delete "$INSTDIR\locales\pl.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\pt-BR.pak"
    Delete "$INSTDIR\locales\pt-BR.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\pt-PT.pak"
    Delete "$INSTDIR\locales\pt-PT.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\ro.pak"
    Delete "$INSTDIR\locales\ro.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\ru.pak"
    Delete "$INSTDIR\locales\ru.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\sk.pak"
    Delete "$INSTDIR\locales\sk.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\sl.pak"
    Delete "$INSTDIR\locales\sl.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\sr.pak"
    Delete "$INSTDIR\locales\sr.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\sv.pak"
    Delete "$INSTDIR\locales\sv.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\sw.pak"
    Delete "$INSTDIR\locales\sw.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\ta.pak"
    Delete "$INSTDIR\locales\ta.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\te.pak"
    Delete "$INSTDIR\locales\te.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\th.pak"
    Delete "$INSTDIR\locales\th.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\tr.pak"
    Delete "$INSTDIR\locales\tr.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\uk.pak"
    Delete "$INSTDIR\locales\uk.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\ur.pak"
    Delete "$INSTDIR\locales\ur.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\vi.pak"
    Delete "$INSTDIR\locales\vi.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\zh-CN.pak"
    Delete "$INSTDIR\locales\zh-CN.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\locales\zh-TW.pak"
    Delete "$INSTDIR\locales\zh-TW.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\resources.pak"
    Delete "$INSTDIR\resources.pak"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\resources\app.asar"
    Delete "$INSTDIR\resources\app.asar"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\resources\elevate.exe"
    Delete "$INSTDIR\resources\elevate.exe"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\resources\network\default-network.json"
    Delete "$INSTDIR\resources\network\default-network.json"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\resources\runtime\build-info.json"
    Delete "$INSTDIR\resources\runtime\build-info.json"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\resources\runtime\superfast-node.exe"
    Delete "$INSTDIR\resources\runtime\superfast-node.exe"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\snapshot_blob.bin"
    Delete "$INSTDIR\snapshot_blob.bin"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\superfast Node.exe"
    Delete "$INSTDIR\superfast Node.exe"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\v8_context_snapshot.bin"
    Delete "$INSTDIR\v8_context_snapshot.bin"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\vk_swiftshader_icd.json"
    Delete "$INSTDIR\vk_swiftshader_icd.json"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\vk_swiftshader.dll"
    Delete "$INSTDIR\vk_swiftshader.dll"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\vulkan-1.dll"
    Delete "$INSTDIR\vulkan-1.dll"
  ${endif}
  ${ifNot} ${FileExists} "$superfastTransaction\new\${UNINSTALL_FILENAME}"
    Delete "$INSTDIR\${UNINSTALL_FILENAME}"
  ${endif}
  superfastBackupFailed:
  ${if} ${FileExists} "$superfastTransaction\old\chrome_100_percent.pak"
    ClearErrors
    Rename "$superfastTransaction\old\chrome_100_percent.pak" "$INSTDIR\chrome_100_percent.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\chrome_200_percent.pak"
    ClearErrors
    Rename "$superfastTransaction\old\chrome_200_percent.pak" "$INSTDIR\chrome_200_percent.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\d3dcompiler_47.dll"
    ClearErrors
    Rename "$superfastTransaction\old\d3dcompiler_47.dll" "$INSTDIR\d3dcompiler_47.dll"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\dxcompiler.dll"
    ClearErrors
    Rename "$superfastTransaction\old\dxcompiler.dll" "$INSTDIR\dxcompiler.dll"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\dxil.dll"
    ClearErrors
    Rename "$superfastTransaction\old\dxil.dll" "$INSTDIR\dxil.dll"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\ffmpeg.dll"
    ClearErrors
    Rename "$superfastTransaction\old\ffmpeg.dll" "$INSTDIR\ffmpeg.dll"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\icudtl.dat"
    ClearErrors
    Rename "$superfastTransaction\old\icudtl.dat" "$INSTDIR\icudtl.dat"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\LICENSE.electron.txt"
    ClearErrors
    Rename "$superfastTransaction\old\LICENSE.electron.txt" "$INSTDIR\LICENSE.electron.txt"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\LICENSES.chromium.html"
    ClearErrors
    Rename "$superfastTransaction\old\LICENSES.chromium.html" "$INSTDIR\LICENSES.chromium.html"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\af.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\af.pak" "$INSTDIR\locales\af.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\am.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\am.pak" "$INSTDIR\locales\am.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\ar.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\ar.pak" "$INSTDIR\locales\ar.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\bg.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\bg.pak" "$INSTDIR\locales\bg.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\bn.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\bn.pak" "$INSTDIR\locales\bn.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\ca.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\ca.pak" "$INSTDIR\locales\ca.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\cs.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\cs.pak" "$INSTDIR\locales\cs.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\da.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\da.pak" "$INSTDIR\locales\da.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\de.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\de.pak" "$INSTDIR\locales\de.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\el.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\el.pak" "$INSTDIR\locales\el.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\en-GB.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\en-GB.pak" "$INSTDIR\locales\en-GB.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\en-US.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\en-US.pak" "$INSTDIR\locales\en-US.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\es-419.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\es-419.pak" "$INSTDIR\locales\es-419.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\es.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\es.pak" "$INSTDIR\locales\es.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\et.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\et.pak" "$INSTDIR\locales\et.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\fa.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\fa.pak" "$INSTDIR\locales\fa.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\fi.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\fi.pak" "$INSTDIR\locales\fi.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\fil.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\fil.pak" "$INSTDIR\locales\fil.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\fr.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\fr.pak" "$INSTDIR\locales\fr.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\gu.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\gu.pak" "$INSTDIR\locales\gu.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\he.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\he.pak" "$INSTDIR\locales\he.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\hi.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\hi.pak" "$INSTDIR\locales\hi.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\hr.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\hr.pak" "$INSTDIR\locales\hr.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\hu.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\hu.pak" "$INSTDIR\locales\hu.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\id.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\id.pak" "$INSTDIR\locales\id.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\it.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\it.pak" "$INSTDIR\locales\it.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\ja.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\ja.pak" "$INSTDIR\locales\ja.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\kn.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\kn.pak" "$INSTDIR\locales\kn.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\ko.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\ko.pak" "$INSTDIR\locales\ko.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\lt.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\lt.pak" "$INSTDIR\locales\lt.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\lv.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\lv.pak" "$INSTDIR\locales\lv.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\ml.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\ml.pak" "$INSTDIR\locales\ml.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\mr.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\mr.pak" "$INSTDIR\locales\mr.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\ms.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\ms.pak" "$INSTDIR\locales\ms.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\nb.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\nb.pak" "$INSTDIR\locales\nb.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\nl.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\nl.pak" "$INSTDIR\locales\nl.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\pl.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\pl.pak" "$INSTDIR\locales\pl.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\pt-BR.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\pt-BR.pak" "$INSTDIR\locales\pt-BR.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\pt-PT.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\pt-PT.pak" "$INSTDIR\locales\pt-PT.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\ro.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\ro.pak" "$INSTDIR\locales\ro.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\ru.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\ru.pak" "$INSTDIR\locales\ru.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\sk.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\sk.pak" "$INSTDIR\locales\sk.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\sl.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\sl.pak" "$INSTDIR\locales\sl.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\sr.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\sr.pak" "$INSTDIR\locales\sr.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\sv.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\sv.pak" "$INSTDIR\locales\sv.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\sw.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\sw.pak" "$INSTDIR\locales\sw.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\ta.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\ta.pak" "$INSTDIR\locales\ta.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\te.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\te.pak" "$INSTDIR\locales\te.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\th.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\th.pak" "$INSTDIR\locales\th.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\tr.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\tr.pak" "$INSTDIR\locales\tr.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\uk.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\uk.pak" "$INSTDIR\locales\uk.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\ur.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\ur.pak" "$INSTDIR\locales\ur.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\vi.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\vi.pak" "$INSTDIR\locales\vi.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\zh-CN.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\zh-CN.pak" "$INSTDIR\locales\zh-CN.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\locales\zh-TW.pak"
    ClearErrors
    Rename "$superfastTransaction\old\locales\zh-TW.pak" "$INSTDIR\locales\zh-TW.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\resources.pak"
    ClearErrors
    Rename "$superfastTransaction\old\resources.pak" "$INSTDIR\resources.pak"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\resources\app.asar"
    ClearErrors
    Rename "$superfastTransaction\old\resources\app.asar" "$INSTDIR\resources\app.asar"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\resources\elevate.exe"
    ClearErrors
    Rename "$superfastTransaction\old\resources\elevate.exe" "$INSTDIR\resources\elevate.exe"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\resources\network\default-network.json"
    ClearErrors
    Rename "$superfastTransaction\old\resources\network\default-network.json" "$INSTDIR\resources\network\default-network.json"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\resources\runtime\build-info.json"
    ClearErrors
    Rename "$superfastTransaction\old\resources\runtime\build-info.json" "$INSTDIR\resources\runtime\build-info.json"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\resources\runtime\superfast-node.exe"
    ClearErrors
    Rename "$superfastTransaction\old\resources\runtime\superfast-node.exe" "$INSTDIR\resources\runtime\superfast-node.exe"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\snapshot_blob.bin"
    ClearErrors
    Rename "$superfastTransaction\old\snapshot_blob.bin" "$INSTDIR\snapshot_blob.bin"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\superfast Node.exe"
    ClearErrors
    Rename "$superfastTransaction\old\superfast Node.exe" "$INSTDIR\superfast Node.exe"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\v8_context_snapshot.bin"
    ClearErrors
    Rename "$superfastTransaction\old\v8_context_snapshot.bin" "$INSTDIR\v8_context_snapshot.bin"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\vk_swiftshader_icd.json"
    ClearErrors
    Rename "$superfastTransaction\old\vk_swiftshader_icd.json" "$INSTDIR\vk_swiftshader_icd.json"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\vk_swiftshader.dll"
    ClearErrors
    Rename "$superfastTransaction\old\vk_swiftshader.dll" "$INSTDIR\vk_swiftshader.dll"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\vulkan-1.dll"
    ClearErrors
    Rename "$superfastTransaction\old\vulkan-1.dll" "$INSTDIR\vulkan-1.dll"
    IfErrors superfastRestoreFailed
  ${endif}
  ${if} ${FileExists} "$superfastTransaction\old\${UNINSTALL_FILENAME}"
    ClearErrors
    Rename "$superfastTransaction\old\${UNINSTALL_FILENAME}" "$INSTDIR\${UNINSTALL_FILENAME}"
    IfErrors superfastRestoreFailed
  ${endif}
  superfastStageFailed:
  SetErrorLevel 2
  Abort "Installation failed. Old program files and data are preserved. Retry after checking free space and permissions. Staging: $superfastTransaction"
  superfastRestoreFailed:
  SetErrorLevel 3
  Abort "Rollback was blocked. Keep $superfastTransaction and restore its old folder before starting. Data was preserved."
  superfastInstallDone:
  SetOutPath "$INSTDIR"
  Delete "$superfastTransaction\old\chrome_100_percent.pak"
  Delete "$superfastTransaction\old\chrome_200_percent.pak"
  Delete "$superfastTransaction\old\d3dcompiler_47.dll"
  Delete "$superfastTransaction\old\dxcompiler.dll"
  Delete "$superfastTransaction\old\dxil.dll"
  Delete "$superfastTransaction\old\ffmpeg.dll"
  Delete "$superfastTransaction\old\icudtl.dat"
  Delete "$superfastTransaction\old\LICENSE.electron.txt"
  Delete "$superfastTransaction\old\LICENSES.chromium.html"
  Delete "$superfastTransaction\old\locales\af.pak"
  Delete "$superfastTransaction\old\locales\am.pak"
  Delete "$superfastTransaction\old\locales\ar.pak"
  Delete "$superfastTransaction\old\locales\bg.pak"
  Delete "$superfastTransaction\old\locales\bn.pak"
  Delete "$superfastTransaction\old\locales\ca.pak"
  Delete "$superfastTransaction\old\locales\cs.pak"
  Delete "$superfastTransaction\old\locales\da.pak"
  Delete "$superfastTransaction\old\locales\de.pak"
  Delete "$superfastTransaction\old\locales\el.pak"
  Delete "$superfastTransaction\old\locales\en-GB.pak"
  Delete "$superfastTransaction\old\locales\en-US.pak"
  Delete "$superfastTransaction\old\locales\es-419.pak"
  Delete "$superfastTransaction\old\locales\es.pak"
  Delete "$superfastTransaction\old\locales\et.pak"
  Delete "$superfastTransaction\old\locales\fa.pak"
  Delete "$superfastTransaction\old\locales\fi.pak"
  Delete "$superfastTransaction\old\locales\fil.pak"
  Delete "$superfastTransaction\old\locales\fr.pak"
  Delete "$superfastTransaction\old\locales\gu.pak"
  Delete "$superfastTransaction\old\locales\he.pak"
  Delete "$superfastTransaction\old\locales\hi.pak"
  Delete "$superfastTransaction\old\locales\hr.pak"
  Delete "$superfastTransaction\old\locales\hu.pak"
  Delete "$superfastTransaction\old\locales\id.pak"
  Delete "$superfastTransaction\old\locales\it.pak"
  Delete "$superfastTransaction\old\locales\ja.pak"
  Delete "$superfastTransaction\old\locales\kn.pak"
  Delete "$superfastTransaction\old\locales\ko.pak"
  Delete "$superfastTransaction\old\locales\lt.pak"
  Delete "$superfastTransaction\old\locales\lv.pak"
  Delete "$superfastTransaction\old\locales\ml.pak"
  Delete "$superfastTransaction\old\locales\mr.pak"
  Delete "$superfastTransaction\old\locales\ms.pak"
  Delete "$superfastTransaction\old\locales\nb.pak"
  Delete "$superfastTransaction\old\locales\nl.pak"
  Delete "$superfastTransaction\old\locales\pl.pak"
  Delete "$superfastTransaction\old\locales\pt-BR.pak"
  Delete "$superfastTransaction\old\locales\pt-PT.pak"
  Delete "$superfastTransaction\old\locales\ro.pak"
  Delete "$superfastTransaction\old\locales\ru.pak"
  Delete "$superfastTransaction\old\locales\sk.pak"
  Delete "$superfastTransaction\old\locales\sl.pak"
  Delete "$superfastTransaction\old\locales\sr.pak"
  Delete "$superfastTransaction\old\locales\sv.pak"
  Delete "$superfastTransaction\old\locales\sw.pak"
  Delete "$superfastTransaction\old\locales\ta.pak"
  Delete "$superfastTransaction\old\locales\te.pak"
  Delete "$superfastTransaction\old\locales\th.pak"
  Delete "$superfastTransaction\old\locales\tr.pak"
  Delete "$superfastTransaction\old\locales\uk.pak"
  Delete "$superfastTransaction\old\locales\ur.pak"
  Delete "$superfastTransaction\old\locales\vi.pak"
  Delete "$superfastTransaction\old\locales\zh-CN.pak"
  Delete "$superfastTransaction\old\locales\zh-TW.pak"
  Delete "$superfastTransaction\old\resources.pak"
  Delete "$superfastTransaction\old\resources\app.asar"
  Delete "$superfastTransaction\old\resources\elevate.exe"
  Delete "$superfastTransaction\old\resources\network\default-network.json"
  Delete "$superfastTransaction\old\resources\runtime\build-info.json"
  Delete "$superfastTransaction\old\resources\runtime\superfast-node.exe"
  Delete "$superfastTransaction\old\snapshot_blob.bin"
  Delete "$superfastTransaction\old\superfast Node.exe"
  Delete "$superfastTransaction\old\v8_context_snapshot.bin"
  Delete "$superfastTransaction\old\vk_swiftshader_icd.json"
  Delete "$superfastTransaction\old\vk_swiftshader.dll"
  Delete "$superfastTransaction\old\vulkan-1.dll"
  Delete "$superfastTransaction\old\${UNINSTALL_FILENAME}"
  RMDir "$superfastTransaction\old\resources\runtime"
  RMDir "$superfastTransaction\old\resources\network"
  RMDir "$superfastTransaction\old\resources"
  RMDir "$superfastTransaction\old\locales"
  RMDir "$superfastTransaction\old"
  RMDir "$superfastTransaction\new\resources\runtime"
  RMDir "$superfastTransaction\new\resources\network"
  RMDir "$superfastTransaction\new\resources"
  RMDir "$superfastTransaction\new\locales"
  RMDir "$superfastTransaction\new"
  RMDir "$superfastTransaction"
!macroend
!endif
