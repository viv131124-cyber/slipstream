; The look of sideways.site on every page of the installer and the uninstaller: ink behind, light letters, amber for what moves.
; Windows draws its buttons, boxes and circles itself; here they are asked for in its dark look. With high contrast switched on, everything stays the way that person set it up.
!define MUI_BGCOLOR "0B0E24"
!define MUI_TEXTCOLOR "ECEEF8"
!macro customHeader
  BrandingText "sideways.site"
  !include "${BUILD_RESOURCES_DIR}\older.nsh"
  !ifdef BUILD_UNINSTALLER
    !insertmacro slipAloneFunction
  !endif
!macroend

; Closing what runs and putting older versions away works without PowerShell: see older.nsh.
!ifndef BUILD_UNINSTALLER
  !macro preInit
    !insertmacro slipHold ""
  !macroend
  !macro customCheckAppRunning
    !include "${BUILD_RESOURCES_DIR}\older-hook.nsh"
  !macroend
  !macro customInstall
    ; For everyone the uninstaller starts right in the folder for programs, where nobody can exchange it, and not from a copy: see rights-hook.nsh.
    ${if} $installMode == "all"
      WriteRegStr HKLM "${UNINSTALL_REGISTRY_KEY}" UninstallString '"$INSTDIR\${UNINSTALL_FILENAME}" /allusers _?=$INSTDIR'
      WriteRegStr HKLM "${UNINSTALL_REGISTRY_KEY}" QuietUninstallString '"$INSTDIR\${UNINSTALL_FILENAME}" /allusers /S _?=$INSTDIR'
    ${endIf}
  !macroend
!else
  !macro customCheckAppRunning
    Call un.slipAlone
    Call un.slipStop
  !macroend

  ; The files go. A moment after a program has ended, or while a virus scanner looks at it, Windows may still refuse to delete it. The toolkit tries once and then leaves that file behind; here it is tried again for up to half a minute.
  !macro customRemoveFiles
    ${if} ${isUpdated}
      ; only a newer installer asks for this, when one move was not possible: either everything goes or nothing, as the toolkit does it
      CreateDirectory "$PLUGINSDIR\old-install"
      Push ""
      Call un.atomicRMDir
      Pop $R0
      ${if} $R0 != 0
        DetailPrint "File is busy, aborting: $R0"
        Push ""
        Call un.restoreFiles
        Pop $R0
        Abort `Can't rename "$INSTDIR" to "$PLUGINSDIR\old-install".`
      ${endIf}
      SetOutPath $TEMP
      RMDir /r $INSTDIR
    ${else}
      ${if} $installMode == "all"
        SetOutPath $WINDIR
      ${else}
        SetOutPath $TEMP
      ${endIf}
      ${for} $R4 1 100
        RMDir /r $INSTDIR
        ${ifNot} ${FileExists} "$INSTDIR\*.*"
        ${orIf} $EXEDIR == $INSTDIR ; started in its own folder, it cannot delete itself
          ${exitFor}
        ${endIf}
        Sleep 300
      ${next}
      ; The copy that this is (rights-hook.nsh) goes when Windows starts the next time.
      StrLen $R4 "${SLIP_ASIDE}"
      StrCpy $R4 $EXEDIR $R4
      ${if} $R4 == "${SLIP_ASIDE}"
        Delete /REBOOTOK "$EXEPATH"
        RMDir /REBOOTOK "$EXEDIR"
        SetRebootFlag false
      ${endIf}
      ClearErrors
    ${endIf}
  !macroend
!endif

