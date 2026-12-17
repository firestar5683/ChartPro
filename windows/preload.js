const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('webkit',{messageHandlers:{
  master:{postMessage:message=>ipcRenderer.send('command',message)},
  storage:{postMessage:message=>ipcRenderer.invoke('storage',message)},
  planning:{postMessage:message=>ipcRenderer.invoke('planning',message)}
}})
contextBridge.exposeInMainWorld('chartEvents',callback=>{
  ipcRenderer.on('chart',(_,name,data)=>callback(name,data))
})
