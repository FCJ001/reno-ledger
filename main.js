import {symbols} from './icons.js';
import {createStore} from './storage.js';

const $=sel=>document.querySelector(sel), root=$('#root'), sheet=$('#sheet')
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const clone=obj=>JSON.parse(JSON.stringify(obj))
const fmt=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2}), cash=n=>'¥'+fmt(n)
const round=(n,p=0)=>Math.round((n+1e-9)*10**p)/10**p
const sum=a=>round(a.reduce((x,y)=>x+y,0),2)
const icon=(k,z=20)=>`<svg width="${z}" height="${z}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbols[k]||''}</svg>`
const act=(key,label,cls='',aria='')=>`<button type="button" class="${cls}" data-do="${key}" ${aria?'aria-label="'+esc(aria)+'" title="'+esc(aria)+'"':''}>${label}</button>`
const ib=(key,k,aria,cls='',z=19)=>act(key,icon(k,z),'ib '+cls,aria)
const findGroup=g=>groups.find(x=>x.id===g)
const money=n=>`<span class="num money"><small>¥</small>${fmt(n)}</span>`
const diff=n=>(n>0?'+':n<0?'−':'')+cash(Math.abs(n))
const signed=n=>`<span class="num ${n<=0?'green':'rise'}">${diff(n)}</span>`
let data=null,changes=[],ok=true,draft,session='',picks=[],tab=2,active=0,detail=false,search='',room='全部',viewer=0,zoom=1,editingPhoto=null,photoCache=new Map(),flashTimer
const mobile=window.matchMedia('(max-width: 799px)')
// Display revised template labels only for exact old defaults. Never migrate
// saved rows, history, amounts or pending drafts when the design changes.
function displayRow(row){
 const alias=project?.labels?.[row.id]
 if(!alias)return row
 const shown={...row}
 for(const key of ['n','t']){
  const pair=alias[key]
  if(pair&&row[key]===pair[0])shown[key]=pair[1]
 }
 return shown
}
function rec(d){
 const cabs=d.cabs.map(o=>({...displayRow(o),area:round(o.w*o.h*o.q,2)}))
 const area=sum(cabs.map(o=>o.area))
 const base={cab:round(d.rate*area,2)}
 const qty={cab:area}
 d.items.forEach(o=>{base[o.id]=round(o.q*o.p);qty[o.id]=o.q})
 const net={...base}
 const offers=d.deals.map(o=>{
  let linked=o.item==='cab'?null:d.items.find(it=>it.id===o.item)
  let q=o.id===17?1:o.count!==null?Math.min(o.count,qty[o.item]):qty[o.item]
  let old=o.count!==null?Math.min(base[o.item],round(linked.p*q,2)):base[o.item]
  let offer=round(o.price*q+o.extra,2),cut=Math.max(0,round(old-offer,2))
  if(o.on)net[o.item]=round(base[o.item]-cut,2)
  return {...displayRow(o),q,old,offer,cut}
 })
 const cost=offers.find(o=>o.id===19)
 const unit=cost.on&&cost.cut>0?cost.price:d.rate
 cabs.forEach(o=>o.amt=round(o.area*unit,2))
 const rows=d.items.map(o=>({...displayRow(o),base:base[o.id],amt:net[o.id],opt:offers.find(v=>v.item===o.id)}))
 const cats=groups.map(g=>{let sub=g.id===0?cabs:rows.filter(o=>o.g===g.id);return {...g,rows:sub,value:g.id===0?net.cab:sum(sub.map(o=>o.amt))}})
 const direct=sum(cats.map(c=>c.value)),reserve=round(direct*d.reserve/100)
 return {direct,reserve,total:sum([direct,reserve]),cabs,area,base,net,unit,cats,offers,active:offers.filter(o=>o.on).length,saved:sum(offers.map(o=>o.on?o.cut:0))}
}
function check(d){
 const valid=n=>typeof n==='number'&&n>=0&&n<=9999999&&Number.isFinite(n)
 const str=v=>typeof v==='string'&&v.length<=260
 try{
 if(!valid(d.rate)||!valid(d.reserve)||d.reserve>100||!Array.isArray(d.items)||!Array.isArray(d.cabs)||!Array.isArray(d.deals))return false
 if(d.items.length>300||d.cabs.length>120||d.deals.length!==initial.deals.length)return false
 if(!d.items.every(o=>typeof o.id==='string'&&/^i\d+$/.test(o.id)&&o.g!==0&&findGroup(o.g)&&str(o.n)&&str(o.u)&&valid(o.p)&&valid(o.q)&&str(o.t)))return false
 if(!d.cabs.every(o=>typeof o.id==='string'&&/^b\d+$/.test(o.id)&&str(o.n)&&valid(o.w)&&valid(o.h)&&valid(o.q)&&Number.isInteger(o.q)&&str(o.t)))return false
 if(!d.deals.every((o,i)=>o.id===initial.deals[i].id&&o.item===initial.deals[i].item&&str(o.n)&&str(o.u)&&str(o.t)&&typeof o.on==='boolean'&&valid(o.price)&&valid(o.extra)&&(o.count===null||valid(o.count))))return false
 if(new Set([...d.cabs,...d.items].map(o=>o.id)).size!==d.cabs.length+d.items.length)return false
 return rec(d).total<1e10
 }catch{return false}
}
function notify(msg,alert=false){
 if(sheet.open&&alert&&$('#err')){$('#err').textContent=msg;return}
 clearTimeout(flashTimer);let el=$('#toast');el.innerHTML=icon(alert?'CircleAlert':'CircleCheck',18)+esc(msg);el.classList.add('show');flashTimer=setTimeout(()=>el.classList.remove('show'),2850)
}
function close(){if(!restoring&&sheet.open&&sheet.matches('.tones,.viewer,.estimate')){history.back();return}if(writing&&session!=='saved')return;sheet.oninput=null;if(sheet.open){sheet.close();endDialog()}formChanged=false;sheet.innerHTML='';releaseViewer();sheet.className='';document.body.classList.remove('locked');draft=null;session='';editingPhoto=null}
// Keep route IDs stable when changing the display order.
const tabinfo=[[2,'Images','设计图','设计图'],[1,'HandCoins','省钱','省钱清单'],[0,'ChartPie','预算','装修预算'],[3,'History','记录','修改记录']]
function tabs(){return tabinfo.map(([id,k,a,b])=>act('tab:'+id,icon(k,21)+`<span class="desk">${b}</span><span class="mob">${a}</span>`,id===tab?'chosen':'' )).join('')}
function logo(){return document.querySelector('link[rel=icon]').href}
function brand(){return `<div class="brand"><img class="logo" src="${logo()}" width="38" height="38" alt=""><span class="wordmark"><b>小加<i>和</i>小付</b><small>装修手账</small></span></div>`}
// The signed-in ledger stays authoritative. A design estimate is a
// read-only comparison, never a migration of saved quantities or prices.
function estimateLink(){
 const q=project?.quote
 if(!q)return ''
 const amounts=q.tiers.map(t=>'<span>'+esc(t.name.slice(0,2))+' '+money(t.now.total)+'</span>').join('')
 return act('estimate','<span><b>'+esc(q.title)+'</b>　<small>含备用金 · 待询价</small><span class="estPrices">'+amounts+'</span></span>'+icon('ChevronRight',18),'estLink')
}
function estimateBody(){
 const q=project.quote
 const saved=rec(data),estimate=rec(initial)
 const rows=s=>new Map(s.cats.flatMap(g=>g.rows).map(row=>[row.id,row]))
 const mine=rows(saved),sample=rows(estimate)
 const sumFor=(map,ids)=>sum(ids.map(id=>map.get(id)?.amt||0))
 const keys=q.list.map(r=>r.id)
 const compare=sumFor(sample,keys)-sumFor(mine,keys)
 const pair=(label,values)=>'<div class="estRow"><span>'+esc(label)+'</span>'+values.map(v=>'<b class="num">'+v+'</b>').join('')+'</div>'
 const costs=(label,get)=>pair(label,q.tiers.map(t=>cash(get(t))))
 const header=pair('',q.tiers.map(t=>esc(t.name)))
 const differences=pair('直接费变化',q.tiers.map(t=>diff(t.net)))
 const totals=costs('原基础合计',t=>t.previous.total)+pair('原已增列',q.tiers.map(t=>diff(t.increase.total)))+costs('原直接费',t=>t.now.direct)+costs('备用金 8%',t=>t.now.reserve)+costs('沿用合计',t=>t.now.total)
 const line=entry=>{
  const r=sample.get(entry.id),old=mine.get(entry.id)
  const spec=r.area!=null?fmt(r.w)+' × '+fmt(r.h)+' m × '+r.q+' 组，投影 '+fmt(r.area)+' ㎡':fmt(r.q)+esc(r.u)
  const price=spec+' × '+entry.prices.map(v=>cash(v)).join(' / ')
  const total=entry.prices.map(v=>cash(r.area!=null?round(r.area*v,2):round((r.q)*v)))
  const prior='<p>原方案　'+entry.old.map(cash).join(' / ')+'</p>'
  const oldValue=old?esc(old.n)+' '+money(old.amt):'未单列'
  return '<details><summary>'+pair(entry.code+' '+r.n,entry.delta.map(diff))+'</summary><div class="estNote"><p>'+price+'</p>'+prior+'<p>本项估算　'+total.join(' / ')+'</p><p>手账同项　'+oldValue+'</p><p>'+esc(r.t)+'</p></div></details>'
 }
 return '<p class="estScope">'+esc(tones.budgetNote)+' '+esc(tones.quoteContext||'')+' '+esc(q.scope)+'</p><section class="estTotals">'+header+totals+'</section><p class="estMeta">增额含备用金。款式调整沿用原估算，差价待核。</p>'+
 '<div class="estMine"><h3>与我的手账核对</h3>'+pair('含备用金',['我的手账','实用估算'])+pair('全屋合计',[cash(saved.total),cash(estimate.total)])+pair('相关行小计',[cash(sumFor(mine,keys)),cash(sumFor(sample,keys))])+
 pair('原增项',[cash(sumFor(mine,q.keys)),cash(sumFor(sample,q.keys))])+
 '<p>实用估算与手账相关行相差 '+diff(round(compare,2))+'，按项目编号核对，不含备用金。个人改价、另加项目和选项可能影响总额。请勿直接叠加。</p></div>'+
 '<h3>逐项变化</h3><p>以下与改造前的同档估算比较，已含原增项。正数为增加，负数为扣减。'+esc(q.breakdown)+'展开查看单价和手账同项。</p>'+header+
 q.list.map(line).join('')+differences+
 '<h3>估算依据</h3><p>'+esc(q.note)+'</p><p>'+esc(q.limits)+'</p><p>这里只供核价，未改动手账、实付或历史。</p>'
}
function showEstimate(){
 if(project?.quote)wrap(esc(project.quote.title),estimateBody(),'','estimate')
}

