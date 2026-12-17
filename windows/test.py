import os, pathlib, subprocess, tempfile
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    target=pathlib.Path(tmp)/'ChartPro'
    subprocess.run([r'.build\windows\ChartPro-Setup.exe','/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/DIR='+str(target)],check=True,timeout=150)
    subprocess.run([target/'ChartPro.exe','--smoke'],env={**os.environ,'TEMP':tmp,'TMP':tmp},check=True,timeout=90)
    if not list(pathlib.Path(tmp).glob('chartpro-test-*/passed')):
        raise RuntimeError('Installed app did not finish its tests.')
    print('Installed app passed the piano, storage, two-page PDF and Word checks for both versions.')
