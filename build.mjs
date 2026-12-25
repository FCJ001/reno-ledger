// node build.mjs. Only already-sealed resources belong in the page.
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Script} from 'node:vm'
import {baseId} from './storage.js'
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n')
const base64=file=>readFileSync(new URL(file,import.meta.url)).toString('base64')
// Keep the page small: only the encrypted catalog is inlined. Full-screen
// previews (sealed/lite-*.bin) are fetched on demand and cached by sw.js.
const inline=Object.fromEntries([baseId].map(id=>[id,base64('sealed/'+id+'.bin')]))
const sources=['storage.js','icons.js','journal.js','main.js'].map(name=>read(name)
 .replace(/^import .*?;$/gm,'').replace(/^export /gm,'')).join('\n;\n')
const code='(()=>{\n"use strict";\nconst embedded='+JSON.stringify(inline)+';\n'+sources+'\n})();'
if(/<\/script/i.test(code))throw Error('Unexpected script end')
new Script(code)
const hash='sha256-'+createHash('sha256').update(code).digest('base64')
const page=read('shell.html').replace('__SCRIPT_HASH__',hash)
 .replaceAll('__ICON__','data:image/svg+xml;base64,'+base64('home.svg'))
 .replace('__STYLES__',()=>read('ui.css')).replace('__SCRIPT__',()=>code)
writeFileSync(new URL('index.html',import.meta.url),page)
// Stamp sw.js so every build gets a fresh shell cache key (and sw.js update).
const release=createHash('sha256').update(page).digest('hex').slice(0,12)
const sw=read('sw.js').replace(/release='[^']*'/,"release='"+release+"'")
writeFileSync(new URL('sw.js',import.meta.url),sw)