!macro SLIP_LOOK UN
  ; 1 in $R9 when the person uses high contrast
  Function ${UN}slipContrast
    Push $0
    System::Call '*(i 12, i 0, p 0) p.r0'
    System::Call 'user32::SystemParametersInfo(i 0x42, i 12, p r0, i 0)'
    System::Call '*$0(i, i .R9)'
    System::Free $0
    IntOp $R9 $R9 & 1
    Pop $0
  FunctionEnd

  ; on the stack: a button, box or circle
  Function ${UN}slipDark
    Exch $0
    System::Call 'uxtheme::#133(p r0, i 1)'
    System::Call 'uxtheme::SetWindowTheme(p r0, w "DarkMode_Explorer", p 0)'
    Pop $0
  FunctionEnd

  ; on the stack: a line. Windows would draw it in grey and white.
  Function ${UN}slipLine
    Exch $0
    Push $1
    Push $2
    System::Call 'user32::GetWindowLong(p r0, i -16) i.r1'
    IntOp $1 $1 & 0xFF7FEFE0
    System::Call 'user32::SetWindowLong(p r0, i -16, i r1)'
    System::Call 'user32::GetWindowLong(p r0, i -20) i.r1'
    IntOp $1 $1 & 0xFFFDFDFF ; Windows draws the line as a sunken edge around nothing
    System::Call 'user32::SetWindowLong(p r0, i -20, i r1)'
    System::Call '*(i, i, i, i) p.r1'
    System::Call 'user32::GetWindowRect(p r0, p r1)'
    System::Call '*$1(i .r2, i, i .s, i)'
    System::Free $1
    Pop $1
    IntOp $2 $1 - $2
    System::Call 'user32::SetWindowPos(p r0, p 0, i 0, i 0, i r2, i 1, i 0x36)'
    SetCtlColors $0 "" 2A3166
    Pop $2
    Pop $1
    Pop $0
  FunctionEnd

  ; once, when the window is made: everything around the pages
  Function ${UN}slipColours
    System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4)'
    System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 35, *i 0x00240E0B, i 4)'
    System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 36, *i 0x00F8EEEC, i 4)'
    Push $R9
    Push $0
    Call ${UN}slipContrast
    IntCmp $R9 1 done
    System::Call 'uxtheme::#135(i 2)'
    System::Call 'uxtheme::#133(p $HWNDPARENT, i 1)'
    SetCtlColors $HWNDPARENT ECEEF8 0B0E24
    GetDlgItem $0 $HWNDPARENT 1
    Push $0
    Call ${UN}slipDark
    GetDlgItem $0 $HWNDPARENT 2
    Push $0
    Call ${UN}slipDark
    GetDlgItem $0 $HWNDPARENT 3
    Push $0
    Call ${UN}slipDark
    GetDlgItem $0 $HWNDPARENT 1035
    Push $0
    Call ${UN}slipLine
    GetDlgItem $0 $HWNDPARENT 1036
    Push $0
    Call ${UN}slipLine
    GetDlgItem $0 $HWNDPARENT 1045
    Push $0
    Call ${UN}slipLine
    ; the name at the bottom is written twice, for a stamped look: once is enough
    GetDlgItem $0 $HWNDPARENT 1256
    SendMessage $0 0x000C 0 "STR:"
    GetDlgItem $0 $HWNDPARENT 1028
    EnableWindow $0 1
    SetCtlColors $0 9BA1C9 0B0E24
    done:
    Pop $0
    Pop $R9
  FunctionEnd

  ; the words next to a box or a circle were clicked
  Function ${UN}slipWords
    Exch $0
    nsDialogs::GetUserData $0
    Pop $0
    SendMessage $0 0x00F5 0 0
    Pop $0
  FunctionEnd

  ; for every page, just before it is shown: everything on it
  Function ${UN}slipPage
    Push $R9
    Call ${UN}slipContrast
    IntCmp $R9 1 0 +3 +3
      Pop $R9
      Return
    Push $0
    Push $1
    Push $2
    Push $3
    Push $4
    Push $5
    Push $6
    Push $7
    Push $8
    Push $9
    Push $R0
    Push $R1
    Push $R2
    ; the page before this one may still be there: the new one is the one that cannot be seen yet
    StrCpy $2 0
    StrCpy $1 0
    page:
      FindWindow $2 "#32770" "" $HWNDPARENT $2
      IntCmp $2 0 found
      StrCpy $1 $2
      System::Call 'user32::GetWindowLong(p r2, i -16) i.r4'
      IntOp $4 $4 & 0x10000000
      IntCmp $4 0 found page page
    found:
    SetCtlColors $1 ECEEF8 0B0E24
    System::Call 'user32::GetDpiForWindow(p $HWNDPARENT) i.R0'
    IntCmp $R0 96 +2 0 +2
      StrCpy $R0 96
    IntOp $R1 14 * $R0
    IntOp $R1 $R1 / 96 ; how wide a box or a circle is
    StrCpy $2 0
    next:
      FindWindow $2 "" "" $1 $2
      IntCmp $2 0 done
      System::Call 'user32::GetClassName(p r2, t .r3, i 64)'
      System::Call 'user32::GetWindowLong(p r2, i -16) i.r4'
      StrCmp $3 "Static" words
      StrCmp $3 "Button" button
      StrCmp $3 "Edit" field
      StrCmp $3 "msctls_progress32" bar
      Goto next
    words:
      IntOp $4 $4 & 0x1F
      IntCmp $4 0x0E next ; a picture
      IntCmp $4 0x03 next
      SetCtlColors $2 ECEEF8 0B0E24
      Goto next
    field:
      SetCtlColors $2 ECEEF8 151A3D
      System::Call 'uxtheme::#133(p r2, i 1)'
      System::Call 'uxtheme::SetWindowTheme(p r2, w "DarkMode_CFD", p 0)'
      Goto next
    bar:
      System::Call 'uxtheme::SetWindowTheme(p r2, w " ", w " ")'
      System::Call 'user32::GetWindowLong(p r2, i -20) i.r4'
      IntOp $4 $4 & 0xFFFDFDFF ; no sunken frame
      System::Call 'user32::SetWindowLong(p r2, i -20, i r4)'
      System::Call 'user32::GetWindowLong(p r2, i -16) i.r4'
      IntOp $4 $4 & 0xFF7FFFFF
      System::Call 'user32::SetWindowLong(p r2, i -16, i r4)'
      System::Call 'user32::SetWindowPos(p r2, p 0, i 0, i 0, i 0, i 0, i 0x37)'
      SendMessage $2 0x0409 0 0x003BB1FF
      SendMessage $2 0x2001 0 0x003D1A15
      Goto next
    button:
      IntOp $4 $4 & 0x0F
      Push $2
      Call ${UN}slipDark
      IntCmp $4 1 next next
      SetCtlColors $2 ECEEF8 0B0E24
      ; a box, a circle or a frame: Windows writes its words in black, so they are written next to it instead
      System::Call '*(i, i, i, i) p.r5'
      System::Call 'user32::GetWindowRect(p r2, p r5)'
      System::Call 'user32::MapWindowPoints(p 0, p r1, p r5, i 2)'
      System::Call '*$5(i .r6, i .r7, i .r8, i .r9)'
      System::Free $5
      IntOp $8 $8 - $6
      IntOp $9 $9 - $7
      System::Call 'user32::GetWindowText(p r2, t .r3, i 1024)'
      StrCmp $3 "" next
      ; the & only marks the key for it
      StrCpy $0 0
      amp:
        StrCpy $R2 $3 1 $0
        StrCmp $R2 "" plain
        IntOp $0 $0 + 1
        StrCmp $R2 "&" 0 amp
        IntOp $R2 $0 - 1
        StrCpy $R2 $3 $R2
        StrCpy $3 $3 "" $0
        StrCpy $3 "$R2$3"
      plain:
      IntCmp $4 7 frame
      System::Call 'user32::SetWindowPos(p r2, p 0, i 0, i 0, i R1, i r9, i 0x16)'
      IntOp $6 $6 + $R1
      IntOp $6 $6 + 5
      IntOp $8 $8 - $R1
      IntOp $8 $8 - 5
      nsDialogs::CreateControl STATIC 0x54000380 0 $6 $7 $8 $9 "$3"
      Pop $5
      nsDialogs::SetUserData $5 $2
      GetFunctionAddress $0 ${UN}slipWords
      nsDialogs::OnClick $5 $0
      Goto next
    frame:
      ShowWindow $2 0
      SendMessage $2 0x0031 0 0 $0
      IntOp $R2 16 * $R0
      IntOp $R2 $R2 / 96
      System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t r3, i 0x54000080, i r6, i r7, i r8, i R2, p r1, p 0, p 0, p 0) p.r5'
      SendMessage $5 0x0030 $0 1
      Goto next
    done:
    Pop $R2
    Pop $R1
    Pop $R0
    Pop $9
    Pop $8
    Pop $7
    Pop $6
    Pop $5
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Pop $0
    Pop $R9
  FunctionEnd
