import fs from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
globalThis.document={createElement:()=>({getContext:()=>({measureText:s=>({width:s.length*6})})})}
for(let f of ['music','layout'])vm.runInThisContext(fs.readFileSync(f+'.js','utf8'))
assert.equal(transpose('Bb/D Fsus4 Gm7 <Eb> !F','Bb','G'),'G/B Dsus4 Em7 <C> !D')
assert.equal(transpose('A/C# Bm <G>','D','C'),'G/B Am <F>')
const song={...base('Example'),key:'Bb',from:'Bb',bpm:72,capo:3}
let long='[| Bb]A long phrase to fill more than half of the bar [F]and the line'
const section=(n=1)=>({name:'Chorus '+n,body:Array(4).fill(long).join('\n')})
song.parts=[section()]
let pages=layout(song,true)
assert.equal(pages.length,1)
assert.ok(pages[0].some(r=>r.runs.some(a=>a.t==='(CAPO 3)')))
assert.ok(pages.flat().some(r=>r.runs.some(a=>a.t==='| G')))
song.parts=Array.from({length:14},(_,i)=>section(i+1))
song.parts[2].body+=' unique words'
pages=layout(song)
assert.equal(pages.length,2)
assert.equal(pages.mode,'Repeat cues added')
assert.ok(pages.flat().some(r=>r.runs.some(a=>a.t.includes('unique words'))))
song.parts=Array.from({length:20},(_,i)=>({...section(i+1),body:section().body+' '+i}))
assert.throws(()=>layout(song),/exceeds two pages/)
const song2=readText('{title: Test}\n{time: 6/8}\n{tempo: 86}\n{key: D}\n{comment: Chorus 1a}\n[D]One [G]Two\n{comment: Verse 1}\n[A]Sing')
assert.ok(!song2.note)
assert.deepEqual(song2.parts.map(p=>p.name),['Chorus 1','Verse 1'])
assert.equal(song2.meter,'6/8')
console.log('Transposition, capo, section parsing, two pages, unique endings, repeat fallback and overflow passed.')
const example={...base('Example'),credit:'CCLI Song # 123 · © Example · CCLI License # 456',parts:[
  {name:'Chorus 1',body:'[| G/D]name [D][| G/D][D]\n^2 (BUILDING)\n[| G]An opening word [|2/4 Asus]even---[A]ing [| D]comes'},
  {name:'Ending',body:'[| G/D D][| G/D D]'}
]}
const rows=layout(example).flat().map(row=>row.runs)
const find=t=>rows.find(r=>r.some(a=>a.t===t))
const labels=find('Chorus 1:')
assert.ok(labels[0].u&&!labels[0].i&&!labels[1].u&&labels[2].i)
assert.equal(labels[1].t,'      ')
const group=find('| G/D')
assert.equal(group.length,4)
assert.equal(group[1].x-group[0].x,group[3].x-group[2].x)
assert.equal(find('| Asus').at(-1).t,'| D')
assert.equal(group[1].x-group[0].x,width('| G/D      '))
assert.ok(find('| G/D      D'))
const meter=find('2/4'),measure=find('| Asus')
assert.equal(meter[0].x,measure[1].x)
assert.equal(meter[2].x,measure[3].x)
for(let text of ['2/4','(BUILDING)']){
  const cue=find(text).find(a=>a.t===text)
  assert.equal(cue.x+width(text)/2,(meter[0].x+meter[2].x+width('|'))/2)
}
const word=docx(layout(example))
assert.ok(!word.includes('CCLI')&&!word.includes('©')&&!word.includes('(1 OF 1)'))
console.log('Labels, repeated chord spacing, centered cues and credits passed.')
vm.runInThisContext(fs.readFileSync('import.js','utf8'))
const staff=[0,4.55].flatMap(offset=>[0,100,200,300].map(x=>({x,y:100+offset,n:6,w:100,h:0})))
const item=(x,y,s)=>({x,y,s,w:20,h:10})
const held=readLead([[item(2,61,'VERSE'),item(3,86,'G'),item(263,86,'Em'),item(303,86,'C'),
  item(5,130,'Start'),item(108,130,'Stay'),item(206,130,'Keep'),item(263,130,'change'),item(306,130,'end')]], [staff], 'Test-lead-G.pdf')
assert.match(held.parts[0].body,/\[\| G\]Start \[\| G\]Stay\s+\[\| G\]Keep \[Em\]change \[\| C\]end/)
console.log('Repeated measures and mid-measure changes passed.')

const short={...base('Test'),parts:[{name:'Verse 1',body:'[| G]I’ll [Em][G/B][D7]try a-[| G]gain. [C/G][G][/]'}, {name:'Chorus 1',body:'[| C]Sing'}]}
const single=layout(short)
assert.equal(single.length,1)
assert.ok(single[0].some(r=>r.runs.some(a=>a.t.includes('Chorus 1:'))))
const lyric=single[0].find(r=>r.runs.some(a=>a.t.includes('I’ll')))
assert.ok(lyric.runs.map(a=>a.t).join('').includes('I’ll try'))
short.parts[1].page=true
assert.equal(layout(short).length,2)
console.log('One page by default, passing chords and manual page break passed.')

