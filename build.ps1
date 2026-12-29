param([string]$Python='python')
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
if (!(Test-Path '.pack\Scripts\python.exe')) {
    & $Python -m venv .pack
    if ($LASTEXITCODE) { throw 'Python 3.10 or later required.' }
}
$runtime = Join-Path $PSScriptRoot '.pack\Scripts\python.exe'
& $runtime -m pip install --disable-pip-version-check 'pyinstaller==6.22.3'
if ($LASTEXITCODE) { throw 'Cannot install build dependency' }
& $runtime -B -m unittest -q
if ($LASTEXITCODE) { throw 'Tests failed' }
& $runtime -m PyInstaller --noconfirm --onefile --windowed --name FragForm --icon FragForm.ico --log-level WARN --add-data 'FragForm.ico:.' --add-data 'icon.svg:.' --add-data 'app.js:.' --add-data 'style.css:.' --add-data 'example.csv:.' --add-data 'preview.png:.' --add-data 'index.html:.' desktop.py
if ($LASTEXITCODE) { throw 'Build failed' }
