; Included by installer.nsh while the pages are being put together: two macros of the toolkit, with one line more, so that these pages get our look as well. (Only macros that were defined after the one that is running here may be taken away like this: NSIS moves everything behind them, and would lose its place.)
!ifndef BUILD_UNINSTALLER
  ; Right before the page with the folder. For everyone that page does not come: then it always goes into the folder for programs, where only administrators can write, so nobody can slip something under the others.
  !macroundef skipPageIfUpdated
  !macro skipPageIfUpdated
    !define UniqueID ${__LINE__}
    Function skipPageIfUpdated_${UniqueID}
      ${if} ${isUpdated}
      ${orIf} $installMode == "all"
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
