; Generated afterPack from the clean application payload. Only those files are
; removed: installation-local data and all other user-created files stay put.
!include "program-files.nsh"
Var superfastTransaction

; Never kill processes during an upgrade/uninstall. The application owns its
; managed EOF shutdown; the installer must wait for the user's explicit exit.
!macro customCheckAppRunning
  !ifndef BUILD_UNINSTALLER
    !include "program-install.nsh"
    ReadRegStr $R0 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${if} $R0 != ""
    ${andIf} $R0 != $INSTDIR
      SetErrorLevel 2
      Abort "An existing installation uses $R0. Upgrade there, or uninstall it first. Data will be preserved."
    ${endif}
    ClearErrors
    CreateDirectory "$INSTDIR"
    GetTempFileName $R0 "$INSTDIR"
    ${if} ${Errors}
      SetErrorLevel 2
      Abort "Installation directory is not writable. Choose a folder writable by the current user."
    ${endif}
    Delete "$R0"
  !endif
  ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
  ${if} $R0 != 603
    SetErrorLevel 2
    Abort "Close superfast Node using Exit and safely stop nodes in its tray, then retry. No process was killed."
  ${endif}
!macroend

!macro customRemoveFiles
  !insertmacro superfastRemovePackagedFiles
  ; The uninstaller runs from a temporary location, as in electron-builder.
  Delete "$INSTDIR\${UNINSTALL_FILENAME}"
  SetOutPath $TEMP
  ; Non-recursive: the installation directory remains when data is present.
  RMDir "$INSTDIR"
!macroend