function summary(s){
 let photo=media(7)
 return `<section class="hero"><div class="cover ${photo.ref?'':'uncropped'}"><img alt="" data-image="${photo.id}"><div class="wash"></div><div class="cap"><div class="quiet">我的硬装预算</div><div class="grand num ${fmt(s.total).length>8?'wide':''}"><span>¥</span>${fmt(s.total)}</div><div class="meta">${project.tags.map(esc).join('<i></i>')}</div></div></div>
 <div class="split"><div><div class="muted">硬装直接费用</div>${money(s.direct)}</div>${act('reserve',`<div class="muted">备用金 ${fmt(data.reserve)}% ${icon('Pencil',13)}</div>${money(s.reserve)}`,'reserve','调整备用金比例')}</div></section>
 ${tab===0?'<p class="basisNote">'+esc(tones.budgetNote)+' '+esc(tones.quoteContext||'')+'</p>'+estimateLink():''}
 ${act('tab:1',icon('HandCoins',21)+`<span>已选 ${s.active} 项，省下 <strong class="num">${cash(s.saved)}</strong></span><span class="push">省钱清单 ${icon('ChevronRight',15)}</span>`,'savingline')}`
}
function mark(g){return `<span class="mark" style="--h:${g.color}">${icon(g.icon,19)}</span>`}
function categories(s){
 let share=g=>s.direct?100*g.value/s.direct:0
 return `<section class="paper catpaper">
 <div class="cattitle"><h2>费用分类 <small>12</small></h2>${act('search',icon('Search',16)+'查找项目','find')}</div>
 <div class="ruler" aria-hidden="true">${s.cats.map(g=>g.value?`<span style="background:${g.color};flex:${g.value}"></span>`:'').join('')}</div>
 <div class="categories">${s.cats.map(g=>act('cat:'+g.id,mark(g)+`<span class="gname">${g.name}</span><span class="pct num">${share(g).toFixed(1)}%</span>${money(g.value)}${icon('ChevronRight',15)}`,'cat '+(active===g.id?'here':''))).join('')}</div>
 <p class="scope">占比按直接费用计算。含定制、厨卫及中央空调，不含家具、软装、后配家电和已封好的窗。</p></section>`
}
function designNotice(row){
 if(!tones.costAdvisories?.[row.id])return ''
 const item=initial.cabs.find(o=>o.id===row.id)||initial.items.find(o=>o.id===row.id)
 return item&&item.n===row.n?tones.costAdvisories[row.id]:''
}
function detailView(s){
 let g=s.cats.find(o=>o.id===active),cab=active===0
 let top=`<div class="sectop"><div class="flex">${ib('back','ArrowLeft','返回费用分类','mob',21)}<h1>${g.name}</h1><span class="count">${g.rows.length} 项</span></div>${act('add',icon('Plus',17)+(cab?'新增柜体':'新增项目'),'add')}</div>`
 let prices=cab?`<div class="equation">
 <span><small>投影面积</small><strong class="num">${fmt(s.area)} <em>㎡</em></strong></span><i>×</i>
 ${act('rate',`<small>单价 ${icon('Pencil',13)}</small><strong class="num">${fmt(s.unit)} <em>元/㎡</em></strong>`,'rate','修改定制单价')}<i>=</i><span><small>定制合计</small>${money(g.value)}</span></div>`:
 `<div class="equation sums"><span><small>本类计入</small>${money(g.value)}</span><span><small>本类已省</small>${money(sum(g.rows.map(o=>o.base-o.amt)))}</span><span><small>硬装总预算</small>${money(s.total)}</span></div>`
 let head=cab?['柜体位置','宽 / 米','高 / 米','组数','投影 / ㎡','金额 / 元']:['施工项目','数量','单价 / 元','省下 / 元','计入 / 元']
 let rows=g.rows.map(o=>{
 let dims=cab?`${fmt(o.w)} × ${fmt(o.h)} 米 · ${o.q} 组`:`${fmt(o.q)} ${esc(o.u)} × ${fmt(o.p)} 元`
 let saved=cab?0:round(o.base-o.amt,2)
 let vals=cab?[fmt(o.w),fmt(o.h),o.q,o.area.toFixed(2)]:[fmt(o.q)+' '+esc(o.u),fmt(o.p),saved>0?'−'+fmt(saved):'—']
 return act('item:'+o.id,`<span class="rowname">${esc(o.n)}${designNotice(o)?'<small class="designNotice">'+esc(designNotice(o))+'</small>':''}<em class="mob">${dims}${saved>0?' · 省 '+fmt(saved):''}</em></span>${vals.map(v=>`<span class="num desk">${v}</span>`).join('')}<b class="num"><i class="mob">¥</i>${fmt(o.amt)}</b><span class="pen">${icon('Pencil',15)}</span>`,'trow','编辑'+o.n)
 }).join('')
 return `<section class="paper mainpaper details">${top}${prices}
 <div class="itemtable ${cab?'cabinets':''}"><div class="trow tlabels desk">${head.map(x=>`<span>${x}</span>`).join('')}<span></span></div>
 ${rows}</div>
 <div class="foothelp">${icon('Info',16)}<span>${cab?'投影面积按宽 × 高 × 组数计算，每项保留两位小数。单价暂含标准五金、运输与安装，台面另计。':'点项目可调整数量和单价，查看费用说明。已采用的省钱项只扣一次。'}</span></div>
 ${cab?act('rate',icon('PencilLine',17)+'修改定制单价','primary mob bottomdo'):''}</section>`
}
function savings(s){
 const map=(o)=>`<div class="dealrow">
 ${act('deal:'+o.id,`<strong>${esc(o.n)}</strong><small>${esc(o.t)}</small>`,'descr')}<div class="dealctrl">
 ${act('deal:'+o.id,`<b class="${o.cut?'green':'muted'}">${o.cut?(o.on?'已省 ':'可省 ')+cash(o.cut):'查看比价'}</b>${icon('Pencil',14)}`,'chipedit')}
 <button type="button" aria-label="${esc(o.n)}" role="switch" aria-checked="${o.on}" class="toggle" data-do="toggle:${o.id}"><i></i></button>
 </div></div>`
 return `<section class="paper mainpaper"><div class="sectop"><h1>省钱清单</h1><span class="count">已选 ${s.active} 项</span></div>
 <div class="equation sums"><span><small>直接省下</small>${money(s.saved)}</span><span><small>含备用金共省</small>${money(round(s.saved+round((s.direct+s.saved)*data.reserve/100)-s.reserve,2))}</span><span><small>硬装总预算</small>${money(s.total)}</span></div>
 ${['自己做与网购','确认已包含再勾选','按新报价比价'].map((n,i)=>`<h3 class="rowtitle">${n}</h3>${s.offers.slice([0,3,7][i],[3,7,16][i]).map(map).join('')}`).join('')}
 <p class="foothelp">每一项都可以改价。已选的新报价高于原价时，仍按较低的报价计算。</p></section>`
}
function render(){
 if(!opened)return
 const s=rec(data),isDetail=tab===0&&detail&&mobile.matches
 const left=`<aside>${summary(s)}${tab===0?categories(s):overviewMini(s)}</aside>`
 const right=tab===0?detailView(s):tab===1?savings(s):tab===2?gallery():records()
 root.innerHTML=(isDetail?'':header())+'<section id="syncbar" aria-live="polite" hidden></section>'+`<main class="view${tab} ${isDetail?'sub':''}">${tab!==2?left:''}<div class="right">${right}</div></main>`+(isDetail?'':`<nav class="bottom">${tabs()}</nav>`)
 mount(root);cloudStatus()
}
function overviewMini(s){
 return `<div class="paper sideinfo"><h3>预算构成</h3>${s.cats.slice(0,3).map(g=>act('cat:'+g.id,mark(g)+`<span>${g.name}</span>${money(g.value)}`,'minicat')).join('')}${act('tab:0','全部费用 '+icon('ArrowRight',16),'add')}</div>`
}

