; BT2-RAR NSIS hooks.
; Explorer entries are created by the app on first launch (HKCU), so they are
; removed here when the app is uninstalled.

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\*\shell\BT2-RAR.Open"
  DeleteRegKey HKCU "Software\Classes\*\shell\BT2-RAR.Compress"
  DeleteRegKey HKCU "Software\Classes\Directory\shell\BT2-RAR.Compress"
  DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\BT2-RAR.Compress"

  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.zip\shell\BT2-RAR.Extract"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.rar\shell\BT2-RAR.Extract"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.tar\shell\BT2-RAR.Extract"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gz\shell\BT2-RAR.Extract"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.tgz\shell\BT2-RAR.Extract"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bz2\shell\BT2-RAR.Extract"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.tbz2\shell\BT2-RAR.Extract"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xz\shell\BT2-RAR.Extract"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.txz\shell\BT2-RAR.Extract"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.7z\shell\BT2-RAR.Extract"

  Delete "$APPDATA\Microsoft\Windows\SendTo\BT2-RAR.lnk"
!macroend