!macroend

; Where the pages are put together, each one is told to call the function above. Two of them can only be reached by way of the macros in look-pages.nsh.
!ifndef BUILD_UNINSTALLER
  !insertmacro SLIP_LOOK ""
  !define MUI_CUSTOMFUNCTION_GUIINIT slipColours
  !macro customWelcomePage
    !include "${BUILD_RESOURCES_DIR}\look-pages.nsh"
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW slipPage
  !macroend
  !macro customPageAfterChangeDir
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW slipPage
  !macroend
  !macro customFinishPage
    Function slipOpen
      ExecShell "open" "$0" "$1"
    FunctionEnd
    Function StartApp
      StrCpy $1 ""
      ${if} ${isUpdated}
        StrCpy $1 "--updated"
      ${endif}
      System::Call 'user32::AllowSetForegroundWindow(i -1)' ; its window may come to the front
      ${if} ${UAC_IsInnerInstance}
        StrCpy $0 "$launchLink" ; the installer that they have started themselves opens it, so Slipstream gets the rights of that person and no more
        !insertmacro UAC_AsUser_Call Function slipOpen ${UAC_SYNCREGISTERS}
      ${else}
        ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
      ${endIf}
    FunctionEnd
    ; After an update that was started from Slipstream itself there is nothing left to choose: the last page stays away, and the new version opens.
    Function slipDone
      ${if} ${isUpdated}
      ${andIf} ${isForceRun}
        HideWindow
        Call StartApp
        SetErrorLevel 0
        Quit
      ${endIf}
    FunctionEnd
    !define MUI_PAGE_CUSTOMFUNCTION_PRE slipDone
    !define MUI_FINISHPAGE_RUN
    !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
    !define MUI_FINISHPAGE_NOREBOOTSUPPORT ; nothing here ever needs a restart, so the last page never offers one
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW slipPage
    !insertmacro MUI_PAGE_FINISH
  !macroend
