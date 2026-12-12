; Beim Deinstallieren (nicht bei Updates) Kattis Browser-Einträge aus der Registry entfernen.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Katti"
    DeleteRegValue HKCU "Software\RegisteredApplications" "Katti"
    DeleteRegKey HKCU "Software\Classes\KattiHTML"
    DeleteRegKey HKCU "Software\Classes\KattiURL"
  ${endIf}
!macroend
