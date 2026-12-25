// The permanent timeline is independent of the undo stack. Old pages are immutable
// encrypted objects. The pointer to a page is published only by a successful CAS.
function emptyJournal(){return {entries:[],older:'',count:0}}
let journal=emptyJournal(),displayed=30,fetchingHistory=false
const olderPages=new Map()
function validJournal(book){
 const text=(v,l)=>typeof v==='string'&&v.length<=l
 return book&&Number.isSafeInteger(book.count)&&book.count>=0&&Array.isArray(book.entries)
  &&book.entries.length<=book.count&&(book.count===0||book.entries.length>0)
  &&(book.count===book.entries.length?book.older==='':/^[0-9a-f]{32}$/.test(book.older))
  &&book.entries.every(r=>r&&text(r.id,60)&&text(r.title,380)&&Number.isSafeInteger(r.at)
   &&Number.isFinite(r.from)&&Number.isFinite(r.to)&&Array.isArray(r.lines)&&r.lines.every(
    line=>Array.isArray(line)&&line.length===3&&line.every(cell=>text(cell,1000))))
}
function describeChange(change,next,photos){
 const lines=[],dataBefore=change.prev
 const add=(name,a,b)=>{if(a!==b)lines.push([name,String(a),String(b)])}
 add('全屋定制单价',cash(dataBefore.rate)+'/㎡',cash(next.rate)+'/㎡')
 add('备用金比例',fmt(dataBefore.reserve)+'%',fmt(next.reserve)+'%')
 const captions={n:'名称',u:'单位',t:'说明',p:'单价',q:'数量',g:'分类',w:'宽度',h:'高度',on:'计入省钱清单',price:'替代单价',count:'采用数量',extra:'额外费用'}
 function field(key,x,item,group){
  if(key==='on')return x?'已勾选':'未勾选'
  if(key==='g')return findGroup(x)?.name||String(x)
  if(x==null||x==='')return '—'
  if(['price','p','extra'].includes(key))return cash(x)
  if(key==='w'||key==='h')return fmt(x)+' 米'
  if(key==='q')return fmt(x)+' '+(group==='cabs'?'组':item.u)
  return String(x)
 }
 for(const group of ['items','cabs','deals']){
  const old=new Map(dataBefore[group].map(x=>[x.id,x]))
  const now=new Map(next[group].map(x=>[x.id,x]))
  for(const key of new Set([...old.keys(),...now.keys()])){
   const a=old.get(key),b=now.get(key)
   if(JSON.stringify(a)===JSON.stringify(b))continue
   const name=(b||a).n
   for(const [prop,label] of Object.entries(captions)){
    if(a?.[prop]===b?.[prop])continue
    const prev=a?field(prop,a[prop],a,group):'—'
    const next=b?field(prop,b[prop],b,group):'—'
    add(name+' · '+label,prev,next)
   }
  }
  if(old.size===now.size&&Array.from(old.keys()).every(id=>now.has(id))&&
    [...old.keys()].join(',')!==[...now.keys()].join(',')){
   add(({items:'施工项目',cabs:'定制柜体',deals:'省钱清单'})[group]+'顺序','原顺序','已调整')
  }
 }
 const oldImages=new Map(change.photos.map(p=>[p.id,p]))
 const newImages=new Map(photos.map(p=>[p.id,p]))
 for(const id of new Set([...oldImages.keys(),...newImages.keys()])){
  const a=oldImages.get(id),b=newImages.get(id)
  if(a?.ref===b?.ref)continue
  const name=(b||a).name
  const base=originals.has(id)?'初始图片':'无'
  const caption=p=>p?p.room+' · '+p.name:base
  add('设计图 · '+name,caption(a),a&&b&&caption(a)===caption(b)?'换为另一张图片':caption(b))
 }
 return {id:change.id||String(change.at),at:change.at,title:change.title,from:change.from,to:change.to,lines}
}
function journalOf(state){
 if(state.journal)return state.journal
 const entries=state.changes.map((c,i)=>{
  const newer=state.changes[i-1]
  return describeChange(c,newer?newer.prev:state.data,newer?newer.photos:state.album)
 })
 return {entries,count:entries.length,older:''}
}
function appendChange(change,next,photos){
 const entry=describeChange(change,next,photos)
 return {entries:[entry,...journal.entries],older:journal.older,count:journal.count+1}
}
async function sendState(version,state){
 let book=state.journal
 while(book.entries.length>60||(book.entries.length>1&&new Blob([JSON.stringify(book)]).size>65536)){
  const offset=Math.max(1,book.entries.length-30)
  const page={count:book.count-offset,older:book.older,entries:book.entries.slice(offset)}
  const pointer=await store.upload(new Blob([JSON.stringify(page)]))
  olderPages.set(pointer,page)
  book={entries:book.entries.slice(0,offset),older:pointer,count:book.count}
  state.journal=book
 }
 return store.save(version,state)
}
function loadedBook(book){
 const entries=[...book.entries],seen=new Set()
 while(book.older&&!seen.has(book.older)&&olderPages.has(book.older)){
  seen.add(book.older);book=olderPages.get(book.older);entries.push(...book.entries)
 }
 return {entries,older:book.older}
}
async function historyThrough(book,n){
 let page=book
 const seen=new Set()
 while(page.older&&book.count-page.count+page.entries.length<n){
  const ref=page.older
  if(seen.has(ref))throw Error('loop')
  seen.add(ref)
  const count=page.count-page.entries.length
  let older=olderPages.get(ref)
  if(!older){
   older=JSON.parse(new TextDecoder().decode(await store.file(ref)))
   if(!validJournal(older)||older.count!==count||!older.entries.length)throw Error('history')
   olderPages.set(ref,older)
  }
  page=older
 }
 return loadedBook(book).entries
}
function timeLabel(ms){
 const d=new Date(ms),pad=n=>String(n).padStart(2,'0')
 return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds())
}
async function moreHistory(exportAll=false){
 if(fetchingHistory)return
 fetchingHistory=true
 const book=journal,button=$('[data-do="'+(exportAll?'csv':'earlier')+'"]')
 if(button){button.disabled=true;button.textContent='读取中…'}
 try{
  const limit=exportAll?book.count:Math.min(book.count,Math.min(loadedBook(book).entries.length,displayed)+30)
  const entries=await historyThrough(book,limit)
  if(exportAll){
   if(entries.length!==book.count)throw Error('incomplete')
   const rows=[['序号','修改时间','操作','总额修改前（元）','总额修改后（元）','字段','原值','新值']]
   entries.forEach((r,i)=>{
    for(const line of (r.lines.length?r.lines:[['无字段变化','','']]))rows.push([book.count-i,timeLabel(r.at),r.title,r.from,r.to,...line])
   })
   const cell=x=>'"'+String(x).replace(/^\s*[=+@\-\t\r]/,s=>"'"+s).replaceAll('"','""')+'"'
   const csv='\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')
   const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
   saveURL(url,'装修手账-全部修改记录-'+timeLabel(Date.now()).slice(0,10)+'.csv')
   setTimeout(()=>URL.revokeObjectURL(url),12000)
  }else if(book===journal){
   displayed=limit
   if(tab===3)render()
  }
 }catch{notify('较早的记录暂时无法读取，请联网重试',true)}
 finally{
  fetchingHistory=false
  if(button?.isConnected){button.disabled=false;button.textContent=exportAll?'导出全部':'查看更多记录'}
 }
}

