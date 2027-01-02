; Included by installer.nsh before the pages of the uninstaller: what it does before, and in order to, get the rights of an administrator. It needs them only where Slipstream was installed for everyone.
; An uninstaller works from a copy of itself, because nobody can delete a file that is running. The toolkit puts that copy into the person's own folder for temporary files, and every program of theirs could exchange it while Windows asks for an administrator.
; So it is the one in the folder for programs that asks for these rights, and once it has them it goes on in a folder that only administrators and Windows itself can open.
; The one that the person has started, with no more rights than they have themselves, waits for it. What lies in their own folders is deleted by this one, when the other one asks for it: with the rights of an administrator nothing is touched there.
; They find each other by names that Windows keeps as long as a program holds them. Whoever imitates one of these names gets nothing that they could not do anyway: the settings of that person are deleted with the rights of that person.
!define SLIP_WORK "slipstream-uninstall" ; the one with the rights of an administrator still needs the other one
Var slipWork
!define SLIP_HERE "slipstream-aside" ; its copy has begun
!define SLIP_ASK "slipstream-ask-" ; and some or all: it asks for the part that belongs to the person

; on the stack: one of these names. Comes back as 1 when somebody holds it.
Function un.slipThere
  Exch $R0
  Push $R1
  System::Call 'kernel32::OpenMutexW(i 0x100000, i 0, w R0) p.R1 ?e'
  Pop $R0
  ${if} $R1 <> 0
    System::Call 'kernel32::CloseHandle(p R1)'
    StrCpy $R0 1
  ${elseIf} $R0 = 5 ; it is there, and belongs to somebody else
    StrCpy $R0 1
  ${else}
    StrCpy $R0 0
  ${endIf}
  Pop $R1
  Exch $R0
FunctionEnd
Function un.slipWait
  StrCpy $R2 300 ; it has half a minute to begin
  ${do}
    Push "${SLIP_ASK}all"
    Call un.slipThere
    Pop $R0
    StrCpy $R1 "all"
    ${if} $R0 = 0
      Push "${SLIP_ASK}some"
      Call un.slipThere
      Pop $R0
      StrCpy $R1 "some"
    ${endIf}
    ${if} $R0 = 1
      Call un.slipPart
      StrCpy $R2 0
    ${endIf}
    Push "${SLIP_WORK}"
    Call un.slipThere
    Pop $R0
    ${if} $R0 = 1
      StrCpy $R2 0
    ${elseIf} $R2 = 0
      ${exitDo}
    ${else}
      IntOp $R2 $R2 - 1
    ${endIf}
    Sleep 100
  ${loop}
FunctionEnd

; the very first thing in un.onInit
!macroundef LogSetMacro
!macro LogSetMacro SETTING
  !ifdef __UNINSTALL__
    !insertmacro slipHold "un."
  !endif
!macroend

!macroundef UAC_RunElevated
!macro UAC_RunElevated
  Call un.slipRaise
!macroend
Function un.slipRaise
  ReadRegStr $2 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${if} $2 == ""
    StrCpy $2 $INSTDIR
  ${endIf}
  ${GetParameters} $1
  ClearErrors
  ExecShell "runas" "$2\${UNINSTALL_FILENAME}" "$1 /allusers /outer _?=$2"
  StrCpy $0 0
  ${if} ${Errors}
    StrCpy $0 1223 ; they have said no
  ${else}
    Call un.slipWait
  ${endIf}
  StrCpy $1 1
  StrCpy $2 0
  ClearErrors
FunctionEnd

; the last thing in un.onInit
!macro customUnInit
  ${if} $installMode == "all"
  ${andIfNot} ${isUpdated} ; then the newer installer waits for this very process
    System::Call 'kernel32::CreateMutexW(p 0, i 0, w "${SLIP_WORK}") p.s'
    Pop $slipWork
    ${if} $EXEDIR == $INSTDIR
      Call un.slipAside
    ${else}
      System::Call 'kernel32::CreateMutexW(p 0, i 0, w "${SLIP_HERE}") p'
    ${endIf}
  ${elseIf} $slipHigh == 1
  ${andIf} $installMode != "all"
  ${andIfNot} ${isUpdated}
    ; It was there for one person only, and somebody has started this with the rights of an administrator. It does not need them, and what is in that folder could lead anywhere: once more without.
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "/again" $R1
    ${if} ${Errors}
      ${StdUtils.ExecShellAsUser} $R1 "$INSTDIR\${UNINSTALL_FILENAME}" "open" "$R0 /again"
      ${if} $R1 == "ok"
      ${orIf} $R1 == "fallback"
        SetErrorLevel 0
        Quit
      ${endIf}
    ${endIf}
  ${endIf}
  ClearErrors
!macroend
!define SLIP_ASIDE "$WINDIR\Temp\slipstream-"
Function un.slipAside
  System::Call 'kernel32::GetTickCount() i.r1'
  StrCpy $1 "${SLIP_ASIDE}$1"
  System::Call 'advapi32::ConvertStringSecurityDescriptorToSecurityDescriptorW(w "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)", i 1, *p .r2, p 0) i.r3'
  ${if} $3 <> 0
    System::Call '*(i 12, p r2, i 0) p.r4'
    System::Call 'kernel32::CreateDirectoryW(w r1, p r4) i.r3' ; fails when it is there already: then it could be anybody's
    System::Free $4
    System::Call 'kernel32::LocalFree(p r2)'
    ${if} $3 <> 0
      System::Call 'kernel32::CopyFileW(w "$EXEPATH", w "$1\${UNINSTALL_FILENAME}", i 1) i.r3'
      ${if} $3 <> 0
        ${GetParameters} $2
        ClearErrors
        Exec '"$1\${UNINSTALL_FILENAME}" $2 _?=$INSTDIR'
        ${ifNot} ${Errors}
          ${for} $3 1 100 ; until it has begun: whoever waits for the two of them must not find a gap
            Push "${SLIP_HERE}"
            Call un.slipThere
            Pop $2
            ${if} $2 = 1
              ${exitFor}
            ${endIf}
            Sleep 100
          ${next}
          SetErrorLevel 0 ; all is well, it only goes on elsewhere
          Quit
        ${endIf}
      ${endIf}
      RMDir /r "$1"
    ${endIf}
  ${endIf}
  ClearErrors ; it was not possible: then it goes on right here, and only its own file is left
FunctionEnd