function media(n){return photoCache.get(n)||originals.get(n)}
function imageSource(img){
 if(img.hasAttribute('data-board'))return tones.boards[+img.dataset.board]
 const id=+img.dataset.image
 if(img.hasAttribute('data-detail'))return originals.get(id)?.details?.find(d=>d.view===img.dataset.detail)
 return img.hasAttribute('data-original')?originals.get(id):media(id)
}
function dialog(markup,mode=''){
 dialogHistory(mode);formChanged=false
 sheet.oninput=null; sheet.className=mode.split(':')[0];sheet.innerHTML=markup
 if(!sheet.open)sheet.showModal()
 sheet.scrollTop=0;document.body.classList.add('locked');mount(sheet)
}
function wrap(title,content,foot='',mode=''){
 dialog(`<div class="handle mob"></div><div class="dialogtop"><h2>${title}</h2>${ib('close','X','关闭')}</div><div class="dialogbody">${content}<p role="alert" id="err"></p></div>${foot?`<div class="dialogfeet">${foot}</div>`:''}`,mode)
}
function warn(msg){if($('#err')){$('#err').textContent=msg;$('#err').scrollIntoView({block:'nearest'})}else notify(msg,true)}
function okbar(label='保存修改',key='apply'){return act('close','取消','second')+act(key,icon('Check',19)+label,'primary')}
const rooms=['全部','全屋','客餐厅','厨房','玄关','卧室','卫生间']
// Album edits store stable picture IDs. Keep collections out of the shared
// room field so older devices can still read edits and pending drafts.
let filters, pictureOrder
// Browser history used positions 7 and 8 for the second bedroom and
// cabinetry before the extra room filters. Keep route IDs independent
// of the display order so reload and Back retain the selected room.
const routeRooms=[...rooms,'次卧二','柜体','客厅','餐厅','家政间','次卧一','客卫','主卧','主卫']
// The stored ID still owns replacement photos. A detail is a separate
// browsing target, identified by its parent's ID and the view key.
let plans=false,viewerPlans=false,viewerDetail=''
const kindName=plan=>plan?'尺寸图':'效果图'
const isPlan=p=>!!(p.view?p:originals.get(p.id)||p).plan
const keyFor=p=>p.view||p.id
const routeFor=p=>p.view?'detailPic:'+p.id+':'+p.view:'view:'+p.id
const imageAttrs=p=>'data-image="'+p.id+'"'+(p.view?' data-detail="'+esc(p.view)+'"':'')
function inRoom(p){
 const base=originals.get(p.id)||p
 return room==='全部'||base.room===room||p.also?.includes(room)||base.collection===room||base.also?.includes(room)||(room==='柜体'&&base.cabinet)
}
function roomPictures(){
 const defaults=Array.from(originals.values())
  .sort((a,b)=>(pictureOrder.get(a.id)??pictureOrder.size+a.id)-(pictureOrder.get(b.id)??pictureOrder.size+b.id))
 const added=album.filter(p=>!originals.has(p.id)&&inRoom(p)).sort((a,b)=>b.id-a.id)
 const entries=defaults.flatMap(p=>[media(p.id),...p.details||[]]).filter(inRoom)
 const featured=entries.filter(p=>p.featured)
 const list=added.concat(entries.filter(p=>!p.featured))
 list.splice(room==='全部'?2:0,0,...featured)
 return list
}
function roster(plan=plans,items=roomPictures()){
 const list=items.filter(p=>isPlan(p)===plan)
 // Keep plans in booklet order, including supplementary sheets.
 const page=p=>Number.parseInt(p.folio||originals.get(p.id)?.folio,10)||0
 return plan?list.sort((a,b)=>page(a)-page(b)):list
}
const lab=n=>originals.has(n)?originals.get(n).folio||String(n).padStart(2,'0'):'新增'
function photoBtn(p){
 const label=p.ref?(originals.has(p.id)?'已替换':'新增'):p.folio||lab(p.id)
 const thumb='<div class="thumb '+(isPlan(p)?'drawing':p.ref?'':'uncropped')+'"><img '+imageAttrs(p)+' alt="" loading="lazy"><small>'+esc(label)+'</small>'+icon('Expand',15)+'</div>'
 const name='<div class="photoname"><span>'+esc(p.name)+'</span>'+icon('ChevronRight',15)+'</div>'
 return act(routeFor(p),thumb+name,p.featured?'photo featured':'photo','预览'+p.name)
}
function galleryFilter(plan,nextRoom){
 if(plan===plans&&nextRoom===room)return
 rememberView()
 plans=plan;room=nextRoom
 render()
 visit()
}
let tones,previousView='',boardIndex=0,cardScroll=0
function chip(c){
 const hex=/^#[0-9a-f]{6}$/i.test(c[2])?c[2]:'transparent'
 return '<i aria-hidden="true" style="background-color:'+hex+'"></i>'
}
function paletteLink(){
 if(!tones)return ''
 return act('palette','<span><b>全屋配色</b><small>'+esc(tones.title)+'</small></span><span class="fan">'+tones.colors.map(chip).join('')+'</span>'+icon('ChevronRight',17),'paletteLink')
}
function colorLine(p){
 const key=!p.ref&&tones?.ids[p.view||p.id]
 if(!key)return ''
 const parts=tones.usage[key].map(cell=>{
  const c=tones.colors.find(t=>t[0]===cell.slice(0,2))
  return '<span>'+chip(c)+esc(c[0])+' '+esc(c[1])+'</span>'
 })
 if(!parts.length)parts.push('<span>公共区保留原饰面</span>')
 return act('palette:'+(p.view||p.id),'<span class="chipset">'+parts.join('')+'</span><b>色卡'+icon('ChevronRight',14)+'</b>','paletteNote')
}
function showPalette(key){
 const t=tones
 if(!restoring)cardScroll=0
 const phrases=t=>esc(t).split(/(?<=[、，。])/).map(v=>'<span>'+v+'</span>').join('')
 const chips=t.colors.map(c=>'<li>'+chip(c)+'<div><div class="colorKey"><b><em>'+esc(c[0])+'</em>'+esc(c[1])+'</b><code>'+esc(c[2])+'</code></div><p>'+phrases(c[3])+'</p></div></li>').join('')
 const band=t.groups.map(([,codes])=>'<span>'+codes.split(' / ').map(code=>'<i style="background-color:'+t.colors.find(c=>c[0]===code)[2]+'"></i>').join('')+'</span>').join('')
 const bars=t.groups.map(([n,c])=>'<div><b>'+esc(n)+'</b>'+'<small>'+esc(c)+'</small></div>').join('')
 const list=rows=>rows.map(([n,info])=>'<div class="zone"><b>'+esc(n)+'</b><p>'+esc(info)+'</p></div>').join('')
 const refs=t.boards.map((b,i)=>act('board:'+i,'<b>'+esc(b.view)+'</b>'+esc(b.name)+icon('ChevronRight',14),'boardLink')).join('')
 const title='<div class="dialogtop"><h2>全屋配色</h2>'+ib('close','X','返回')+'</div>'
 const local=t.usage[key]||[]
 const context=local.length?'<section class="toneLocal"><b>本图用色</b>'+local.map(cell=>{
  const c=t.colors.find(v=>v[0]===cell.slice(0,2))
  return '<div>'+chip(c)+'<strong>'+esc(c[0])+' '+esc(c[1])+'</strong><span>'+esc(cell.slice(2))+'</span></div>'
 }).join('')+'</section>':''
 const finish=t.finishNotes?.[key]||''
 const intro='<h3>'+esc(t.title)+'</h3><p class="daylight">'+esc(t.light)+'</p><p class="sampleNotice">'+esc(t.note)+'</p>'
 const ratios='<h4>用色搭配</h4><div class="ratioBand">'+band+'</div><div class="ratioLine">'+bars+'</div><p class="sampleNotice">浅底铺开，木色统一，织物和小件分层搭配。</p>'
 const zones='<h4>分区用色</h4>'+list(t.areas)+'<h4>现场对板</h4>'+list(t.samples)
 dialog(title+'<div class="dialogbody">'+intro+context+(finish?'<p class="sampleNotice">'+esc(finish)+'</p>':'')+'<ul class="colorSet">'+chips+'</ul>'+ratios+'<p class="blend">'+esc(t.blend)+'</p>'+zones+'</div><div class="colorFoot">'+refs+'</div>','tones'+(key?':'+key:''))
 $('.tones .dialogbody').scrollTop=cardScroll
}
// Picture and colour-sheet folios refer to the same book, also in the offline preview.
const folioText=p=>esc(tones?.folioTitle||'全屋图册')+' '+esc(p.folio)+' 页'
function showBoard(i){
 const p=tones.boards[i]
 if(!p)return
 const scroller=$('.tones .dialogbody')
 if(scroller)cardScroll=scroller.scrollTop
 zoom=1;boardIndex=i
 const tools=ib('close','ChevronLeft','返回全屋配色','',21)+'<div><b>'+esc(p.name)+'</b><small class="photoStatus" role="status" hidden></small><span>'+folioText(p)+'</span></div>'+ib('download','Download','下载此页高清图','',20)
 const canvas='<div class="stage" id="stage"><div class="canvas"><img data-image="0" data-board="'+i+'" alt="'+esc(p.name)+'"></div></div>'
 const other=tones.boards[1-i]
 dialog('<div class="viewerhead">'+tools+'</div>'+canvas+'<div class="pictip"><p>'+esc(p.note)+'</p></div><div class="photoactions">'+act('zoom',icon('ZoomIn',19)+'放大','zbtn')+act('board:'+(1-i),'查看 '+esc(other.view)+icon('ChevronRight',15),'sheetSwitch')+'</div>','viewer board')
 $('#stage').ondblclick=toggleZoom
}

