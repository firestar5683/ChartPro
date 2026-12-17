[Setup]
AppId=io.github.firestar5683.chartpro
AppName=ChartPro
AppVersion={#Version}
DefaultDirName={localappdata}\Programs\ChartPro
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes
SetupIconFile=..\.build\windows\runtime\resources\app\ChartPro.ico
UninstallDisplayIcon={app}\resources\app\ChartPro.ico
OutputDir=..\.build\windows
OutputBaseFilename=ChartPro-Setup
Compression=lzma2/fast
SolidCompression=yes
ChangesAssociations=yes
[Files]
Source: "..\.build\windows\runtime\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Icons]
Name: "{userprograms}\ChartPro"; Filename: "{app}\ChartPro.exe"; IconFilename: "{app}\resources\app\ChartPro.ico"
[Registry]
Root: HKCU; Subkey: "Software\Classes\io.github.firestar5683.chartpro"; ValueType: string; ValueData: "URL:ChartPro"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\io.github.firestar5683.chartpro"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\io.github.firestar5683.chartpro\shell\open\command"; ValueType: string; ValueData: """{app}\ChartPro.exe"" ""%1"""
[Run]
Filename: "{app}\ChartPro.exe"; Description: "Launch ChartPro"; Flags: postinstall nowait skipifsilent
Filename: "{app}\ChartPro.exe"; Flags: nowait; Check: IsUpdate
[Code]
procedure InitializeWizard;
begin
  if (ExpandConstant('{param:DIR|}') = '') and
     (Lowercase(ExtractFileName(WizardForm.DirEdit.Text)) = 'install-v1.0.73') then
    WizardForm.DirEdit.Text := ExpandConstant('{localappdata}\Programs\ChartPro');
end;

function IsUpdate: Boolean;
begin
  Result := ExpandConstant('{param:UPDATE|0}') = '1';
end;
