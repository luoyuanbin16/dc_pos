; Keep pos-data.sqlite when uninstalling or upgrading.
; The default electron-builder flow moves the whole $INSTDIR away, so the
; business database has to be copied out before removing the program files
; and copied back afterwards.

!macro customRemoveFiles
  SetOutPath $TEMP

  ${If} ${FileExists} "$INSTDIR\pos-data.sqlite"
    CreateDirectory "$PLUGINSDIR\keep-data"
    CopyFiles /SILENT "$INSTDIR\pos-data.sqlite" "$PLUGINSDIR\keep-data\pos-data.sqlite"
  ${EndIf}

  RMDir /r $INSTDIR

  ${If} ${FileExists} "$PLUGINSDIR\keep-data\pos-data.sqlite"
    CreateDirectory "$INSTDIR"
    CopyFiles /SILENT "$PLUGINSDIR\keep-data\pos-data.sqlite" "$INSTDIR\pos-data.sqlite"
  ${EndIf}
!macroend
