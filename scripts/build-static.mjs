import {readdir,cp,rm,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const excluded=new Set(['.git','.netlify','.gitignore','node_modules','dist','netlify','payment-server','scripts','tests','PAYMENTS-SETUP.md','package.json','package-lock.json','netlify.toml','CHATBOT-SETUP.md','LEAD-INBOX-SETUP.md']);
await rm('dist',{recursive:true,force:true});await mkdir('dist');
for(const entry of await readdir('.',{withFileTypes:true}))if(!excluded.has(entry.name)&&!entry.name.startsWith('.'))await cp(entry.name,`dist/${entry.name}`,{recursive:true});
const excludePage=new Set(['admin.html','kiosk.html','raffle.html','thank-you.html','privacy-policy.html','terms-and-conditions.html','overlay-studio.html']);
async function inject(dir){
  for(const entry of await readdir(dir,{withFileTypes:true})){
    const file=join(dir,entry.name);
    if(entry.isDirectory()){if(!['img','Site Media'].includes(entry.name))await inject(file);continue;}
    if(!entry.isFile()||! /\.(html|js)$/.test(entry.name))continue;
    const original=await readFile(file,'utf8');
    let html=original.replaceAll('https://formsubmit.co/ajax/allaroundchitown@gmail.com','/api/lead-submit').replaceAll('https://formsubmit.co/allaroundchitown@gmail.com','/api/lead-submit');
    if(entry.name.endsWith('.html')&&!excludePage.has(entry.name)&&!file.startsWith('dist/admin/')&&/<\/body>/i.test(html)&&!html.includes('/booking-chat.js')){
      html=html.replace(/<\/head>/i,'<link rel="stylesheet" href="/booking-chat.css">\n</head>').replace(/<\/body>/i,'<script src="/booking-chat.js" defer></script>\n</body>');
    }
    if(entry.name.endsWith('.html')&&/<form\b/i.test(html)&&/(?:id=["'](?:bookForm|availability-form|design-form|quote-form|raffleForm|growth-form)["']|class=["'][^"']*\blead-form\b)/i.test(html)&&!html.includes('/form-validation.js')){
      html=html.replace(/<\/head>/i,'<link rel="stylesheet" href="/form-validation.css">\n</head>').replace(/<\/body>/i,'<script src="/form-validation.js" defer></script>\n</body>');
    }
    if(html!==original)await writeFile(file,html);
  }
}
await inject('dist');
