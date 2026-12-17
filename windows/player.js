const {BrowserWindow,Menu,session,shell}=require('electron')
const template=require('node:fs').readFileSync(require('node:path').join(__dirname,'listen.html'),'utf8')
const origin='https://io.github.firestar5683.chartpro'
module.exports=(win,send)=>{
  let panel,results,video,docked=false,offset=140,html,timer
  const store=session.fromPartition('listen')
  store.setPermissionRequestHandler((_,__,answer)=>answer(false))
  store.on('will-download',e=>e.preventDefault())
  // The HTTPS protocol proxy can drop the referring app origin on the iframe request.
  store.webRequest.onBeforeSendHeaders({urls:['https://www.youtube.com/embed/*']},(details,done)=>{
    const headers=details.requestHeaders
    if(video&&new URL(details.url).pathname==='/embed/'+video){
      headers.Referer=origin+'/'
    }
    done({requestHeaders:headers})
  })
  store.protocol.handle('https',request=>request.url===origin+'/'&&html?
    new Response(html,{headers:{'Content-Type':'text/html;charset=utf-8'}}):store.fetch(request,{bypassCustomProtocolHandlers:true}))
  function dock(){
    if(!panel||!docked||win.isDestroyed())return
    const {x,y,width,height}=win.getContentBounds()
    const [w,h]=panel.getSize()
    panel.setPosition(Math.round(x+width-w-10),Math.round(y+height-h-offset))
  }
  win.on('move',dock);win.on('resize',dock)
  function menu(){
    panel.setMenu(Menu.buildFromTemplate([
      {label:'Results',click:()=>open()},
      {label:docked?'Pop Out':'Dock',click:()=>{
        docked=!docked;panel.setParentWindow(docked?win:null)
        panel.setContentSize(docked?275:420,docked?200:240);menu();dock()
      }},
      {label:'Browser',click:()=>shell.openExternal(video?'https://www.youtube.com/watch?v='+video:results)}
    ]))
  }
  function open(id){
    panel?.destroy()
    video=id
    const w=panel=new BrowserWindow({width:id?420:940,height:id?240:720,useContentSize:true,webPreferences:{session:store,sandbox:true,backgroundThrottling:false}})
    const web=w.webContents
    web.setWindowOpenHandler(()=>({action:'deny'}))
    w.on('closed',()=>{if(panel===w){panel=null;docked=false;clearInterval(timer);send('transport',false)}})
    if(!id){
      w.setMenu(null)
      const choose=(_,url)=>{
        const u=new URL(url),key=u.searchParams.get('v')
        if(panel===w&&u.hostname==='www.youtube.com'&&u.pathname==='/watch'&&/^[a-zA-Z0-9_-]{11}$/.test(key))open(key)
      }
      web.on('did-navigate',choose);web.on('did-navigate-in-page',choose)
      w.loadURL(results).catch(()=>{})
      return
    }
    menu()
    // Install the transport before listen.html checks for it and starts polling.
    const bridge='<script>window.webkit={messageHandlers:{transport:{postMessage(state){window.playback=state}}}}</script>'
    html=template.replace('VIDEO_ID',id).replace('APP_ORIGIN',origin).replace('<script>',bridge+'<script>')
    web.on('will-navigate',e=>e.preventDefault())
    w.loadURL(origin+'/').catch(()=>{})
    timer=setInterval(async()=>{
      if(web.isDestroyed()||web.getURL()!==origin+'/')return
      const state=await web.executeJavaScript('window.playback').catch(()=>null)
      if(panel===w&&state)send('transport',state)
    },180)
  }
  return async m=>{
    if(m.op==='listen'){results='https://www.youtube.com/results?search_query='+encodeURIComponent(m.query);open()}
    else if(m.op==='closePlayer')panel?.destroy()
    else if(m.offset){offset=m.offset;dock()}
    else if(panel&&video&&panel.webContents.getURL()===origin+'/')await panel.webContents.executeJavaScript('dockControl(...'+JSON.stringify([m.command,m.value])+')')
  }
}