// Search stays on this device. Keep the query out of URLs and saved history.
let pictureQuery=''
function matchesPicture(p){
 const q=pictureQuery.trim().toLowerCase()
 if(!q)return true
 const id=q.match(/^id0*(\d+)$/)
 if(id)return p.id===Number(id[1])
 const page=q.match(/^(?:第|p)?0*(\d+)页?$/)
 if(page)return p.folio?.split('、').includes(String(Number(page[1])))
 const colors=(tones?.usage[keyFor(p)]||[]).map(cell=>cell+' '+tones.colors.find(c=>c[0]===cell.slice(0,2))?.[1])
 const text=[p.key,p.view,p.name,p.note,p.room,p.collection,p.subpages,p.board?'配色页 色卡':kindName(isPlan(p)),...colors].join(' ').toLowerCase()
 return q.split(/\s+/).every(word=>text.includes(word))
}
function pictureResults(pics){
 const boards=pictureQuery.trim()?tones.boards.map((p,i)=>matchesPicture(p)?act('board:'+i,esc(p.view+' · '+p.name),'boardLink'):'').join(''):''
 const empty=pictureQuery.trim()?'<div class="noPictures">当前分类没有匹配的图片。'+act('clearPictures','清空搜索','')+'</div>':
  '<div class="noPictures">这里还没有'+kindName(plans)+act('filter:全部','查看全部'+kindName(plans),'')+'</div>'
 return boards+pics.map(photoBtn).join('')||empty
}
function searchPictures(value){
 pictureQuery=value
 const options=roomPictures().filter(matchesPicture)
 for(const plan of [false,true])$('.gallery [data-do="kind:'+Number(plan)+'"] small').textContent=roster(plan,options).length
 $('.galgrid').innerHTML=pictureResults(roster(plans,options))
 mount(root)
}
root.addEventListener('input',e=>{
 if(e.target.id==='pictureSearch')searchPictures(e.target.value)
})
function galleryDownloads(){
 if(typeof project==='undefined'||!project?.book)return ''
 const {book,bookLite}=project
 // Older catalogues offered the same pages at two resolutions. Only change
 // the labels and order when both distinct editions are present.
 const separate=book.role==='dimensions'&&bookLite?.role==='effects'
 function link(key,b,title,description){
  if(!b)return ''
  const size=description&&b.bytes?(b.bytes/1e6).toFixed(1):b.size
  const info=b.pages+' 页 · '+(description?description+' · PDF ':'')+size+' MB'
  return act(key,icon('Download',18)+'<span>'+esc(title)+'<small>'+esc(info)+'</small></span>',
   'booklink'+(key==='bookLite'?' lite':''),'下载'+title+(description?'，'+info:''))
 }
 const buttons=separate
  ?link('bookLite',bookLite,'全屋效果图册·大图浏览版','一页一图')+link('book',book,'全屋尺寸图册','平面、柜体及做法详图')
  :link('book',book,'全屋 PDF')+link('bookLite',bookLite,'手机轻量版 PDF')
 return '<div class="booklinks'+(separate?' editions':'')+'">'+buttons+'</div>'
}
function gallery(){
 const options=roomPictures().filter(matchesPicture),pics=roster(plans,options)
 const visible=[...rooms.slice(0,4),...filters.slice(rooms.length),...rooms.slice(4)]
 const tabs=visible.map(r=>act('filter:'+r,esc(r),'filter '+(r===room?'picked':''))).join('')
 const kinds=[false,true].map(plan=>{
  const count=plan===plans?pics.length:options.length-pics.length
  return '<button type="button" data-do="kind:'+Number(plan)+'" aria-pressed="'+(plan===plans)+'">'+icon(plan?'PencilRuler':'Images',18)+kindName(plan)+'<small>'+count+'</small></button>'
 }).join('')
 return `<section class="gallery"><div class="sectop"><h1>设计图</h1>${act('upload',icon('Plus',18)+'上传图片','primary upload')}</div>
 <div class="galleryTools">${paletteLink()}${galleryDownloads()}</div>
 ${tones?.basis?'<details class="basis"><summary>'+esc(tones.basis[0])+'</summary>'+tones.basis.slice(1).map(([k,v])=>'<p><b>'+esc(k)+'</b>'+esc(v)+'</p>').join('')+'</details>':''}
 <div class="kinds" role="group" aria-label="图纸类型">${kinds}</div>
 <div class="filters" role="group" aria-label="所属空间">${tabs}</div>
 ${tones?.roomNotes?.[room]?'<p class="roomnote">'+icon('Info',16)+'<span>'+esc(tones.roomNotes[room])+'</span></p>':''}
 <label class="searchbox pictureSearch">${icon('Search',16)}<input id="pictureSearch" type="search" aria-label="搜索设计图" placeholder="搜图名、图注、图号或页码" autocomplete="off" maxlength="80" value="${esc(pictureQuery)}"></label>
 <div class="galgrid">${pictureResults(pics)}</div>
 <p class="foothelp">${icon('ShieldCheck',16)}<span>点开图片可放大、下载或替换。修改后，其他设备也能看到。</span></p></section>`
}
// Explicit links can cross categories. The list underneath the viewer never
// changes, and each crossing leaves the source view in browser history.
function relatedLinks(base,p){
 if(!base||p.ref)return ''
 const links=new Map()
 function add(target,label,guide=false){
  if(!target||!inRoom(target)||keyFor(p)===keyFor(target)||links.has(keyFor(target)))return
  const cross=isPlan(target)!==isPlan(p)
  const title=cross&&!guide?'看'+kindName(isPlan(target)):label
  const route=target.view?routeFor(target):'original:'+target.id
  links.set(keyFor(target),{title,route,cross,label})
 }
 if(p.view)add(base,base.label||'主图')
 for(const d of base.details||[])add(d,d.label)
 const paired=originals.get(base.pair)
 add(paired,base.pairLabel||('看第 '+paired?.folio+' 页'))
 for(const [id,label] of base.links||[])add(originals.get(id),label,true)
 if(base.pairView)add(paired?.details?.find(d=>d.view===base.pairView),'开门取放')
 const items=[...links.values()]
 return items.map(({title,route,cross,label})=>{
  const suffix=cross&&items.some(x=>x.title===title&&x.route!==route)?' · '+label.replace(/^看/,''):''
  return act(route,esc(title+suffix),'pairlink'+(cross?' crossKind':''))
 }).join('')
}
function filmStrip(arr,ix){
 const start=Math.max(0,Math.min(ix-3,arr.length-7))
 return arr.slice(start,start+7).map((t,i)=>act(routeFor(t),'<img alt="" '+imageAttrs(t)+'>','frame '+(t.ref?'':'uncropped ')+(i+start===ix?'current':''),'查看'+t.name)).join('')
}
function viewerList(){
 const list=roster(viewerPlans)
 if(!pictureQuery.trim())return list
 const matches=list.filter(matchesPicture)
 // A related view may be outside the search results.
 return matches.some(p=>keyFor(p)===(viewerDetail||viewer))?matches:list
}
function openPic(n,showBase=false,detailView=''){
 const base=originals.get(n),replaced=base&&photoCache.has(n)
 const extra=base?.details?.find(d=>d.view===detailView)
 const preview=!!extra||showBase&&replaced,p=extra||(preview?base:media(n))
 if(!p||!inRoom(p))return
 previousView='view:'+n+':'+(showBase?'1':'0')+':'+detailView
 viewer=n;viewerDetail=extra?.view||'';viewerPlans=isPlan(p);zoom=1
 const arr=viewerList(),ix=arr.findIndex(x=>keyFor(x)===keyFor(p))
 const detailLink=relatedLinks(base,p)
 const pageLink=!p.ref&&p.pageAsset?act('downloadPage','下载图文页','pairlink'):''

 const caption=p.ref?(base?'当前为共享替换图':''):p.note
 const label=p.ref?(base?'已替换':'新增图片'):p.appOnly?'手账专属':p.folio?folioText(p):'图 '+lab(n)
 const compare=replaced&&!extra?act(preview?'view:'+n:'original:'+n,preview?'返回替换图':'查看方案原图','pairlink'):''
 const estimate=!p.ref&&typeof project!=='undefined'&&project?.quote?.id===n?act('estimate','核预算','pairlink'):''
 // Keep page navigation off diagrams with labels along their edges.
 const steps=viewerPlans&&arr.length>1
 const prevStep=steps?ib('prev','ChevronLeft','上一张','diagramStep',19):''
 const nextStep=steps?ib('next','ChevronRight','下一张','diagramStep',19):''
 const measurement=!p.ref&&[41,42,60].includes(n)?'<small class="trialNote">同户型试排，房间与高背椅均未实测</small>':
  !p.ref&&[46,47,62].includes(n)?'<small class="trialNote">同户型试排，尺寸待现场复核</small>':''
 const note=caption||compare||pageLink||detailLink||steps?`<div class="pictip"><p>${measurement}<span>${esc(caption||'当前为方案原图')}</span></p>${prevStep}${detailLink}${pageLink}${compare}${estimate}${nextStep}</div>`:''
 const revertButton=p.ref?act('revert',base?icon('Undo2',17)+'恢复原图':icon('Trash2',17)+'移除','rvbtn'):''
 dialog(`<div class="viewerhead">${ib('close','X','关闭预览','',22)}<div><b>${esc(p.name)}</b><small class="photoStatus" role="status" hidden></small><span>${kindName(viewerPlans)} · ${label} · ${esc(p.collection||base?.collection||p.room)}${p.subpages?'<br>分册 '+esc(p.subpages)+' · '+esc(p.subedition):''}</span></div>${ib('download','Download','下载这张图','',20)}</div>
 <div class="stage" id="stage"><div class="canvas"><img alt="${esc(p.name)}" data-image="${p.id}" ${extra?'data-detail="'+esc(extra.view)+'"':preview?'data-original':''}></div></div>
 ${!steps&&arr.length>1?ib('prev','ChevronLeft','上一张','pg prev',23)+ib('next','ChevronRight','下一张','pg next',23):''}
 ${note}
 ${colorLine(p)}
 <div class="film">${filmStrip(arr,ix)}</div>
 <div class="photoactions">${act('zoom',icon('ZoomIn',19)+'放大','zbtn')}${revertButton}${preview?'':act('replace',icon('Replace',18)+'替换图片','replace')}</div>`,'viewer')
 const stage=$('#stage')
 let x=0,y=0
 stage.ontouchstart=e=>{if(e.touches.length===1){x=e.touches[0].clientX;y=e.touches[0].clientY}else x=null}
 stage.ontouchend=e=>{if(zoom!==1||x==null||e.touches.length||window.visualViewport?.scale>1.02)return;let a=e.changedTouches[0],dx=x-a.clientX;if(Math.abs(dx)>55&&Math.abs(a.clientY-y)<35)move(dx>0?1:-1)}
 stage.ondblclick=toggleZoom
}
function move(step){if(sheet.classList.contains('board')){showBoard(1-boardIndex);return}
 const arr=viewerList()
 if(arr.length<2)return
 const ix=arr.findIndex(p=>keyFor(p)===(viewerDetail||viewer))
 if(ix>=0){
  const next=arr[(ix+arr.length+step)%arr.length]
  openPic(next.id,!!next.view,next.view)
 }
}
function toggleZoom(){
 zoom=zoom===1?2.4:1
 const area=$('#stage'),c=$('.canvas')
 c.style.width=c.style.height=zoom*100+'%'
 c.classList.toggle('big',zoom!==1)
 sheet.classList.toggle('reading',zoom!==1)
 area.scrollTo((area.scrollWidth-area.clientWidth)/2,(area.scrollHeight-area.clientHeight)/2)
 $('.zbtn').innerHTML=icon(zoom===1?'ZoomIn':'ZoomOut',19)+(zoom===1?'放大':'还原')
}
function choosePhoto(replacing){
 editingPhoto=replacing?viewer:null
 const input=$('#photoInput');input.value='';input.click()
}
let tempURL
$('#photoInput').onchange=async e=>{
 const f=e.target.files[0];if(!f)return
 let bad=msg=>{wrap('未能打开图片',`<p>${msg}</p>`,act('close','知道了','primary'))}
 if(!/^image\/(jpeg|png|webp|avif|heic)$/.test(f.type)||f.size>20*1024*1024||!f.size)return bad('请选用 20 MB 内的 JPG、PNG、WebP 等图片。')
 if(tempURL)URL.revokeObjectURL(tempURL)
 tempURL=URL.createObjectURL(f);let img=new Image();img.src=tempURL
 try{await img.decode()}catch{return bad('浏览器无法显示这张图，请尝试 JPG 或 PNG。')}
 const old=editingPhoto?media(editingPhoto):null
 const title=old?old.name:f.name.replace(/\.[^.]*$/,'').slice(0,35),place=old?old.room:rooms.slice(1).includes(room)?room:roster()[0]?.room||'客餐厅'
 const body=old?`<p class="muted imgsubject">${esc(old.room)}　/　${esc(old.name)}</p><div class="compare"><figure><img data-image="${old.id}" alt="原图"><figcaption>当前图片</figcaption></figure><span>${icon('ArrowRight',17)}</span><figure><img src="${tempURL}" alt="新图"><figcaption>新图片</figcaption></figure></div>`:
 `<img src="${tempURL}" alt="预览上传图片" class="pickedphoto"><label>图片名称<input id="photoName" maxlength="36" value="${esc(title)}"></label><label>图纸类型<select id="photoType"><option value="0">效果图</option><option value="1" ${plans?'selected':''}>尺寸图</option></select></label><label>所属空间<select id="photoRoom">${rooms.slice(1).map(r=>`<option ${r===place?'selected':''}>${r}</option>`).join('')}</select></label>`
 wrap(old?'替换设计图':'上传设计图',body+`<p class="picnote">${icon('LockKeyhole',16)}${old?'保留原来的分类和位置。':'保存后可在所选空间中找到。'}拿到链接的人都可查看。</p>`,okbar(old?'确认替换':'保存图片','savephoto'),'photoform')
}
function revert(){
 wrap(!originals.has(viewer)?'移除这张图？':'恢复初始设计图？',`<p>共享的「${esc(media(viewer).name)}」${!originals.has(viewer)?'将从图库移除。':'会换回初始版本。'}</p>`,okbar('确认','revertok'))
}

