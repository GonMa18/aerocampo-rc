' Aerocampo RC - inicio en segundo plano para Windows.
' Lanza el servidor sin ventana de terminal y avisa solo si no puede arrancar.
Option Explicit

Dim shell, fso, root, command, exitCode, errNumber, errDescription
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
command = "node """ & root & "\Aerocampo RC.mjs"" --background"

On Error Resume Next
exitCode = shell.Run(command, 0, True)
errNumber = Err.Number
errDescription = Err.Description
On Error GoTo 0

If errNumber <> 0 Or exitCode <> 0 Then
  MsgBox "No se pudo iniciar Aerocampo RC." & vbCrLf & _
         "Comprueba que Node.js 20.19 o superior esta instalado y vuelve a intentarlo.", _
         vbExclamation, "Aerocampo RC"
End If
