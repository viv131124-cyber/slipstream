; Included by installer.nsh before the pages of the uninstaller: what it does before, and in order to, get the rights of an administrator. It needs them only where Slipstream was installed for everyone.
; An uninstaller works from a copy of itself, because nobody can delete a file that is running. The toolkit puts that copy into the person's own folder for temporary files, and every program of theirs could exchange it while Windows asks for an administrator.
; So it is the one in the folder for programs that asks for these rights, and once it has them it goes on in a folder that only administrators and Windows itself can open.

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
  ExecShellWait "runas" "$2\${UNINSTALL_FILENAME}" "$1 /allusers _?=$2"
  StrCpy $0 0
  ${if} ${Errors}
    StrCpy $0 1223 ; they have said no
  ${endIf}
  StrCpy $1 1
  StrCpy $2 0
  ClearErrors
FunctionEnd

; the last thing in un.onInit
!macro customUnInit
  ${if} $installMode == "all"
    ${if} $EXEDIR == $INSTDIR
      Call un.slipAside
    ${endIf}
  ${elseIf} $slipHigh == 1
  ${andIfNot} ${isUpdated}
    ; It was there for one person only, and somebody has started this with the rights of an administrator. It does not need them, and what is in that folder could lead anywhere: once more without.
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "/again" $R1
    ${if} ${Errors}
      ${StdUtils.ExecShellAsUser} $R1 "$INSTDIR\${UNINSTALL_FILENAME}" "open" "$R0 /again"
      ${if} $R1 == "ok"
      ${orIf} $R1 == "fallback"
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
          Quit
        ${endIf}
      ${endIf}
      RMDir /r "$1"
    ${endIf}
  ${endIf}
  ClearErrors ; it was not possible: then it goes on right here, and only its own file is left
FunctionEnd
