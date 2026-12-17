const canvas=document.createElement('canvas').getContext('2d')
function width(t,size=12,b=false,i=false){
  canvas.font=(i?'italic ':'')+(b?'bold ':'')+size+'px Arial'
  return canvas.measureText(t).width
}
const run=(x,t,b=false,i=false,u=false,z=12)=>({x,t,b,i,u,z})
const center=(s,z=12,b=true,u=false)=>run((468-width(s,z,b))/2,s,b,false,u,z)
function chordSpans(text){
  return [...text.matchAll(/(?:^|[\s|:])([<!\[]?[A-G][^\s|:@]*)(?: *@)?/g)].map(m=>{
    const chord=m[1],start=m.index+m[0].indexOf(chord)
    return {chord,start,end:start+chord.length,hold:m[0].endsWith('@')}
  })
}
function splitMarks(text){
  const holds=chordSpans(text).flatMap((c,i)=>c.hold?[i]:[])
  return {text:text.replace(/ *@/g,''),holds}
}
function withMarks(text,holds){
  const spans=chordSpans(text)
  for(let i=spans.length-1;i>=0;i--){
    const at=spans[i].end
    if(holds.includes(i))text=text.slice(0,at)+'@'+text.slice(at)
  }
  return text
}
function distributeSlashes(runs){
  for(let i=1;i<runs.length;i++){
    if(runs[i].t!=='/')continue
    const left=runs[i-1],first=i
    while(runs[i]?.t==='/')i++
    const right=runs[i]
    const chord=chordSpans(left.t).at(-1)
    if(!chord||!right||!chordSpans(right.t).length||/^[|:]/.test(right.t))continue
    const start=left.x+width(left.t.slice(0,chord.start),12,left.b,left.i)
    const step=(right.x-start)/(i-first+1)
    const minimum=left.x+width(left.t+' ',12,left.b,left.i)
    const x=Math.max(minimum,start+step)
    if(right.x-x<width('/ ',12,runs[first].b)*(i-first)-0.01)continue
    for(let j=first;j<i;j++)runs[j].x=x+(right.x-x)*(j-first)/(i-first)
  }
}
function asSpacedText(runs,start,b,italic){
  let s='',holds=[],count=0
  const space=width(' ',12,b,italic)
  for(const r of runs){
    for(const i of r.holds||[])holds.push(count+i)
    count+=chordSpans(r.t).length
    const remaining=r.x-start-width(s,12,b,italic)
    s+=' '.repeat(Math.max(0,Math.round(remaining/space)))+r.t
  }
  return withMarks(s,holds)
}
const repeatBar=t=>t==='||:'||t===':||'
function chartChords(s,showTones=false,showSus=true,showInversions=true){
  if(!showInversions)s=s.replace(/([A-G][^\s|/:>\]@]*)\/[A-G][b#]?(?=$|[\s|:>\]@])/g,'$1')
  if(showTones&&showSus)return s
  return s.replace(/(^|[\s|<\[!:])([A-G][b#]?)([^\s|/:>\]@]*)(?=$|[\s|/:>\]@])/g,(_,pre,note,quality)=>{
    let q=showSus?quality:quality.replace(/(?:\(4\)|\(?sus(?:2|4)?\)?)/ig,'')
    if(showTones)return pre+note+q
    if(/^(?:7|9|13)?sus(?:2|4)?$|^\(4\)$/i.test(q))q=/sus2$/i.test(q)?'sus2':'sus'
    else if(/^(?:dim|°|ø|m7b5)/.test(q))q='dim'
    else if(/^(?:aug|\+)/.test(q))q='aug'
    else if(/^(?:m(?!aj)|min|-)(?:aj)?(?:add|maj|sus|[\d#b()+-])*$/.test(q))q='m'
    else if(/^(?:maj|Maj|M|add|no|[\d#b()+-])+$/.test(q))q=''
    return pre+note+q
  })
}
const capitalizeLine=s=>s.replace(/\p{L}/u,c=>c.toUpperCase())
function cleanLyrics(text){
  return text.replace(/(?<=[\p{L}\p{N}])[–—](?=[\p{L}\p{N}])/gu,' ')
    .replace(/(?<![\p{L}\p{N}-])['‘’]|['‘’](?![\p{L}\p{N}])|[.,;:!?…“”„"«»¡¿–—()，。！？；：]/gu,'')
}
function lyricPieces(text,indices=[],bold=false,italic=false,format={}){
  const marks=new Set(indices),pieces=[]
  for(let n=0;n<text.length;n++){
    const b=!!(bold||marks.has(n))&&!format.plain?.includes(n)
    const i=!!italic!==!!format.flipItalic?.includes(n)
    const u=!!format.underline?.includes(n)
    const last=pieces.at(-1)
    if(last?.b===b&&last.i===i&&last.u===u)last.t+=text[n]
    else pieces.push({t:text[n],b,i,u})
  }
  return pieces
}
function lyricLines(body){
  const lines=body.split('\n')
  const hasLyrics=line=>!line.startsWith('^')&&!line.includes('[[')&&/\p{L}/u.test(line.replace(token,''))
  for(let i=1;i<lines.length;i++){
    const lead=lines[i].match(/^(!?)((?:\[[^\[\]]+\]\s*)+)(?=\[[|:])/)
    if(!lead||!hasLyrics(lines[i-1])||!hasLyrics(lines[i]))continue
    lines[i-1]+=lead[2].trimEnd()
    lines[i]=lead[1]+lines[i].slice(lead[0].length)
  }
  return lines
}
function subdivisionFactor(meter){
  return String(meter).trim()==='6/8'?3:String(meter).trim()==='4/4'?2:1
}
function chartTempo(song){
  if(!song.subdivision||!Number(song.bpm))return song.bpm
  return Number((Number(song.bpm)*subdivisionFactor(song.meter)).toFixed(6))
}
function sectionKind(name){
  return name.trim().toLowerCase().replace(/:$/, '').replace(/\s*\d+[a-z]?$/, '').replace(/[ -]+/g,' ')
}
function squeezeKinds(parts){
  const kinds=new Map()
  for(const p of parts)if(p.squeeze!=null){
    const kind=sectionKind(p.name)
    kinds.set(kind,p.squeeze||kinds.get(kind)||false)
  }
  return kinds
}
function layout(song,acoustic=false,capture,allowOverflow=false){
  const target=chartKey(song,acoustic)
  let pages=[[]],y=71
  function row(runs,h=14) {
    if(runs.length)pages.at(-1).push({y,runs})
    y+=h
  }
  function page(){pages.push([]);y=70}
  function wrap(t,max,z,b=false){
    let a=[],s=''
    for(let word of t.split(/\s+/)){
      if(width(s+' '+word,z,b)>max&&s){a.push(s);s=''}
      for(const c of word){
        if(width(s+c,z,b)>max){a.push(s);s=''}
        s+=c
      }
      s+=' '
    }
    if(s.trim())a.push(s.trim())
    return a.map(x=>x.trim())
  }
  for(let s of wrap(song.title,462,16,true))row([center(s,16,true,true)],19)
  const bpm=chartTempo(song)
  let head=[run(0,song.meter+' '+(bpm?bpm+' BPM':''),true,false,false,16)]
  if(acoustic)head.push(center('(CAPO '+song.capo+')',16))
  row(head,33)
  const groups=[]
  const source=song.custom?song.order:song.parts
  const sections=acoustic?source.map(p=>acousticSection(p,target)):source
  sections.forEach((part,index)=>{
    const chorus=/^(chorus|refrain)/i.test(part.name)||part.italic
    const verse=part.name.match(/^verse\s*(\d+)/i)
    const label=verse?verse[1]+'.':part.name.replace(/:$/,'')+':'
    const instrument=/intro|interlude|instrumental|turnaround|outro/i.test(part.name)
    let blocks=[],first=true,cues=[],phrase=0
    for(let [lineNo,raw] of lyricLines(part.body).entries()){
      if(!raw.trim())continue
      if(raw.startsWith('^')){
        const [,number,text]=raw.match(/^\^(?:(\d+)\s+)?(.*)$/)
        cues.push({bar:Math.max(0,Number(number||1)-1),text:text.trim()})
        continue
      }
      let b=part.bold||raw.startsWith('!'),line=raw.replace(/^!/,'')
      let chunks=line.split(token),lyric=[],chord=[],meters=[],lx=0,cx=0
      const manual=line.match(/^\[\[(.*)\]\](.*)$/)
      const emphasis=manual&&part.emphasis?.[lineNo]
      if(emphasis?.cues)cues.forEach((c,i)=>Object.assign(c,emphasis.cues[i]))
      const originalTop=manual?.[1]
      const local=acoustic&&part.localLines?.includes(lineNo)
      if(manual){
        let index=0
        manual[1]=originalTop.replace(/\|\|:\s+\|(?![|:])/g,'||:').replace(/[|:]+|[^\s|:]+/g,symbol=>{
          const typed=emphasis?.typed?.includes(index)
          index++
          return typed?symbol:chartChords(symbol,song.showTones,song.showSus,song.showInversions)
        }).replace(/:\|\|\s*\(REPEAT\)\s*$/i,':||')
        if(local)manual[1]=transpose(manual[1],song.from,target)
        manual[2]=capitalizeLine(cleanLyrics(manual[2]))
      }
      else{
        let firstWord=true
        for(let j=0;j<chunks.length;j+=2){
          chunks[j]=cleanLyrics(chunks[j])
          if(firstWord&&/\p{L}/u.test(chunks[j])){
            chunks[j]=capitalizeLine(chunks[j])
            firstWord=false
          }
        }
      }
      const only=manual?!manual[2].trim():!chunks.some((s,i)=>i%2===0&&s.trim())
      const startBlock=blocks.length
      const labelRun=run(0,label,false,instrument,!verse)
      if(first){
        const end=width(label,12,false,instrument)
        const prefix=only?chord:lyric
        prefix.push(labelRun,run(end,'      '))
        if(only)cx=end+width('      ')
        else lx=end+width('      ')
      }
      function finish(){
        distributeSlashes(chord)
        const firstLyric=lyric.find(r=>r!==labelRun&&/\p{L}/u.test(r.t))
        if(firstLyric)firstLyric.t=capitalizeLine(firstLyric.t)
        if(capture&&(chord.length||lyric.length)){
          const start=first&&!blocks.length?width(label,12,false,instrument)+width('      '):0
          const clean=row=>row[0]===labelRun?row.slice(2):row
          const top=clean(chord)
          capture({lineNo,raw,emphasis,start,label:start?label:'',bold:b,italic:!!chorus,
            chords:manual&&(local||song.from===target)?manual[1]:asSpacedText(top,start,b,false),
            originals:(manual?chordSpans(originalTop):top.flatMap(r=>chordSpans(r.original??r.t))).map(c=>c.chord),
            lyrics:manual?manual[2]:asSpacedText(clean(lyric),start,b,chorus),
            cues:cues.filter(c=>c.bar<Math.max(1,top.filter(r=>/^[|:]/.test(r.t)).length)),
            meters:meters.map(m=>({bar:top.filter(r=>/^[|:]/.test(r.t)&&r.x<=m.at.x).length-1,text:m.text}))})
        }
        if(chord.length&&cx&&!/[|:]$/.test(chord.at(-1).t.trim())){
          const right=manual?cx+width('     ',12,b):cx
          chord.push(run(Math.min(464,Math.max(right,lx+width(' ',12,b))),'|',b))
        }
        const end=chord.at(-1)
        if(end?.t==='|'&&chord.length>1)end.closingBar=true
        if(end?.t===':||'){
          end.b=true
          end.x=Math.max(end.x,Math.min(lx+width(' '),464-width(end.t,12,true)))
        }
        const bars=chord.filter(r=>/^[|:]/.test(r.t)&&r!==labelRun&&!r.repeatStart)
        const annotations=[]
        for(let [i,left] of bars.slice(0,-1).entries()){
          const right=bars[i+1]
          const mid=(left.x+right.x+width('|',12,b))/2
          const isMeter=c=>/^\d+\/\d+$/.test(c.text)
          const meter=meters.find(m=>m.at===left)||cues.find(c=>c.bar===i&&isMeter(c))
          function annotation(cue){
            const w=width(cue.text,12,!cue.plain,cue.italic)
            const center=cue.offset==null?mid:left.x+cue.offset
            return run(Math.max(0,Math.min(466-w,center-w/2)),cue.text,!cue.plain,cue.italic,cue.underline)
          }
          if(meter)annotations.push([run(left.x,'|',true),annotation(meter),run(right.x,'|',true)])
          for(const cue of cues.filter(c=>c.bar===i&&!isMeter(c))){
            annotations.push([annotation(cue)])
          }
        }
        if(bars.length>=2)cues=cues.filter(c=>c.bar>=bars.length-1).map(c=>({...c,bar:c.bar-bars.length+1}))
        const rows=[]
        for(const marks of annotations.sort((a,b)=>a[0].x-b[0].x)){
          const end=r=>r.x+width(r.t,12,r.b,r.i)+3
          const free=rows.find(row=>marks.every(m=>row.every(r=>end(r)<=m.x||end(m)<=r.x)))
          if(free)free.push(...marks)
          else rows.push(marks)
        }
        for(const row of rows)row.sort((a,b)=>a.x-b.x)
        const fermatas=[]
        for(const r of chord)for(const i of r.holds||[]){
          const symbol=chordSpans(r.t)[i]
          if(!symbol)continue
          const center=r.x+width(r.t.slice(0,symbol.start),12,r.b)+width(symbol.chord,12,r.b)/2
          fermatas.push(run(Math.max(0,center-width('@',12,true)/2),'@',true))
        }
        const block=[...rows,fermatas,chord,lyric].filter(row=>row.some(r=>r.t.trim()))
        if(block.length)blocks.push(block)
        lyric=[];chord=[];meters=[];lx=cx=0
      }
      function finishLine(){
        finish()
        first=false
        if(only){phrase+=phrase%2;return}
        if(blocks.length===startBlock+1)blocks[startBlock].phrase=phrase
        phrase++
      }
      function addWords(t){
        for(let w of t.match(/\S+\s*|\s+/g)||[]){
          let size=width(w,12,b,chorus)
          if(lx+size>454&&lx>0)finish()
          if(size>454){for(let s of wrap(w,420,12,true)){lyric.push(run(0,s,b,chorus));finish()}continue}
          const prev=lyric.at(-1)
          if(prev&&prev.t.trim()&&prev!==labelRun&&Math.abs(prev.x+width(prev.t,12,b,chorus)-lx)<0.1)prev.t+=w
          else lyric.push(run(lx,w,b,chorus))
          lx+=size
        }
      }
      if(manual){
        const start=Math.max(lx,cx)
        const {text:symbols,holds}=splitMarks(manual[1]),words=manual[2]
        let ordinal=0
        let startX=start,symbolIndex=0,prefixWidth=0
        for(const m of symbols.matchAll(/[|:]+|[^\s|:]+/g)){
          let x=Math.max(start+width(symbols.slice(0,m.index),12,b)+prefixWidth,startX)
          const text=local?m[0]:transpose(m[0],song.from,target)
          const heavy=repeatBar(text)||!!(b||emphasis?.symbols?.includes(symbolIndex))&&!emphasis?.normalNotes?.includes(symbolIndex)
          const italic=!!emphasis?.italicNotes?.includes(symbolIndex),underline=!!emphasis?.underlineNotes?.includes(symbolIndex)
          symbolIndex++
          if(text==='||:'&&!capture){
            const marker=run(x,text,true)
            marker.repeatStart=true
            chord.push(marker)
            x+=width('||: ',12,true)
            prefixWidth+=width('||: |',12,true)-width('||:',12,b)
          }
          const r=run(x,text==='||:'&&!capture?'|':text,heavy,italic,underline)
          if(chordSpans(text).length&&holds.includes(ordinal++))r.holds=[0]
          chord.push(r)
          cx=x+width(r.t+' ',12,heavy,italic)
          startX=cx
        }
        lx=start+(symbols.startsWith('||:')?width('||: ',12,true):0)
        for(const piece of lyricPieces(words,emphasis?.lyrics,b,chorus,emphasis)){
          lyric.push(run(lx,piece.t,piece.b,piece.i,piece.u))
          lx+=width(piece.t,12,piece.b,piece.i)
        }
        if(!capture&&Math.max(lx,cx)>464)throw Error('Manual line too wide in '+part.name+'. Add a line or shorten the spacing.')
        finishLine()
        continue
      }
      addWords(chunks[0])
      const notes=[]
      for(let j=1;j<chunks.length;j+=2){
        const [,mark,meter,symbols]=chunks[j].match(/^([:|]*)(\d+\/\d+)?\s*(.*)$/)
        const {text:rawChord,holds}=splitMarks(symbols)
        const wide=/^[A-G][^ ]* +[A-G][^ ]*$/.test(rawChord)
        const ch=transpose(chartChords(rawChord,song.showTones,song.showSus,song.showInversions),song.from,target).replace(/^!(.+)$/,'[$1]').replace(/ +/g,wide?'      ':'  ')
        const val=mark+(ch&&mark?' ':'')+ch
        const n=width(val,12,b)
        if(n>440)throw Error('Chord marking too long. Split it into separate brackets.')
        notes.push({mark,meter,ch,val,n,holds,rawChord,words:chunks[j+1]||'',wide})
      }
      const space=width(' ',12,b)
      const lastLyric=notes.findLast(t=>t.words.trim())
      for(let start=0;start<notes.length;){
        let end=start+1
        while(end<notes.length&&!notes[end].mark)end++
        const bar=notes.slice(start,end)
        start=end
        const instrumental=bar.slice(1).every(t=>!t.words.trim()&&t.ch!=='/')
        const passing=!instrumental&&bar.length>2&&bar.some((t,i)=>i>0&&!t.words.trim())
        let left=0,right=0
        for(let [i,t] of bar.entries()){
          const anchored=t.words.trim()
          const gap=instrumental&&i+1<bar.length?6*space:
            bar.length===1&&!t.wide&&(!anchored||(t===lastLyric&&notes[end]?.ch))?6*space:
            passing||!anchored?space:6
          t.advance=Math.max(t.n+gap,t.meter?width(t.meter,12,true)+12:0)
          t.x=Math.max(left,right)
          right=t.x+t.advance
          t.lyricX=passing&&i&&t.x-left>2*space?left:t.x
          left=t.lyricX+width(t.words,12,b,chorus)
        }
        const span=Math.max(left+space,right)+width('|',12,b)
        if(Math.max(lx,cx)+span>466&&span<=466&&(chord.some(r=>r!==labelRun&&r.t.trim())||lyric.some(r=>r!==labelRun&&r.t.trim())))finish()
        let origin=Math.max(lx,cx)
        for(let t of bar){
          let x=origin+t.x
          if(x+t.n+space>463&&x>0){finish();origin=-t.x;x=0}
          const note=run(x,t.val,b||repeatBar(t.val))
          if(capture)note.original=t.rawChord.replace(/^!(.+)$/,'[$1]')
          if(t.holds.length)note.holds=t.holds
          chord.push(note)
          if(t.meter)meters.push({at:note,text:t.meter})
          cx=x+t.advance
          lx=Math.max(0,origin+t.lyricX)
          const prev=lyric.at(-1)
          if(t.words.trim()&&prev?.t.endsWith('-')){
            const room=lx-prev.x-width(prev.t,12,b,chorus)
            if(room>8)prev.t+='-'.repeat(Math.floor((room-1)/width('-',12,b,chorus)))
          }
          addWords(t.words)
        }
      }
      finishLine()
    }
    for(let cue of cues)blocks.push([[run(0,cue.text,true)]])
    groups.push({part,index,blocks,kind:sectionKind(part.name),phrase})
  })
  if(capture)return
  const unitsFor=list=>list.filter(g=>g.blocks.length).map(({part,index,blocks,squeezed})=>({
    squeezed,
    chorus:/^chorus\b/i.test(part.name),
    index,lines:blocks.flat(),forced:part.page&&index>0,count:blocks.length,lastRows:blocks.at(-1).length
  }))
  function spaceBefore(units,i,gap,step){
    if(!i)return 0
    const prev=units[i-1],next=units[i]
    const chorus=prev.chorus||next.chorus
    const compactGap=chorus?prev.squeezed&&next.squeezed:prev.squeezed||next.squeezed
    const baseGap=compactGap?Math.min(gap,step/2):gap
    return baseGap+(chorus&&song.chorusSpace!==false?step:0)
  }
  function fit(list,gap,step) {
    const units=unitsFor(list)
    const forced=units.map((u,i)=>u.forced?i:-1).filter(i=>i>=0)
    if(forced.length>1)return
    const heights=[0]
    for(const [i,u] of units.entries())heights.push(heights.at(-1)+u.lines.length*step+spaceBefore(units,i,gap,step))
    if(units.length&&!forced.length&&y+heights.at(-1)<=710)return {units,split:-1,gap,step}
    const minimum=70+0.75*(692-70)
    let split=-1,best=Infinity
    for(let i=1;i<units.length;i++){
      if(forced.length&&i!==forced[0])continue
      const h1=y+heights[i],h2=70+heights.at(-1)-heights[i]-spaceBefore(units,i,gap,step)
      if(h1>692||h2>692)continue
      const score=h1<minimum?Infinity:Math.abs(h1-h2)
      if(score<=best){best=score;split=i}
    }
    if(split!==-1)return {units,split,gap,step}
  }
  const settings=squeezeKinds(sections)
  const blocked=new Map()
  for(const g of groups){
    if(!blocked.has(g.kind))blocked.set(g.kind,new Set())
    const skip=blocked.get(g.kind)
    g.joins=new Map()
    for(const [i,block] of g.blocks.entries()){
      const prev=g.blocks[i-1]
      if(block.phrase%2!==1||prev?.phrase!==block.phrase-1)continue
      if(prev.length!==2||block.length!==2||!block[0][0].t.startsWith('|')||prev[0].at(-1).t!=='|')continue
      const last=prev[1].at(-1)
      const x=Math.max(prev[0].at(-1).x,last.x+width(last.t,last.z,last.b,last.i)+10)
      if(block.every(row=>row.every(r=>x+r.x+width(r.t,r.z,r.b,r.i)<462)))g.joins.set(block.phrase,x)
    }
    for(let n=1;n<g.phrase;n+=2)if(!g.joins.has(n))skip.add(n)
  }
  function compact(g){
    const blocks=[]
    for(const block of g.blocks){
      const x=g.joins.get(block.phrase)
      if(x==null||blocked.get(g.kind).has(block.phrase)){
        blocks.push(block.map(row=>row.slice()))
        continue
      }
      const prev=blocks.at(-1)
      prev[0].pop()
      block.forEach((row,i)=>prev[i].push(...row.map(r=>({...r,x:x+r.x}))))
    }
    return {...g,blocks,squeezed:blocks.length<g.blocks.length}
  }
  const preferred=groups.map(g=>settings.get(g.kind)?compact(g):g)
  let plan=fit(preferred,23,14)||fit(preferred,12,14),mode=''
  if(!plan){
    const short=groups.map(g=>settings.get(g.kind)===false?{...g}:compact(g))
    plan=fit(short,14,14)||fit(short,7,13.6);mode='Compact spacing'
    if(!plan){
      const seen=new Map()
      for(let g of short){
        const p=g.part,key=JSON.stringify([p.name.replace(/\s*\d+$/,''),p.body,!!p.bold,!!p.italic,p.emphasis])
        if(!seen.has(key)){seen.set(key,p.name);continue}
        if(groups.some(a=>a.part.name===seen.get(key)&&a.part.body!==p.body))continue
        g.squeezed=false
        g.blocks=[[[run(0,'(REPEAT '+seen.get(key).toUpperCase()+')',true)]]]
        plan=fit(short,14,14)||fit(short,7,13.6)
        if(plan){mode='Repeat cues added';break}
      }
    }
    if(!plan&&allowOverflow&&short.some(g=>g.blocks.length)){
      plan={units:unitsFor(short),gap:7,step:13.6,overflow:true}
      mode=''
    }
  }
  if(!plan){
    if(groups.filter(g=>g.part.page&&g.index).length>1)throw Error('Only one page break fits. Uncheck New page on the extra sections.')
    if(!groups.some(g=>g.blocks.length))throw Error('Add a section with lyrics or chords.')
    throw Error((acoustic?'Acoustic':'Band')+' exceeds two pages. Shorten a section, adjust the page break or add a repeat.')
  }
  let excess=0
  const oversized=[]
  plan.units.forEach((u,i)=>{
    const space=spaceBefore(plan.units,i,plan.gap,plan.step)
    const start=i===plan.split||plan.overflow&&i>0&&(u.forced||y+space+u.lines.length*plan.step>692)
    if(start)page()
    else y+=space
    if(plan.overflow&&y+u.lines.length*plan.step>692){
      oversized.push(sections[u.index].name)
      pages.at(-1).height=y+u.lines.length*plan.step+100
    }
    if(pages.length>2)excess+=u.count
    for(let [j,r] of u.lines.entries()){
      const continues=i+1<plan.units.length||j<u.lines.length-u.lastRows
      row(continues&&r.at(-1)?.closingBar?r.slice(0,-1):r,plan.step)
      if(j===0)pages.at(-1).at(-1).section=u.index
    }
  })
  for(let p of pages)for(let r of p)for(let v of r.runs)if(v.x+width(v.t,v.z,v.b,v.i)>471)throw Error('A line is too wide. Split the chord or cue into two lines.')
  const squeezed=plan.units.filter(u=>u.squeezed).map(u=>u.index)
  Object.defineProperty(pages,'squeezed',{value:squeezed})
  Object.defineProperty(pages,'oversized',{value:oversized})
  Object.defineProperty(pages,'excess',{value:excess})
  Object.defineProperty(pages,'mode',{value:mode})
  if(pages.length>1)pages.forEach((p,i)=>{p.push({y:(p.height||792)-18-14,footer:true,runs:[center('('+(i+1)+' OF '+pages.length+')')]});p.sort((a,b)=>a.y-b.y)})
  return pages
}
const xml=s=>s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function wordFooter(){
  const props='<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:b/><w:sz w:val="24"/></w:rPr>'
  const text=t=>'<w:r>'+props+'<w:t xml:space="preserve">'+t+'</w:t></w:r>'
  const marker=kind=>'<w:r>'+props+'<w:fldChar w:fldCharType="'+kind+'"/></w:r>'
  const field=(name,value)=>marker('begin')+'<w:r>'+props+'<w:instrText>'+name+'</w:instrText></w:r>'+marker('separate')+text(value)+marker('end')
  return '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="280" w:lineRule="exact"/><w:ind w:right="120"/><w:jc w:val="center"/></w:pPr>'+
    text('(')+field('PAGE',1)+text(' OF ')+field('NUMPAGES',2)+text(')')+'</w:p></w:ftr>'
}
function docx(pages){
  let out='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>'
  for(let [i,page] of pages.entries()){
    let last=70
    for(let [j,{y,runs,footer}] of page.entries()){
      if(footer)continue
      let tabs='',text='',prev=0
      for(let [k,r] of runs.entries()){
        if(r.x>prev+1){
          tabs+='<w:tab w:val="left" w:pos="'+Math.round(r.x*20)+'"/>'
          text+='<w:r><w:tab/></w:r>'
        }
        prev=r.x+width(r.t,r.z,r.b,r.i)
        text+='<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>'+(r.b?'<w:b/>':'')+(r.i?'<w:i/>':'')+(r.u?'<w:u w:val="single"/>':'')+'<w:sz w:val="'+r.z*2+'"/></w:rPr><w:t xml:space="preserve">'+xml(r.t)+'</w:t></w:r>'
      }
      let h=runs[0].z===16?19:runs[0].z===7?9:14
      out+='<w:p><w:pPr><w:widowControl w:val="0"/>'+(i&&j===0?'<w:pageBreakBefore/>':'')+'<w:tabs>'+tabs+'</w:tabs><w:spacing w:before="'+Math.max(0,(y-last)*20)+'" w:after="0" w:line="'+(h*20)+'" w:lineRule="exact"/></w:pPr>'+text+'</w:p>'
      last=y+h
    }
  }
  const reference=pages.length>1?'<w:footerReference w:type="default" r:id="rFooter"/>':''
  return out+'<w:sectPr>'+reference+'<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1400" w:right="1320" w:bottom="720" w:left="1440" w:header="0" w:footer="360" w:gutter="0"/></w:sectPr></w:body></w:document>'
}
