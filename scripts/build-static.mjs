import {readdir,cp,rm,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,basename} from 'node:path';
const excluded=new Set(['.git','.netlify','.gitignore','node_modules','dist','netlify','payment-server','scripts','tests','PAYMENTS-SETUP.md','package.json','package-lock.json','netlify.toml','CHATBOT-SETUP.md']);
await rm('dist',{recursive:true,force:true});await mkdir('dist');
for(const entry of await readdir('.',{withFileTypes:true}))if(!excluded.has(entry.name)&&!entry.name.startsWith('.'))await cp(entry.name,`dist/${entry.name}`,{recursive:true});
// Load the assistant on public-facing landing pages, including generated SEO subdirectories.
const excludePage=new Set(['admin.html','kiosk.html','raffle.html','thank-you.html','privacy-policy.html','terms-and-conditions.html','overlay-studio.html']);
async function inject(dir){
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const file=join(dir,entry.name);
    if(entry.isDirectory()) {if(!['img','Site Media'].includes(entry.name)) await inject(file);continue;}
    if(!entry.isFile()||!entry.name.endsWith('.html')||excludePage.has(entry.name))continue;
    const html=await readFile(file,'utf8');
    if(!/<\/body>/i.test(html)||html.includes('/booking-chat.js'))continue;
    const injected=html.replace(/<\/head>/i,'<link rel="stylesheet" href="/booking-chat.css">\n</head>')
      .replace(/<\/body>/i,'<script src="/booking-chat.js" defer></script>\n</body>');
    await writeFile(file,injected);
  }
}
await inject('dist');