function records(){
 const current=loadedBook(journal).entries.slice(0,displayed)
 const count=journal.count
 const blocks=current.map((c,i)=>{
  const rows=c.lines.map(([label,from,to])=>`<li><b>${esc(label)}</b><p><span>${esc(from)}</span>${icon('ArrowRight',14)}<strong>${esc(to)}</strong></p></li>`).join('')
  return `<details class="entry"><summary class="record"><div><small>第 ${count-i} 条　·　${timeLabel(c.at)}</small><b>${esc(c.title)}</b></div>
   <span class="move">${cash(c.from)} → ${cash(c.to)}</span>
   <span class="delta">${c.to===c.from?'总额不变':signed(round(c.to-c.from,2))}${icon('ChevronRight',16)}</span></summary>
   ${rows?'<ul class="fields">'+rows+'</ul>':'<p class="note">已保存，内容没有变化。</p>'}</details>`
 }).join('')
 return `<section class="paper mainpaper history">
 <div class="sectop"><h1>修改记录</h1><span class="count">共 ${count} 条</span>${count?act('csv',icon('Download',16)+'导出全部','add'):''}</div>
 ${count?`<p class="note muted">点开记录查看改动前后。撤销和重置也会留在这里。</p>
 ${changes.length?`<div class="lastchange"><span>可撤销 · ${esc(changes[0].title)}</span>${act('undo',icon('Undo2',15)+'撤销','add')}</div>`:''}
 ${blocks}${count>current.length?act('earlier','查看更多记录 · 还剩 '+(count-current.length)+' 条','earlier second'):'<p class="historyend">已显示全部 '+count+' 条记录</p>'}`:
 `<div class="empty">${icon('History',32)}<b>${ok&&ready?'还没有修改记录':'本机暂无修改记录'}</b><span>${ok&&ready?'保存预算、勾选省钱项或更换图片后，可在这里查看。':'连上云端后，会自动更新共享记录。'}</span>${act('tab:0','查看预算','add')}</div>`}
 </section>`
}
