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
; Beim nächsten Mal schlägt das Setup den Ordner vor, in dem das Spiel schon liegt.
InstallDirRegKey HKCU "${KEY}" "InstallLocation"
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
!define MUI_WELCOMEFINISHPAGE_BITMAP "${BILD}"
!define MUI_FINISHPAGE_TITLE "Das Spiel ist installiert"
!define MUI_FINISHPAGE_TEXT "Du findest Einzelhandel-Live auf dem Desktop und im Startmenü. Alles liegt in diesem Ordner:$\r$\n$\r$\n$INSTDIR"
!define MUI_FINISHPAGE_RUN "$INSTDIR\teile\${HUELLE}\Einzelhandel-Live.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Einzelhandel-Live starten"
!define MUI_PAGE_HEADER_TEXT "Wohin soll das Spiel?"
!define MUI_PAGE_HEADER_SUBTEXT "Du kannst jeden Ordner nehmen, auch auf einem anderen Laufwerk."
!define MUI_DIRECTORYPAGE_TEXT_TOP "Wähle den Ordner für Einzelhandel-Live. Dorthin kommt alles: Spiel, Karte, Spielstand, Sicherungen und spätere Updates.$\r$\n$\r$\nLiegt das Spiel schon in einem anderen Ordner, zieht es mit deinem Spielstand um."
!define MUI_DIRECTORYPAGE_TEXT_DESTINATION "Ordner"
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE CheckFolder
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "German"

Var Old ; bisheriger Ordner, leer beim ersten Mal
Var Moved

Function .onInit
  ReadRegStr $Old HKCU "${KEY}" "InstallLocation"
  ${If} $Old == ""
    StrCpy $Old "$LOCALAPPDATA\Einzelhandel-Live"
  ${EndIf}
  ${IfNot} ${FileExists} "$Old\aktuell.txt"
  ${AndIfNot} ${FileExists} "$Old\daten\einzelhandel.db"
    StrCpy $Old ""
  ${EndIf}
  ; NSIS hängt an den gemerkten Ordner einen Backslash an.
  ${DoWhile} $INSTDIR != ""
    StrCpy $0 $INSTDIR 1 -1
    ${If} $0 != "\"
      ${Break}
    ${EndIf}
    StrCpy $INSTDIR $INSTDIR -1
  ${Loop}
FunctionEnd

; $0 = "ja", wenn in $INSTDIR etwas liegt, das nicht zum Spiel gehört
Function Foreign
  StrCpy $0 ""
  ${If} ${FileExists} "$INSTDIR\aktuell.txt"
  ${OrIf} ${FileExists} "$INSTDIR\daten\einzelhandel.db"
    Return
  ${EndIf}
  FindFirst $1 $2 "$INSTDIR\*.*"
  ${DoWhile} $2 != ""
    ${If} $2 != "."
    ${AndIf} $2 != ".."
      StrCpy $0 "ja"
    ${EndIf}
    FindNext $1 $2
  ${Loop}
  FindClose $1
FunctionEnd

Function CheckFolder
  Call Foreign
  ${If} $0 != ""
    StrCpy $INSTDIR "$INSTDIR\Einzelhandel-Live"
    Call Foreign
    ${If} $0 != ""
      MessageBox MB_ICONEXCLAMATION "In diesem Ordner liegen schon andere Dateien. Wähle einen leeren Ordner."
      Abort
    ${EndIf}
    MessageBox MB_OKCANCEL|MB_ICONINFORMATION "In diesem Ordner liegen schon andere Dateien. Das Spiel bekommt darin einen eigenen Ordner:$\r$\n$\r$\n$INSTDIR" IDOK fine
    Abort
    fine:
    ; Die Seite liest nach dieser Funktion noch einmal das Eingabefeld.
    FindWindow $0 "#32770" "" $HWNDPARENT
    GetDlgItem $0 $0 1019
    SendMessage $0 ${WM_SETTEXT} 0 "STR:$INSTDIR"
  ${EndIf}
  ClearErrors
  CreateDirectory "$INSTDIR"
  FileOpen $0 "$INSTDIR\schreibtest.tmp" w
  ${If} ${Errors}
    MessageBox MB_ICONEXCLAMATION "In diesen Ordner darfst du nicht schreiben. Wähle einen anderen, zum Beispiel D:\Spiele\Einzelhandel-Live."
    Abort
  ${EndIf}
  FileClose $0
  Delete "$INSTDIR\schreibtest.tmp"
FunctionEnd

; Beide Funktionen arbeiten in dem Ordner, der in $6 steht.
!macro TOOLS UN
; $3 = "ja", wenn sich das Programm $2 nicht zum Schreiben öffnen lässt. Dann läuft es noch.
Function ${UN}Locked
  ${If} ${FileExists} "$2"
    ClearErrors
    FileOpen $4 "$2" a
    ${If} ${Errors}
      StrCpy $3 "ja"
    ${Else}
      FileClose $4
    ${EndIf}
  ${EndIf}
