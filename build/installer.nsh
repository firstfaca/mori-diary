; MoriDiary Custom NSIS Installer Script
; Note: electron-builder includes this file BEFORE MUI2.nsh.
; Keep all MUI/nsDialogs declarations and functions inside macros so they
; expand only after MUI2.nsh and common.nsh are loaded.

!ifndef BUILD_UNINSTALLER
  !macro customWelcomePage
    !insertmacro MUI_PAGE_WELCOME
  !macroend

  !macro customPageAfterChangeDir
    Page custom DataDirPageCreate DataDirPageLeave
  !macroend

  !macro customHeader
    !include "nsDialogs.nsh"
    !include "LogicLib.nsh"

    Var DataDir
    Var DataDirDialog
    Var DataDirDesc
    Var DataDirInput
    Var DataDirBrowseBtn
    Var DataDirHint

    Function DataDirBrowseClick
      ${NSD_GetText} $DataDirInput $0
      nsDialogs::SelectFolderDialog "Select Diary Data Folder / 选择日记数据目录" "$0"
      Pop $1
      ${If} $1 != error
      ${AndIf} $1 != ""
        ${NSD_SetText} $DataDirInput $1
      ${EndIf}
    FunctionEnd

    Function DataDirPageCreate
      SetShellVarContext current
      ${If} $DataDir == ""
        ReadINIStr $0 "$APPDATA\MoriDiary\storage.ini" "MoriDiary" "DataDir"
        ${If} $0 != ""
          StrCpy $DataDir $0
        ${Else}
          StrCpy $DataDir "$DOCUMENTS\MoriDiary"
        ${EndIf}
      ${EndIf}
      ${If} $installMode == "all"
        SetShellVarContext all
      ${EndIf}

      !insertmacro MUI_HEADER_TEXT "Diary Data Folder / 选择日记数据目录" "Choose where your diary database and backups are stored."

      nsDialogs::Create 1018
      Pop $DataDirDialog
      ${If} $DataDirDialog == error
        Abort
      ${EndIf}

      ${NSD_CreateLabel} 0 0 100% 34u "Choose a visible folder for your diary database (data\mori.db) and automatic snapshots.$\r$\n选择日记数据库与自动快照的存放目录（独立于程序目录，卸载或升级时绝不会被删除）："
      Pop $DataDirDesc

      ${NSD_CreateText} 0 42u 76% 14u "$DataDir"
      Pop $DataDirInput

      ${NSD_CreateBrowseButton} 78% 41u 22% 16u "Browse / 浏览..."
      Pop $DataDirBrowseBtn
      ${NSD_OnClick} $DataDirBrowseBtn DataDirBrowseClick

      ${NSD_CreateLabel} 0 68u 100% 42u "Safety tip: Please pick a folder outside the program install directory.$\r$\nYou can also open or migrate this data folder anytime inside Preferences & Storage.$\r$\n安全提示：请勿选择程序安装目录内部；安装完成后也可随时在「偏好与存储设置」中打开或迁移。"
      Pop $DataDirHint

      nsDialogs::Show
    FunctionEnd

    Function DataDirPageLeave
      ${NSD_GetText} $DataDirInput $DataDir
      ${If} $DataDir == ""
        MessageBox MB_ICONEXCLAMATION|MB_OK "Please choose a valid diary data folder.$\r$\n请选择有效的日记数据目录。"
        Abort
      ${EndIf}

      ; Normalize trailing backslash for comparison against $INSTDIR
      StrCpy $0 $DataDir
      StrCpy $1 $0 1 -1
      ${If} $1 == "\"
        StrCpy $0 $0 -1
      ${EndIf}

      StrCpy $2 $INSTDIR
      StrCpy $1 $2 1 -1
      ${If} $1 == "\"
        StrCpy $2 $2 -1
      ${EndIf}

      ; Block choosing $INSTDIR itself or any subfolder inside $INSTDIR
      ${If} $0 == $2
        MessageBox MB_ICONSTOP|MB_OK "To protect your diary during upgrades and uninstalls, please choose a data folder outside the install directory ($INSTDIR).$\r$\n为防止升级或卸载误删日记，请选择安装目录以外的独立文件夹。"
        Abort
      ${EndIf}

      StrLen $3 "$2\"
      StrCpy $4 $0 $3
      ${If} $4 == "$2\"
        MessageBox MB_ICONSTOP|MB_OK "To protect your diary during upgrades and uninstalls, please choose a data folder outside the install directory ($INSTDIR).$\r$\n为防止升级或卸载误删日记，请选择安装目录以外的独立文件夹。"
        Abort
      ${EndIf}

      StrCpy $DataDir $0
    FunctionEnd
  !macroend

  !macro customInstall
    SetShellVarContext current
    ${If} $DataDir == ""
      ReadINIStr $0 "$APPDATA\MoriDiary\storage.ini" "MoriDiary" "DataDir"
      ${If} $0 != ""
        StrCpy $DataDir $0
      ${Else}
        StrCpy $DataDir "$DOCUMENTS\MoriDiary"
      ${EndIf}
    ${EndIf}

    CreateDirectory "$APPDATA\MoriDiary"
    ; Pre-create storage.ini with UTF-16LE BOM so Win32 WriteINIStr writes Unicode instead of ANSI/GBK
    ${IfNot} ${FileExists} "$APPDATA\MoriDiary\storage.ini"
      FileOpen $0 "$APPDATA\MoriDiary\storage.ini" w
      FileWriteWord $0 0xFEFF
      FileClose $0
    ${EndIf}
    WriteINIStr "$APPDATA\MoriDiary\storage.ini" "MoriDiary" "DataDir" "$DataDir"
    CreateDirectory "$DataDir"
    CreateDirectory "$DataDir\data"
    CreateDirectory "$DataDir\backups"
    ${If} $installMode == "all"
      SetShellVarContext all
    ${EndIf}
  !macroend
!endif
