const {app,BrowserWindow,Menu,ipcMain,dialog}=require('electron')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {library,readWord}=require('./files')
const testing=process.argv.includes('--smoke')
const temp=testing&&fs.mkdtempSync(path.join(os.tmpdir(),'chartpro-test-'))
if(testing){
  app.setPath('userData',temp)
  app.disableHardwareAcceleration()
  setTimeout(()=>fatal(Error('Startup test timed out')),60000)
}
function fatal(e){
  console.error(e)
  if(!testing)dialog.showErrorBox('ChartPro',e.message)
  app.exit(1)
}
if(!app.requestSingleInstanceLock())app.quit()
else app.whenReady().then(run).catch(fatal)
async function run(){
  const root=path.join(temp||app.getPath('documents'),'ChartPro')
  const win=new BrowserWindow({width:1320,height:900,minWidth:870,minHeight:620,show:!testing,icon:path.join(__dirname,'ChartPro.ico'),
    webPreferences:{preload:path.join(__dirname,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
  const web=win.webContents
  web.setWindowOpenHandler(()=>({action:'deny'}))
  web.on('will-navigate',e=>e.preventDefault())
  const send=(action,data)=>{if(!web.isDestroyed())web.send('chart',action,data)}
  const files=await library(root,win,send,testing)
  const trusted=e=>e.sender===web&&e.senderFrame===web.mainFrame
  const handle=(name,fn)=>ipcMain.handle(name,(e,m)=>{
    if(!trusted(e))throw Error('Unknown window')
    return fn(m)
  })
  handle('storage',files.storage)
  let closing=false
  async function quit(install){
    if(closing)return
    closing=true
    try{
      if(!await web.executeJavaScript('window.prepareToQuit()'))return
      if(install)await install()
      win.destroy()
      app.quit()
    }finally{closing=false}
  }
  win.on('close',e=>{e.preventDefault();quit().catch(e=>send('error',e.message))})
  app.on('second-instance',(_,args)=>{
    if(win.isMinimized())win.restore()
    win.show();win.focus()
    planning?.callback(args)
  })
  const planning=require('./services')(app)
  const catalog=require('./catalog')(win,send)
  const listen=require('./player')(win,send)
  const check=require('./updates')(win,quit)
  if(planning)handle('planning',m=>m.op==='proOutput'?files.proOutput(m):m.op==='folderOutput'?files.folderOutput(m):planning.request(m))
  let testSearch
  ipcMain.on('command',async(e,m)=>{
    if(!trusted(e))return
    try{
      if(testing&&m.op==='listen'){testSearch=m.query;return}
      if(m.op==='error')throw Error(m.text)
      if(m.op==='markings'){
        const w=new BrowserWindow({width:850,height:950,autoHideMenuBar:true})
        await w.loadFile(path.join(__dirname,'Rhythmic Markings.pdf'))
      }else if(['checkCCLI','unlinkCCLI','signin','search','choose','stop','checkVocal','openVocal'].includes(m.op))await catalog(m)
      else if(['listen','transport','closePlayer'].includes(m.op))await listen(m)
      else await files.command(m)
    }catch(err){if(testing)fatal(err);else send('error',err.message)}
  })
  const item=(label,accelerator,action)=>({label,accelerator,click:()=>send(action)})
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'File',submenu:[item('New','Ctrl+N','newSong'),item('Open…','Ctrl+O','openChart'),item('Save','Ctrl+S','save'),item('Accounts…',undefined,'accounts'),item('Build Presentation…',undefined,'presenter'),item('Build Folders…',undefined,'folders'),item('Close Chart','Ctrl+W','closeChart'),{label:'Exit',click:()=>win.close()}]},
    {label:'Edit',submenu:['undo','redo'].map((action,i)=>({label:i?'Redo':'Undo',accelerator:i?'Ctrl+Y':'Ctrl+Z',click:async()=>{
      if(await web.executeJavaScript("document.activeElement.matches('input,textarea,[contenteditable]')"))web[action]()
      else send(action)
    }})).concat(['cut','copy','paste','selectAll'].map(role=>({role})))},
    {label:'Help',submenu:[{label:'Shortcuts',click:()=>web.executeJavaScript("$('shortcuts').click()")},{label:'Check for Updates…',click:()=>check(true)},{label:'About ChartPro',click:()=>dialog.showMessageBox(win,{message:'ChartPro '+app.getVersion(),detail:'Dedicated to Paul, who has made enough of these charts for a lifetime.'})}]}
  ]))
  if(testing)web.on('console-message',e=>console.log(e.message))
  await win.loadFile(path.join(__dirname,'index.html'))
  if(!testing){
    check(false);setInterval(()=>check(false),3600000)
    return
  }
  const assert=require('node:assert/strict')
  assert.equal(await web.executeJavaScript("loadPiano().then(s=>s.length)"),9)
  await web.executeJavaScript(`
    start({...base('Check'),artist:'Example Band - original key D',parts:[{name:'Verse 1',body:'[| C]One'}]})
    if(!$('artist').offsetWidth||$('artist').textContent!=='Example Band')throw Error('Missing artist')
    $('play').click()
    updateTransport({playing:true,available:true,duration:60,time:2,rates:[1],speed:1})
    const icon=getComputedStyle($('transport').shadowRoot.getElementById('play'),'::before')
    if(icon.borderLeftWidth!=='4px'||icon.borderRightWidth!=='4px'||icon.height!=='12px')throw Error('Missing pause bars')
    updateTransport(null)
  `)
  assert.equal(testSearch,'Check Example Band')
  const data=await web.executeJavaScript("(async()=>{start({...base('Check'),parts:[{name:'Verse 1',body:'[| C]One [| G]two'},{name:'Chorus 1',body:'[| D]Three',page:true}],acoustic:true,capo:2});edited();if(!await saveNow())throw Error('Save failed');return {...chartFiles(false,'Both'),id:song.id}})()")
  assert.equal(JSON.parse(fs.readFileSync(path.join(root,'Songs',data.id+'.chart'))).title,'Check')
  const names=await files.exportCharts(data)
  assert.equal(names.length,4)
  for(const name of names){
    const bytes=fs.readFileSync(path.join(root,'Exports',name))
    if(name.endsWith('.pdf')){
      assert.equal(bytes.subarray(0,5).toString(),'%PDF-')
      assert.equal(bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length,2)
    }else assert.ok(await web.executeJavaScript('paragraphs('+JSON.stringify(readWord(bytes))+').some(p=>p.text.includes("Three"))'))
  }
  console.log('Save and export verified',names)
  fs.writeFileSync(path.join(temp,'passed'),JSON.stringify(names))
  app.exit(0)
}
