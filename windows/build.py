import sys,os,subprocess,shutil,pathlib,hashlib,struct,json,re,tarfile,zipfile
P=pathlib.Path
os.chdir(P(__file__).resolve().parent.parent)
build=P('.build/windows')
runtime=build/'runtime'
dest=runtime/'resources/app'
version='1.0.'+str(int(os.environ.get('GITHUB_RUN_NUMBER','1'))-1)
build.mkdir(exist_ok=True,parents=True)
def fetch(url,digest):
    file=build/url.split('/')[-1]
    if not file.exists():
        subprocess.run(['curl','--retry','3','-fsSL',url,'-o',str(file)],check=True)
    if hashlib.sha256(file.read_bytes()).hexdigest()!=digest:
        file.unlink()
        raise ValueError('Checksum mismatch for '+url)
    return file

if sys.platform=='win32':
    electron=fetch('https://github.com/electron/electron/releases/download/v45.8.1/electron-v45.8.1-win32-x64.zip','79952d052efe63056a11e868b1261585222a2bad42591d92ee90e7c0e10d1178')
    if runtime.exists():shutil.rmtree(runtime)
    with zipfile.ZipFile(electron) as z:z.extractall(runtime)
    (runtime/'electron.exe').rename(runtime/'ChartPro.exe')
    (runtime/'resources/default_app.asar').unlink(missing_ok=True)
if dest.exists():shutil.rmtree(dest)
dest.mkdir(parents=True)
subprocess.run([sys.executable,'bundle.py',str(dest)],check=True)
for f in ['vendor/pptxgen.bundle.js','vendor/pptxgen-LICENSE','presenter.js','folders.js','vendor/pdf-lib.min.js','vendor/pdf-lib-LICENSE','Rhythmic Markings.pdf','vendor/piano/Piano-LICENSE','vendor/pdfjs-LICENSE','songselect.js','listen.html']:
    shutil.copy(f,dest)
for f in ['app.js','planning.js','home.js','layout.js','music.js','editor.js','import.js','style.css',dest/'index.html']:
    p=P(f)
    text=p.read_text(encoding='utf8').replace('⌘','Ctrl').replace('⇧','Shift').replace('this Mac','this PC').replace('your Mac','your PC').replace('Option-drag','Alt-drag').replace('-apple-system','Segoe UI')
    if p.name=='editor.js':text=text.replace('e.shiftKey||e.metaKey','e.shiftKey||e.ctrlKey').replace('!e.isPrimary||e.ctrlKey','!e.isPrimary')
    if p.name=='index.html':
        text=text.replace('<script defer src="music.js">','<script defer src="word.js"></script><script defer src="music.js">')
    (dest/p.name).write_text(text,encoding='utf8')
for f in P('windows').glob('*.js'):shutil.copy(f,dest)
with tarfile.open(fetch('https://registry.npmjs.org/fflate/-/fflate-0.8.2.tgz','61fd5061e2fc8e5e3e3129f7f2fec7bd78a313e1bf4becbf1cc1cc9998d141dc')) as z:
    for source,target in [('umd/index.js','fflate.js'),('LICENSE','fflate-LICENSE')]:
        (dest/target).write_bytes(z.extractfile('package/'+source).read())
icon=P('Chart.icns').read_bytes()
offset=icon.index(b'ic08')
png=icon[offset+8:offset+int.from_bytes(icon[offset+4:offset+8],'big')]
(dest/'ChartPro.ico').write_bytes(struct.pack('<HHHBBBBHHII',0,1,1,0,0,0,0,1,32,len(png),22)+png)
info=P('Info.plist').read_text(encoding='utf8')
fields={k:re.search('<key>'+k+'</key>\\s*<string>([^<]+)',info)[1] for k in ['ServicesClientID','SUPublicEDKey']}
(dest/'package.json').write_text(json.dumps(dict(name='chartpro',productName='ChartPro',version=version,main='main.js',**fields)))
if sys.platform=='win32':
    inno=fetch('https://github.com/jrsoftware/issrc/releases/download/is-6_5_4/innosetup-6.5.4.exe','fa73bf47a4da250d185d07561c2bfda387e5e20db77e4570004cf6a133cc10b1')
    compiler=(build/'inno').resolve()
    subprocess.run([str(inno),'/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/CURRENTUSER','/DIR='+str(compiler)],check=True)
    subprocess.run([str(compiler/'ISCC.exe'),'/Qp','/DVersion='+version,'windows/setup.iss'],check=True)