!else
  !insertmacro SLIP_LOOK "un."
  !define MUI_CUSTOMFUNCTION_UNGUIINIT un.slipColours
  !macro customUnWelcomePage
    !include "${BUILD_RESOURCES_DIR}\rights-hook.nsh"
    !include "${BUILD_RESOURCES_DIR}\look-pages.nsh"
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW un.slipPage
    !insertmacro MUI_UNPAGE_WELCOME
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW un.slipPage
  !macroend
  !macro customUninstallPage
    !define MUI_FINISHPAGE_NOREBOOTSUPPORT
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW un.slipPage
  !macroend
!endif

; The very first test version (31 December 2026) had another name inside Windows. An older version is looked for by that name, so without this there would be two entries in the list of apps, or even two programs.
; It goes away right before the new files are copied, like any other older version. The settings stay. older.nsh does that in one move; what is below runs its uninstaller, for when that was not possible.
!define SLIP_FIRST "ff2daffc-8161-5b49-bac2-56db67581078"
!define SLIP_FIRST_ID "site.sideways.slipstream"
!define SLIP_LISTED "Software\Microsoft\Windows\CurrentVersion\Uninstall\${SLIP_FIRST}"
!ifndef BUILD_UNINSTALLER
  !macro customInit
    ; it was there for everyone: then that is what is chosen on the first page
    ${ifNot} ${Silent}
    ${andIf} $hasPerMachineInstallation == "0"
    ${andIf} $hasPerUserInstallation == "0"
      ReadRegStr $R7 HKLM "${SLIP_LISTED}" UninstallString
      ${if} $R7 != ""
        !insertmacro setInstallModePerAllUsers
      ${endIf}
    ${endIf}
  !macroend
  !macro slipFirst ROOT WHO
    ReadRegStr $R1 ${ROOT} "${SLIP_LISTED}" UninstallString
    ${if} $R1 != ""
      !insertmacro GetInQuotes $R2 "$R1"
      ${if} ${FileExists} "$R2"
        Push $R2
        Call GetFileParent
        Pop $R3
        !insertmacro copyFile "$R2" "$PLUGINSDIR\first-uninstaller.exe"
        ${for} $R4 1 5
          ClearErrors
          ExecWait '"$PLUGINSDIR\first-uninstaller.exe" /S /KEEP_APP_DATA ${WHO} --updated _?=$R3' $R6
          ${ifNot} ${Errors}
          ${andIf} $R6 == 0
            ${exitFor}
          ${endIf}
          Sleep 1000
        ${next}
      ${endIf}
      ${ifNot} ${FileExists} "$R2"
        DeleteRegKey ${ROOT} "${SLIP_LISTED}"
        DeleteRegKey ${ROOT} "Software\${SLIP_FIRST}"
      ${endIf}
    ${endIf}
    ClearErrors
  !macroend
  !macro customUnInstallCheck
    ; the usual answer to an older version that could not be removed
    ${if} ${Errors}
      DetailPrint "The older version could not be removed."
    ${elseIf} $R0 != 0
      MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0"
      SetErrorLevel 2
      Quit
    ${endIf}
    ${if} $slipHigh == 0
      !insertmacro slipFirst HKCU "/currentuser"
    ${endIf}
    ${if} $installMode == "all"
      !insertmacro slipFirst HKLM "/allusers"
    ${endIf}
  !macroend
