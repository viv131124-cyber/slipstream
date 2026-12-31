; Included by installer.nsh in the middle of the installation, right before the toolkit removes an older version: our quick way comes first. After it the usual way finds nothing to do, unless ours was not possible.
; This place is reached in every case: with and without pages, and also when the installer has started itself again with administrator rights. There the toolkit would not even look whether Slipstream is running.
!macroundef uninstallOldVersion
!macro uninstallOldVersion ROOT_KEY
  !if "${ROOT_KEY}" == "SHELL_CONTEXT"
    Call slipStop
    Call slipOlder
    StrCpy $keepShortcuts "false" ; the icons of the older one went with it, so they are made anew
  !endif
  Push "${ROOT_KEY}"
  Call uninstallOldVersion
!macroend