const marked={...base('Marked'),from:'G',key:'A',parts:[{name:'Verse 1',body:'[[| <G>      [D/F#]@     | G]]Sing    out\n[| G @]Word [| D]End'}]}
const printed=layout(marked)[0]
const r=printed.findIndex(r=>r.runs.some(a=>a.t==='[E/G#]'))
assert.ok(r>0)
assert.equal(printed[r-1].runs[0].t,'@')
assert.equal(printed[r].runs.find(a=>a.t==='[E/G#]').x+width('[E/G#]')/2,printed[r-1].runs[0].x+width('@')/2)
assert.equal(printed[r].runs.at(-1).t,'A')
assert.equal(printed.at(-2).runs.at(-1).t,'|')
assert.ok(printed.some(r=>r.runs.some(a=>a.t==='Sing    out')))
assert.equal(printed.filter(r=>r.runs.some(a=>a.t==='@')).length,2)
assert.ok(printed[r].runs.some(a=>a.t==='<A>'))
console.log('Manual spacing, chord markings, transposed fermatas and section endings passed.')
const late=readLead([[item(2,61,'VERSE'),item(3,86,'G'),item(175,86,'G7/B'),item(203,86,'C'),item(306,86,'G'),item(10,130,'Held'),item(203,130,'Now')]], [staff], 'Test-lead-G.pdf')
assert.deepEqual(late.parts[0].measures[1].changes.map(c=>c.s),['G','G7/B'])
const wrapped=layout({...base('Wrap'),parts:[{name:'Verse 1',body:'[| C]'+'a'.repeat(41)+' [| G]'+'b'.repeat(43)}]})
const chords=wrapped.flat().filter(r=>r.runs[0].t.startsWith('|'))
assert.equal(chords.length,2)
assert.equal(chords[0].runs.at(-1).t,'| C')
assert.equal(chords[1].runs.at(-1).t,'|')
console.log('Late change without lyrics and wrapped barlines passed.')
const cleanTest={...base('1,000 Examples'),parts:[
  {name:'Verse 1',body:"[| D]“I’ll sing,” [G]it's time; now!"},
  {name:'Chorus 1',body:'[[| <A/C#>      [G]@]]Oh,  Lord: He’s here…',page:true}
]}
const cleanPages=layout(cleanTest)
const lines=cleanPages.flat().map(r=>r.runs.map(v=>v.t).join(''))
assert.ok(lines.includes("1.      I’ll sing it's time now"))
assert.ok(lines.includes('Chorus 1:      Oh  Lord He’s here'))
assert.ok(lines.includes('1,000 Examples'))
assert.ok(cleanPages.every((page,i)=>page.at(-1).y===760&&page.at(-1).runs[0].t==='('+(i+1)+' OF 2)'))
assert.ok(docx(cleanPages).includes('w:footerReference')&&!docx(single).includes('w:footerReference'))
assert.ok(wordFooter().includes('NUMPAGES'))
console.log('Lyric punctuation, labels, apostrophes, page position and Word footer passed.')
const full='G2 A(4) G2/B D/F# Am7 Ebmaj7 Cadd9 Fsus F#7sus4 Bdim7 [G2] <Am7/E>'
assert.equal(chartChords(full),'G Asus G/B D/F# Am Eb C Fsus F#sus Bdim [G] <Am/E>')
assert.equal(chartChords(full,true),full)
const pair={...base('Song'),key:'D',from:'D',parts:[{name:'Verse 2',body:'[| G2]first, next [| A(4)]one, the\n[| G2/B]last.'}]}
assert.equal(recordingArtist('Title\n(based on the recording by Example\nBand – original key B)'),'Example Band')
assert.equal(recordingArtist('Words and Music by Writer'),'')
assert.equal(recordingArtist('Artist: Example Band\nTempo - 88'),'Example Band')
const guide={...base('Song'),artist:'Example Band',parts:[{name:'Verse 2',body:'first\nnext one\nthe last'}]}
assert.equal(useLineGuide(pair,guide),1)
assert.equal(pair.artist,'Example Band')
assert.equal(pair.parts[0].body,'[| G2]first,\nnext [| A(4)]one,\nthe [| G2/B]last.')
const simpleWord=docx(layout(pair))
assert.ok(simpleWord.includes('| G/B')&&simpleWord.includes('| Asus')&&simpleWord.includes('Next'))
pair.showTones=true
assert.ok(docx(layout(pair)).includes('| G2/B'))
console.log('Lyric line matching, capitalization and chord extensions passed.')
const fallback=versePhrases('[| D]Here is [| D]a long first [| D/G]sentence, then some [| D/G]extra words before the\n[| Asus]pause, another [| Asus]phrase comes after [| G2]that and [| G2]ends here.')
assert.equal(fallback.split('\n').length,3)
assert.ok(fallback.split('\n')[1].endsWith('pause,'))
vm.runInThisContext(fs.readFileSync('home.js','utf8'))
const home=homeChart(['Song','6/8 BPM 75','CAPO 3','Intro:      | G      | C      |','     | G         | D','1.      intro line','   (BUILDING)','           | C    | D','Chorus 1:      short line','(1 OF 2)'].map((text,i)=>({text,bold:i===7})),'Song (ACOUSTIC) Bb.docx')
assert.deepEqual(home.parts.map(p=>p.name),['Intro','Verse 1','Chorus 1'])
assert.equal(home.bpm,'75')
assert.equal(home.meter,'6/8')
assert.equal(home.capo,3)
assert.equal(home.key,'Bb')
assert.match(home.parts[2].body,/\(BUILDING\)\n!\[\[/)
assert.doesNotMatch(home.parts[2].body,/OF 2/)
assert.throws(()=>homeChart([{text:'Some other document'}],'x.doc'))
console.log('Home chart sections, capo, cue, emphasis and footer filtering passed.')
const endings={title:'Song',parts:[{name:'Bridge',body:'[| C]Sing praise.\n[| C]praise. bless [| C]Him.'},{name:'Ending',body:'[| D]We bless [| C]Him.'}]}
assert.equal(useLineGuide(endings,{title:'Song',parts:[{name:'Bridge',body:'[C]Sing praise'}]}),1)
assert.equal(endings.parts[0].body,'[| C]Sing praise.')
const tail={...base('Spacing'),parts:[{name:'Verse 1',body:'[|2/4 Gsus]before [| C]end. [| C][| C]'}]}
for(const acoustic of [false,true]){
  const chord=acoustic?'| Bb':'| C'
  const row=layout(tail,acoustic).flat().find(r=>r.runs.some(symbol=>symbol.t===chord))
  const bars=row.runs.slice(-4)
  assert.deepEqual(bars.map(r=>r.t),[chord,chord,chord,'|'])
  for(let i=0;i<3;i++)assert.equal(bars[i+1].x-bars[i].x,width(chord+'      '))
}
console.log('Equal single-chord measures after the final lyric passed.')
const pickupSong={...base('Phrasing'),parts:[{name:'Chorus 1',body:
  '[| Am7]first line\n[Gsus][| F2]second line\n[| D][A][| C]third line\n[G]pickup [| C]word'}]}
const captured=[]
layout(pickupSong,false,row=>captured.push(row))
assert.deepEqual(captured.map(row=>row.raw),[
  '[| Am7]first line[Gsus]','[| F2]second line[| D][A]','[| C]third line','[G]pickup [| C]word'
])
assert.equal(captured[1].lyrics,'Second line')
assert.equal(pickupSong.parts[0].body.split('\n')[1],'[Gsus][| F2]second line')
const preserved='[| D]first\n[[| G    | A]]     second\n[| F][| G]\n[| C]last'
const keepRows=[]
layout({...base('Manual'),parts:[{name:'Verse 1',body:preserved}]},false,row=>keepRows.push(row.raw))
assert.equal(keepRows.join('\n'),preserved)
console.log('Trailing chords, instrumental bars, pickups and manual lines passed.')
vm.runInThisContext(fs.readFileSync('editor.js','utf8'))
const editorLine=chords=>{
  const line=makeLine({chords})
  line.max=464*editScale
  let x=0
  for(const s of line.symbols){
    x+=s.gap*width(' ')*editScale
    s.x=x
    x+=width(symbolText(s))*editScale
  }
  return line
}
const pickup=editorLine('Gsus    | F      C')
const earlier=editorLine('| Am')
const transfer=lineTransfer(pickup,pickup.symbols[0],earlier,true)
assert.deepEqual(transfer.target.map(t=>t.name),['|','Am','Gsus'])
assert.equal(transfer.target.at(-1).gap,6)
assert.equal(pickup.symbols[0].name,'Gsus')
const pickupStart=pickup.symbols[1].x
transfer.apply()
assert.equal(pickup.symbols[0].name,'|')
assert.equal(pickup.symbols[0].gap*width(' ')*editScale,pickupStart)
lineTransfer(earlier,earlier.symbols.at(-1),pickup,false).apply()
assert.equal(pickup.symbols[1].gap,4)
const markedBar=editorLine('| <D>@    | F')
markedBar.cues=[{bar:0,text:'2/4'},{bar:1,text:'Build'}]
const nextLine=editorLine('| C')
lineTransfer(markedBar,markedBar.symbols[1],nextLine,true).apply()
assert.deepEqual(nextLine.symbols.map(s=>symbolText(s)),['|','C','|','<D>'])
assert.ok(nextLine.symbols.at(-1).hold)
assert.deepEqual(nextLine.cues,[{bar:1,text:'2/4'}])
assert.deepEqual(markedBar.cues,[{bar:0,text:'Build'}])
for(const ending of ['','      |']){
  const upper=editorLine('| G#m      F#'+ending),lower=editorLine('| E      B | F#')
  lower.cues=[{bar:0,text:'Build'},{bar:1,text:'2/4'}]
  const before=lower.symbols[2].x
  const move=lineTransfer(lower,lower.symbols[1],upper,true)
  assert.deepEqual(move.moving.map(s=>s.name),['|','E'])
  move.apply()
  assert.deepEqual(upper.symbols.map(s=>s.name),['|','G#m','F#','|','E'])
  assert.deepEqual(lower.symbols.map(s=>s.name),['B','|','F#'])
  assert.equal(lower.symbols[0].gap*width(' ')*editScale,before)
  assert.deepEqual(upper.cues,[{bar:1,text:'Build'}])
  assert.deepEqual(lower.cues,[{bar:0,text:'2/4'}])
}
for(const start of ['G','D','F#']){
  const upper=editorLine('| G     | D / F# |'),lower=editorLine('| A')
  upper.cues=[{bar:1,text:'2/4'}]
  lower.cues=[{bar:0,text:'Solo'}]
  const move=lineTransfer(upper,upper.symbols.find(t=>t.name===start),lower,false)
  assert.equal(move.note.name,start)
  move.apply()
  assert.equal(lower.symbols.map(t=>t.name).join(' '),({G:'| G | D / F# | A',D:'| D / F# | A','F#':'F# | A'})[start])
  assert.equal(lower.cues[0].bar,({G:2,D:1,'F#':0})[start])
  assert.equal([...upper.cues,...lower.cues].filter(c=>c.text==='2/4').length,1)
}
const selectionLine=editorLine('| A     | G     | D / F#')
selectionLine.lyrics='One two'
selectionLine.cues=[{bar:1,text:'Build'}]
const chordSelection=partitionChords(new Set(selectionLine.symbols.slice(3)),[selectionLine])
assert.equal(chordSelection.remaining[0].lyrics,'One two')
assert.deepEqual(chordSelection.remaining[0].symbols.map(s=>s.name),['|','A'])
assert.deepEqual(chordSelection.moved[0].symbols.map(s=>s.name),['|','G','|','D','/','F#'])
assert.deepEqual(chordSelection.moved[0].cues,[{bar:0,text:'Build'}])
const individual=partitionChords(new Set([selectionLine.symbols.at(-1),selectionLine.symbols[1]]),[selectionLine])
assert.deepEqual(individual.moved[0].symbols.map(s=>s.name),['|','A','|','F#'])
assert.equal(individual.remaining[0].cues[0].bar,0)
assert.equal(selectionLine.cues[0].bar,1)
const lyricTop=makeLine({lyrics:'One two three'}),lyricBottom=makeLine({lyrics:'Four five'})
lyricTop.strong=[4,5,6]
lyricBottom.underline=[0,1]
const downPhrase=lyricTransfer(lyricTop,lyricBottom,[4,5,6],false)
assert.equal(downPhrase.source.lyrics,'One')
assert.equal(downPhrase.target.lyrics,'two three Four five')
assert.deepEqual(downPhrase.target.strong,[0,1,2])
assert.deepEqual(downPhrase.target.underline,[10,11])
const upPhrase=lyricTransfer(downPhrase.target,downPhrase.source,[4,5,6,7,8],true)
assert.equal(upPhrase.target.lyrics,lyricTop.lyrics)
assert.deepEqual(upPhrase.target.strong,lyricTop.strong)
assert.deepEqual(upPhrase.source.underline,lyricBottom.underline)
const interlude=editorLine('| G      | D')
keepNextPosition(interlude,interlude.symbols[1],'Gsus')
assert.equal(interlude.symbols[2].gap,6)
const cleared=editorLine('| G | D | A')
cleared.cues=[{bar:1,text:'2/4'},{bar:2,text:'Solo'}]
removeChord(cleared,cleared.symbols[3])
assert.deepEqual(cleared.symbols.map(t=>t.name),['|','G','|','A'])
assert.deepEqual(cleared.cues,[{bar:1,text:'Solo'}])
const multiple=editorLine('| E      B | F#')
assert.deepEqual(lineTransfer(multiple,multiple.symbols[2],editorLine('| C'),true).moving.map(s=>s.name),['B'])
console.log('Moving chords between lines preserves pickup space, bar lines, cues and holds.')
const keyed={...base('Key change'),key:'D',capo:2,parts:[{name:'Verse 1',body:'[| C]one [| G/B]two\n[[| <F2>     [G/B]@]]three'}]}
const keySource=JSON.stringify(keyed.parts)
for(const acoustic of [false,true]){
  const editRows=[]
  layout(keyed,acoustic,row=>editRows.push(row))
  const expected=acoustic?['C','G/B','<F>','[G/B]']:['D','A/C#','<G>','[A/C#]']
  assert.deepEqual(editRows.flatMap(row=>chordSpans(row.chords).map(c=>c.chord)),expected)
  assert.deepEqual(editRows[1].originals,['<F2>','[G/B]'])
  const printedKeys=layout(keyed,acoustic).flat().flatMap(row=>row.runs.flatMap(r=>chordSpans(r.t).map(c=>c.chord)))
  for(const chord of expected)assert.ok(printedKeys.includes(chord))
}
assert.equal(JSON.stringify(keyed.parts),keySource)
assert.equal(chartKey({...keyed,key:'Bb'},true,3),'G')
assert.equal(chartKey({...keyed,key:'Gb'},true,0),'Gb')
console.log('Transposed band and acoustic editor, preview and original symbols passed.')
const selection=vm.createContext({$:()=>({classList:{toggle(){}}})})
vm.runInContext(fs.readFileSync('editor.js','utf8'),selection)
const clickLines=actions=>vm.runInContext(`
  draft=[1,2,3,4].map(n=>({n}))
  selectSymbol(draft[0],null)
  for(const [n,shift,cmd] of ${JSON.stringify(actions)})selectLine(draft[n-1],shift,cmd)
  Array.from(selectedLines,l=>l.n).join(',')
`,selection)
assert.equal(clickLines([[1],[2],[3],[1]]),'2,3')
assert.equal(clickLines([[1],[2],[3,true]]),'2,3')
assert.equal(clickLines([[1],[3],[1,true],[2,true]]),'2,3')
assert.equal(clickLines([[1],[3,false,true],[4,false,true],[3,false,true]]),'1,4')
console.log('Line toggles, shrinking ranges and Command-click passed.')
assert.equal(chartChords('Gsus Asus4/E Csus2 A(4) D7sus4 Am7',false,false),'G A/E C A D Am')
assert.equal(chartChords('<Gsus/B> [Asus4] F7sus4 G2',true,false),'<G/B> [A] F7 G2')
const styled={...base('Format'),showSus:false,parts:[{name:'Chorus 1',
  body:'^2 (BUILDING)\n[[||: C     | Gsus D     :||]]One last word',
  emphasis:{1:{symbols:[2,3,4],lyrics:[9,10,11,12]}}}]}
for(const acoustic of [false,true]){
  const captured=[],pages=layout(styled,acoustic)
  layout(styled,acoustic,r=>captured.push(r))
  const [cue,chords,lyrics]=pages[0].slice(2).map(r=>r.runs)
  assert.equal(cue[0].t,'(BUILDING)')
  assert.deepEqual(chords.map(r=>r.t),['||:','|',acoustic?'Bb':'C','|',acoustic?'F':'G',acoustic?'C':'D',':||'])
  assert.deepEqual(chords.map(r=>!!r.b),[true,true,false,true,true,true,true])
  assert.deepEqual(lyrics.slice(-2).map(r=>[r.t,r.b,r.i]),[['One last ',false,true],['word',true,true]])
  assert.ok(docx(pages).includes('<w:b/><w:i/><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve">word</w:t>'))
  const restored=makeLine(captured[0])
  assert.equal(restored.symbols[3].original,'Gsus')
  assert.ok(restored.symbols[3].bold)
  assert.equal(restored.symbols.at(-1).name,':||')
}
const site=fs.readFileSync('songselect.js','utf8')
for(const mode of ['search','download','waiting']){
  const document={title:'Error',body:{innerText:'Sorry, an error occurred while processing your request.'}}
  const result=vm.runInNewContext('(function(){'+site+'})()',{mode,location:{origin:'https://songselect.ccli.com'},document})
  assert.equal(result.state,'serviceError')
}
const remember=(origin,checked,label='Keep me signed in')=>{
  let clicks=0
  const box={checked,labels:[{innerText:label,getClientRects:()=>[1]}],click:()=>clicks++}
  vm.runInNewContext('(function(){'+site+'})()',{mode:'remember',location:{origin},document:{querySelectorAll:()=>[box]}})
  return clicks
}
assert.equal(remember('https://profile.ccli.com',false),1)
assert.equal(remember('https://profile.ccli.com',true),0)
assert.equal(remember('https://profile.ccli.com',false,'Unrelated option'),0)
assert.equal(remember('https://example.com',false),0)
console.log('Partial bold, repeat signs, suspended chords, cue placement and CCLI sign-in preference passed.')
assert.equal(chartChords('G/B D/F# [B2/D#] <Asus/E>@ / / Bbm7/Db',false,true,false),'G D [B] <Asus>@ / / Bbm')
assert.equal(chartChords('B2/D# Gsus/B / /',true,false,false),'B2 G / /')
const filtered={...base('Filter'),showInversions:false,showSus:false,parts:[{name:'Verse 1',
  body:'[[| B2  B2 | Gsus/B  Gsus/B]]Example',emphasis:{0:{typed:[2,5]}}}]}
for(const acoustic of [false,true]){
  const rows=[]
  layout(filtered,acoustic,r=>rows.push(r))
  const line=makeLine(rows[0])
  assert.deepEqual(line.symbols.filter(t=>t.typed).map(t=>t.name),acoustic?['A2','Fsus/A']:['B2','Gsus/B'])
  assert.deepEqual(layout(filtered,acoustic)[0][2].runs.map(r=>r.t),acoustic?['|','A','A2','|','F','Fsus/A','|']:['|','B','B2','|','G','Gsus/B','|'])
}
console.log('Typed chord overrides, inversion filtering, rhythmic slashes and capo passed.')

const toggles={...base('Toggles'),parts:[{name:'Chorus 1',bold:true,body:'[[||: G      :||]]Ab',
  emphasis:{0:{plain:[0],flipItalic:[0],underline:[0],normalNotes:[1],italicNotes:[1],underlineNotes:[1]}}}]}
const [topRow,bottomRow]=layout(toggles)[0].slice(2).map(r=>r.runs)
assert.deepEqual(topRow.map(r=>r.t),['||:','|','G',':||'])
assert.equal(topRow[1].x,bottomRow[2].x)
assert.deepEqual([...bottomRow.slice(2),topRow[2]].map(({b,i,u})=>[b,i,u]),[[false,false,true],[true,true,false],[false,true,true]])
assert.ok(docx(layout(toggles)).includes('<w:i/><w:u w:val="single"/>'))
console.log('Independent repeat signs and inherited formatting overrides passed.')
const tempoSource=fs.readFileSync('app.js','utf8')
const tapInput={},tapButton={classList:{add(){},remove(){}}}
let recordings=0
const timing=vm.createContext({song:{},performance:{now:()=>0},Event,clearTimeout,setTimeout:()=>0,record:()=>recordings++,
  $:id=>id==='tapTempo'?tapButton:tapInput})
tapInput.dispatchEvent=()=>{timing.song.bpm=tapInput.value}
vm.runInContext(tempoSource.slice(tempoSource.indexOf('const tap='),tempoSource.indexOf('tap.onclick=')),timing)
for(const time of [0,50,500,1000,1500])timing.tapBeat(time)
assert.equal(timing.song.bpm,120)
assert.equal(recordings,1)
timing.tapBeat(5000)
assert.equal(timing.song.bpm,120)
timing.tapBeat(5600)
assert.equal(timing.song.bpm,100)
assert.equal(recordings,2)
console.log('Tap averaging, double tap rejection, reset and grouped undo passed.')
const spaced=makeLine({lyrics:'One two three',lineNo:0,emphasis:{lyrics:[4,5,6],underline:[8,9,10,11,12]}})
spaced.input={style:{width:'180px'}}
const slideWord=lyricSpacing(spaced,4)
slideWord(width(' ')*editScale*3)
assert.equal(spaced.lyrics,'One    two three')
assert.deepEqual(spaced.strong,[7,8,9])
assert.equal(spaced.lyrics.slice(spaced.underline[0]),'three')
slideWord(9000)
assert.ok(lyricWidth(spaced)<=180)
slideWord(-9000)
assert.equal(spaced.lyrics,'One two three')
assert.equal(spaced.dirty,false)
slideWord(36)
lyricSpacing(spaced,8)(-9000)
assert.equal(spaced.lyrics,'One two three')
assert.deepEqual(spaced.strong,[4,5,6])
console.log('Word dragging, right margin, minimum space and formatting passed.')
const syllable=makeLine({lyrics:'Sing-ing now',lineNo:0,emphasis:{lyrics:[5,6,7],underline:[4]}})
syllable.input={style:{width:'350px'}}
const moveSuffix=lyricSpacing(syllable,5)
moveSuffix(width(' ')*editScale*6)
assert.equal(syllable.lyrics,'Sing   -   ing now')
assert.equal(syllable.lyrics[syllable.underline[0]],'-')
assert.equal(syllable.lyrics.slice(syllable.strong[0]),'ing now')
lyricSpacing(syllable,syllable.strong[0])(-999)
assert.equal(syllable.lyrics,'Sing-ing now')
assert.deepEqual(syllable.strong,[5,6,7])
assert.deepEqual(syllable.underline,[4])
console.log('Centered hyphen spacing and syllable formatting passed.')
const introBars={name:'Intro',body:'[[| B      | B      | B      | B]]'}
const following={name:'Verse 1',body:'[| E]Example',page:true}
for(const explicit of [false,true]){
  const intro={...introBars,body:explicit?introBars.body.replace(']]',' |]]'):introBars.body}
  const chart={...base('Continuity'),from:'B',key:'B',parts:[intro,following]}
  for(const acoustic of [false,true]){
    const result=layout(chart,acoustic)
    const first=result[0].find(r=>r.runs.some(s=>s.t==='Intro:')).runs
    assert.equal(first.filter(s=>s.t==='|').length,4)
    assert.equal(first.at(-1).t,acoustic?'A':'B')
    assert.equal(result[1][0].runs.at(-1).t,'|')
  }
}
const soloBars=layout({...base('Final'),parts:[introBars]})[0].at(-1).runs
assert.equal(soloBars.at(-1).x-soloBars.at(-3).x,width('| B      '))
const sequence=layout({...base('Order'),custom:true,order:[{name:'Chorus',body:'[[||: C      :||]]'},introBars]})
assert.equal(sequence[0][2].runs.at(-1).t,':||')
assert.equal(sequence[0].at(-1).runs.at(-1).t,'|')
console.log('Section and page transitions, final bar spacing and repeat endings passed.')
const verseFlow={...base('Verse transition'),key:'B',from:'B',parts:[
  {name:'Verse 1',body:'[| E]First [B]line\n[| E]Next [B]phrase [|2/4 F#]ends [| B]here [| B][| B]'},
  {name:'Verse 2',body:'[| B]Following verse'}
]}
for(const acoustic of [false,true]){
  const rows=layout(verseFlow,acoustic)[0].map(r=>r.runs)
  const i=rows.findIndex(r=>r.some(s=>s.t==='2/4'))
  assert.deepEqual(rows[i].map(s=>s.t),['|','2/4','|'])
  const root=acoustic?'| A':'| B'
  assert.deepEqual(rows[i+1].slice(-3).map(s=>s.t),[root,root,root])
  assert.deepEqual(rows[i+3].map(s=>s.t),[root,'|'])
}
console.log('Verse transition retains the meter brackets and all three measures without a trailing bar.')

const grouped=readLead([[item(2,61,'VERSE'),item(3,86,'G'),item(5,130,'Start'),
  item(202,61,'CHORUS 1 & 2'),item(203,86,'D2(no3)'),item(204,130,'Sing')]], [staff], 'Test-lead-G.pdf')
assert.deepEqual(grouped.parts.map(p=>p.name),['Verse 1','Chorus 1'])
assert.equal(chartChords('D2(no3)'),'D')
const testBar=(s,ch='C')=>({lyrics:[[{s}]],changes:[{s:ch}]})
const sections=[
  {name:'Verse',measures:[testBar('Up here')]},
  {name:'Chorus 1 & 2',measures:[testBar('One'),testBar('End')]},
  {name:'Turnaround 1',measures:[testBar(''),testBar('Up'),testBar('End'),testBar('More')]},
  {name:'Turnaround 2',measures:[testBar(''),testBar('Up'),testBar('End')]}
]
expandChorusEndings(sections)
assert.deepEqual(sections.map(p=>p.measures.length),[1,2,2,3,2])
assert.equal(sections[3].measures.at(-1).lyrics[0][0].s,'More')
assert.deepEqual(sections[2].measures.at(-1).lyrics,[])
useLineGuide(grouped,{title:grouped.title,parts:[{name:'Verse 1',body:'Start'}]})
assert.equal(grouped.reviewSections,undefined)
assert.equal(grouped.note,'')
console.log('Shared chorus, alternate endings, pickups and silent section name differences passed.')

const lineGroup=(name,n)=>({name,body:Array.from({length:n},(_,i)=>'[[| C]]A longer line to avoid merging with '+name+i).join('\n')})
const keepChorus={...base('Keep together'),parts:[lineGroup('Verse 1',17),lineGroup('Chorus 1',8),lineGroup('Ending',10)]}
for(const guitar of [true,false]){
  const sheets=layout(keepChorus,guitar)
  assert.equal(sheets.length,2)
  assert.equal(sheets.filter(p=>p.some(r=>r.section===1)).length,1)
  assert.ok(sheets[1].some(r=>r.section===1))
  assert.equal(sheets[1].filter(r=>r.runs.some(v=>v.i)).length,8)
}
const over={...base('Overflow'),parts:[lineGroup('Verse 1',20),lineGroup('Verse 2',20),lineGroup('Verse 3',10)]}
const extraPages=layout(over,false,null,true)
assert.equal(extraPages.length,3)
assert.ok(extraPages.excess>0)
assert.throws(()=>layout(over),/exceeds two pages/)
const orderNames=parts=>suggestedOrder(parts).order.map(p=>p.name)
assert.deepEqual(orderNames([{name:'Verse 1'},{name:'Chorus 1',route:{segno:true,toCoda:true}},
  {name:'Bridge',route:{back:'DS'}},{name:'Ending',route:{coda:true}}]),
  ['Verse 1','Chorus 1','Bridge','Chorus 1','Ending'])
assert.deepEqual(orderNames([{name:'Verse 1',route:{fineStop:true}},{name:'Tag',route:{back:'DC',fine:true}}]),['Verse 1','Tag','Verse 1'])
assert.deepEqual(orderNames([{name:'Intro',route:{repeat:true}},{name:'Chorus 1'},{name:'Verse 2',route:{target:'Chorus 1'}}]),['Intro','Intro','Chorus 1','Verse 2','Chorus 1'])
assert.equal(melodyPitch(0,'D'),78)
assert.equal(melodyPitch(-1,'A'),76)
assert.equal(melodyPitch(-4,'F'),70)
const heads=[{n:468,x:50,y:125.6,h:-31.7},{n:6,w:100,h:0,y:100},{n:32,x:140,y:104.675,w:5.7,h:-4.8},{n:32,x:190,y:94,w:4.3,h:-3.6}]
assert.equal(melodyNotes([[item(140,150,'Test')]],[heads],'A')[0].midi,76)
assert.equal(melodyNotes([[]],[heads],'A').length,0)
console.log('Chorus pagination, overflow preview, return directions and treble melody passed.')
for(const name of ['Verse 2','Bridge','Instrumental','Tag','Ending','Custom section']){
  const chart={...base('Together'),parts:[lineGroup('Verse 1',17),lineGroup(name,8),lineGroup('Outro',10)]}
  const result=layout(chart)
  assert.equal(result.length,2)
  assert.equal(result[1].find(r=>r.section!==undefined).section,1)
  assert.equal(result[0].filter(r=>r.section!==undefined).length,1)
}
const tooTall={...base('Tall'),parts:[lineGroup('Bridge',28)]}
assert.deepEqual(layout(tooTall,false,null,true).oversized,['Bridge'])
assert.throws(()=>layout(tooTall),/exceeds two pages/)
console.log('Section boundaries and oversized section export protection passed.')

for(const available of [true,false]){
  const origin='https://songselect.ccli.com',path='/songs/123/example'
  const item={origin,pathname:path,innerText:'Example'}
  const links=[{origin,pathname:path+'/viewleadsheet'}, {origin,pathname:'/songs/999/other/viewvocalsheet'}]
  if(available)links.push({origin,pathname:path+'/viewvocalsheet'})
  const document={querySelector:()=>true,querySelectorAll:s=>s==='a.song-item[href]'?[item]:s==='a[href]'?links:[]}
  const result=vm.runInNewContext('(function(){'+site+'})()',{mode:'search',location:{origin},document})
  assert.equal(result.results[0].hasVocal,available)
}
console.log('Harmony availability is specific to the selected arrangement.')

const explained=suggestedOrder([{name:'Chorus 1'},{name:'Verse 2',route:{target:'Chorus 1',direction:'To Ch.1',guidePage:2}},{name:'Outro',route:{internal:true}}])
assert.deepEqual(explained.reasons,['','','Chord sheet, p. 2 · “To Ch.1” after Verse 2',''])

const chorusGaps={...base('Spacing'),parts:['Verse 1','Chorus 1','Chorus 2','Bridge','Tag'].map(name=>lineGroup(name,1))}
for(const guitar of [true,false]){
  const starts=s=>layout(s,guitar)[0].filter(r=>r.section!=null).map(r=>r.y)
  const on=starts(chorusGaps),off=starts({...chorusGaps,chorusSpace:false})
  assert.deepEqual(on.map((v,i)=>v-off[i]),[0,14,28,42,42])
  assert.equal(layout({...chorusGaps,parts:[chorusGaps.parts[0],{...chorusGaps.parts[1],page:true}]},guitar)[1][0].y,70)
  for(const [meter,printed] of [['6/8',147],['4/4',98],['3/4',49]]){
    const c={...chorusGaps,meter,bpm:'49',subdivision:true}
    const result=layout(c,guitar)
    assert.equal(result[0][1].runs[0].t,meter+' '+printed+' BPM')
    assert.ok(docx(result).includes(meter+' '+printed+' BPM'))
    assert.equal(chartTempo({...c,subdivision:false}),'49')
  }
}
const closeFit={...base('Close'),parts:['Verse 1','Chorus 1','Verse 2','Bridge'].map(name=>lineGroup(name,5)).concat(lineGroup('Ending',22))}
assert.equal(layout(closeFit,false,null,true).length,3)
assert.equal(layout({...closeFit,chorusSpace:false}).length,2)
console.log('Chorus gaps, page fit and printed click tempo passed.')

const services=vm.runInNewContext(fs.readFileSync('planning.js','utf8')+'\nservicesLibrary',{$:()=>({})})
const writes=[]
let attachments=[],newKey=false
const library=services(async m=>{
  if(m.op==='list'){
    if(m.path.endsWith('/keys'))return {data:newKey?[{id:'5',attributes:{starting_key:'Bb'}}]:[]}
    if(m.path.endsWith('/attachments'))return {data:attachments}
    return {data:[{id:'1',attributes:{title:'Example'}}]}
  }
  if(m.op==='upload')return {data:[{id:'sample'}]}
  writes.push(m.path)
  if(m.data.type==='Key'){
    assert.equal(m.data.attributes.starting_key,'Bb')
    newKey=true
    return {data:{type:'Key',id:'5'}}
  }
  const data={...m.data,id:String(writes.length)}
  attachments.push(data)
  return {data}
})
assert.equal((await library.matches({title:'Example',ccli:'123'})).length,1)
const plan={songID:'1',arrID:'2',chart:{key:'Bb'},files:[{name:'Band.pdf'},{name:'Acoustic.pdf'}],known:[]}
await library.publish(plan,()=>{})
const keyPath='/songs/1/arrangements/2/keys'
assert.deepEqual(writes,[keyPath,keyPath+'/5/attachments',keyPath+'/5/attachments'])
await assert.rejects(library.publish(plan,()=>{}),/key list changed/)
plan.keyID='5'
await assert.rejects(library.publish(plan,()=>{}),/matching file/)
assert.equal(writes.length,3)
plan.files=[{name:'Other.pdf'}]
await library.publish(plan,()=>{})
assert.equal(writes[3],keyPath+'/5/attachments')
const wordPlan={...plan,files:[{name:'Band.docx',word:'<document/>',footer:''}]}
await library.publish(wordPlan,()=>{})
assert.equal(attachments.at(-1).attributes.filename,'Band.docx')
attachments.at(-1).attributes.filename='Existing chart.DOCX'
await library.publish(wordPlan,()=>{})
assert.equal(writes.length,5)
const interrupted=services(async m=>{if(m.op==='upload')throw Error('Offline');return {data:m.path.endsWith('/keys')?[{id:'5',attributes:{starting_key:'Bb'}}]:[]}})
await assert.rejects(interrupted.publish(plan,()=>{}),/Offline/)
console.log('Services key creation, reuse, paired attachments, duplicate guards and interrupted upload passed.')

const phraseChart={...base('Pairs'),parts:Array.from({length:12},(_,i)=>({
  name:'Chorus '+(i+1),body:['First','Second','Third','Fourth'].map(t=>'[| C]'+t).join('\n')
}))}
const phraseRows=chart=>layout(chart).flat().map(row=>row.runs.map(v=>v.t).filter(t=>/^(First|Second|Third|Fourth)/.test(t))).filter(row=>row.length)
assert.deepEqual(phraseRows({...phraseChart,parts:phraseChart.parts.slice(0,1)}),[['First'],['Second'],['Third'],['Fourth']])
assert.equal(layout(phraseChart).mode,'Compact spacing')
assert.deepEqual(phraseRows(phraseChart).slice(0,3),[['First','Second'],['Third','Fourth'],['First','Second']])
phraseChart.parts[0].body=phraseChart.parts[0].body.replace('First','First '+'x'.repeat(54))
assert.deepEqual(phraseRows(phraseChart).slice(1,3),[['Second'],['Third','Fourth']])
console.log('Compact layout respects original lyric pairs when the first pair is too wide.')

const manualPairs={...phraseChart,parts:phraseChart.parts.slice(1,3).map(p=>({...p}))}
manualPairs.parts[0].squeeze=true
for(const guitar of [false,true]){
  const pages=layout(manualPairs,guitar)
  assert.deepEqual(pages.squeezed,[0,1])
  assert.equal(pages.mode,'')
}
assert.deepEqual(phraseRows(manualPairs).slice(2),[['First','Second'],['Third','Fourth']])
manualPairs.parts[0].squeeze=false
assert.equal(phraseRows(manualPairs).length,8)
assert.deepEqual(phraseRows(phraseChart).slice(3,6),[['First'],['Second'],['Third','Fourth']])
const matching={...manualPairs,parts:[
  {name:'Intro',body:'[| C] [| G]'},
  {...manualPairs.parts[0],name:'Verse 1',squeeze:true},
  {...manualPairs.parts[0],name:'Chorus 1',squeeze:true},
  {...manualPairs.parts[1],name:'Pre-Chorus 1'},
  {...manualPairs.parts[1],name:'Verse 2'},
  {...manualPairs.parts[1],name:'Chorus 2'}
]}
for(const chorusSpace of [true,false]){
  const pages=layout({...matching,chorusSpace})
  assert.deepEqual(pages.squeezed,[1,2,4,5])
  const rows=pages[0].filter(r=>r.section!=null)
  assert.equal(rows[1].y-rows[0].y,14+7)
  assert.equal(rows[2].y-rows[1].y,4*14+7+(chorusSpace?14:0))
}
const squeezedChorus={...base('Spacing'),parts:[
  lineGroup('Verse 1',2),matching.parts[2],{name:'Turnaround 1',body:'[| A][| D]'}
]}
for(const acoustic of [false,true]){
  for(const chorusSpace of [false,true]){
    const pages=layout({...squeezedChorus,chorusSpace},acoustic)
    assert.deepEqual(pages.squeezed,[1])
    const rows=pages[0].filter(r=>r.section!=null)
    for(const i of [1,2])assert.equal(rows[i].y-rows[i-1].y,4*14+23+(chorusSpace?14:0))
  }
}
assert.equal(sectionKind('Pre-Chorus 2'),sectionKind('Pre Chorus 1'))
assert.notEqual(sectionKind('Chorus 1'),sectionKind('Pre-Chorus 1'))
console.log('Matching phrase pairs, linked section types and compact chorus spacing passed.')

const listenPage=fs.readFileSync('listen.html','utf8')
const controls=new Map()
const playerContext={document:{hidden:false,getElementById(id){
  if(!controls.has(id))controls.set(id,{style:{},setAttribute(){}})
  return controls.get(id)
}},setTimeout(){},clearTimeout(){},performance:{now:()=>1000}}
const playback=vm.runInNewContext(listenPage.split('<script>')[1].split('</script>')[0]+`
let time=20,started=false
player={getDuration:()=>120,getCurrentTime:()=>time,seekTo:n=>time=n,playVideo:()=>started=true,pauseVideo:()=>started=false}
tick()
setMode('loop')
const initial=[left,right]
move('a',10)
move('b',42)
playing=true
time=42
tick()
const restart=time
el('seek').onchange({target:{value:90}})
const outside=[mode,time]
setMode('repeat')
stateChanged({data:0})
const repeat=[time,started]
document.hidden=true
stateChanged({data:1})
JSON.stringify([initial,restart,outside,repeat,started])`,playerContext)
assert.deepEqual(JSON.parse(playback),[[20,35],10,['',90],[0,true],true])
const delayedSeek=vm.runInNewContext(`
player.seekTo=()=>{}
dockControl('seek',{id:1,time:73})
tick()
const first=+el('seek').value
dockControl('seek',{id:2,time:36})
time=73
tick()
const second=+el('seek').value
time=36.2
tick()
JSON.stringify([first,second,+el('seek').value,seekId])`,playerContext)
assert.deepEqual(JSON.parse(delayedSeek),[73,36,36.2,2])
console.log('Listen loop handles, seeking, repeat and covered playback passed.')

const removed={k:'order',i:2,part:{name:'Outro',body:'[| C]',page:false}}
const earlierRemoval={k:'parts',i:0,part:{body:'[| C]',name:'Outro',bold:false}}
const variants=[{bold:true},{page:true},{body:'[| G]'},{body:'[| C]  '},{name:'Ending'},{emphasis:{0:{typed:[1]}}}].map(fields=>({...removed,part:{...removed.part,...fields}}))
assert.deepEqual(uniqueUnused([removed,earlierRemoval,...variants]),[removed,...variants])
console.log('Unused keeps the latest duplicate and distinct section edits.')

{
  const part={name:'Verse 1',body:'^1 Solo\n[[| Dm7     | F#maj7#11]]One\n[| G]Two',emphasis:{1:{typed:[1,3]}}}
  const chart={...base('Test'),key:'D',from:'D',capo:5,parts:[part],showTones:false}
  const runs=guitar=>layout(chart,guitar).flat().flatMap(row=>row.runs.map(r=>r.t))
  const band=runs(false),initial=runs(true)
  assert.ok(initial.includes('Am7')&&initial.includes('C#maj7#11'))
  setAcousticEdit(part,'A',{body:'[[| Dm7          | F#maj7#11]]One\n[| G]Two',emphasis:{0:{typed:[1,3]}},bold:true})
  assert.deepEqual(runs(false),band)
  assert.ok(!runs(true).includes('Solo')&&runs(true).includes('C#maj7#11'))
  assert.equal(acousticSection(part,'B').body,part.body)
  const next={...part,body:part.body.replace('Two','Changed')}
  retainAcousticEdits(part,next)
  assert.ok(acousticSection(clone(next),'A').body.endsWith('Changed'))
  const halves=[{body:next.body.split('\n').slice(0,2).join('\n')},{body:'[| G]Changed'}]
  splitAcousticEdits(next,halves)
  assert.ok(acousticSection(halves[0],'A').body.startsWith('[['))
  assert.equal(acousticSection(halves[1],'A').body,'[| G]Changed')
  const extra={body:next.body+'\n[| D]Three'}
  retainAcousticEdits(next,extra)
  assert.equal(acousticSection(extra,'A').body,acousticSection(next,'A').body)
  resetAcoustic(part,'A')
  assert.deepEqual(runs(true),initial)
}

{
  const parts=[lineGroup('Verse 1',11),lineGroup('Chorus 2',6),lineGroup('Bridge',8)]
  for(const acoustic of [false,true]){
    const pages=layout({...base('Fill page one'),parts},acoustic)
    assert.equal(pages.length,2)
    assert.deepEqual(pages[0].filter(r=>r.section!=null).map(r=>r.section),[0,1])
    const part={name:'Intro',body:'^1 Solo\n[[| C     | G]]',emphasis:{1:{cues:{0:{offset:65,plain:true,italic:true,underline:true}}}}}
    const runs=layout({...base('Free cue'),parts:[part]},acoustic)[0].flatMap(r=>r.runs)
    const cue=runs.find(r=>r.t==='Solo')
    assert.deepEqual([cue.b,cue.i,cue.u],[false,true,true])
    assert.equal(cue.x+width(cue.t)/2,runs.find(r=>r.t==='|').x+65)
  }
}
{
  const parts=[lineGroup('Verse 1',14),lineGroup('Chorus 2',2),lineGroup('Bridge',2),lineGroup('Ending',8)]
  const pages=layout({...base('Balance'),parts})
  assert.deepEqual(pages[0].filter(r=>r.section!=null).map(r=>r.section),[0,1])
}

{
  const highRow=[item(7,91,'VERSE'),item(8,59.7,'Bm'),item(76,59.7,'A/C'),item(88,58,'\ue262'),
    item(105,59.7,'D'),item(206,59.7,'A'),item(7,190,'G')]
  for(const y of [141,156])highRow.push(item(16,y,'First'),item(105,y,'second'),item(206,y,'third'))
  const paths=staff.filter(p=>p.x<300).concat(staff.filter(p=>!p.x).map(p=>({...p,y:p.y+101})))
  const song=readLead([highRow],[paths],'Example-lead-D.pdf')
  assert.deepEqual(song.parts.map(p=>p.name),['Verse 1','Verse 2'])
  for(const part of song.parts)assert.deepEqual([...part.body.matchAll(token)].map(m=>m[1]),['| Bm','A/C#','| D','| A','| G'])
}
{
  const items=[item(4,68,'VERSE'),item(6,85,'Em'),item(76,85,'D/F#'),item(103,85,'G')]
  const beams=[10,34,55,77].map(x=>({x,y:105,n:16,w:15,h:4}))
  const parse=paths=>readLead([items],[[...staff,...paths]],'Test-lead-G.pdf').parts[0].body
  assert.ok(parse(beams).startsWith('[| Em][/][/][D/F#][| G]'))
  assert.ok(!parse(beams.slice(1)).includes('[/]'))
  assert.ok(parse([...beams.slice(1),{x:7,y:110,n:105}]).includes('[/][/]'))
}
{
  const pair={...base('Test'),from:'D',key:'D',parts:[{name:'Verse 1',body:'First sample line\n[| A]last'}]}
  const chart={...base('Test'),parts:[{name:'Intro',body:'[| C][| G]'},
    {name:'Verse 1',body:'[| C]First [G/B]sample line\n[| G]last'}]}
  assert.equal(useLineGuide(pair,{...chart,title:'Different'}),0)
  assert.equal(pair.parts.length,1)
  useLineGuide(pair,chart)
  assert.equal(pair.parts[0].body,'[| D][| A]')
  assert.equal(pair.parts[1].body,'[| D]First [A/C#]sample line\n[| A]last')
  assert.ok(pair.parts.every(p=>p.chordReview))
  for(const guitar of [true,false])assert.ok(!JSON.stringify(layout(pair,guitar)).includes('Check the timing'))
  const good={body:'[| D][| D][A/C#][| G]'}
  checkChordGuide(good,'[D][A/Db][G2]')
  assert.ok(!good.chordReview)
  checkChordGuide(good,'[D]different lyrics [F]')
  assert.ok(good.chordReview)
  assert.equal(good.body,'[| D][| D][A/C#][| G]')
}
{
  const first={name:'Bridge 1',body:'^Start\n[[| C]]First',emphasis:{1:{lyrics:[0]}},squeeze:true}
  const second={name:'Bridge 2',body:'^Solo\n[[| G]]Next',emphasis:{1:{typed:[1]}},page:true,route:{repeat:true}}
  setAcousticEdit(first,'A',{body:'^Start\n[[| C    ]]First',emphasis:first.emphasis})
  setAcousticEdit(second,'A',{body:'^Solo\n[[| G      ]]Next',emphasis:second.emphasis})
  const merged=mergeSections(first,second)
  assert.equal(merged.name,'Bridge 1')
  assert.equal(merged.body,first.body+'\n'+second.body)
  assert.ok(merged.squeeze&&!merged.page&&!merged.route)
  assert.deepEqual(merged.emphasis,{1:{lyrics:[0]},3:{typed:[1]}})
  const guitar=acousticSection(merged,'A')
  assert.equal(guitar.body,'^Start\n[[| C    ]]First\n^Solo\n[[| G      ]]Next')
  assert.deepEqual(guitar.emphasis,merged.emphasis)
  assert.deepEqual(guitar.localLines,[1,3])
  for(const acoustic of [true,false]){
    const rows=layout({...base('Test'),capo:3,parts:[merged]},acoustic).flat()
    assert.equal(rows.filter(r=>r.section!=null).length,1)
    const text=rows.flatMap(r=>r.runs.map(t=>t.t)).join(' ')
    assert.match(text,/Bridge 1:/)
    assert.doesNotMatch(text,/Bridge 2:/)
  }
}
assert.deepEqual(['c','Am','Gsus / / G','d/f#','B♭2','f g'].map(quickBar),
  ['| C','| Am','| Gsus  /  /  G','| D/F#','| Bb2','| F      G'])
for(const text of ['','/ / G','C | F','Hello','C something'])assert.equal(quickBar(text),null)
{
  const hits=[]
  const ctx=vm.createContext({$:id=>({click:()=>hits.push(id),focus(){}})})
  vm.runInContext(fs.readFileSync('editor.js','utf8'),ctx)
  const chord={matches:()=>true,value:'G',selectionStart:0,selectionEnd:1}
  for(const [key,action] of Object.entries({',':'ring','.':'ring','[':'stop',']':'stop',l:'addLine',m:'addBar','2':'hold',s:'split',r:'repeatBars',Backspace:'cutChord',Delete:'cutChord'})){
    ctx.editorShortcut({key,target:chord,preventDefault(){}})
    assert.equal(hits.pop(),action)
    ctx.editorShortcut({key,target:{isContentEditable:true}})
    ctx.editorShortcut({key,target:{...chord,selectionStart:1}})
    assert.equal(hits.length,0)
  }
}
assert.equal(quickBar('B//D'),'| B  /  /  D')
assert.equal(quickBar('Gsus//G'),'| Gsus  /  /  G')
assert.equal(quickBar('Bm//C'),'| Bm  /  /  C')
assert.equal(quickBar('A////A/C#'),'| A  /  /  /  /  A/C#')
assert.equal(quickBar('Bm/'),'| Bm  /')
assert.equal(quickBar('A/C#'),'| A/C#')
for(const entry of ['B/D#/E///','Bm//C','A////A/C#','Gsus / / G','Dm7','F#maj7#11','A/C#','Bbadd9','Gdim','Caug','Cno3']){
  for(let i=1;i<=entry.length;i++)assert.ok(validChordInput(entry.slice(0,i)),entry.slice(0,i))
}
for(const bad of ['H','Ch','G / / H','G/H','1','Q7','A////X'])assert.equal(validChordInput(bad),false,bad)
assert.deepEqual(measureTokens('B/D#/E///'),['B/D#','/','E','/','/','/'])
assert.deepEqual(measureTokens('b/d#/e/g#///'),['B/D#','/','E/G#','/','/','/'])
assert.deepEqual(measureTokens('A / C#'),['A','/','C#'])
assert.deepEqual(measureTokens('A/Em'),['A','/','Em'])
assert.equal(beatError('6/8',measureTokens('B/D#/E///').length),'')
assert.equal(beatError('4/4',measureTokens('Bm//C').length),'')
assert.match(beatError('4/4',measureTokens('Bm///C').length),/5 beats/)
assert.match(beatError('3/4',4),/4 beats/)
{
  const part={name:'Intro',body:'[[| D  /  /  F#]]',emphasis:{0:{symbols:[4],customMeasures:[0]}}}
  const chart={...base('Beats'),key:'D',from:'D',parts:[part]}
  const notes=layout(chart).flat().flatMap(r=>r.runs).filter(r=>['D','/','F#'].includes(r.t))
  assert.deepEqual(notes.map(r=>[r.t,r.b]),[['D',false],['/',false],['/',false],['F#',true]])
  const line=makeLine({chords:'| D  /  /  F#',emphasis:part.emphasis[0]})
  assert.ok(line.symbols[0].freeMeter)
  assert.ok(line.symbols[4].bold)
}
{
  const a=editorLine('| C / / F#'),b=editorLine('| A G')
  a.lyrics='One two three'
  b.lyrics='Four five'
  const old=draft
  draft=[a,b]
  const from={l:a,notes:[a.symbols[1]]},to={l:a,notes:[a.symbols[4]]}
  assert.deepEqual(selectionRange(to,from).flatMap(t=>t.notes.map(n=>n.name)),['C','/','/','F#'])
  assert.equal(selectionRange(wordTargets(a)[1],wordTargets(b)[0]).length,3)
  draft=old
}
{
  const bar=[run(0,'| Bm'),run(131,'/'),run(143,'/'),run(156,'A/C#')]
  distributeSlashes(bar)
  assert.deepEqual(bar.map(t=>t.x),[0,60,108,156])
  const rows=[100,184].flatMap(y=>[y,y+4.55].map(y=>({x:30,y,n:6,w:200,h:0})))
  const labels=[['Instrumental',30,65],['Bm',30,85],['Bridge',30,162],['G',30,155],['D',150,155]]
  const page=labels.map(([s,x,y])=>({s,x,y,w:10,h:10}))
  const parts=readLead([page],[rows],'Test-lead-D.pdf').parts
  assert.equal(parts[0].body,'[| Bm]')
  assert.equal(parts[1].body,'[| G][D]')
}

{
  const first={name:'Chorus 1'},second={name:'Chorus 2'},copy=clone(first)
  const chart={parts:[first,copy,second,{name:'Last Chorus',route:{target:'Chorus 2'}}],order:[{name:'Bridge 1'},{name:'Bridge 1'}]}
  numberChart(chart)
  assert.equal(copy.name,'Chorus 2')
  assert.equal(second.name,'Chorus 3')
  assert.equal(chart.parts.at(-1).route.target,'Chorus 3')
  chart.parts.push(...chart.parts.splice(1,1))
  numberChart(chart)
  assert.equal(copy.name,'Chorus 3')
  assert.equal(second.name,'Chorus 2')
  assert.equal(chart.parts[2].name,'Last Chorus')
  assert.equal(chart.parts[2].route.target,'Chorus 2')
  assert.deepEqual(chart.order.map(p=>p.name),['Bridge 1','Bridge 2'])
  assert.ok(heading.test('BRIDGE 1C'))
  assert.equal(followLyricLines('[| D]Sun [| A]rise','Sun-[A]rise'),'[| D]Sun-[| A]rise')
}

{
  const {generateKeyPairSync,sign}=await import('node:crypto')
  const {default:verify}=await import('./windows/verify.js')
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  const key=publicKey.export({format:'jwk'}).x
  const version='1.0.42',sha256='a'.repeat(64)
  const signature=sign(null,Buffer.from(version+' '+sha256),privateKey).toString('base64')
  verify({version,sha256,signature},key)
  assert.throws(()=>verify({version:'1.0.43',sha256,signature},key))
  assert.throws(()=>verify({version,sha256:'b'.repeat(64),signature},key))
}

{
  const ctx=vm.createContext({})
  vm.runInContext(fs.readFileSync('folders.js','utf8'),ctx)
  const services=['Early','Late'].map(name=>({name,date:'Sunday',also:true}))
  const groups=ctx.folderGroups(services)
  assert.deepEqual(Array.from(groups,g=>g.name),['Early Sunday','Late Sunday','Acoustic Versions Sunday'])
  assert.deepEqual(Array.from(groups,g=>g.services.length),[1,1,2])
  services[0].also=false
  assert.equal(ctx.folderGroups(services)[2].services[0],services[1])
  services[1].also=false
  assert.equal(ctx.folderGroups(services).length,2)
  const spread=pieces=>Array.from(ctx.folderSpreads(pieces))
  assert.deepEqual(spread([[1],[2,3],[4],[5],[6]]),[null,1,2,3,4,5,null,6])
  assert.throws(()=>spread([[1,2,3]]))
  const item={attributes:{title:'Example',key_name:'A'},relationships:{key:{data:{id:'2'}}}}
  const file=(filename,id)=>({attributes:{filename},relationships:{attachable:{data:{type:'Key',id}}}})
  const [row]=ctx.folderItems([item],[file('Wrong (BAND).pdf','1'),file('Right (BAND).pdf','2'),file('G (Acoustic).pdf','2')])
  const doc=file('Chart (BAND).docx','2')
  assert.equal(ctx.folderItems([item],[row.band,doc],true)[0].band,doc)
  assert.equal(ctx.folderItems([item],[row.band,doc])[0].band,row.band)
  assert.equal(row.options.length,2)
  assert.equal(row.band.attributes.filename,'Right (BAND).pdf')
  assert.equal(row.acoustic.attributes.filename,'G (Acoustic).pdf')
  assert.equal(ctx.acousticPDF(row),row.acoustic)
  assert.equal(ctx.acousticPDF({...row,acoustic:null}),row.band)
  row.overrideAcoustic=true
  assert.equal(ctx.acousticPDF(row),undefined)
  row.chosenAcoustic=row.band
  assert.equal(ctx.acousticPDF(row),row.band)
  row.overrideAcoustic=false
  assert.equal(ctx.acousticPDF(row),row.acoustic)
}

{
  const ctx=vm.createContext({TextEncoder,btoa,crypto:{randomUUID:()=> 'test-id'},
    document:{createElement:()=>({getContext:()=>({measureText:s=>({width:s.length*43})})})}})
  vm.runInContext(fs.readFileSync('presenter.js','utf8'),ctx)
  assert.equal(ctx.slideLyrics('A-men  hal-le-lu-jah'),'Amen hallelujah')
  const groups=ctx.proChart(['Title','4/4 100 BPM','| A','1.   A-men','Interlude: | G','| D','Chorus 1: Hello','(REPEAT CHORUS 1)'].map(text=>({text})))
  assert.deepEqual(Array.from(groups,g=>g.lines.join(' ')),['Amen','','Hello','Hello'])
  const slides=ctx.proBreaks(groups)
  assert.equal(slides[0].name,'Opening')
  assert.equal(slides.at(-1).name,'Closing')
  assert.equal(slides[2].slides[0].length,0)
  const reading=ctx.proReading([{text:'Leader: Welcome.'},{text:'Together.'},{text:'All: We are ready.'}])
  assert.equal(reading.length,2)
  assert.equal(reading[1].role,'Congregation')
  const result=ctx.proBreaks(reading)
  assert.equal(result[1].slides.length,1)
  const data=Buffer.from(ctx.proFile('Test',result),'base64')
  assert(data.includes('CMGSans-MediumItalic')&&data.includes('CMGSans-ExtraBold'))
  assert(!data.includes('Leader: Welcome'))
  Object.assign(ctx,{sectionKind,window:ctx,setTimeout,clearTimeout,setImmediate})
  vm.runInContext(fs.readFileSync('vendor/pptxgen.bundle.js','utf8'),ctx)
  const pptx=await ctx.powerPointFile(ctx.exportGroups(ctx.reviewRows(result)))
  const zip=await ctx.JSZip.loadAsync(pptx,{base64:true})
  const xml=path=>zip.file('ppt/'+path+'.xml').async('string')
  assert.match(await xml('slideLayouts/slideLayout2'),/val="000000"/)
  for(const i of [1,4])assert.doesNotMatch(await xml('slides/slide'+i),/<p:sp>|<p:bg>/)
  const leader=await xml('slides/slide2')
  assert.doesNotMatch(leader,/<p:bg>/)
  assert.match(leader,/wrap="none"/)
  const wrapped=[{name:'Verse',text:'First second\nThird',projected:'First \nsecond\nThird'}]
  const groups3=ctx.exportGroups(wrapped)
  assert.deepEqual(Array.from(groups3[0].slides[0]),['First','second','Third'])
  const pro=Buffer.from(ctx.proFile('Test',groups3),'base64')
  assert(pro.includes(['First','second','Third'].join('\\\n')))
  const deck=await ctx.JSZip.loadAsync(await ctx.powerPointFile(groups3),{base64:true})
  const body=await deck.file('ppt/slides/slide1.xml').async('string')
  assert.deepEqual(Array.from(body.matchAll(/<a:t>(.*?)<\/a:t>/g),m=>m[1]),['First','second','Third'])
  ctx.splitPhrase(wrapped,wrapped[0])
  assert.equal(wrapped.length,2)
  assert.equal(wrapped[1].text,'Third')
  assert.match(leader,/<a:noFill.*i="1".*LEADER:.*Welcome\./s)
  assert.match(await xml('slides/slide3'),/b="1".*CONGREGATION:.*We are ready\./s)

}

{
  const ctx=vm.createContext({})
  for(const file of ['presenter.js','folders.js'])vm.runInContext(fs.readFileSync(file,'utf8'),ctx)
  const items=['Ch','orus 1',':',' ','No','el',' ','I','n',' ','winter','’','s'].map((s,i)=>({s,x:i*10,w:10,h:12}))
  assert.equal(ctx.proPDFRow(items).text,'Chorus 1: Noel In winter’s')
  assert.equal(ctx.proPDFRow([{s:'Keep',x:0,w:30,h:12},{s:'space',x:33,w:40,h:12}]).text,'Keep space')
  assert.equal(ctx.slideLyrics('hal—le-lu-jah'),'hallelujah')
  const rows=ctx.proReading(['Introduction','Responsive Reading','(Worship Sourcebook)','Hello','Together'].map(text=>({text,bold:text==='Together'})))
  assert.equal(rows[0].lines[0],'Hello')
  assert.equal(rows.length,2)
  assert(ctx.detectReading([{text:'Leader: Hello'},{text:'All: Welcome'}]))
  assert(ctx.detectReading([{text:'A longer opening line'},{text:'A group response here',bold:true},{text:'A new speaker now'}]))
  assert(!ctx.detectReading([{text:'| C | G'}],'Reading'))
  const requested=[]
  ctx.webkit={messageHandlers:{planning:{postMessage:async m=>{
    requested.push(m.path)
    return [{text:m.op==='folderWord'?'Leader: Welcome':'| C | G'}]
  }}}}
  const plan={path:'/plan'},row={band:{id:'1',attributes:{filename:'test.docx'}}}
  const first=ctx.presentationSource(plan,row)
  assert.equal(ctx.presentationSource(plan,row),first)
  row.band={id:'2',attributes:{filename:'test.pdf'}}
  const second=ctx.presentationSource(plan,row)
  assert.equal(ctx.slideTypeLabel((await second).reading,true),'Auto · Song')
  assert.equal(ctx.slideTypeLabel((await first).reading,true),'Auto · Responsive Reading')
  assert.equal(ctx.presentationSource(plan,row),second)
  assert.equal(requested.length,2)
  assert.equal(ctx.slideLyrics('new born'),'newborn')
  assert.deepEqual(Array.from(ctx.songPhrase('Take this path and walk with me')),['Take this path','And walk with me'])
  ctx.sectionKind=name=>name.replace(/ [0-9]+$/,'')
  const slides=ctx.reviewRows(['Chorus 1','Verse 1','Chorus 2'].map(name=>({name,slides:[['One two three four','Five six seven eight'],['Next']]})))
  const repeats=ctx.reviewRows(['chorus 1','verse 1','chorus 2','chorus 3','chorus 4'].map((name,i)=>({
    name,slides:i===2?[['Other'],['One two','Three four']]:[[i===3?'One two three more today':'One two three four']]
  })))
  const original=repeats[0].text
  repeats[0].text='One\ntwo three four'
  ctx.syncPhraseBreaks(repeats,repeats[0],original)
  assert.deepEqual(Array.from(repeats,r=>r.text),['One\ntwo three four',original,'Other','One\ntwo Three four','One two three more today','One\ntwo three four'])
  repeats[0].text='One two\nthree more'
  ctx.syncPhraseBreaks(repeats,repeats[0],original)
  assert.equal(repeats[4].text,'One two three more today')
  const verses=ctx.reviewRows(['Walk with me at dawn','Follow me at dusk','Sing a melody','Sing another song today'].map((text,i)=>({name:'verse '+(i+1),slides:[[text]]})))
  verses[0].text='Walk with me\nat dawn'
  ctx.syncPhraseBreaks(verses,verses[0],'Walk with me at dawn')
  assert.equal(verses[1].text,'Follow me\nat dusk')
  assert.equal(verses[2].text,'Sing a melody')
  assert.equal(verses[3].text,'Sing another song today')
  assert.equal(ctx.matchBreaks('Walk with me\n\nat dawn','Follow me at dusk'),'Follow me\n\nat dusk')
  const sequence=ctx.reviewRows([1,2,3].map(i=>({name:'Chorus '+i,slides:[['First phrase','Second phrase']]})))
  ctx.splitPhrase(sequence,sequence[1])
  assert.deepEqual(Array.from(sequence,r=>r.name),['Chorus 1','Chorus 2','Chorus 2','Chorus 3','Chorus 3'])
  assert.equal(sequence[0].text,'First phrase\nSecond phrase')
  ctx.splitPhrase(slides,slides[0])
  assert.deepEqual(Array.from(ctx.exportGroups(slides),g=>g.slides.length),[3,2,3])
  const spoken=ctx.reviewRows([{name:'Leader',role:'Leader',slides:[['First'],['Second'],['Third']]}])
  spoken[1].role=spoken[2].role='Congregation'
  const output=ctx.exportGroups(spoken)
  assert.equal(output[0].slides[0][0],'LEADER:')
  assert.equal(output[1].slides[0][0],'CONGREGATION:')
  assert.equal(output[1].slides[1][0],'Third')
}