// Keep the complete invitation unchanged. Browser history holds only UI routes,
// never amounts, user text, photos or pending form fields.
let restoring=false,actionRoute='',dismissing=false,formChanged=false
function viewState(overlay=null){
 return {reno:1,tab,active,detail,plans,viewerPlans,roomId:routeRooms.indexOf(room),y:window.scrollY,
         x:$('.filters')?.scrollLeft||0,overlay}
}
function updateView(overlay=null){
 history.replaceState(viewState(overlay),'')
}
function rememberView(){
 if(!restoring&&opened&&!sheet.open)updateView()
}
function visit(replace=false){
 if(restoring)return
 if(replace)updateView()
 else history.pushState(viewState(),'')
}
function dialogHistory(mode){
 if(restoring||!opened)return
 // The palette and its full sheets are independent browser Back steps.
 if(mode==='estimate'||mode.startsWith('tones')||mode==='viewer board'){
  const overlay=mode==='estimate'||mode.startsWith('tones')?mode:'board:'+boardIndex
  if(mode==='viewer board'&&sheet.classList.contains('board'))updateView(overlay)
  else{
   if(!sheet.open)updateView()
   history.pushState(viewState(overlay),'')
  }
  return
 }
 const safe=/^(?:rate|reserve|item:[ib]\d+|add|deal:\d+|backup|reset|undo|search|compareVersions)$/
 const overlay=mode==='viewer'?previousView:safe.test(actionRoute)?actionRoute:'sheet'
 if(history.state?.overlay){
  if(mode==='viewer'&&sheet.classList.contains('viewer')&&history.state.viewerPlans!==viewerPlans)
   history.pushState(viewState(overlay),'')
  else updateView(overlay)
  return
 }
 updateView()
 history.pushState(viewState(overlay),'')
}
function endDialog(){
 if(restoring||!history.state?.overlay||dismissing)return
 dismissing=true
 history.back()
}
function restoreView(route){
 if(!route?.reno||!opened)return
 if(dismissing){
  dismissing=false;updateView();return
 }
 if(writing||(sheet.open&&formChanged&&!confirm('还有未保存的修改，确认放弃并返回吗？'))){
  history.pushState(viewState(sheet.open?'sheet':null),'');return
 }
 restoring=true
 try{
  if(sheet.open)close()
  const selected=route.roomId!=null?routeRooms[route.roomId]:route.room<9?routeRooms[route.room]:filters[route.room]
  const nextRoom=filters.includes(selected)?selected:'全部'
  const same=plans===!!route.plans&&tab===route.tab&&detail===route.detail&&active===route.active&&room===nextRoom
  plans=!!route.plans;tab=route.tab;active=route.active;detail=route.detail;room=nextRoom
  if(!same)render()
  if($('.filters'))$('.filters').scrollLeft=route.x||0
  scrollTo(0,route.y||0)
  const overlay=route.overlay
  if(overlay?.startsWith('tones'))showPalette(overlay.split(':')[1])
  else if(/^board:[01]$/.test(overlay))showBoard(+overlay.slice(-1))
  else if(overlay?.startsWith('view:')){
   const [,id,original,v]=overlay.split(':')
   if(media(+id))openPic(+id,original==='1',v||'')
  }
  else if(['rate','reserve','add','backup','reset','search'].includes(overlay))doAction(overlay)
  else if(/^item:[ib]\d+$/.test(overlay)&&[...data.cabs,...data.items].some(i=>i.id===overlay.slice(5)))doAction(overlay)
  else if(/^deal:\d+$/.test(overlay)&&data.deals.some(i=>i.id===+overlay.slice(5)))doAction(overlay)
  else if(overlay==='estimate'&&typeof showEstimate==='function')showEstimate()
  else if(overlay==='undo'&&changes.length)askUndo()
  else if(overlay==='compareVersions'&&remoteConflict)compareVersions()
  else if(overlay)updateView()
 }finally{restoring=false}
}
function initNavigation(){
 if('scrollRestoration'in history)history.scrollRestoration='manual'
 const prev=history.state
 // Session restore can also report back_forward. A real return has a source
 // entry, or a longer history when the browser hides a cross-origin source.
 const returning=performance.getEntriesByType('navigation')[0]?.type==='back_forward'&&
   (window.navigation?.activation?.from||history.length>prev?.depth)
 if(prev?.reno&&(prev.tab===2||returning))restoreView({...prev,overlay:null})
 updateView()
 window.addEventListener('pagehide',()=>history.replaceState({...history.state,depth:history.length},''))
 window.addEventListener('popstate',e=>restoreView(e.state))
 sheet.addEventListener('input',()=>{if(draft||sheet.classList.contains('photoform'))formChanged=true})
}
function nav(i){
 const same=tab===i&&!detail
 rememberView();tab=i;detail=false;render();scrollTo(0,0);visit(same)
}
let oldScroll=0
function select(g){
 if(!detail)oldScroll=window.scrollY
 const replace=detail&&tab===0&&!mobile.matches
 rememberView();tab=0;active=g;detail=true;render();scrollTo(0,0);visit(replace)
}
let downloadingBook=false
async function downloadBook(el,which='book'){
 const book=project?.[which]
 if(!book)return
 if(downloadingBook)return notify('图册正在下载，请稍后再试。')
 downloadingBook=true
 const status=el.querySelector('small'), label=status.textContent
 el.disabled=true
 status.textContent='正在加载图册…'
 try{
  // PDF and gallery share lossless streams. Use only the authenticated
  // static originals, even when this household has replaced a picture.
  const {id,name,base,slices,bytes,images=[]}=book
  // Fetch at most three streams at a time, preserving their manifest order.
  const ac=new AbortController(), keys=[base,id,...images], sources=[]
  let next=0, completed=0
  const total=keys.filter(Boolean).length
  async function loadParts(){
   while(next<keys.length){
    const slot=next++, key=keys[slot]
    if(!key)continue
    for(let pass=0;;pass++){
     try{
      sources[slot]=new Uint8Array(await store.staticData(key,pass>0,ac.signal))
      break
     }catch(e){
      if(pass||ac.signal.aborted||navigator.onLine===false)throw e
     }
    }
    status.textContent='加载图册 '+(++completed)+' / '+total
   }
  }
  try{await Promise.all(Array.from({length:Math.min(3,total)},loadParts))}
  finally{ac.abort()}
  let parts=[sources[1]]
  if(slices){
   parts=slices.map(([slot,start,end])=>{
    const source=sources[slot]
    if(!source||start<0||end>source.length||start>=end)throw Error('invalid range')
    return source.subarray(start,end)
   })
  }
  const pdf=new Blob(parts,{type:'application/pdf'})
  if(bytes&&pdf.size!==bytes)throw Error('incomplete download')
  const url=URL.createObjectURL(pdf)
  try{saveURL(url,name)}finally{setTimeout(()=>URL.revokeObjectURL(url),60000)}
 }catch{notify('图册加载失败，请检查网络后重试。',true)}
 finally{downloadingBook=false;el.disabled=false;status.textContent=label}
}
function saveURL(url,name){
 let a=document.createElement('a');a.href=url;a.download=name;a.rel='noopener';document.body.append(a);a.click();a.remove()
}
function doAction(action,el){
 if(writing)return
 actionRoute=action
 const [k,id,viewName]=action.split(':')
 switch(k){
  case 'estimate':showEstimate();break
  case 'book':downloadBook(el,'book');break
  case 'bookLite':downloadBook(el,'bookLite');break
  case 'tab':nav(+id);break
  case 'cat':select(+id);break
  case 'back':if(history.state?.detail)history.back();else{detail=false;render();scrollTo(0,oldScroll);updateView()}break
  case 'palette':showPalette(id);break
  case 'board':showBoard(+id);break
  case 'clearPictures':$('#pictureSearch').value='';searchPictures('');break
  case 'kind':galleryFilter(id==='1',room);break
  case 'filter':galleryFilter(plans,id);break
  case 'downloadPage':downloadPhoto(true);break
  case 'view':openPic(+id);break
  case 'original':openPic(+id,true);break
  case 'detailPic':openPic(+id,true,viewName);break
  case 'prev':move(-1);break
  case 'next':move(1);break
  case 'zoom':toggleZoom();break
  case 'retryPhoto':attachPhoto($('.canvas img'),true);break
  case 'upload':choosePhoto(false);break
  case 'replace':choosePhoto(true);break
  case 'revert':revert();break
  case 'revertok':changePhoto(true);break
  case 'savephoto':changePhoto();break
  case 'download':downloadPhoto();break
  case 'close':close();break
  default:budgetAction(k,id,el)
 }
}
sheet.addEventListener('close',()=>{if((hasNew||!ok||!ready)&&!writing&&!remoteConflict)pull()});
sheet.addEventListener('cancel',e=>{e.preventDefault();if(!writing&&(!formChanged||confirm('还有未保存的修改，确认放弃并返回吗？')))close()})
sheet.addEventListener('click',e=>{if(e.target===sheet){let b=sheet.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()}})
document.addEventListener('click',e=>{const el=e.target.closest('[data-do]');if(el)doAction(el.dataset.do,el)})
document.addEventListener('keydown',e=>{if(sheet.open&&sheet.classList.contains('viewer')){if(e.key==='ArrowLeft')move(-1);if(e.key==='ArrowRight')move(1)}})
mobile.addEventListener('change',()=>{if(!sheet.open)render()})
function input(name,title,value,unit='',kind='num',extra=''){
 const num=kind==='num'
 return `<label class="inp ${extra}"><span>${title}</span><span class="field"><input data-in="${name}" aria-label="${title}" autocomplete="off" value="${esc(value)}" ${num?'inputmode="decimal" maxlength="11"':'maxlength="36"'}>${unit?`<em>${esc(unit)}</em>`:''}</span></label>`
}
function adjust(kind,id=''){
 session=kind;draft=clone(data);picks=[]
 let title='',fields='',help='',row,lead='',cab=false
 if(kind==='rate'){
  title='修改定制单价';row=draft
  fields=input('rate','投影单价',data.rate,'元 / ㎡','num','big')
  help='统一应用到 '+data.cabs.length+' 项柜体，投影面积共 '+fmt(rec(data).area)+' ㎡。'
  if(data.deals.find(o=>o.id===19).on) help+=' 已开启定制比价，采用较低单价。'
 }else if(kind==='reserve'){
  title='调整备用金';row=draft
  fields=input('reserve','备用金比例',data.reserve,'%','num','big');help='按硬装直接费用预留。填 0 就不计备用金。'
 }else if(kind==='deal'){
  title='修改省钱项';row=draft.deals.find(o=>o.id===+id)
  const hit=rec(data).offers.find(o=>o.id===+id)
  lead=`<div class="subheading">${esc(displayRow(row).n)}</div>`
  fields=`<div class="inrow">${row.count!==null?input('count','采用数量',row.count,row.u):''}${input('price',id==='17'?'工具耗材总价':'替代单价',row.price,id==='17'?'元':'元/'+row.u)}${row.id===19?'':input('extra','额外费用',row.extra,'元')}</div><label class="adopt"><input type="checkbox" id="on" ${row.on?'checked':''}>计入省钱清单</label>`
  help=esc(displayRow(row).t)+' 当前比较 '+fmt(hit.q)+' '+esc(row.u)+'。'
 }else{
  cab=kind==='add'?active===0:id.startsWith('b')
  const bag=cab?draft.cabs:draft.items
  if(kind==='add'){
   row=cab?{id:'b'+Date.now(),n:'',w:1,h:2.4,q:1,t:''}:{id:'i'+Date.now(),n:'',g:active,u:'项',q:1,p:0,t:''}
   bag.push(row)
  }else row=bag.find(x=>x.id===id)
  title=kind==='add'?(cab?'新增柜体':'新增项目'):cab?'编辑柜体':'编辑施工项目'
  fields=input('n','项目名称',displayRow(row).n,'','text')+`<div class="inrow">${cab?
  input('w','宽度',row.w,'米')+input('h','高度',row.h,'米')+input('q','组数',row.q,'组'):
  input('q','工程量',row.q,'')+input('u','单位',row.u,'','text','unit')+input('p','单价',row.p,'元')}</div>`
  fields+=`<label class="inp"><span>费用说明</span><textarea data-in="t" rows="2" maxlength="250">${esc(displayRow(row).t)}</textarea></label>`
  help=cab?'组数填 0 即可不计入本项。':'数量填 0 即可暂不计入预算。'
  const tip=(cab||designNotice(row))&&project.guide?.[row.id]
  if(tip&&(cab?initial.cabs:initial.items).some(o=>o.id===row.id&&displayRow(row).n===o.n)){
   fields+='<p class="fieldhint"><b>方案参考</b>　'+esc(tip)+'</p>'
  }
  const hit=rec(data).offers.find(o=>o.item===row.id&&o.on)
  if(hit)help='已选「'+esc(hit.n)+'」，保存时按较低价格计算。'
 }
 wrap(title,lead+`<div class="formset">${fields}</div><p class="fieldhint">${help}</p><div class="trial" id="trial"></div>`,okbar(kind==='add'?'保存项目':'保存修改'),'editor')
 const saved={n:row.n,t:row.t},shown={...displayRow(row)}
 const apply=()=>{let error=''
  sheet.querySelectorAll('[data-in]').forEach(field=>{
   const name=field.dataset.in,s=field.value.trim(),numeric=!['n','u','t'].includes(name)
   let ok=true
   if(numeric){
    let normal=s.replace(/，/g,',').replace(/。/g,'.')
    if(/^(\d{1,3})(,\d{3})+(\.\d{1,2})?$/.test(normal))normal=normal.replaceAll(',','')
    ok=/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(normal)&&Number(normal)<=9999999
    if(name==='reserve'&&+normal>100)ok=false
    if((cab&&name==='q'||name==='count')&&!Number.isInteger(+normal))ok=false
    if(!ok)error=name==='reserve'?'比例须在 0 至 100 之间。':'请填非负数，最多两位小数。组数和点数用整数。'
    if(ok)row[name]=Number(normal)
   }else{
    ok=name==='t'||s.length>0
    if(!ok)error='请填写项目名称和计量单位。'
    if(ok)row[name]=Object.hasOwn(saved,name)&&s===shown[name]?saved[name]:s
   }
   field.setAttribute('aria-invalid',String(!ok))
  })
  if(kind==='deal')row.on=$('#on').checked
  if(!error&&!check(draft))error='金额超出范围，请检查工程量或单价。'
  if(!error&&kind==='deal'&&row.count!==null&&row.count>draft.items.find(o=>o.id===row.item).q)error='采用数量不能超过工程量。'
  const tr=$('#trial')
  $('#err').textContent=error;sheet.querySelector('[data-do=apply]').disabled=!!error
  if(error){tr.innerHTML='<p class="muted">填写完成后显示新预算。</p>';return}
  let a=rec(data),b=rec(draft)
  const delta=round(b.total-a.total,2)
  let label='本项计入',before=a.net[row.id]??0,after=b.net[row.id]
  if(kind==='rate'){label='全屋定制';before=a.net.cab;after=b.net.cab}
  else if(kind==='reserve'){label='备用金';before=a.reserve;after=b.reserve}
  else if(kind==='deal'){label='本项省下';before=a.offers.find(x=>x.id===row.id);before=before.on?before.cut:0;let o=b.offers.find(x=>x.id===row.id);after=o.on?o.cut:0}
  else if(cab){before=a.cabs.find(o=>o.id===row.id)?.amt||0;after=b.cabs.find(o=>o.id===row.id).amt}
  const line=(name,x,y)=>`<div class="recalc"><span>${name}</span><span class="num">${cash(x)}</span>${icon('ArrowRight',15)}<strong class="num">${cash(y)}</strong></div>`
  tr.innerHTML=`<h3>修改预览</h3>${line(label,before,after)}${line('总预算',a.total,b.total)}<div class="change"><span>含备用金</span><b class="${delta>0?'rise':'green'}">${delta===0?'总预算不变':(delta>0?'多支出 ':'少支出 ')+cash(Math.abs(delta))}</b></div>`
  picks=[kind==='rate'?'定制单价 '+fmt(data.rate)+' → '+fmt(row.rate)+' 元/㎡':kind==='reserve'?'备用金 '+fmt(data.reserve)+'% → '+fmt(row.reserve)+'%':(kind==='add'?'新增':'修改')+' · '+displayRow(row).n]
 }
 sheet.oninput=apply
 apply()
 if(kind==='add'){$('#err').textContent='';sheet.querySelector('input').setAttribute('aria-invalid','false')}
}
function finder(){
 wrap('查找项目',`<div class="searchbox">${icon('Search',19)}<input type="search" aria-label="搜索预算项目" placeholder="如铺贴、插座、洗烘" maxlength="40"></div><div id="results"></div>`,'','finder')
 const input=$('.finder .searchbox input'),s=rec(data)
 const run=()=>{
  const query=input.value.trim().toLowerCase()
  let matched=s.cats.flatMap(g=>g.rows.filter(r=>(r.n+' '+r.t+' '+g.name).toLowerCase().includes(query)).map(r=>act('item:'+r.id,`<div>${esc(r.n)}<small>${g.name}</small></div>${money(r.amt)}${icon('ChevronRight',15)}`,'match')))
  $('#results').innerHTML=matched.length?matched.join(''):'<p class="note">暂无匹配项目，请试试其他名称。</p>'
 }
 input.oninput=run;run();input.focus()
}
$('#backupInput').onchange=async e=>{
 let f=e.target.files[0];if(!f)return
 try{
  if(f.size>1e6)throw Error()
  let a=JSON.parse(await f.text());if(!check(a))throw Error()
  draft=a;picks=['导入预算文件']
  wrap('确认导入预算？',`<p class="note">总预算将从 ${cash(rec(data).total)} 调整为 ${cash(rec(a).total)}。已保存的设计图不受影响。</p>`,okbar('确认导入'))
 }catch{warn('无法识别文件，请选择刚才导出的预算 JSON。')}
}
function budgetAction(k,id,el){
 switch(k){
 case 'rate':case 'item':case 'deal':case 'add':case 'reserve':adjust(k,id);break
 case 'search':finder();break
 case 'apply':if(draft)commit(draft,picks[0]);break
 case 'toggle':{let d=clone(data);const v=d.deals.find(x=>x.id===+id);v.on=!v.on;commit(d,(v.on?'采用':'取消')+' · '+displayRow(v).n);break}
 case 'undo':askUndo();break
 case 'earlier':moreHistory();break
 case 'csv':moreHistory(true);break
 case 'confirmundo':undoLatest();break
 case 'backup':backup();break
 case 'downloadjson':{let url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));saveURL(url,'装修手账-预算-'+new Date().toISOString().slice(0,10)+'.json');setTimeout(()=>URL.revokeObjectURL(url),12000);close();break}
 case 'loadjson':$('#backupInput').value='';$('#backupInput').click();break
 case 'print':close();printLedger();break
 case 'reset':resetPanel();break
 case 'resetpick':doReset(id);break
 case 'compareVersions':compareVersions();break
 case 'useRemote':useRemote();break
 case 'acceptRemote':acceptRemote();break
 case 'sync':case 'latest':if(remoteConflict)compareVersions();else{close();pull(true)}break
 case 'share':copyLink();break
 }
}
function printLedger(){
 let s=rec(data),paper=document.createElement('article');paper.id='print'
 paper.innerHTML=`<div class="printbrand">${brand()}</div><h1>${esc(project.title)} ${esc(project.model)} · 硬装预算</h1><p>${esc(project.summary)}</p><h2>含备用金总计 ${cash(s.total)}</h2><p>直接费用 ${cash(s.direct)}　·　备用金 ${fmt(data.reserve)}%　${cash(s.reserve)}　·　已省 ${cash(s.saved)}</p><div class="prlist">${s.cats.map(g=>`<div>${g.name}<b>${cash(g.value)}</b></div>`).join('')}</div><p>已含施工和材料。已封窗，家具、软装和后购电器未计。金额以复尺及书面报价为准。</p>
 ${s.cats.map(g=>`<section><h2>${g.name}　${cash(g.value)}</h2>${g.rows.map(o=>`<div class="pritem"><span>${esc(o.n)}</span><span>${g.id===0?fmt(o.w)+' × '+fmt(o.h)+' 米 × '+o.q+' 组 · '+fmt(o.area)+' ㎡ × '+fmt(s.unit):fmt(o.q)+' '+esc(o.u)+' × '+fmt(o.p)+' 元'+(o.amt<o.base?' · 省 '+fmt(round(o.base-o.amt,2)):'')}</span><b>${cash(o.amt)}</b></div>`).join('')}</section>`).join('')}`
 if(project.quote)paper.insertAdjacentHTML('beforeend','<div class="estimate"><h2>'+esc(project.quote.title)+'</h2>'+estimateBody()+'</div>')
 paper.querySelectorAll('.estimate details').forEach(d=>d.open=true)
 document.getElementById('print')?.remove();document.body.append(paper);window.print()
}



