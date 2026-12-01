const fs=require('fs');
const path=require('path');
const sharp=require('sharp');
const dir=__dirname, root=path.resolve(dir,'../../..');
const slides=JSON.parse(fs.readFileSync(path.join(dir,'preview.json'),'utf8'));
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function text(t,x,y,size,color,bold){return t.split('\n').map((line,i)=>`<text x="${x}" y="${y+size+i*size*1.3}" fill="#${color}" font-family="Arial" font-size="${size}" font-weight="${bold?700:400}">${esc(line)}</text>`).join('');}
function wrap(s,w,size){let lines=[],line='';for(const word of s.split(' ')){if((line+' '+word).trim().length>Math.floor(w/(size*.52))&&line){lines.push(line);line=word;}else line=(line+' '+word).trim();}lines.push(line);return lines.join('\n');}
(async()=>{
 for(let i=0;i<slides.length;i++){
 let body='';
 for(const o of slides[i]){
 if(o.type==='text')body+=text(o.text,o.x,o.y,o.size,o.color,o.bold);
 if(o.type==='image')body+=`<image x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" href="data:image/png;base64,${fs.readFileSync(path.join(root,'public/images',o.image)).toString('base64')}"/>`;
 if(o.type==='table'){
 const widths=o.rows[0].length===2?[o.w*.24,o.w*.76]:[o.w*.22,o.w*.43,o.w*.35];const rh=o.h/o.rows.length;
 o.rows.forEach((row,r)=>{let x=o.x;row.forEach((cell,c)=>{body+=text(wrap(cell,widths[c]-24,r?24:23),x+12,o.y+rh*r+12,r?24:23,r?'F5F6FA':'FF6B35',!r);x+=widths[c];});});
 }
 }
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#0B1020"/>${body}</svg>`;
 await sharp(Buffer.from(svg)).png().toFile(path.join(dir,`slide-${String(i+1).padStart(2,'0')}.png`));
 }
 const thumbs=await Promise.all(slides.map((_,i)=>sharp(path.join(dir,`slide-${String(i+1).padStart(2,'0')}.png`)).resize(384,216).toBuffer()));
 await sharp({create:{width:1152,height:Math.ceil(slides.length/3)*216,channels:3,background:'#ffffff'}}).composite(thumbs.map((input,i)=>({input,left:i%3*384,top:Math.floor(i/3)*216}))).png().toFile(path.join(dir,'revision.png'));
 console.log('Previsualizaciones: '+slides.length);
})();
