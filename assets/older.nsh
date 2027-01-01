; Included by installer.nsh once the toolkit is there: closing what runs, and putting older versions away.
; Nothing here needs PowerShell. The toolkit asks it what is running, about ten times for one update: that is a second each on a quick PC, more than a minute each on a slow one, and not every PC allows it.

; When it is installed for everyone, others who are signed in may have it open as well. An administrator may see and end their programs too, but has to say so first.
!macro SLIP_RIGHTS UN
  Function ${UN}slipRights
    Push $0
    Push $1
    Push $2
    Push $3
    System::Call 'kernel32::GetCurrentProcess() p.r0'
    System::Call 'advapi32::OpenProcessToken(p r0, i 0x28, *p .r1) i.r2'
    IntCmp $2 0 out
    System::Call '*(i 1, i 0, i 0, i 2) p.r0' ; one right, which one, switched on
    IntOp $3 $0 + 4
    System::Call 'advapi32::LookupPrivilegeValueW(p 0, w "SeDebugPrivilege", p r3) i.r2'
    IntCmp $2 0 free
    System::Call 'advapi32::AdjustTokenPrivileges(p r1, i 0, p r0, i 0, p 0, p 0) i.r2'
    free:
    System::Free $0
    System::Call 'kernel32::CloseHandle(p r1)'
    out:
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  FunctionEnd
!macroend

; What runs from a folder. On the stack: the folder, and then 1 to end what is found. Gives back how many programs are there, or still there. An uninstaller does not count: it leaves by itself.
!macro SLIP_RUNS UN
  Function ${UN}slipRuns
    Exch $0
    Exch
    Exch $1
    Push $2
    Push $3
    Push $4
    Push $5
    Push $6
    Push $7
    Push $8
    Push $9
    StrCpy $9 0
    StrCmp $1 "" out
    StrCpy $1 "$1\"
    StrLen $2 $1
    System::Call 'kernel32::CreateToolhelp32Snapshot(i 2, i 0) p.r3'
    StrCmp $3 -1 out
    System::Alloc 1024
    Pop $4
    System::Call '*$4(i 556)'
    System::Call 'kernel32::Process32FirstW(p r3, p r4) i.r5'
    next:
      IntCmp $5 0 done
      System::Call '*$4(i, i, i .r6)'
      System::Call 'kernel32::OpenProcess(i 0x1000, i 0, i r6) p.r7'
      IntCmp $7 0 skip
      System::Call 'kernel32::QueryFullProcessImageNameW(p r7, i 0, w .r8, *i 1024) i.r5'
      System::Call 'kernel32::CloseHandle(p r7)'
      IntCmp $5 0 skip
      StrCpy $7 $8 $2
      StrCmp $7 $1 0 skip
      StrCpy $7 $8 9 $2
      StrCmp $7 "Uninstall" skip
      IntCmp $0 0 count
      System::Call 'kernel32::OpenProcess(i 0x100001, i 0, i r6) p.r7'
      IntCmp $7 0 count
      System::Call 'kernel32::TerminateProcess(p r7, i 0)'
      System::Call 'kernel32::WaitForSingleObject(p r7, i 5000) i.r5'
      System::Call 'kernel32::CloseHandle(p r7)'
      IntCmp $5 0 skip
    count:
      IntOp $9 $9 + 1
    skip:
      System::Call 'kernel32::Process32NextW(p r3, p r4) i.r5'
      Goto next
    done:
    System::Free $4
    System::Call 'kernel32::CloseHandle(p r3)'
    out:
    StrCpy $0 $9
    Pop $9
    Pop $8
    Pop $7
    Pop $6
    Pop $5
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Exch $0
  FunctionEnd
!macroend

; Asks before anything is closed, and says so when something cannot be closed. An update that the person has said yes to in Slipstream itself (app/update.js) does not ask again.
!macro SLIP_STOP UN
  Function ${UN}slipStop
    Push $R0 ; how many are running
    Push $R1
    Push $R2 ; 1: end them
    Push $R3 ; how often that has been tried
    !if "${UN}" == "un."
      Call un.slipRights ; a silent uninstaller comes past here before it knows whether it was there for everyone
    !else
      ${if} $installMode == "all"
        Call slipRights
      ${endIf}
    !endif
    StrCpy $R2 0
    Call ${UN}slipCount
    ${if} $R0 > 0
      ${ifNot} ${isUpdated}
        MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK +2
        Quit
      ${endIf}
      StrCpy $R2 1
      StrCpy $R3 0
      ${do}
        Call ${UN}slipCount
        ${if} $R0 = 0
          ${exitDo}
        ${endIf}
        IntOp $R3 $R3 + 1
        Sleep 600
        ${if} $R3 >= 5
          MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY +2
          Quit
          StrCpy $R3 0
        ${endIf}
      ${loop}
      Sleep 200 ; Windows lets go of the files a moment later
    ${endIf}
    Pop $R3
    Pop $R2
    Pop $R1
    Pop $R0
  FunctionEnd
