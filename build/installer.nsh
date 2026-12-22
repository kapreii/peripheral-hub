; Removing the hub also removes its "Start with Windows" entry. An update keeps it.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "io.kaprei.peripheralhub"
  ${endIf}
!macroend

; The installer keeps a copy of itself for updates that only download the changes. The hub always downloads the whole
; one, so that copy would just take up 100 MB.
!macro customInstall
  Delete "$LOCALAPPDATA\peripheral-hub-updater\installer.exe"
  RMDir "$LOCALAPPDATA\peripheral-hub-updater"
  ; Windows' own compression for programs: every file stays as it is, but takes less than half the room. Where the disk
  ; can't do it, nothing happens.
  nsExec::Exec '"$SYSDIR\compact.exe" /c /exe:lzx /s:"$INSTDIR" /a /i /f /q'
  Pop $0
!macroend
