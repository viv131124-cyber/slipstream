; The colours of sideways.site: the head of every page and the last page are ink with light letters. On Windows 11 the title bar joins in.
!define MUI_BGCOLOR "0B0E24"
!define MUI_TEXTCOLOR "ECEEF8"
!macro customHeader
  BrandingText "sideways.site"
!macroend
!ifndef BUILD_UNINSTALLER
  !define MUI_CUSTOMFUNCTION_GUIINIT slipColours
  Function slipColours
    System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 35, *i 0x00240E0B, i 4)'
    System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 36, *i 0x00F8EEEC, i 4)'
  FunctionEnd
!endif

; Asked when Slipstream is uninstalled, never when it is only being updated. Silent uninstalls keep the data.
; Everyone keeps their own settings, also when the program is installed for the whole PC. $APPDATA then means the folder shared by all, so this looks in the person's own folder for a moment.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    SetShellVarContext current
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
    IfFileExists "$APPDATA\Slipstream\settings.json" 0 keepData
    MessageBox MB_YESNO|MB_ICONQUESTION "Also delete your Slipstream settings, history and saved Claude key?" /SD IDNO IDNO keepData
      RMDir /r "$APPDATA\Slipstream"
    keepData:
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endIf}
  ${endIf}
!macroend
