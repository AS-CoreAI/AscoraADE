# Included in the portable Section only. Keep the payload out of TEMP, where
# cleanup (including the old launcher) would remove it on every exit.
!ifdef APP_32 | APP_ARM64
  !error "Ascora's portable cache requires a single x64 archive"
!endif

Var /GLOBAL ascoraLease
Var /GLOBAL ascoraFingerprint

# The archive hash identifies builds even when the version is unchanged.
# Recheck the two executable bundles and a few essential resources on a hit.
!macro AscoraFingerprint FAILED
  IfFileExists "$INSTDIR\icudtl.dat" 0 ${FAILED}
  IfFileExists "$INSTDIR\resources.pak" 0 ${FAILED}
  IfFileExists "$INSTDIR\resources\omniroute\VENDOR_MANIFEST.json" 0 ${FAILED}
  IfFileExists "$INSTDIR\resources\omniroute\node_modules\omniroute\dist\server-ws.mjs" 0 ${FAILED}
  IfFileExists "$INSTDIR\resources\vpn\wireguard\wireguard.exe" 0 ${FAILED}
  IfFileExists "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0 ${FAILED}
  IfFileExists "$INSTDIR\resources\app.asar" 0 ${FAILED}
  ${StdUtils.HashFile} $1 "SHA2-256" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${StdUtils.HashFile} $2 "SHA2-256" "$INSTDIR\resources\app.asar"
  StrLen $3 $1
  StrCmp $3 64 0 ${FAILED}
  StrLen $3 $2
  StrCmp $3 64 0 ${FAILED}
  StrCpy $ascoraFingerprint "${APP_64_HASH}:$1:$2"
!macroend

# Serialize cache preparation, including two starts during the first unpack.
# A process that exits prematurely abandons its mutex; the next owner retries.
System::Call 'kernel32::CreateMutexW(p 0, i 0, w "Local\${APP_GUID}-portable") p.r8'
StrCmp $8 0 AscoraFailed
System::Call 'kernel32::WaitForSingleObject(p r8, i -1) i.r9'
StrCmp $9 0 +2
  StrCmp $9 128 0 AscoraFailed

StrCmp $LOCALAPPDATA "" AscoraFailed
StrCpy $INSTDIR "$LOCALAPPDATA\${UNPACK_DIR_NAME}\portable"
!define ASCORA_MARKER "$INSTDIR\.portable-build"
ClearErrors
FileOpen $0 "${ASCORA_MARKER}" r
IfErrors AscoraUnpack
FileRead $0 $4
FileClose $0
IfErrors AscoraUnpack
StrCpy $5 $4 128
StrCmp $5 "${APP_64_HASH}" 0 AscoraUnpack
!insertmacro AscoraFingerprint AscoraUnpack
StrCmp $4 $ascoraFingerprint AscoraReady

AscoraUnpack:
  # Never remove the payload of a running instance. Every launcher holds
  # the marker open for reading until its Electron child exits.
  ClearErrors
  Delete "${ASCORA_MARKER}"
  IfErrors AscoraBusy
  RMDir /r "$INSTDIR"
  IfFileExists "$INSTDIR\*.*" AscoraFailed
  ClearErrors
  SetOutPath "$INSTDIR"
  IfErrors AscoraFailed
  InitPluginsDir
  SetCompress off
  File /oname=$PLUGINSDIR\app-64.7z "${APP_64}"
  !ifdef COMPRESS
    SetCompress "${COMPRESS}"
  !endif
  ${StdUtils.HashFile} $0 "SHA2-512" "$PLUGINSDIR\app-64.7z"
  StrCmp $0 "${APP_64_HASH}" 0 AscoraFailed
  ClearErrors
  Nsis7z::Extract "$PLUGINSDIR\app-64.7z"
  IfErrors AscoraFailed
  Delete "$PLUGINSDIR\app-64.7z"
  !insertmacro AscoraFingerprint AscoraFailed
  # Publish only a completed extraction. A partial write cannot match.
  ClearErrors
  FileOpen $0 "${ASCORA_MARKER}" w
  IfErrors AscoraFailed
  FileWrite $0 $ascoraFingerprint
  FileClose $0
  IfErrors AscoraFailed
  Goto AscoraReady

AscoraBusy:
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY AscoraUnpack
  SetErrorLevel 1
  Quit

AscoraFailed:
  MessageBox MB_OK|MB_ICONEXCLAMATION "$(decompressionFailed)" /SD IDOK
  SetErrorLevel 1
  Quit

AscoraReady:
  ClearErrors
  SetOutPath "$INSTDIR"
  FileOpen $ascoraLease "${ASCORA_MARKER}" r
  IfErrors AscoraFailed
  System::Call 'kernel32::ReleaseMutex(p r8)'
  System::Call 'kernel32::CloseHandle(p r8)'
