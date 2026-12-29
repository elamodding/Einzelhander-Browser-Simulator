; Installer für Windows. Baut app/bauen.mjs. Still: Einzelhandel-Live-Setup.exe /S /D=C:\Ordner (/D immer zuletzt, ohne Anführungszeichen)
Unicode true
ManifestDPIAware true
!include MUI2.nsh
!include FileFunc.nsh
!include LogicLib.nsh
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Einzelhandel-Live"

Name "Einzelhandel-Live"
OutFile "${ZIEL}"
InstallDir "$LOCALAPPDATA\Einzelhandel-Live"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "Einzelhandel-Live ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "Einzelhandel-Live"
VIAddVersionKey FileDescription "Einzelhandel-Live installieren"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey LegalCopyright "Leitstelle-Live"

!define MUI_ICON "${SYMBOL}"
!define MUI_UNICON "${SYMBOL}"
!define MUI_FINISHPAGE_RUN "$INSTDIR\teile\${HUELLE}\Einzelhandel-Live.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Einzelhandel-Live starten"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "German"

; Eine laufende Programmdatei lässt sich nicht zum Schreiben öffnen.
!macro CLOSED UN
Function ${UN}Closed
  StrCpy $5 0
  again:
  StrCpy $3 ""
  FindFirst $0 $1 "$INSTDIR\teile\huelle-*"
  ${DoWhile} $1 != ""
    StrCpy $2 "$INSTDIR\teile\$1\Einzelhandel-Live.exe"
    ${If} ${FileExists} "$2"
      ClearErrors
      FileOpen $4 "$2" a
      ${If} ${Errors}
        StrCpy $3 "ja"
      ${Else}
        FileClose $4
      ${EndIf}
    ${EndIf}
    FindNext $0 $1
  ${Loop}
  FindClose $0
  ${If} $3 != ""
    ; Gerade geschlossen braucht das Spiel noch ein paar Sekunden.
    IntOp $5 $5 + 1
    ${If} $5 < 10
      Sleep 1000
      Goto again
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Einzelhandel-Live läuft noch. Schließe das Spiel und versuche es dann noch einmal." /SD IDCANCEL IDRETRY again
    SetErrorLevel 3
    Quit
  ${EndIf}
FunctionEnd
!macroend
!insertmacro CLOSED ""
!insertmacro CLOSED "un."

Section
  Call Closed
  SetOutPath "$INSTDIR\teile"
  File /r "${TEILE}\${HUELLE}"
  File /r "${TEILE}\${KARTE}"
  File /r "${TEILE}\${SPIEL}"
  SetOutPath "$INSTDIR"
  ClearErrors
  FileOpen $0 "$INSTDIR\aktuell.txt" w
  FileWrite $0 "${HUELLE}$\n${KARTE}$\n${SPIEL}$\n"
  FileClose $0
  ${If} ${Errors}
    MessageBox MB_ICONSTOP "Die Installation ging nicht. Ist auf dem Laufwerk noch Platz?" /SD IDOK
    SetErrorLevel 2
    Quit
  ${EndIf}
  Delete "$INSTDIR\vorher.txt"
  Delete "$INSTDIR\eingerichtet.txt"
  WriteUninstaller "$INSTDIR\Entfernen.exe"
  CreateShortCut "$SMPROGRAMS\Einzelhandel-Live.lnk" "$INSTDIR\teile\${HUELLE}\Einzelhandel-Live.exe"
  CreateShortCut "$DESKTOP\Einzelhandel-Live.lnk" "$INSTDIR\teile\${HUELLE}\Einzelhandel-Live.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "Einzelhandel-Live"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Entfernen.exe"
  WriteRegStr HKCU "${KEY}" "Publisher" "Leitstelle-Live"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Entfernen.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Entfernen.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR\teile" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" "$0"
SectionEnd

Section Uninstall
  Call un.Closed
  RMDir /r "$INSTDIR\teile"
  RMDir /r "$INSTDIR\vor-dem-update"
  Delete "$INSTDIR\aktuell.txt"
  Delete "$INSTDIR\vorher.txt"
  Delete "$INSTDIR\eingerichtet.txt"
  Delete "$SMPROGRAMS\Einzelhandel-Live.lnk"
  Delete "$DESKTOP\Einzelhandel-Live.lnk"
  DeleteRegKey HKCU "${KEY}"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Soll auch dein Spielstand gelöscht werden? Er lässt sich danach nicht wiederherstellen." /SD IDNO IDNO keep
  RMDir /r "$INSTDIR\daten"
  keep:
  Delete "$INSTDIR\Entfernen.exe"
  RMDir "$INSTDIR"
SectionEnd