let store,initial,groups,originals,project,revision='none',loading,writing=false,opened=false,ready=false
let album=[],latestSeen='',hasNew=false
const images=new Map(), extTypes=['image/jpeg','image/png','image/webp','image/avif','image/heic']
let dirty=false, remoteConflict=null, problem='',deviceBlocked=false,checking=false,slow=false,sequence=0
function statusMsg(){
 return writing?'保存中':deviceBlocked?'需刷新':remoteConflict?'待核对':hasNew?'有更新':dirty?'待同步':!ready?'连接中':ok?'已同步':'未连接'
}
function cloudMark(){
 return icon(writing||!ready?'CloudUpload':dirty||hasNew||deviceBlocked?'RefreshCw':ok?'CloudCheck':'CloudOff',17)+'<span>'+statusMsg()+'</span>'
}
function cloudStatus(){
 const el=root.querySelector('.status')
 if(el){el.innerHTML=cloudMark();el.classList.toggle('rise',!ok||dirty||hasNew||deviceBlocked)}
 document.body.classList.toggle('writing',writing)
 const bar=$('#syncbar')
 if(!bar)return
 const busy=checking&&!writing
 let title='',desc='',action='sync',label=busy?'重试中':'重试'
 if(deviceBlocked){
   title='另一个标签页保存了修改';desc='请先备份当前预算，再刷新页面。';action='backup';label='备份'
 }else if(remoteConflict){
   title='本机和云端都有新修改';desc='两份都保留了，请核对后再继续。';action='compareVersions';label='核对'
 }else if(dirty){
   title='修改已存本机，尚未同步'
   desc=problem||'保持页面打开，连上云端后将自动重试。'
 }else if(ready&&!ok){
   title=latestSeen?'暂时连不上云端，显示上次同步版':'暂时连不上云端，显示初始版'
   desc=problem||'预算可在本机修改。请切换网络后重试。'
 }else if(!ready&&slow){
   title=latestSeen?'正在核对上次同步的内容':'已打开初始版，正在连接云端'
   desc='可以先浏览，云端数据稍后更新。';label=''
 }
 bar.hidden=!title
 if(title)bar.innerHTML='<div><strong>'+esc(title)+'</strong><span>'+esc(desc)+'</span></div>'+(label?act(action,label,'retry'):'')
}
function header(){
 return `<header><div class="headwrap">${brand()}
 <nav class="topnav">${tabs()}</nav>
 <div class="headtools">${act('sync',cloudMark(),'status '+(ok?'':'rise'),'刷新共享数据')}${act('reset',icon('RotateCcw',16)+'重置','quickreset','一键重置')}${act('backup',icon('Ellipsis',20)+'<span class="desk">更多</span>','backup','分享与备份')}</div></div></header>`
}
function validAlbum(a){
 const ids=new Set()
 if(!Array.isArray(a)||a.length>360)return false
 for(const item of a){
  if(!item||!Number.isSafeInteger(item.id)||item.id<1||ids.has(item.id)||typeof item.name!=='string'||!item.name.trim()||item.name.length>80||!rooms.includes(item.room)||item.room==='全部'||!extTypes.includes(item.type)||typeof item.ref!=='string'||!/^[0-9a-f]{32}$/.test(item.ref))return false
  ids.add(item.id)
 }
 return true
}
function validState(s){
 return s&&(!Object.hasOwn(s,"journal")||validJournal(s.journal))&&check(s.data)&&validAlbum(s.album)&&Array.isArray(s.changes)&&s.changes.length<=20&&s.changes.every(c=>c&&Number.isSafeInteger(c.at)&&typeof c.title==='string'&&c.title.length<=350&&Number.isFinite(c.from)&&Number.isFinite(c.to)&&check(c.prev)&&validAlbum(c.photos))
}
function current(){return {data,album,changes,journal}}
function original(){return {data:clone(initial),album:[],changes:[],journal:emptyJournal()}}
function install(state,version){
 if(!validState(state))throw Error('invalid')
 data=state.data;changes=state.changes;album=state.album;journal=journalOf(state)
 revision=version;photoCache=new Map(album.map(p=>[p.id,p]))
 sequence++;hasNew=false;remoteConflict=null
 render()
}
function failure(e){
 ok=false;ready=true
 if(e?.message==='another-tab'){deviceBlocked=true;return}
 problem=e?.status===403?'无法验证共享权限，请核对完整邀请链接。':
   e?.name==='OperationError'||e?.message==='invalid'||e?.message==='version'?'云端内容未通过校验，已保留本机版本。':
   e?.name==='AbortError'?'连接超时，将自动重试。也可切换到 Wi-Fi。':
   e?.status?'服务返回 '+e.status+'，稍后会自动重试。':
   !navigator.onLine?'网络已断开，恢复连接后会自动重试。':
   dirty?'请保留此浏览器的数据。连上云端后会自动重试。':'预算可存本机，试试切换 Wi-Fi 或移动数据。'
}
function remember(state,version,pending){
 return store.remember({state,version,dirty:pending,seen:latestSeen})
}
function synced(state,version,redraw=true){
 const persist=redraw||!latestSeen||dirty||!ok
 latestSeen=Date.now()
 ready=ok=true;dirty=hasNew=false;remoteConflict=null;problem=''
 if(redraw)install(state,version)
 if(persist)remember(state,version,false).catch(e=>{
   if(e.message==='another-tab'){deviceBlocked=true;cloudStatus()}
 })
}
function compareVersions(){
 if(!remoteConflict)return
 const there=rec(remoteConflict.state.data).total, here=rec(data).total
 wrap('核对两份修改','<p class="note">本机改动还没有上传。建议先导出本机预算，再打开云端版本核对。图片可从设计图单独下载。</p>'+
    '<div class="resetinfo"><strong>本机预算</strong><span>'+cash(here)+'</span></div>'+
    '<div class="resetinfo"><strong>云端预算</strong><span>'+cash(there)+'</span></div>'+
    act('downloadjson',icon('FileDown')+'导出本机预算','backuprow'),
    act('close','保留本机','second')+act('useRemote','使用云端版','primary'))
}
function useRemote(){
 if(!remoteConflict)return
 wrap('确定使用云端版本？','<p class="note">这会丢弃本机待同步的改动。请先确认重要内容已备份，云端内容不会改变。</p>',okbar('确认切换','acceptRemote'))
}
async function acceptRemote(){
 if(!remoteConflict||writing)return
 const {state,version}=remoteConflict
 writing=true;cloudStatus()
 try{
  await remember(state,version,false)
  session='saved';close();dirty=false;ok=ready=false;problem=''
  install(state,version)
 }catch(e){failure(e);warn('本机数据已变化，请备份后刷新。')}
 finally{writing=false;cloudStatus()}
 if(!dirty)pull(true)
}
async function pull(force=false){
 if(!opened||writing||deviceBlocked||sheet.open)return
 if(loading)return loading
 const startRevision=revision, start=sequence
 const run=async()=>{
  checking=true
  if(force)cloudStatus()
  let flushing=false
  try{
   const delta=await store.read(startRevision)
   if(writing||sequence!==start)return
   if(delta&&sheet.open){hasNew=true;return}
   if(sheet.open&&dirty)return
   const brought=delta&&(delta.state||original())
   if(delta&&!validState(brought))throw Error('invalid')
   if(dirty){
    if(delta){
     // A lost response does not mean a lost write. Compare before retrying.
     const equal=(a,b)=>journalOf(a).count===journalOf(b).count&&journalOf(a).entries[0]?.id===journalOf(b).entries[0]?.id&&['data','album'].every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]))
     if(equal(brought,current())){
      synced(brought,delta.version);notify('本机修改已同步');return
     }
     if(revision!=='none'||!equal(brought,original())){
      remoteConflict={state:brought,version:delta.version};ready=true;ok=true
      if(force)compareVersions()
      return
     }
    }
    writing=flushing=true;cloudStatus()
    const state=current()
    const tag=await sendState(delta?.version||revision,state)
    synced(state,tag);notify('本机修改已同步')
   }else if(delta){
    const previous=latestSeen
    synced(brought,delta.version)
    if(previous||force)notify('已收到其他设备的修改')
   }else{
    synced(current(),revision,false)
    if(force)notify('已是最新版本')
   }
   root.querySelectorAll('.imgfail').forEach(img=>attachPhoto(img,true))
  }catch(e){
   if((!writing||flushing)&&sequence===start){
    failure(e)
    if(e.status===409)problem='云端刚刚更新，正在重新核对版本。'
    if(force)notify('云端暂未连接，请稍后重试',true)
   }
  }finally{if(flushing)writing=false;checking=false;cloudStatus()}
 }
 loading=run();try{await loading}finally{loading=null}
}
function conflict(){
 hasNew=true
 wrap('其他设备刚刚保存了改动',`<p class="note">这次修改没有写入。请先查看最新内容，再修改需要的项目。对方的版本不会被覆盖。</p>`,act('latest','查看最新版本','primary'))
}
async function transact(next,title,options={}){
 if(writing)return
 if(deviceBlocked)return warn('本机另一个标签页有修改。请导出预算后刷新。')
 if(remoteConflict)return compareVersions()
 if(hasNew)return conflict()
 if(!check(next))return warn('请检查金额、数量和单位。')
 if(options.upload&&(!ready||!ok||dirty))return warn('图片需要联网保存。请先让预算同步成功，再上传图片。')
 const previous=revision
 writing=true;sequence++;cloudStatus()
 try{
   const nextAlbum=options.photoUpdate?await options.photoUpdate():album
   const change={title,id:hex(crypto.getRandomValues(new Uint8Array(12))),at:Date.now(),prev:data,photos:album,from:rec(data).total,to:rec(next).total}
   const log=options.undo?changes.slice(1):[change,...changes].slice(0,20)
   let state={data:next,album:nextAlbum,changes:log,journal:appendChange(change,next,nextAlbum)}
   if(!validState(state))throw Error('invalid')
   while(log.length>1&&new Blob([JSON.stringify(state)]).size>1930000)log.pop()
   if(new Blob([JSON.stringify(state)]).size>2050000)throw Error('capacity')
   let newTag=null
   if(ok&&ready&&!dirty){
    try{newTag=await sendState(previous,state)}
    catch(e){
     if(e.status===409||e.status===413||e.message==='capacity')throw e
     failure(e)
    }
   }
   if(!newTag){
    // Never acknowledge a local edit until the encrypted device transaction commits.
    try{await remember(state,previous,true)}
    catch(e){if(e.message==='another-tab')throw e;throw Error('storage')}
    dirty=true
   }
   if(options.reset){room='全部';detail=false;tab=options.reset==='photos'?2:0}
   if(options.photoPlan!==undefined)plans=options.photoPlan
   if(options.room&&room!=='全部')room=options.room
   session='saved';close()
   if(newTag)synced(state,newTag)
   else install(state,previous)
   if(options.reset)scrollTo(0,0)
   notify(newTag?(options.message||'已保存，其他设备会同步更新'):'已存本机，等待同步')
   if(!newTag)setTimeout(()=>pull(),600)
   if(tempURL){URL.revokeObjectURL(tempURL);tempURL=null}
 }catch(e){
   if(e.status===409){conflict();return}
   let message='保存未确认，请检查网络后重试。'
   if(e.status===507)message='共享图库已达到容量上限，请联系管理者。'
   else if(e.status===413||e.message==='capacity')message='内容太大，请缩小图片或分次保存。'
   else if(e.message==='invalid')message='项目或图片信息不完整，请检查后再试。'
   else if(e.message==='storage')message='本机存储不可用，本次修改未保存。请保留此页，连接网络后重试。'
   else if(e.message==='another-tab'){deviceBlocked=true;message='另一页已保存修改，本次未保存。请备份后刷新。'}
   else{failure(e);if(options.upload)message='图片上传未完成，请在网络恢复后重新上传。'}
   if(sheet.open)warn(message);else notify(message,true)
 }finally{writing=false;cloudStatus()}
}
function commit(d,title){return transact(d,title)}
function undoLatest(){
 const c=changes[0];if(!c)return
 return transact(c.prev,'撤销 · '+c.title,{undo:true,photoUpdate:async()=>c.photos,message:'已撤销，并同步到共享手账'})
}
function resetPanel(){
 const origin=rec(initial),now=rec(data)
 const changed=album.filter(p=>originals.has(p.id)).length,added=album.length-changed
 wrap('一键重置',`<p class="note">选择要恢复的内容。确认后所有人都会看到变化，可从「记录」撤销。</p>
 <div class="resetinfo"><strong>硬装总预算</strong><span class="num">${cash(now.total)} → ${cash(origin.total)}</span></div>
 <div class="resetinfo"><strong>设计图库</strong><span>原图 ${originals.size} 张 · 新增 ${added} · 替换 ${changed}</span></div>
 <div class="resetchoices">
 ${act('resetpick:budget',icon('Calculator',21)+'只重置预算','second')}
 ${act('resetpick:photos',icon('Images',21)+'只重置设计图','second')}
 </div>`,act('close','取消','second')+act('resetpick:all',icon('RotateCcw',18)+'全部重置','primary'))
}
function doReset(scope){
 const label=scope==='budget'?'重置预算':scope==='photos'?'重置设计图':'全部重置'
 if((scope==='photos'||JSON.stringify(data)===JSON.stringify(initial))&&(scope==='budget'||!album.length)){
   close();notify('所选内容已经是初始版本');return
 }
 transact(scope==='photos'?data:clone(initial),label,{reset:scope,photoUpdate:async()=>scope==='budget'?album:[],message:'已恢复初始内容，可从「记录」撤销'})
}
function askUndo(){
 let c=changes[0];if(!c)return
 wrap('撤销上次修改？',`<p>撤销「${esc(c.title)}」，预算和设计图将恢复到该次操作前的版本。所有人都会看到这一变化。</p>`,okbar('确认撤销','confirmundo'))
}

