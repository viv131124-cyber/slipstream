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
