; Removing the hub also removes its "Start with Windows" entry. An update keeps it.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "io.kaprei.peripheralhub"
  ${endIf}
!macroend
