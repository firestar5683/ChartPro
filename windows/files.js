const {app,BrowserWindow,dialog,shell}=require('electron')
const path=require('node:path'),fs=require('node:fs/promises'),crypto=require('node:crypto')
const {zipSync,unzipSync,strToU8}=require('./fflate')
function word(file){
  const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
  const types='application/vnd.openxmlformats-officedocument.wordprocessingml.'
  const relationship=(type,target,id)=>strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="'+id+'" Type="'+rel+type+'" Target="'+target+'"/></Relationships>')
  const entries={
    '_rels/.rels':relationship('officeDocument','word/document.xml','rId1'),
    'word/document.xml':strToU8(file.word)
  }
  let content='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="'+types+'document.main+xml"/>'
  if(file.footer){
    entries['word/footer1.xml']=strToU8(file.footer)
    entries['word/_rels/document.xml.rels']=relationship('footer','footer1.xml','rFooter')
    content+='<Override PartName="/word/footer1.xml" ContentType="'+types+'footer+xml"/>'
  }
  entries['[Content_Types].xml']=strToU8(content+'</Types>')
  return zipSync(entries)
}
function readWord(data){
  if(data.length>16000000)throw Error('Choose a smaller document.')
  const files=unzipSync(data,{filter:f=>f.name==='word/document.xml'&&f.originalSize<32000000})
  const xml=files['word/document.xml']
  if(!xml)throw Error('Open the document in Word and save it as a DOCX first.')
  return Buffer.from(xml).toString('utf8')
}
async function pdf(pages){
  if(!Array.isArray(pages)||!pages.length||pages.length>2)throw Error('Expected one or two chart pages.')
  const print=new BrowserWindow({show:false,webPreferences:{sandbox:true,javascript:false}})
  try{
    const html=pages.map(rows=>'<article>'+rows.flatMap(row=>row.runs.map(r=>{
      const style='position:absolute;white-space:pre;left:'+(72+Number(r.x))+'pt;top:'+Number(row.y)+'pt;font:'+(r.b?'bold ':'')+(r.i?'italic ':'')+Number(r.z)+'pt Arial;'+(r.u?'text-decoration:underline':'')
      return '<span style="'+style+'">'+String(r.t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</span>'
    })).join('')+'</article>').join('')
    const css='@page{size:letter;margin:0}body{margin:0}article{position:relative;height:792pt;overflow:hidden}article+article{break-before:page}'
    await print.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<!doctype html><style>'+css+'</style>'+html))
    return await print.webContents.printToPDF({pageSize:'Letter',preferCSSPageSize:true,margins:{top:0,bottom:0,left:0,right:0}})
  }finally{print.destroy()}
}
async function atomic(file,data){
  const tmp=file+'.'+crypto.randomUUID()+'.tmp'
  try{await fs.writeFile(tmp,data,{flag:'wx'});await fs.rename(tmp,file)}
  finally{await fs.rm(tmp,{force:true})}
}
const exists=p=>fs.access(p).then(()=>true,()=>false)
const extensions=['docx','chart','pdf','pro','cho','chopro','chordpro','txt']
async function library(root,win,send,testing){
  const songs=path.join(root,'Songs'),exports=path.join(root,'Exports'),settings=path.join(app.getPath('userData'),'settings.json')
  for(const dir of [songs,exports])await fs.mkdir(dir,{recursive:true})
  const config=await fs.readFile(settings,'utf8').then(JSON.parse,()=>({}))
  const project=id=>{
    if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))throw Error('Invalid chart identifier.')
    return path.join(songs,id)
  }
  const saveConfig=()=>atomic(settings,JSON.stringify(config))
  async function storage({song,pdf,vocal,trash}){
    const base=project(trash||song.id)
    if(trash){
      for(const ext of ['.chart','.pdf','.vocal.pdf'])if(await exists(base+ext))await shell.trashItem(base+ext)
      return
    }
    for(const [data,ext] of [[pdf,'.pdf'],[vocal,'.vocal.pdf']]){
      if(!data)continue
      const bytes=Buffer.from(data,'base64')
      if(!bytes.subarray(0,5).equals(Buffer.from('%PDF-')))throw Error('Invalid lead sheet.')
      await atomic(base+ext,bytes)
    }
    await atomic(base+'.chart',JSON.stringify(song))
  }
  let sources=[]
  async function scan(){
    const folder=config.folder||'',names=[]
    let unavailable=false
    async function walk(dir){
      const entries=await fs.readdir(dir,{withFileTypes:true}).catch(()=>{unavailable=true;return []})
      for(const entry of entries){
        if(entry.isSymbolicLink()||/^(~\$|\.)/.test(entry.name))continue
        const file=path.join(dir,entry.name)
        if(entry.isDirectory())await walk(file)
        else if(entry.isFile()&&extensions.includes(path.extname(file).slice(1).toLowerCase()))names.push(path.relative(folder,file).split(path.sep).join('/'))
      }
    }
    if(folder)await walk(folder)
    if(folder!==(config.folder||''))return
    sources=names
    send('sources',{folder,names,unavailable})
  }
  async function incoming(files){
    const data=[]
    for(const file of files){
      if((await fs.stat(file)).size>16000000)throw Error('Choose a file smaller than 16 MB.')
      data.push({name:path.basename(file),bytes:await fs.readFile(file,'base64')})
    }
    if(data.length)send('incoming',data)
  }
  async function exportCharts(m){
    const title=m.title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g,'-')
    if(!title||title.startsWith('.')||title.length>150)throw Error('Choose a shorter song title.')
    const files=[]
    for(const file of m.files){
      const stem=title+(file.acoustic?' (ACOUSTIC)':' (BAND)'),ext=file.word?'.docx':'.pdf'
      const data=file.word?word(file):await pdf(file.pages)
      let name=stem+ext
      for(let n=2;await exists(path.join(exports,name));n++)name=stem+' '+n+ext
      await fs.writeFile(path.join(exports,name),data,{flag:'wx'})
      files.push(name)
    }
    send('done',{id:m.id,files,word:m.open})
    if(!testing&&files.length){
      const file=path.join(exports,files[0])
      if(m.open){const error=await shell.openPath(file);if(error)throw Error(error)}
      else shell.showItemInFolder(file)
    }
    return files
  }
  async function command(m){
    switch(m.op){
    case 'ready':case 'library':{
      const list=[]
      for(const name of await fs.readdir(songs)){
        if(!name.endsWith('.chart'))continue
        try{
          const s=JSON.parse(await fs.readFile(path.join(songs,name),'utf8'))
          const base=project(s.id)
          if(path.basename(base)+'.chart'!==name||!s.title)continue
          list.push({...s,hasLead:await exists(base+'.pdf'),hasVocal:await exists(base+'.vocal.pdf')})
        }catch{send('notice','A saved chart could not be read.')}
      }
      if(m.op==='ready')send('serviceType',config.serviceType||'')
      if(m.op==='ready')send('appearance',config.mode||'light')
      send(m.op,list)
      if(m.op==='library')await scan()
      else if(!config.welcomed&&!config.folder&&!testing)send('welcome')
      break
    }
    case 'serviceType':config.serviceType=m.id;await saveConfig();break
    case 'welcomed':config.welcomed=true;await saveConfig();break
    case 'appearance':config.mode=m.mode;send('appearance',m.mode);await saveConfig();break
    case 'chooseFolder':{
      const r=await dialog.showOpenDialog(win,{properties:['openDirectory']})
      if(!r.canceled){sources=[];config.folder=r.filePaths[0];await saveConfig();send('folderChosen')}
      break
    }
    case 'forgetFolder':delete config.folder;await saveConfig();await scan();break
    case 'sourceFile':{
      const name=sources[m.index]
      if(!name||path.basename(name)!==m.name)throw Error('Reopen Library and choose the file again.')
      await incoming([path.join(config.folder,name)])
      break
    }
    case 'openChart':{
      const r=await dialog.showOpenDialog(win,{properties:['openFile','multiSelections'],filters:[{name:'Charts',extensions}]})
      if(!r.canceled)await incoming(r.filePaths)
      break
    }
    case 'wordFile':send('wordXML',{name:m.name,xml:readWord(Buffer.from(m.bytes,'base64'))});break
    case 'readLead':case 'readVocal':{
      const vocal=m.op==='readVocal'
      const bytes=await fs.readFile(project(m.id)+(vocal?'.vocal.pdf':'.pdf'),'base64')
      send(vocal?'vocalPDF':'original',{id:m.id,bytes});break
    }
    case 'folder':await shell.openPath(root);break
    case 'export':return exportCharts(m)
    }
  }
  async function folderOutput(m){
    const stem='Folder - '+m.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').slice(0,100)
    const bytes=Buffer.from(m.bytes,'base64')
    if(bytes.subarray(0,5).toString()!=='%PDF-')throw Error('Invalid folder PDF.')
    let file=path.join(exports,stem+'.pdf')
    for(let i=2;await exists(file);i++)file=path.join(exports,stem+' ('+i+').pdf')
    await fs.writeFile(file,bytes,{flag:'wx'})
    if(!testing&&await shell.openPath(file))throw Error('Saved in Exports. Open the PDF there to print.')
    return true
  }
  async function proOutput(m){
    const stem=m.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').slice(0,100).replace(/^\.+/,'')||'Presentation'
    const bytes=Buffer.from(m.bytes,'base64')
    const ext=m.powerPoint?'.pptx':'.pro'
    if(bytes.length<32||bytes.length>12000000||(m.powerPoint?bytes.readUInt32LE(0)!==0x04034b50:bytes[0]!==10))throw Error('Invalid presentation.')
    let file=path.join(exports,stem+ext)
    for(let i=2;await exists(file);i++)file=path.join(exports,stem+' ('+i+')'+ext)
    await fs.writeFile(file,bytes,{flag:'wx'})
    if(m.powerPoint||!m.open||testing)return true
    return !(await shell.openPath(file))
  }
  return {command,storage,exportCharts,folderOutput,proOutput}
}
module.exports={library,pdf,readWord,word}
