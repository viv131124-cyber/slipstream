; Included by installer.nsh while the pages are being put together: two macros of the toolkit, with one line more, so that these pages get our look as well.
!ifndef BUILD_UNINSTALLER
  ; right before the page with the folder
  !macroundef skipPageIfUpdated
  !macro skipPageIfUpdated
    !define UniqueID ${__LINE__}
    Function skipPageIfUpdated_${UniqueID}
      ${if} ${isUpdated}
        Abort
      ${endif}
    FunctionEnd
    !define MUI_PAGE_CUSTOMFUNCTION_PRE skipPageIfUpdated_${UniqueID}
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW slipPage
    !undef UniqueID
  !macroend
!else
  ; the page on which the files are removed
  !macroundef MUI_UNPAGE_INSTFILES
  !macro MUI_UNPAGE_INSTFILES
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW un.slipPage
    !insertmacro MUI_UNPAGE_INIT
    !insertmacro MUI_PAGEDECLARATION_INSTFILES
  !macroend
!endif
