; Included by installer.nsh in the middle of the installation, right before the toolkit removes an older version: our quick way comes first. After it the usual way finds nothing to do, unless ours was not possible.
; This place is reached in every case: with and without pages, and also when the installer has started itself again with administrator rights. There the toolkit would not even look whether Slipstream is running.
; (Only here: taking a macro away moves all that were defined after it, and NSIS loses its place in one of them that is just being read.)
!macroundef uninstallOldVersion
!macro uninstallOldVersion ROOT_KEY
  !if "${ROOT_KEY}" == "SHELL_CONTEXT"
    Call slipStop
    Call slipOlder
    StrCpy $keepShortcuts "false" ; the icons of the older one went with it, so they are made anew
  !endif
  ; the usual way starts the uninstaller that the registry names: with the rights of an administrator only when an administrator has written that
  StrCpy $R0 0
  ClearErrors
  !if "${ROOT_KEY}" == "SHELL_CONTEXT"
    ${if} $slipHigh == 0
    ${orIf} $installMode == "all"
  !else
    ${if} $slipHigh == 0
  !endif
    Push "${ROOT_KEY}"
    Call uninstallOldVersion
  ${endIf}
!macroend
; When the files are in place, the toolkit puts a copy of the whole installer (200 MB) into the person's own folder, for a kind of update that Slipstream does not use, and with the rights of an administrator.
!macroundef copyFile
!macro copyFile FROM TO
!macroend