FunctionEnd
Function ${UN}Closed
  StrCpy $5 0
  again:
  StrCpy $3 ""
  FindFirst $0 $1 "$6\teile\huelle-*"
  ${DoWhile} $1 != ""
    StrCpy $2 "$6\teile\$1\Einzelhandel-Live.exe"
    Call ${UN}Locked
    FindNext $0 $1
  ${Loop}
  FindClose $0
  StrCpy $2 "$6\app\0.2.0\bin\node.exe"
  Call ${UN}Locked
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
; Entfernt das Spiel ohne den Spielstand, und nur Dateien, die sicher vom Spiel sind.
Function ${UN}RemoveGame
  FindFirst $0 $1 "$6\teile\*.*"
  ${DoWhile} $1 != ""
    StrCpy $2 $1 6
    ${If} $2 == "huelle"
    ${OrIf} $2 == "karte-"
    ${OrIf} $2 == "spiel-"
    ${OrIf} $2 == ".laden"
      RMDir /r "$6\teile\$1"
    ${EndIf}
    FindNext $0 $1
  ${Loop}
  FindClose $0
  RMDir "$6\teile"
  RMDir /r "$6\vor-dem-update"
  Delete "$6\aktuell.txt"
  Delete "$6\vorher.txt"
  Delete "$6\eingerichtet.txt"
  Delete "$6\Entfernen.exe"
  ${If} ${FileExists} "$6\app\0.2.0\lokal\start.mjs"
    RMDir /r "$6\app"
    Delete "$6\Einzelhandel-Live.cmd"
    Delete "$6\symbol.ico"
    Delete "$6\symbol.png"
  ${EndIf}
FunctionEnd
!macroend
!insertmacro TOOLS ""
!insertmacro TOOLS "un."

Section
  StrCpy $6 "$INSTDIR"
  Call Closed
  ; Derselbe Ordner kann verschieden geschrieben sein (kurze Namen, Links). Nur eine Datei darin zeigt sicher, ob es ein Umzug ist.
  SetOutPath "$INSTDIR"
  FileOpen $0 "$INSTDIR\umzug.tmp" w
  FileClose $0
  ${If} ${FileExists} "$Old\umzug.tmp"
    StrCpy $Old ""
  ${EndIf}
  Delete "$INSTDIR\umzug.tmp"
  ${If} $Old != ""
    StrCpy $6 "$Old"
    Call Closed
  ${EndIf}
  SetOutPath "$INSTDIR\teile"
  File /r "${TEILE}\${HUELLE}"
  File /r "${TEILE}\${KARTE}"
  File /r "${TEILE}\${SPIEL}"
  SetOutPath "$INSTDIR"
  ${If} $Old != ""
  ${AndIf} ${FileExists} "$Old\daten\einzelhandel.db"
    ${If} ${FileExists} "$INSTDIR\daten\*.*"
      MessageBox MB_ICONINFORMATION "Im neuen Ordner liegt schon ein Spielstand, damit geht es weiter. Der bisherige bleibt hier liegen:$\r$\n$\r$\n$Old\daten" /SD IDOK
    ${Else}
      DetailPrint "Spielstand zieht um"
      RMDir /r "$INSTDIR\daten-umzug"
      CreateDirectory "$INSTDIR\daten-umzug"
      ClearErrors
      CopyFiles /SILENT "$Old\daten\*.*" "$INSTDIR\daten-umzug"
      ${IfNot} ${Errors}
      ${AndIf} ${FileExists} "$INSTDIR\daten-umzug\einzelhandel.db"
        Rename "$INSTDIR\daten-umzug" "$INSTDIR\daten"
      ${EndIf}
      ${IfNot} ${FileExists} "$INSTDIR\daten\einzelhandel.db"
        RMDir /r "$INSTDIR\daten-umzug"
        StrCpy $6 "$INSTDIR"
        Call RemoveGame
        MessageBox MB_ICONSTOP "Der Spielstand ließ sich nicht kopieren. Das Spiel bleibt, wo es war:$\r$\n$\r$\n$Old" /SD IDOK
        SetErrorLevel 2
        Quit
      ${EndIf}
      StrCpy $Moved "ja"
    ${EndIf}
  ${EndIf}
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
  ; Erst jetzt ist am neuen Ort alles da.
  ${If} $Old != ""
    StrCpy $6 "$Old"
    Call RemoveGame
    ${If} $Moved != ""
      RMDir /r "$Old\daten"
    ${EndIf}
    RMDir "$Old"
  ${EndIf}
SectionEnd

Section Uninstall
  StrCpy $6 "$INSTDIR"
  Call un.Closed
  Call un.RemoveGame
  Delete "$SMPROGRAMS\Einzelhandel-Live.lnk"
  Delete "$DESKTOP\Einzelhandel-Live.lnk"
  DeleteRegKey HKCU "${KEY}"
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Soll auch dein Spielstand gelöscht werden? Er lässt sich danach nicht wiederherstellen." /SD IDNO IDNO keep
  RMDir /r "$INSTDIR\daten"
  keep:
  RMDir "$INSTDIR"
SectionEnd