!macroend

!macro slipAdd UN DIR
  Push "${DIR}"
  Push $R2
  Call ${UN}slipRuns
  Pop $R1
  IntOp $R0 $R0 + $R1
!macroend

!ifdef BUILD_UNINSTALLER
  !insertmacro SLIP_RIGHTS "un."
  !insertmacro SLIP_RUNS "un."
  Function un.slipCount
    StrCpy $R0 0
    !insertmacro slipAdd "un." "$INSTDIR"
  FunctionEnd
  !insertmacro SLIP_STOP "un."
!else
  !insertmacro SLIP_RIGHTS ""
  !insertmacro SLIP_RUNS ""
  ; every folder that is about to change
  Function slipCount
    Push $R4
    StrCpy $R0 0
    !insertmacro slipAdd "" "$INSTDIR"
    ReadRegStr $R4 HKCU "Software\${APP_GUID}" InstallLocation
    !insertmacro slipAdd "" "$R4"
    ReadRegStr $R4 HKCU "Software\${SLIP_FIRST}" InstallLocation
    !insertmacro slipAdd "" "$R4"
    ${if} $installMode == "all"
      ReadRegStr $R4 HKLM "Software\${APP_GUID}" InstallLocation
      !insertmacro slipAdd "" "$R4"
      ReadRegStr $R4 HKLM "Software\${SLIP_FIRST}" InstallLocation
      !insertmacro slipAdd "" "$R4"
    ${endIf}
    Pop $R4
  FunctionEnd
  !insertmacro SLIP_STOP ""

  ; The folder of an older version goes in one move: it gets another name and is then deleted. As long as anybody has a file of it open, Windows refuses that: a virus scanner is done after a moment, and if it is not, nothing has been touched and the usual way has its turn.
  ; On the stack: the folder. Gives back 1 when it is gone.
  Function slipAway
    Exch $R1
    Push $R2
    Push $R3
    Push $R4
    StrCpy $R2 1
    ${if} ${FileExists} "$R1\Slipstream.exe"
      StrCpy $R2 0
      ${if} ${FileExists} "$R1\resources\app.asar"
        System::Call 'kernel32::GetTickCount() i.R3'
        ${for} $R4 1 10
          ClearErrors
          Rename "$R1" "$R1.going$R3"
          ${ifNot} ${Errors}
            ${exitFor}
          ${endIf}
          Sleep 300
        ${next}
        ${ifNot} ${FileExists} "$R1\Slipstream.exe"
          StrCpy $R2 1
          ${for} $R4 1 60
            RMDir /r "$R1.going$R3"
            ${ifNot} ${FileExists} "$R1.going$R3\*.*"
              ${exitFor}
            ${endIf}
            Sleep 250
          ${next}
        ${endIf}
      ${endIf}
    ${endIf}
    ClearErrors
    StrCpy $R1 $R2
    Pop $R4
    Pop $R3
    Pop $R2
    Exch $R1
  FunctionEnd

  ; what belongs to it goes as well: its icons and its entries inside Windows. Settings, history and key are somewhere else and stay.
  !macro slipTake ROOT WHOSE GUID ID
    ReadRegStr $R1 ${ROOT} "Software\${GUID}" InstallLocation
    ${if} $R1 != ""
      Push $R1
      Call slipAway
      Pop $R2
      ${if} $R2 == 1
        SetShellVarContext ${WHOSE}
        WinShell::UninstAppUserModelId "${ID}"
        WinShell::UninstShortcut "$DESKTOP\Slipstream.lnk"
        Delete "$DESKTOP\Slipstream.lnk"
        WinShell::UninstShortcut "$SMPROGRAMS\Slipstream.lnk"
        Delete "$SMPROGRAMS\Slipstream.lnk"
        DeleteRegKey ${ROOT} "Software\Microsoft\Windows\CurrentVersion\Uninstall\${GUID}"
        DeleteRegKey ${ROOT} "Software\${GUID}"
      ${endIf}
    ${endIf}
  !macroend
  Function slipOlder
    Push $R1
    Push $R2
    !insertmacro slipTake HKCU current "${APP_GUID}" "${APP_ID}"
    !insertmacro slipTake HKCU current "${SLIP_FIRST}" "${SLIP_FIRST_ID}"
    ${if} $installMode == "all"
      !insertmacro slipTake HKLM all "${APP_GUID}" "${APP_ID}"
      !insertmacro slipTake HKLM all "${SLIP_FIRST}" "${SLIP_FIRST_ID}"
      SetShellVarContext all
    ${else}
      SetShellVarContext current
    ${endIf}
    ClearErrors
    Pop $R2
    Pop $R1
  FunctionEnd
!endif
