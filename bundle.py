import sys,pathlib,base64,json
read=lambda s:pathlib.Path(s).read_text(encoding='utf8')
samples=[base64.b64encode(pathlib.Path(f'vendor/piano/{n}.m4a').read_bytes()).decode() for n in range(48,73,3)]
s=read('index.html').replace('<!-- piano -->',json.dumps(samples))
controls=read('listen.html')
s=s.replace('<!-- transport -->',controls[controls.index('<style>'):controls.index('<div id="video"')]+controls[controls.index('<main>'):controls.index('</main>')+7])
for name in ('pdf.worker','pdf'):
    s=s.replace('<!-- '+name+' -->','<script type="module">'+read('vendor/'+name+'.min.mjs')+'</script>')
pathlib.Path(sys.argv[1],'index.html').write_text(s,encoding='utf8')