const pendingImages=new Map()
function cacheId(p,full){
 if(p.ref)return 'shared-'+p.ref
 return (full?'img-':'small-')+(p.asset||p.id)
}
// Small encrypted previews for the full-screen viewer; fetched only when a
// picture is opened so the app shell stays small enough to update quickly.
function previewId(p){return 'lite-'+(p.asset||p.id)}
// Validate the URL off-screen before replacing a working preview.
function decodedURL(src){
 return new Promise((resolve,reject)=>{
  const probe=new Image()
  probe.onload=()=>resolve(src)
  probe.onerror=()=>reject(Error('image'))
  probe.src=src
 })
}
async function photoURL(blob){
 const url=URL.createObjectURL(blob)
 try{return await decodedURL(url)}
 catch{
  URL.revokeObjectURL(url)
  // Some embedded browsers cannot display blob URLs.
  const data=await new Promise((resolve,reject)=>{
   const reader=new FileReader()
   reader.onload=()=>resolve(reader.result)
   reader.onerror=()=>reject(reader.error)
   reader.readAsDataURL(blob)
  })
  return decodedURL(data)
 }
}
// Limit background traffic so the current picture can use the network
// even while a strip of thumbnails is waiting for slow responses.
const thumbnails=[]
let runningThumbs=0
function drainThumbs(){
 while(runningThumbs<3&&thumbnails.length){
  const img=thumbnails.shift()
  if(!img.isConnected)continue
  runningThumbs++
  attachPhoto(img).finally(()=>{runningThumbs--;drainThumbs()})
 }
}
function queueThumb(img){
 if(img.closest('.film'))thumbnails.unshift(img)
 else thumbnails.push(img)
 drainThumbs()
}
function releaseViewer(){
 for(const job of pendingImages.values()){
  if(job.owner&&!job.owner.isConnected)job.controller.abort()
 }
}
function fetchPhoto(p,full=true,refresh=false,preview=false,owner=null){
 const cache=preview?previewId(p):cacheId(p,full)
 if(images.has(cache))return Promise.resolve(images.get(cache))
 const existing=pendingImages.get(cache)
 if(existing&&!existing.controller.signal.aborted){
  // A download or a second consumer must survive closing the viewer.
  if(owner!==existing.owner)existing.owner=null
  return existing.promise
 }
 const controller=new AbortController(),{signal}=controller
 const job={controller,owner}
 // Bound the entire operation including cache, body, decryption and decode.
 const ms=refresh?15000:full||p.ref?8000:preview?4000:6000
 const timer=setTimeout(()=>controller.abort(),ms)
 const stop=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('timeout')),{once:true}))
 const load=async()=>{
  const priority=owner?'high':full?'auto':'low'
  const bytes=p.ref?await store.file(p.ref,signal):await store.staticData(cache,refresh,signal,priority)
  if(signal.aborted)throw Error('cancelled')
  const type=full||p.ref?p.type:'image/webp'
  const url=await photoURL(new Blob([bytes],{type}))
  if(signal.aborted){URL.revokeObjectURL(url);throw Error('cancelled')}
  images.set(cache,url)
  return url
 }
 job.promise=Promise.race([load(),stop]).finally(()=>{
  clearTimeout(timer)
  if(pendingImages.get(cache)===job)pendingImages.delete(cache)
 })
 pendingImages.set(cache,job)
 return job.promise
}
async function attachPhoto(img,refresh=false){
 if(!img?.isConnected||img.dataset.busy)return
 const p=imageSource(img);if(!p)return
 const full=!!img.closest('.canvas,.compare')
 const status=img.closest('.canvas')&&img.closest('.viewer')?.querySelector('.photoStatus')
 const cached=images.get(cacheId(p,full))
 img.classList.remove('imgfail')
 img.onclick=null
 if(cached){img.src=cached;if(status)status.hidden=true;return}
 img.dataset.busy='1'
 if(status){
  status.hidden=false
  status.textContent=p.ref?'正在加载图片…':'正在加载高清图…'
 }
 // A thumbnail (640 px) is sharper than a lightweight preview (430 px).
 // Reuse it synchronously. Never let a late response downgrade the image
 // or substitute an original for a user's own replacement.
 const show=(src,quality)=>{
  if(!src||!img.isConnected||quality<=Number(img.dataset.quality||0))return
  img.dataset.quality=quality
  img.src=src
  if(status&&quality<3&&!status.querySelector('button'))status.textContent='预览中 · 正在加载高清图…'
 }
 if(full&&!p.ref){
  show(images.get(cacheId(p,false)),2)
  show(images.get(previewId(p)),1)
  if(!img.src)fetchPhoto(p,false,refresh,true,img).then(src=>show(src,1)).catch(()=>{})
  fetchPhoto(p,false,refresh,false,img).then(src=>show(src,2)).catch(()=>{})
 }
 try{
  if(status&&!refresh&&!p.ref)await new Promise(done=>setTimeout(done,140))
  if(!img.isConnected)return
  const src=await fetchPhoto(p,full,refresh,false,full?img:null)
  show(src,3)
  if(status)status.hidden=true
 }catch{
  if(!img.isConnected)return
  if(status){
   status.innerHTML=act('retryPhoto',icon('RefreshCw',15)+(p.ref?'图片未加载，点此重试':'重试高清图'),'retryPhoto')
  }else{
   img.alt='图片加载失败，点此重试'
   img.classList.add('imgfail')
   if(!img.closest('[data-do]'))img.onclick=()=>attachPhoto(img,true)
  }
 }finally{
  delete img.dataset.busy
  if(img.dataset.reconnect){
   delete img.dataset.reconnect
   if(status&&!status.hidden&&navigator.onLine)attachPhoto(img,true)
  }
 }
}
window.addEventListener('online',()=>{
 const img=sheet.querySelector('.canvas img')
 if(img?.dataset.busy)img.dataset.reconnect='1'
 else if(sheet.querySelector('.retryPhoto'))attachPhoto(img,true)
})
const lazy=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){lazy.unobserve(e.target);queueThumb(e.target)}}),{rootMargin:'200px 0px'})
function mount(el){
 if(el===root)lazy.disconnect()
 if(el===sheet)releaseViewer()
 el.querySelectorAll('img[data-image]').forEach(img=>{
  const p=imageSource(img)
  const full=!!img.closest('.canvas,.compare')
  const src=p&&images.get(cacheId(p,full))
  if(src)img.src=src
  else if(full||img.closest('.cover'))attachPhoto(img)
  else if(el===sheet)queueThumb(img)
  else lazy.observe(img)
 })
}
async function downloadPhoto(page=false){
 const shown=imageSource($('.canvas img'))
 const m=page&&shown.pageAsset?{...shown,asset:shown.pageAsset,name:shown.name+'-图文页'}:shown
 try{const uri=await fetchPhoto(m);saveURL(uri,(m.ref?'共享':m.view||lab(m.id))+'-'+m.name+(!m.ref&&m.edition?'-'+m.edition:'')+(m.asset?'-'+m.asset.slice(-12):'')+'.'+(m.type==='image/jpeg'?'jpg':m.type.slice(6)))}
 catch{notify('下载失败，请重试',true)}
}
async function changePhoto(erase=false){
 const id=erase?viewer:editingPhoto||Date.now(),old=media(id)
 const file=$('#photoInput').files[0]
 const name=old?old.name:$('#photoName').value.trim()
 if(!erase&&(!file||!name))return warn('请选择图片并填写名称。')
 const place=old?old.room:$('#photoRoom').value
 const plan=old?isPlan(old):$('#photoType').value==='1'
 const label=erase?(!originals.has(id)?'移除':'恢复原图'):old?'替换':'添加'
 const photoUpdate=async()=>{
   const list=album.filter(p=>p.id!==id)
   if(erase)return list
   const ref=await store.upload(file)
   images.set('shared-'+ref,URL.createObjectURL(file))
   list.push({id,room:place,name,ref,type:file.type,plan})
   return list
 }
 return transact(data,label+' · '+name,{upload:!erase,photoUpdate,photoPlan:!old?plan:undefined,room:old&&inRoom(old)?room:place,message:'图库已保存并同步'})
}
function backup(){
 wrap('分享与备份',`<p class="note">显示「已同步」后，手机和电脑可查看相同内容。待同步时请勿清除浏览器数据。拿到链接的人都能修改预算、替换图片或重置手账。</p>
 ${act('share',icon('Link2',21)+'复制共享编辑链接 '+icon('Copy',17),'backuprow')}
 ${act('sync',icon('CloudCheck',21)+'刷新共享数据 <i>'+statusMsg()+'</i>','backuprow')}
 ${act('downloadjson',icon('FileDown',21)+'导出可编辑预算 <i>JSON</i>','backuprow')}
 ${act('loadjson',icon('FileUp',21)+'导入预算备份 '+icon('ChevronRight',16),'backuprow')}
 ${act('print',icon('Printer',21)+'打印预算或另存为 PDF '+icon('ChevronRight',16),'backuprow')}
 ${act('reset',icon('RotateCcw',21)+'一键重置 '+icon('ChevronRight',16),'backuprow')}
 <p class="note">预算备份含省钱选项。图片可在「设计图」中逐张下载。</p>
 <p class="note">页面版本：S9R5-R10</p>`)
}
async function copyLink(){
 try{await navigator.clipboard.writeText(location.href);close();notify('已复制共享链接，请只发给共同编辑的人')}
 catch{
  wrap('复制共享链接','<p class="note">长按下方链接，全选复制。收到的人可以共同编辑。</p><textarea readonly id="sharebox"></textarea>')
  $('#sharebox').value=location.href;$('#sharebox').select()
 }
}
function gate(message){
 $('#message').textContent=message;$('#enter').hidden=false
 const join=()=>{
  const value=$('#invite').value.trim().split('#').pop().replace(/^s=/,'')
  if(!/^[\w-]{32}$/.test(value)){$('#message').textContent='请复制完整链接，包含 # 后的内容。';return}
  location.replace(location.pathname+location.search+'#'+value)
 }
 $('#join').onclick=join;$('#invite').onkeydown=e=>{if(e.key==='Enter')join()}
}
async function start(){
 const code=location.hash.slice(1).replace(/^s=/,'')
 if(!code){gate('用你们的完整分享链接打开手账。');return}
 if(!window.isSecureContext||!crypto.subtle){gate('请使用系统浏览器，通过 HTTPS 打开共享链接。');return}
 try{
   store=await createStore(code)
   const raw=await store.initial()
   tones=raw.palette;initial=raw.initial;groups=raw.groups;project={quote:raw.quote,title:raw.title,model:raw.model,summary:raw.summary,tags:raw.tags,guide:raw.guide,book:raw.book,bookLite:raw.bookLite,labels:raw.previousLabels}
   originals=new Map(raw.originals.map(p=>[p.id,p]))
   pictureOrder=new Map(raw.order.map((id,i)=>[id,i+1]))
   filters=[...new Set([...rooms,...raw.originals.map(p=>p.collection).filter(Boolean),'柜体'])]
   if(!check(initial)||originals.size!==raw.originals.length||![1,2,3,4,7].every(id=>originals.has(id)))throw Error('initial')
   document.title='小加和小付的装修手账'
   const local=await store.previous().catch(()=>null)
   opened=true
   if(local&&/^(none|[0-9a-f]{32})$/.test(local.version)&&validState(local.state)){
    latestSeen=local.seen||'';dirty=!!local.dirty
    install(local.state,local.version)
   }else{data=clone(initial);render()}
   initNavigation()
   setTimeout(()=>{slow=true;if(!ready)cloudStatus()},1450)
   await pull()
 }catch(e){
  if($('#message'))gate(e.name==='OperationError'||e.message==='invite'?'共享链接不完整或已失效，请核对。':'原始数据暂时无法加载，请稍后刷新。')
  else throw e
 }
}
window.addEventListener('hashchange',()=>location.reload())
window.addEventListener('online',()=>{pull();setTimeout(()=>{if(!ok||dirty)pull()},900)})
window.addEventListener('offline',()=>{failure();cloudStatus()})
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&opened&&!sheet.open)pull()})
window.addEventListener('pageshow',e=>{if(e.persisted)pull()})
window.addEventListener('focus',()=>{if(opened&&!sheet.open&&Date.now()-latestSeen>4000)pull()})
setInterval(()=>{if(!document.hidden&&!sheet.open&&opened&&!writing)pull()},10500)
start()
if('serviceWorker'in navigator){
 navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'})
 .then(()=>navigator.serviceWorker.ready).then(reg=>reg.active?.postMessage('warm')).catch(()=>{})
}