!endif

; Asked when Slipstream is uninstalled, never when it is only being updated. Silent uninstalls keep the data.
; Everyone keeps their own settings, also when the program is installed for the whole PC. $APPDATA then means the folder shared by all, so this looks in the person's own folder for a moment.
!macro slipForget WHAT
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
  RMDir /r "$LOCALAPPDATA\slipstream-updater" ; where new versions are fetched to
  ${if} "${WHAT}" == "all"
    RMDir /r "$APPDATA\Slipstream"
  ${endIf}
  ClearErrors
!macroend
!macro customUnInstall
  ${ifNot} ${isUpdated}
    Call un.slipHow
    SetShellVarContext current
    StrCpy $R8 "some"
    ${if} ${FileExists} "$APPDATA\Slipstream\settings.json"
    ${orIf} $slipHigh == 1 ; whoever has typed the password of an administrator looks into the wrong folder here
      MessageBox MB_YESNO|MB_ICONQUESTION "Also delete your Slipstream settings, history and saved Claude key?" /SD IDNO IDNO +2
      StrCpy $R8 "all"
    ${endIf}
    ${if} $slipHigh == 0
      !insertmacro slipForget "$R8"
    ${else}
      ; With the rights of an administrator nothing is deleted in somebody's own folders: what looks like a folder there can lead anywhere.
      ; If the person has started the uninstaller without these rights, that one is still there and does it (un.slipWait). Otherwise it is started once more, by way of their desktop.
      StrCpy $R3 0
      ${GetParameters} $R7
      ClearErrors
      ${GetOptions} $R7 "/outer" $R5
      ${ifNot} ${Errors}
        System::Call 'kernel32::CreateMutexW(p 0, i 0, w "${SLIP_ASK}$R8") p.R3'
        StrCpy $R7 "ok"
      ${else}
        ${StdUtils.ExecShellAsUser} $R7 "$INSTDIR\${UNINSTALL_FILENAME}" "open" "/S /forget=$R8"
      ${endIf}
      StrCpy $CMDLINE "" ; so that the toolkit does not do it either, when somebody has added --delete-app-data
      ${if} $R7 == "ok"
      ${orIf} $R7 == "fallback"
        ${for} $R7 1 200 ; until it says that it is done (un.slipPart)
          System::Call 'kernel32::OpenMutexW(i 0x100000, i 0, w "slipstream-forgotten") p.R5 ?e'
          Pop $R4
          ${if} $R5 <> 0
            System::Call 'kernel32::CloseHandle(p R5)'
            ${exitFor}
          ${elseIf} $R4 = 5 ; it is there, and belongs to somebody else
            ${exitFor}
          ${endIf}
          Sleep 100
        ${next}
      ${endIf}
      ${if} $R3 <> 0
        System::Call 'kernel32::CloseHandle(p R3)'
      ${endIf}
      ClearErrors
    ${endIf}
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endIf}
    ; The one that waits may go now. It has to: it runs from the very file that is deleted next.
    ${if} $slipWork != ""
      Push $slipWork
      System::Call 'kernel32::CloseHandle(p s)'
      StrCpy $slipWork ""
    ${endIf}
  ${endIf}
!macroend
!ifdef BUILD_UNINSTALLER
  !macro slipAloneFunction
    Function un.slipPart ; in $R1: some or all
      SetShellVarContext current
      !insertmacro slipForget "$R1"
      System::Call 'kernel32::CreateMutexW(p 0, i 0, w "slipstream-forgotten") p.R0'
      Push $R3
      ${for} $R3 1 100 ; it stays until the one with the rights of an administrator has gone on: that one may look for it late
        Push "slipstream-uninstall"
        Call un.slipThere
        Pop $R2
        ${if} $R2 = 0
          ${exitFor}
        ${endIf}
        Sleep 100
      ${next}
      Pop $R3
      System::Call 'kernel32::CloseHandle(p R0)'
    FunctionEnd
    ; Only what belongs to this person, and nothing else: see above. Never with the rights of an administrator.
    Function un.slipAlone
      Push $R0
      Push $R1
      ${GetParameters} $R0
      ClearErrors
      ${GetOptions} $R0 "/forget=" $R1
      ${ifNot} ${Errors}
        ${if} $slipHigh == 0
          Call un.slipPart
        ${endIf}
        SetErrorLevel 0
        Quit
      ${endIf}
      ClearErrors
      Pop $R1
      Pop $R0
    FunctionEnd
  !macroend
!endif
