// Grafika: pikselowe postacie rysowane z póz (kości + IK), scena, efekty i HUD.
// Świat 960×540 rysowany w 480×270 pikselach.
import { CHARS, MOVES, GROUND, W } from './data.js';
import { M, hurtbox } from './sim.js';
export const SW = 480, SH = 270, GY = GROUND / 2;

// ---------- kolory ----------
function hexRGB(h){h=h.replace('#','');return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)]}
function u32(c){return ((255<<24)|(c[2]<<16)|(c[1]<<8)|c[0])>>>0}
function mixc(a,b,t){return a.map((v,i)=>Math.round(v+(b[i]-v)*t))}
function toHex(c){return '#'+c.map(v=>v.toString(16).padStart(2,'0')).join('')}
const OUT = u32([20,12,28]);
function tones(hex,dk){let c=hexRGB(hex);if(dk)c=mixc(c,[24,10,44],dk);return {l:u32(mixc(c,[255,248,225],.33)),b:u32(c),s:u32(mixc(c,[34,10,52],.45)),o:OUT}}
function buildPal(def){
  const res=k=>{let v=def[k];if(v==='skin')v=def.skin;if(v==='top')v=def.top;return v||'#000000'};
  const P={},B={};
  for(const k of ['skin','hair','top','belly','arm','pants','glove','boot','belt','band']){const h=res(k);P[k]=tones(h,0);B[k]=tones(h,.3)}
  const fx=hexRGB(def.fx);
  return {P,B,def,fx:def.fx,fx2:def.fx2,fxD:toHex(mixc(fx,[30,0,60],.55))};
}
export const PALS = CHARS.map(d=>[buildPal(d),buildPal(Object.assign({},d,d.alt))]);
const sm = x => x*x*(3-2*x);
// ---------- pozy (jednostki „design”, stopy = 0, twarzą w prawo, y w dół dodatnie) ----------
const IDLE  ={hip:[0,-31],chest:[2,-47],head:[4,-58],fh:[17,-49],bh:[10,-45],ff:[12,0],bf:[-11,0]};
const PK = Object.keys(IDLE);
function ov(A,B){const o={};for(const k of PK)o[k]=B[k]||A[k];o.rot=B.rot!=null?B.rot:(A.rot||0);o.lift=B.lift!=null?B.lift:(A.lift||0);return o}
function mixp(A,B,p){p=Math.max(0,Math.min(1,p));const o={};for(const k of PK)o[k]=[A[k][0]+(B[k][0]-A[k][0])*p,A[k][1]+(B[k][1]-A[k][1])*p];o.rot=(A.rot||0)+((B.rot||0)-(A.rot||0))*p;o.lift=(A.lift||0)+((B.lift||0)-(A.lift||0))*p;return o}
function bobp(A,b){const o={rot:A.rot||0,lift:A.lift||0};for(const k of PK){const s=(k==='ff'||k==='bf')?0:(k==='hip'?b*.5:b);o[k]=[A[k][0],A[k][1]+s]}return o}
const CROUCH={hip:[-1,-18],chest:[3,-32],head:[6,-43],fh:[17,-37],bh:[11,-32],ff:[13,0],bf:[-11,0]};
const AIR   ={hip:[0,-36],chest:[3,-51],head:[5,-62],fh:[15,-53],bh:[9,-48],ff:[11,-20],bf:[-3,-18]};
const JUP   ={hip:[0,-34],chest:[2,-50],head:[4,-61],fh:[14,-58],bh:[8,-53],ff:[6,-10],bf:[-6,-6]};
const HIT   ={hip:[-3,-30],chest:[-6,-45],head:[-9,-55],fh:[8,-36],bh:[-1,-34],ff:[11,0],bf:[-13,0]};
const GUARD ={hip:[-2,-31],chest:[0,-47],head:[1,-58],fh:[11,-55],bh:[10,-49],ff:[12,0],bf:[-12,0]};
const CRGUARD=ov(CROUCH,{chest:[1,-32],head:[2,-42],fh:[11,-42],bh:[10,-37]});
const DASH  =ov(IDLE,{chest:[7,-45],head:[10,-55],hip:[1,-30],ff:[16,-3],bf:[-16,-4],fh:[16,-44],bh:[6,-40]});
const WIN   ={hip:[0,-31],chest:[1,-48],head:[2,-59],fh:[7,-84],bh:[9,-42],ff:[9,0],bf:[-9,0]};
const LIE   ={hip:[0,-31],chest:[0,-47],head:[0,-58],fh:[6,-40],bh:[-4,-38],ff:[3,0],bf:[-3,0],rot:-1.5,lift:27};
const ACT = {
 1:[IDLE,{fh:[34,-50],chest:[5,-47],head:[7,-58],hip:[1,-31]}],
 2:[IDLE,{ff:[35,-40],hip:[-2,-33],chest:[-4,-49],head:[-4,-60],fh:[9,-53],bh:[1,-47],bf:[-12,0]}],
 3:[IDLE,{bh:[38,-51],fh:[6,-45],chest:[9,-47],head:[11,-57],hip:[3,-31],ff:[18,0],bf:[-12,0]}],
 4:[CROUCH,{fh:[32,-36],chest:[6,-32],head:[9,-42]}],
 5:[CROUCH,{ff:[37,-3],hip:[-3,-17],chest:[-1,-31],head:[1,-42]}],
 6:[CROUCH,{ff:[40,-2],hip:[-5,-15],chest:[-8,-28],head:[-9,-38],fh:[4,-22],bh:[-6,-18],bf:[-14,0]}],
 7:[AIR,{fh:[29,-38],chest:[5,-50],head:[7,-60]}],
 8:[AIR,{ff:[31,-14],hip:[0,-36],chest:[-2,-51],head:[-2,-62],bf:[-6,-22]}],
 9:[AIR,{ff:[37,-28],hip:[-2,-36],chest:[-5,-50],head:[-6,-60],bf:[-8,-20],fh:[6,-56],bh:[-2,-52]}],
};
const FB_W=ov(IDLE,{fh:[-4,-38],bh:[-7,-36],chest:[-2,-46],head:[0,-57],ff:[14,0],bf:[-14,0]});
const FB_S=ov(IDLE,{fh:[29,-44],bh:[27,-41],chest:[8,-46],head:[10,-56],hip:[2,-30],ff:[16,0],bf:[-15,0]});
const UP_W=ov(CROUCH,{fh:[10,-28],bh:[6,-26]});
const UP_A=ov(IDLE,{fh:[13,-86],bh:[4,-46],chest:[5,-52],head:[7,-63],hip:[1,-34],ff:[7,-8],bf:[-6,-16]});
const SP_W=ov(IDLE,{chest:[-1,-48],head:[0,-59],fh:[-6,-48],bh:[-8,-46]});
const SP_E=ov(IDLE,{hip:[0,-38],chest:[1,-53],head:[2,-64],ff:[20,-30],bf:[-4,-16],lift:-6});
const TH_A=ov(IDLE,{fh:[25,-50],bh:[23,-46],chest:[7,-47],head:[9,-57]});
const SU_W=ov(CROUCH,{fh:[2,-34],bh:[-2,-32]});
const SU_A=ov(IDLE,{fh:[36,-50],bh:[4,-44],chest:[8,-47],head:[10,-57],ff:[18,0],bf:[-14,0]});
const SU_B=ov(IDLE,{bh:[37,-46],fh:[8,-46],chest:[9,-47],head:[11,-57],ff:[18,0],bf:[-14,0]});
// ---------- rasteryzer ----------
const FB=128,FBH=128,FOX=64,FOY=118;
const fcan=document.createElement('canvas');fcan.width=FB;fcan.height=FBH;
const fctx=fcan.getContext('2d');
const fimg=fctx.createImageData(FB,FBH),f32=new Uint32Array(fimg.data.buffer);
function cap(ax,ay,bx,by,r,T,fill){
  const R=fill?r+.45:r+1.45,R2=R*R;
  const x0=Math.max(0,Math.floor(Math.min(ax,bx)-R)),x1=Math.min(FB-1,Math.ceil(Math.max(ax,bx)+R));
  const y0=Math.max(0,Math.floor(Math.min(ay,by)-R)),y1=Math.min(FBH-1,Math.ceil(Math.max(ay,by)+R));
  const dx=bx-ax,dy=by-ay,L2=dx*dx+dy*dy;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    let t=L2?((x-ax)*dx+(y-ay)*dy)/L2:0;t=t<0?0:t>1?1:t;
    const ex=x-ax-t*dx,ey=y-ay-t*dy,d2=ex*ex+ey*ey;
    if(d2>R2)continue;
    const i=y*FB+x;
    if(!fill){f32[i]=T.o;continue}
    const k=(-.55*ex-.83*ey)/(r||1);
    f32[i]=k>.36?T.l:k<-.4?T.s:T.b;
  }
}
function grp(list){for(const c of list)cap(c[0][0],c[0][1],c[1][0],c[1][1],c[2],c[3],0);for(const c of list)cap(c[0][0],c[0][1],c[1][0],c[1][1],c[2],c[3],1)}
function fillOnly(a,b,r,T){cap(a[0],a[1],b[0],b[1],r,T,1)}
function pset(p,c){const x=Math.round(p[0]),y=Math.round(p[1]);if(x>=0&&x<FB&&y>=0&&y<FBH)f32[y*FB+x]=c}
function ik(A,B,l1,l2,bend){
  let dx=B[0]-A[0],dy=B[1]-A[1],d=Math.hypot(dx,dy)||.001;const mx=l1+l2-.5;
  if(d>mx){dx*=mx/d;dy*=mx/d;d=mx}
  const a=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-a*a)),ux=dx/d,uy=dy/d;
  return [[A[0]+ux*a-bend*h*uy,A[1]+uy*a+bend*h*ux],[A[0]+dx,A[1]+dy]];
}
const WHITE=u32([255,255,255]),EYE=u32([20,12,28]);
function rasterFighter(o){
  f32.fill(0);
  const pz=getPose(o),pal=PALS[o.ch][o.alt?1:0],P=pal.P,B=pal.B,def=pal.def,bk=def.bulk||1;
  const K=1.3,f=o.f,rot=pz.rot||0,cs=Math.cos(rot),sn=Math.sin(rot),lift=pz.lift||0;
  const T=p=>{let x=p[0],y=p[1]+30;if(rot){const nx=x*cs-y*sn,ny=x*sn+y*cs;x=nx;y=ny}y-=30;return [FOX+f*x*K,FOY+(y+lift)*K]};
  const rv=(p,dx,dy)=>[p[0]+f*(dx*cs-dy*sn),p[1]+dx*sn+dy*cs];
  const fsD=[pz.chest[0]+2,pz.chest[1]+1],bsD=[pz.chest[0]-3,pz.chest[1]+1];
  const fhD=[pz.hip[0]+2,pz.hip[1]],bhD=[pz.hip[0]-2,pz.hip[1]];
  const fA=ik(fsD,pz.fh,12,13,1),bA=ik(bsD,pz.bh,12,13,1),fL=ik(fhD,pz.ff,17,18,-1),bL=ik(bhD,pz.bf,17,18,-1);
  const hip=T(pz.hip),ch=T(pz.chest),hd=T(pz.head),mid=T([(pz.hip[0]+pz.chest[0])/2,(pz.hip[1]+pz.chest[1])/2]);
  const fs=T(fsD),bs=T(bsD),fe=T(fA[0]),fhn=T(fA[1]),be=T(bA[0]),bhn=T(bA[1]);
  const fhp=T(fhD),bhp=T(bhD),fk=T(fL[0]),ffo=T(fL[1]),bkn=T(bL[0]),bfo=T(bL[1]);
  const ank=p=>rv(p,0,-2.5),toe=p=>rv(p,4.5,-1);
  // tylna ręka i noga
  grp([[bs,be,3*bk,B.arm],[be,bhn,2.6*bk,B.arm],[bhn,bhn,3.6*bk,B.glove]]);
  grp([[bhp,bkn,4.2,B.pants],[bkn,ank(bfo),3.2,B.pants],[ank(bfo),toe(bfo),2.6,B.boot]]);
  // tułów
  grp([[bhp,fhp,4.8*bk,P.pants],[hip,mid,5.2*bk,P.belly],[mid,ch,6.4*bk,P.top],[bs,fs,4*bk,P.top]]);
  if(def.open) fillOnly(mid,rv(ch,0,-1),1.8,P.skin);
  if(def.strap) fillOnly(fs,rv(hip,-3,0),1.1,P.belt);
  fillOnly(rv(hip,-4.5,-1),rv(hip,4.5,-1),1.7,P.belt);
  // głowa
  grp([[ch,hd,2.6*bk,P.skin],[hd,hd,6,P.skin]]);
  const hp=(dx,dy)=>rv(hd,dx,dy);
  const sway=Math.sin(o.fr*.2)*1.5+(o.st===1||o.st===9?2:0);
  switch(def.hs){
   case 'mohawk': grp([[hp(-5,-4),hp(4,-5),2,P.hair],[hp(-5,-3),hp(-8,-9),1.6,P.hair],[hp(-1,-5),hp(-1,-12),1.8,P.hair],[hp(3,-5),hp(6,-11),1.6,P.hair]]);break;
   case 'pony': grp([[hp(-4,-3),hp(1,-5),4,P.hair],[hp(-5,-2),hp(-12,3+sway),2.2,P.hair],[hp(4,-5),hp(6,-1),1.4,P.hair]]);break;
   case 'bun': grp([[hp(-4,-3),hp(1,-5),4,P.hair],[hp(-6,-6),hp(-6,-6),3,P.hair]]);
     if(def.band) grp([[hp(-5,-4),hp(5,-4),1.2,P.band],[hp(-6,-4),hp(-12,0+sway),1,P.band]]);break;
   case 'bald': pset(hp(-1,-4),P.skin.l);pset(hp(0,-4),P.skin.l);grp([[hp(1,4),hp(5,3),2,P.hair]]);break;
  }
  // twarz
  pset(hp(3,-1),EYE);pset(hp(3,0),EYE);pset(hp(2,-3),EYE);pset(hp(3,-3),EYE);pset(hp(4,-3),EYE);
  // przednia noga i ręka
  grp([[fhp,fk,4.4,P.pants],[fk,ank(ffo),3.3,P.pants],[ank(ffo),toe(ffo),2.7,P.boot]]);
  grp([[fs,fe,3.2*bk,P.arm],[fe,fhn,2.8*bk,P.arm],[fhn,fhn,3.9*bk,P.glove]]);
  if(o.flash){for(let i=0;i<f32.length;i++)if(f32[i]&&f32[i]!==OUT)f32[i]=WHITE}
  fctx.putImageData(fimg,0,0);
}
export function renderFighter(g,sx,sy,o,ghosts){
  rasterFighter(o);
  if(ghosts)for(const [dx,al] of ghosts){g.globalAlpha=al;g.drawImage(fcan,Math.round(sx-FOX+dx),Math.round(sy-FOY))}
  g.globalAlpha=1;g.drawImage(fcan,Math.round(sx-FOX),Math.round(sy-FOY));
}
// ---------- piksele + scena ----------
const SPAN=[];for(let r=0;r<=20;r++){SPAN[r]=[];for(let y=-r;y<=r;y++)SPAN[r].push(Math.floor(Math.sqrt((r+.5)*(r+.5)-y*y)))}
export function pdisc(g,x,y,r,c){r=Math.max(0,Math.min(20,Math.round(r)));x=Math.round(x);y=Math.round(y);g.fillStyle=c;const s=SPAN[r];for(let i=0;i<s.length;i++)g.fillRect(x-s[i],y-r+i,s[i]*2+1,1)}
export function rect(g,x,y,w,h,c){g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))}
const GLY={A:'010101111101101',R:'110101110101101',C:'011100100100011',D:'110101101101110',E:'111100110100111',K:'101101110101101',O:'010101101101010',B:'110101110101110',W:'101101101111101',L:'100100100100111','2':'110001010100111','4':'101101111001001',H:'101101111101101',S:'011100010001110',T:'111010010010010',P:'110101110100100',Y:'101101010010010',G:'011100101101011',M:'101111101101101',N:'110101101101101',I:'111010010010111',U:'101101101101111',F:'111100110100100','!':'010010010000010',' ':'000000000000000'};
function neon(g,str,x,y,s,col,vert,on){
  for(let i=0;i<str.length;i++){const gl=GLY[str[i]]||GLY[' '];const gx=vert?x:x+i*4*s,gy=vert?y+i*6*s:y;
    for(let j=0;j<15;j++)if(gl[j]==='1'){const px=gx+(j%3)*s,py=gy+((j/3)|0)*s;
      if(on){g.fillStyle=col+'40';g.fillRect(px-2,py-2,s+4,s+4)}
      g.fillStyle=on?col:'#3a2a4a';g.fillRect(px,py,s,s);
      if(on&&s>1){g.fillStyle='#ffffffaa';g.fillRect(px,py,1,1)}}}
}
function mk(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
const bgA=mk(SW,SH),bgB=mk(SW,SH);
const BAY=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
let CROWD=[];
(function buildStage(){
  let sd=11;const rnd=()=>(sd=sd*16807%2147483647)/2147483647;
  const g=bgA.getContext('2d'),im=g.createImageData(SW,SH),d=new Uint32Array(im.data.buffer);
  const SKY=['#100828','#1a0b3c','#2a0f52','#431466','#661a6e','#8f226f','#bb2f6b','#e24a62','#ff7a52','#ffa04f'].map(h=>u32(hexRGB(h)));
  const HZ=205;
  for(let y=0;y<SH;y++){const t=Math.min(SKY.length-1.001,y/HZ*(SKY.length-1)),i=Math.floor(t),fr=t-i;
    for(let x=0;x<SW;x++)d[y*SW+x]=fr*16>BAY[(y&3)*4+(x&3)]?SKY[Math.min(i+1,SKY.length-1)]:SKY[i]}
  for(let i=0;i<110;i++){const x=rnd()*SW|0,y=rnd()*90|0;d[y*SW+x]=u32(rnd()>.7?[255,230,180]:[200,180,255])}
  const cx=240,cy=150,R=58,SUN=['#fff27a','#ffd23f','#ffb03a','#ff8a3d','#ff5d5d','#ff3d7e'].map(h=>u32(hexRGB(h)));
  for(let y=cy-R;y<=cy+R;y++)for(let x=cx-R;x<=cx+R;x++){const dx=x-cx,dy=y-cy;if(dx*dx+dy*dy>R*R)continue;
    if(y>cy-12){const k=y-(cy-12);if(k%9<1+Math.floor(k/13))continue}
    const t=(y-(cy-R))/(2*R)*(SUN.length-1),i=Math.floor(t),fr=t-i;
    d[y*SW+x]=fr*16>BAY[(y&3)*4+(x&3)]?SUN[Math.min(i+1,SUN.length-1)]:SUN[i]}
  g.putImageData(im,0,0);
  // daleka panorama
  for(const [col,hmin,hmax,win] of [['#3d1458',14,60,'#ff9ad5'],['#2a0d45',8,36,'#ffd23f']]){
    for(let x=96;x<384;){const w=10+rnd()*22|0,cen=1-Math.abs(x-240)/150,h=(hmin+rnd()*(hmax-hmin))*(.45+.55*(1-cen))|0;
      g.fillStyle=col;g.fillRect(x,HZ-h,w,h);
      for(let k=0;k<w*h/40;k++)if(rnd()>.55){g.fillStyle=win;g.fillRect(x+2+(rnd()*(w-4)|0),HZ-h+3+(rnd()*(h-6)|0),1,1)}
      x+=w+(rnd()*3|0)}
  }
  // bliskie budynki
  const bld=(x0,w,top,col)=>{g.fillStyle=col;g.fillRect(x0,top,w,SH-top);
    g.fillStyle='#00000030';for(let y=top+3;y<SH;y+=4)g.fillRect(x0,y,w,1);
    for(let y=top+12;y<190;y+=16)for(let x=x0+8;x<x0+w-12;x+=14){const lit=rnd()>.55;g.fillStyle=lit?'#ffcf6b':'#140822';g.fillRect(x,y,7,9);if(lit){g.fillStyle='#ff9a3d';g.fillRect(x,y+7,7,2)}}};
  bld(0,100,28,'#26113f');bld(384,96,52,'#221038');
  g.fillStyle='#ff7a8a';g.fillRect(99,28,1,180);g.fillStyle='#ff7a8a';g.fillRect(384,52,1,160);
  g.fillStyle='#120621';g.fillRect(64,44,30,140);g.fillStyle='#4a2a6a';g.fillRect(64,44,30,2);g.fillRect(64,182,30,2);
  g.fillStyle='#120621';g.fillRect(396,66,76,30);g.fillStyle='#4a2a6a';g.fillRect(396,66,76,2);g.fillRect(396,94,76,2);
  g.fillStyle='#0d0618';for(let x=100;x<384;x++){const u=(x-242)/142;g.fillRect(x,Math.round(70+28*(1-u*u)),1,1);g.fillRect(x,Math.round(82+22*(1-u*u)),1,1)}
  // tłum
  for(let x=-4;x<484;x+=10+rnd()*5)CROWD.push({x:x|0,h:20+rnd()*12|0,c:['#1a0b2e','#22103a','#2a1244','#170926'][rnd()*4|0],sh:['#ff3d6e','#2de2e6','#ffd23f','#5dff7a','#c77dff'][rnd()*5|0],ph:rnd()*6,arm:rnd()});
  // warstwa przednia: barierka + ulica
  const h=bgB.getContext('2d');
  h.fillStyle='#4a3a6a';h.fillRect(0,195,SW,2);h.fillRect(0,205,SW,2);h.fillStyle='#8f7bb8';h.fillRect(0,195,SW,1);
  for(let x=6;x<SW;x+=32){h.fillStyle='#4a3a6a';h.fillRect(x,193,3,22);h.fillStyle='#8f7bb8';h.fillRect(x,193,1,22)}
  const gi=h.createImageData(SW,SH-213),gd=new Uint32Array(gi.data.buffer),G1=u32(hexRGB('#2c1d45')),G2=u32(hexRGB('#231638')),G3=u32(hexRGB('#3a2858'));
  for(let y=0;y<SH-213;y++)for(let x=0;x<SW;x++){const r=rnd();gd[y*SW+x]=r>.93?G3:((y>>1)+(x>>1))&1&&r>.5?G2:G1}
  h.putImageData(gi,0,213);
  h.fillStyle='#3d2a5f';for(const y of [222,233,248,266])h.fillRect(0,y,SW,1);
  for(let i=-9;i<=9;i++){const x0=240+i*26,x1=240+i*92;for(let y=214;y<SH;y++){const t=(y-214)/(SH-214);h.fillRect(Math.round(x0+(x1-x0)*t),y,1,1)}}
  h.fillStyle='#ff8a3d55';for(let y=218;y<262;y+=3){const w=(120-(y-218)*2.2)*(0.7+rnd()*.3);if(w>0)h.fillRect(Math.round(240-w/2),y,Math.round(w),1)}
  h.fillStyle='#ff3d6e';h.fillRect(0,213,SW,2);h.fillStyle='#ff3d6e44';h.fillRect(0,215,SW,2);
  pdisc(h,408,252,8,'#140a22');pdisc(h,408,252,6,'#3a2858');h.fillStyle='#140a22';for(let i=-4;i<=4;i+=2)h.fillRect(402,252+i,13,1);
})();
export const stage={hype:0};let steam=[];
export function drawStage(g,fr){
  g.drawImage(bgA,0,0);
  const fl=(fr%260)<10&&((fr>>1)&1);
  neon(g,'ARCADE',73,52,4,'#ff3d6e',true,true);
  if(fl){g.fillStyle='#120621';g.fillRect(70,100,20,26)}
  const ph=fr%200;if(ph<120)neon(g,'24H',404,72,6,'#2de2e6',false,!(ph>100&&(fr>>2)&1));else neon(g,'KO!',404,72,6,'#ffd23f',false,true);
  const hype=stage.hype>0,base=211;
  for(const p of CROWD){const b=Math.round(Math.abs(Math.sin(fr*(hype?.28:.06)+p.ph))*(hype?4:1.5)),top=base-p.h-b;
    g.fillStyle=p.c;g.fillRect(p.x,top+7,10,p.h);g.fillRect(p.x+2,top,6,7);
    if(hype&&p.arm>.45){const a=(fr>>3)&1;g.fillRect(p.x-1,top-4-a*2,2,12);g.fillRect(p.x+9,top-4-(1-a)*2,2,12)}
    g.fillStyle='#ff7a5299';g.fillRect(p.x+7,top+1,1,5);g.fillRect(p.x+9,top+8,1,p.h-8);
    g.fillStyle=p.sh+'66';g.fillRect(p.x+1,top+10,8,2)}
  g.drawImage(bgB,0,0);
  if(fr%9===0)steam.push({x:408+(Math.random()*8-4),y:248,t:0});
  for(const s of steam){s.t++;s.y-=.45;s.x+=Math.sin(s.t*.1)*.3;g.globalAlpha=Math.max(0,.35-s.t/120);pdisc(g,s.x,s.y,2+s.t/14,'#d8c8f0')}
  g.globalAlpha=1;steam=steam.filter(s=>s.t<42);
}

// ---------- animacje ciosów: [poza bazowa, poza w chwili trafienia] ----------
const A_ = (B, X) => [B, ov(B, X)];
const ANIM = {
  jab: A_(IDLE, { fh: [34, -50], chest: [5, -47], head: [7, -58], hip: [1, -31] }),
  jab2: A_(IDLE, { fh: [40, -51], bh: [6, -44], chest: [8, -47], head: [10, -57], hip: [2, -31], ff: [16, 0] }),
  heavy: A_(IDLE, { bh: [38, -51], fh: [6, -45], chest: [9, -47], head: [11, -57], hip: [3, -31], ff: [18, 0], bf: [-12, 0] }),
  kick: A_(IDLE, { ff: [35, -40], hip: [-2, -33], chest: [-4, -49], head: [-4, -60], fh: [9, -53], bh: [1, -47], bf: [-12, 0] }),
  kick2: A_(IDLE, { ff: [40, -52], hip: [-3, -33], chest: [-6, -49], head: [-6, -60], fh: [8, -54], bh: [0, -48], bf: [-12, 0] }),
  rh: A_(IDLE, { ff: [33, -74], hip: [-4, -34], chest: [-9, -48], head: [-11, -58], fh: [4, -55], bh: [-4, -50], bf: [-10, 0] }),
  crjab: A_(CROUCH, { fh: [32, -36], chest: [6, -32], head: [9, -42] }),
  crjab2: A_(CROUCH, { fh: [37, -38], bh: [14, -32], chest: [8, -32], head: [11, -42] }),
  crup: A_(CROUCH, { fh: [14, -82], bh: [8, -40], chest: [6, -42], head: [9, -53], hip: [0, -22] }),
  crkick: A_(CROUCH, { ff: [37, -3], hip: [-3, -17], chest: [-1, -31], head: [1, -42] }),
  crkick2: A_(CROUCH, { ff: [44, -4], hip: [-4, -16], chest: [-3, -30], head: [-2, -41] }),
  sweep: A_(CROUCH, { ff: [40, -2], hip: [-5, -15], chest: [-8, -28], head: [-9, -38], fh: [4, -22], bh: [-6, -18], bf: [-14, 0] }),
  airjab: A_(AIR, { fh: [29, -38], chest: [5, -50], head: [7, -60] }),
  airkick: A_(AIR, { ff: [31, -14], hip: [0, -36], chest: [-2, -51], head: [-2, -62], bf: [-6, -22] }),
  airheavy: A_(AIR, { ff: [37, -28], hip: [-2, -36], chest: [-5, -50], head: [-6, -60], bf: [-8, -20], fh: [6, -56], bh: [-2, -52] }),
  throw: A_(IDLE, { fh: [25, -50], bh: [23, -46], chest: [7, -47], head: [9, -57] }),
  grab: A_(IDLE, { fh: [30, -52], bh: [28, -46], chest: [9, -46], head: [11, -56], ff: [16, 0] }),
  palm: A_(IDLE, { fh: [38, -50], bh: [35, -45], chest: [9, -46], head: [10, -56], hip: [2, -30], ff: [18, 0], bf: [-15, 0] }),
  slide: A_(CROUCH, { ff: [46, -2], bf: [-8, -6], hip: [-6, -12], chest: [-14, -24], head: [-18, -33], fh: [-6, -18], bh: [-12, -14] }),
  charge: A_(IDLE, { chest: [10, -44], head: [13, -53], hip: [2, -30], fh: [18, -46], bh: [12, -42], ff: [18, -2], bf: [-16, -2] }),
  lariat: A_(IDLE, { fh: [34, -52], bh: [-30, -52], chest: [1, -48], head: [2, -59] }),
  dive: A_(AIR, { ff: [30, 4], bf: [-4, -20], hip: [0, -38], chest: [-6, -52], head: [-8, -62], fh: [0, -56], bh: [-8, -52] }),
};
const prog = (t, m) => (t < m.st ? t / m.st : t < m.st + Math.min(m.act, 6) ? 1 : Math.max(0, 1 - (t - m.st - Math.min(m.act, 6)) / Math.max(4, m.rec || 8)));
function atkPose(F) {
  const m = M(F); if (!m) return IDLE;
  const t = F.mt, a = m.anim, ae = m.st + m.act;
  if (F.grab) return ANIM.grab[1];
  if (ANIM[a]) {
    const [B, X] = ANIM[a];
    if (m.air) return mixp(B, X, t < m.st ? t / m.st : 1);
    return mixp(B, X, sm(Math.max(0, Math.min(1, prog(t, m)))));
  }
  switch (a) {
    case 'fireball': if (t < m.st) return mixp(IDLE, FB_W, t / m.st); { const r = (t - ae) / m.rec; return r < 0.5 ? FB_S : mixp(FB_S, IDLE, (r - 0.5) * 2); }
    case 'upper': if (t < m.st) return mixp(IDLE, UP_W, t / m.st); if (F.vy < 0) return UP_A; return mixp(UP_A, AIR, Math.min(1, F.vy / 8));
    case 'flip': { if (t < m.st) return mixp(IDLE, CROUCH, t / m.st); const r = Math.min(1, (t - m.st) / 10); return ov(AIR, { ff: [20, -70], bf: [-2, -20], fh: [-6, -40], bh: [-10, -38], rot: -r * 2.4 }); }
    case 'flipk': { if (t < (m.jt || 4)) return mixp(IDLE, CROUCH, t / 4); if (F.vy < 0) return ov(AIR, { rot: -Math.min(1, (t - 4) / 10) * 3.1, ff: [16, -24] }); return ANIM.dive[1]; }
    case 'spin': {
      if (t < m.st) return mixp(IDLE, SP_W, t / m.st);
      if (t < ae) { const c = Math.cos((t - m.st) * 0.62); return ov(IDLE, { hip: [0, -38], chest: [1, -53], head: [2, -64], ff: [34 * c, -38], bf: [-4, -16], fh: [-13 * c + 2, -55], bh: [13 * c + 2, -53], lift: -8 }); }
      return mixp(SP_E, IDLE, (t - ae) / m.rec);
    }
    case 'super': if (t < m.st) return mixp(IDLE, SU_W, t / Math.max(1, m.st)); if (t < ae) return (Math.floor(t / 3) % 2) ? SU_A : SU_B; return mixp(SU_A, IDLE, (t - ae) / m.rec);
    case 'superk': if (t < m.st) return SU_W; if (t < ae) return (Math.floor(t / 3) % 2) ? ANIM.kick2[1] : ANIM.rh[1]; return mixp(ANIM.kick2[1], IDLE, (t - ae) / m.rec);
    case 'tele': return t < m.st ? mixp(IDLE, CROUCH, t / m.st) : mixp(CROUCH, IDLE, (t - m.st) / 6);
  }
  return IDLE;
}
const B1 = (A, f, s, k) => bobp(A, Math.round(Math.sin(f * s + k) * 1.3));
function getPose(o) {
  const F = o.F, t = F.t, fr = o.fr;
  if (F.winPose && F.s !== 'atk' && F.s !== 'ko' && F.y >= GROUND - 1) return bobp(WIN, Math.round(Math.sin(fr * 0.2) * 1.5));
  switch (F.s) {
    case 'walkF': case 'walkB': { const ph = F.x * 0.075, s = Math.sin(ph), c = Math.cos(ph); return ov(bobp(IDLE, Math.round(Math.abs(s))), { ff: [2 + 10 * s, -Math.max(0, c) * 5], bf: [-1 - 10 * s, -Math.max(0, -c) * 5] }); }
    case 'crouch': return B1(CROUCH, fr, 0.13, 0);
    case 'prejump': return mixp(IDLE, CROUCH, 0.6);
    case 'jump': return t < 7 ? JUP : AIR;
    case 'land': return mixp(CROUCH, IDLE, Math.min(1, t / Math.max(2, F.landT)));
    case 'dashF': return DASH;
    case 'dashB': return ov(IDLE, { chest: [-4, -48], head: [-6, -58], hip: [-2, -31], ff: [10, -3], bf: [-18, -5], fh: [6, -52], bh: [0, -48] });
    case 'atk': return atkPose(F);
    case 'hit': return F.cr ? ov(CROUCH, { head: [-2, -41], chest: [-3, -31], fh: [8, -30] }) : t < 3 ? ov(HIT, { head: [-11, -54] }) : HIT;
    case 'guard': case 'block': return GUARD;
    case 'cguard': case 'cblock': return CRGUARD;
    case 'air': case 'thrown': return ov(HIT, { rot: -Math.min(1, t / 6) * 1.25 });
    case 'ko': return F.y >= GROUND - 1 && t > 12 ? LIE : ov(HIT, { rot: -Math.min(1, t / 6) * 1.25 });
    case 'kd': return LIE;
    case 'rise': return mixp(LIE, CROUCH, t / 10);
  }
  return B1(IDLE, fr, 0.13, F.ch * 1.7);
}

/* ================= TEKST I HUD ================= */
const OFF = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
export function txt(g, s, x, y, size, col, align, ol) {
  g.font = size + 'px "Press Start 2P",monospace'; g.textAlign = align || 'left'; g.textBaseline = 'top';
  if (ol !== false) { g.fillStyle = ol || '#000'; const o = size >= 16 ? 2 : 1; for (const [dx, dy] of OFF) g.fillText(s, x + dx * o, y + dy * o); }
  g.fillStyle = col; g.fillText(s, x, y);
}
export function big(g, s, y, size, c1, c2, xo) {
  const x = 240 + (xo || 0); g.font = size + 'px "Press Start 2P",monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const o = size >= 32 ? 3 : 2; g.fillStyle = '#000'; g.fillText(s, x + o + 2, y + o + 2);
  for (const [dx, dy] of OFF) g.fillText(s, x + dx * o, y + dy * o);
  const gr = g.createLinearGradient(0, y - size / 2, 0, y + size / 2); gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, c1); gr.addColorStop(1, c2);
  g.fillStyle = gr; g.fillText(s, x, y);
}
export const clean = (s) => (s || '').toUpperCase().replace(/[^\x20-\x7E]/g, '?');

/* ================= RENDERER ================= */
export class Renderer {
  constructor(canvas) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.g.imageSmoothingEnabled = false;
    this.fxs = []; this.sparks = []; this.shake = 0; this.fr = 0; this.trail = [1, 1]; this.hpPrev = [1, 1]; this.hpChg = [0, 0];
    this.combo = null; this.banner = null; this.koFlash = 0; this.superFlash = 0; this.superWho = 0; this.msgs = [];
  }
  fx(type, x, y, extra) { this.fxs.push({ type, x, y, t: 0, ...extra }); }
  spark(x, y, n, c) { for (let i = 0; i < n; i++) this.sparks.push({ x, y, vx: (Math.random() - 0.5) * 12, vy: (Math.random() - 0.85) * 9, l: 14 + Math.random() * 10 | 0, c: c || (Math.random() > 0.5 ? '#fff' : '#ffd23f') }); }
  // zdarzenia z symulacji (wywoływane raz na klatkę, nie przy powtórce rollbacku)
  events(S, evs, names) {
    for (const e of evs) {
      if (e.k === 'hit') {
        this.fx(e.big ? 'big' : 'hit', e.x, e.y); this.spark(e.x, e.y, e.big ? 14 : 8); this.shake = Math.max(this.shake, e.big ? 9 : 4); stage.hype = Math.max(stage.hype, e.big ? 70 : 24);
        if (e.combo >= 2) this.combo = { n: e.combo, t: 90, side: e.by, dmg: (this.combo && this.combo.side === e.by && this.combo.t > 0 ? this.combo.dmg : 0) + e.dmg };
        else this.combo = { n: 1, t: 0, side: e.by, dmg: e.dmg };
        if (e.counter) this.msg('COUNTER', e.by, '#ff3d6e');
      } else if (e.k === 'block') this.fx('block', e.x, e.y);
      else if (e.k === 'land' || e.k === 'dash') this.fx('dust', e.x, e.y - 4);
      else if (e.k === 'thud') { this.fx('dust', e.x, e.y - 4); this.shake = Math.max(this.shake, 6); }
      else if (e.k === 'super') { this.superFlash = 44; this.superWho = e.who; this.fx('ring', S.p[e.who].x, S.p[e.who].y - 90); }
      else if (e.k === 'ex') { this.fx('ring', e.x, e.y); this.msg('EX', e.who, '#2de2e6'); }
      else if (e.k === 'tele') { this.fx('ring', e.x, e.y - 80); this.fx('ring', e.x2, e.y - 80); }
      else if (e.k === 'clash') { this.fx('big', e.x, e.y); this.spark(e.x, e.y, 12, '#fff'); }
      else if (e.k === 'tech') { this.fx('block', e.x, e.y); this.msg('TECH!', -1, '#2de2e6'); }
      else if (e.k === 'grab') { this.fx('hit', e.x, e.y); }
      else if (e.k === 'armor') { this.fx('block', e.x, e.y); this.msg('PANCERZ', -1, '#c77dff'); }
      else if (e.k === 'ko') { this.koFlash = 10; this.shake = 14; stage.hype = 260; }
    }
  }
  msg(text, side, col) { this.msgs.push({ text, side, col, t: 60 }); }
  update() {
    this.fr++;
    for (const f of this.fxs) f.t++; this.fxs = this.fxs.filter((f) => f.t < ({ hit: 10, big: 14, block: 9, dust: 14, ring: 20 }[f.type] || 12));
    for (const p of this.sparks) { p.x += p.vx; p.y += p.vy; p.vy += 0.6; p.vx *= 0.95; p.l--; } this.sparks = this.sparks.filter((p) => p.l > 0);
    this.shake *= 0.85; if (this.koFlash > 0) this.koFlash--; if (this.superFlash > 0) this.superFlash--; if (stage.hype > 0) stage.hype--;
    if (this.combo && this.combo.t > 0) this.combo.t--;
    for (const m of this.msgs) m.t--; this.msgs = this.msgs.filter((m) => m.t > 0);
  }
  drawFx(g) {
    for (const f of this.fxs) {
      const x = Math.round(f.x / 2), y = Math.round(f.y / 2), t = f.t;
      if (f.type === 'hit' || f.type === 'big') {
        const bg = f.type === 'big', Ln = (bg ? 5 : 3) + t * (bg ? 2.3 : 1.6); g.fillStyle = t < 2 ? '#ffffff' : t < 5 ? '#ffe14d' : '#ff8a1f';
        for (let i = 0; i < 8; i++) { const an = i * Math.PI / 4 + (bg ? 0 : Math.PI / 8) + (i % 2 ? 0.2 : 0), dx = Math.cos(an), dy = Math.sin(an), len = Ln * (i % 2 ? 0.7 : 1); for (let r = Math.max(1, len * 0.45); r < len; r += 1.5) g.fillRect(Math.round(x + dx * r) - 1, Math.round(y + dy * r) - 1, 2, 2); }
        if (t < 4) pdisc(g, x, y, (bg ? 7 : 5) - t, '#fff');
      } else if (f.type === 'block') { const r = 3 + t * 1.4; g.fillStyle = t < 3 ? '#ffffff' : '#2de2e6'; for (let a = 0; a < 6.28; a += 0.4) g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 2, 2); }
      else if (f.type === 'ring') { const r = 4 + t * 3; g.fillStyle = t < 6 ? '#ffffff' : '#ffd23f'; for (let a = 0; a < 6.28; a += 0.18) g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * 0.6), 2, 2); }
      else if (f.type === 'dust') { g.globalAlpha = Math.max(0, 1 - t / 14); pdisc(g, x - 3 - t * 0.6, y - t * 0.3, 2 + t * 0.35, '#b9a8d9'); pdisc(g, x + 3 + t * 0.6, y - t * 0.3, 2 + t * 0.35, '#b9a8d9'); g.globalAlpha = 1; }
    }
    for (const p of this.sparks) { g.fillStyle = p.c; g.fillRect(Math.round(p.x / 2), Math.round(p.y / 2), 2, 2); }
  }
  drawProj(g, q, alt) {
    const pal = PALS[q.ch][alt ? 1 : 0], x = q.x / 2, y = q.y / 2, dir = q.vx > 0 ? 1 : -1, fr = this.fr;
    for (let i = 1; i <= 4; i++) pdisc(g, x - dir * i * 5, y + Math.sin(fr * 0.6 + i * 2) * 2, 4.5 - i, pal.fx);
    pdisc(g, x, y, (q.ex ? 10 : 8) + ((fr >> 1) & 1), pal.fxD); pdisc(g, x, y, q.ex ? 8 : 6, pal.fx); pdisc(g, x + dir, y - 1, 3, pal.fx2);
    if (fr % 3 === 0) this.sparks.push({ x: q.x, y: q.y + (Math.random() - 0.5) * 20, vx: -dir * 2, vy: (Math.random() - 0.5) * 2, l: 8, c: pal.fx2 });
  }
  shadow(g, x, y) { const w = Math.max(6, 15 - (GROUND - y) * 0.04), sx = Math.round(x / 2); g.fillStyle = 'rgba(0,0,0,.4)'; for (let i = -2; i <= 2; i++) { const ww = Math.round(w * Math.sqrt(1 - (i / 3) * (i / 3))); g.fillRect(sx - ww, GY + 1 + i, ww * 2, 1); } }
  // opts: { names:[n1,n2], alts:[a,b], hud:true, boxes:false, info:[...] }
  draw(S, opts = {}) {
    const g = this.g, fr = this.fr; const alts = opts.alts || [0, 0];
    g.save();
    if (this.shake > 0.6) g.translate(Math.round((Math.random() - 0.5) * this.shake), Math.round((Math.random() - 0.5) * this.shake));
    drawStage(g, fr);
    if (this.superFlash > 0 || S.freeze > 0) {
      g.fillStyle = 'rgba(6,0,20,.74)'; g.fillRect(-10, -10, SW + 20, SH + 20);
      const pal = PALS[S.p[this.superWho].ch][alts[this.superWho] ? 1 : 0];
      for (let i = 0; i < 26; i++) { const y = (i * 37 + fr * 13) % SH, x = (i * 83 + fr * 29) % SW; g.fillStyle = i % 3 ? pal.fx : '#fff'; g.fillRect(x, y, 30 + i % 5 * 12, 1); }
    }
    const L = S.p.slice().sort((a, b) => (a.s === 'atk') - (b.s === 'atk'));
    for (const F of L) this.shadow(g, F.x, F.y);
    for (const F of L) {
      const m = F.s === 'atk' ? M(F) : null;
      const o = { F, f: F.face, ch: F.ch, alt: alts[F.i], fr, st: F.s === 'walkF' || F.s === 'walkB' ? 1 : F.s.startsWith('dash') ? 9 : 0, flash: (F.s === 'hit' || F.s === 'air') && F.t < 3 };
      const gh = F.s === 'dashF' || F.s === 'dashB' || (m && (m.kind === 'u' || m.anim === 'spin' || m.beh === 'slide' || m.beh === 'dive')) ? [[-F.face * 10, 0.35], [-F.face * 20, 0.15]] : null;
      if (m && m.beh === 'tele' && F.mt >= m.st - 4 && F.mt <= m.st + 3) g.globalAlpha = 0.25;
      if (F.inv > 0 && F.s === 'rise' && (fr >> 1) & 1) g.globalAlpha = 0.6;
      renderFighter(g, F.x / 2, F.y / 2, o, gh);
      g.globalAlpha = 1;
    }
    for (const q of S.proj) this.drawProj(g, q, alts[q.o]);
    this.drawFx(g);
    if (opts.boxes) this.boxes(g, S);
    g.restore();
    if (opts.hud !== false) this.hud(S, opts);
    if (this.koFlash > 0) { g.fillStyle = `rgba(255,255,255,${this.koFlash / 12})`; g.fillRect(0, 0, SW, SH); }
  }
  boxes(g, S) {
    for (const F of S.p) {
      const hu = hurtboxOf(F); if (hu) { g.strokeStyle = '#3cf'; g.strokeRect(hu[0] / 2 + 0.5, hu[2] / 2 + 0.5, (hu[1] - hu[0]) / 2, (hu[3] - hu[2]) / 2); }
      const m = M(F); if (F.s === 'atk' && m && m.hb && F.mt >= m.st && F.mt < m.st + m.act) { const a = F.x + F.face * m.hb[0], b = F.x + F.face * m.hb[1]; g.strokeStyle = '#f33'; g.strokeRect(Math.min(a, b) / 2 + 0.5, (F.y - m.hb[3]) / 2 + 0.5, Math.abs(b - a) / 2, (m.hb[3] - m.hb[2]) / 2); }
    }
  }
  hpBar(g, x, y, w, fr01, tr01, side) {
    rect(g, x - 3, y - 3, w + 6, 16, '#000'); rect(g, x - 2, y - 2, w + 4, 14, '#ffd23f'); rect(g, x - 1, y - 1, w + 2, 12, '#000'); rect(g, x, y, w, 10, '#2a0a1a');
    const hw = Math.round(w * Math.max(0, fr01)), tw = Math.round(w * Math.max(0, tr01)), Lx = (ww) => (side > 0 ? x + w - ww : x);
    rect(g, Lx(tw), y, tw, 10, '#ff2a4a');
    const bl = fr01 <= 0.25 && ((this.fr >> 3) & 1);
    rect(g, Lx(hw), y, hw, 10, bl ? '#ff6a3d' : '#ffd23f'); rect(g, Lx(hw), y, hw, 2, bl ? '#ffc0a0' : '#fff4a8'); rect(g, Lx(hw), y + 8, hw, 2, bl ? '#b8202a' : '#e09a00');
    g.fillStyle = '#00000055'; for (let i = 1; i < 10; i++) g.fillRect(x + i * w / 10 | 0, y, 1, 10);
  }
  meter(g, x, y, w, m, side) {
    const full = m >= 100, ex = m >= 50;
    rect(g, x - 2, y - 2, w + 4, 9, '#000'); rect(g, x, y, w, 5, '#1b1036');
    const mw = Math.round(w * Math.min(100, m) / 100);
    rect(g, side > 0 ? x : x + w - mw, y, mw, 5, full ? ['#ff3d6e', '#ffd23f', '#2de2e6', '#5dff7a'][(this.fr >> 2) & 3] : ex ? '#2de2e6' : '#1f8a9e');
    rect(g, side > 0 ? x : x + w - mw, y, mw, 1, '#ffffff88'); rect(g, x + w / 2, y - 1, 1, 7, '#000');
    txt(g, full ? 'SUPER MAX!' : ex ? 'EX' : 'SUPER', side > 0 ? x : x + w, y - 11, 8, full ? ((this.fr >> 3) & 1 ? '#fff' : '#ffd23f') : ex ? '#2de2e6' : '#b9a8d9', side > 0 ? 'left' : 'right');
  }
  hud(S, opts) {
    const g = this.g, fr = this.fr, [A, B] = S.p, names = opts.names || ['1P', '2P'];
    const h = [A.hp / A.hpMax, B.hp / B.hpMax];
    for (let i = 0; i < 2; i++) { if (h[i] !== this.hpPrev[i]) { this.hpChg[i] = fr; this.hpPrev[i] = h[i]; } if (h[i] > this.trail[i]) this.trail[i] = h[i]; else if (fr - this.hpChg[i] > 28) this.trail[i] = Math.max(h[i], this.trail[i] - Math.max(0.004, (this.trail[i] - h[i]) * 0.08)); }
    this.hpBar(g, 12, 10, 200, h[0], this.trail[0], 1); this.hpBar(g, 268, 10, 200, h[1], this.trail[1], -1);
    rect(g, 220, 3, 40, 28, '#000'); rect(g, 222, 5, 36, 24, '#1b1036'); rect(g, 222, 5, 36, 2, '#3b2a5c');
    const sec = Math.ceil(S.timer / 60), tc = S.phase === 'fight' && sec <= 10 && ((fr >> 3) & 1) ? '#ff3d6e' : '#ffd23f';
    txt(g, S.cfg.training ? '--' : String(sec).padStart(2, '0'), 240, 9, 16, tc, 'center', false);
    txt(g, clean(names[0]), 12, 27, 8, '#fff'); txt(g, CHARS[A.ch].name, 12, 37, 8, CHARS[A.ch].col);
    txt(g, clean(names[1]), 468, 27, 8, '#fff', 'right'); txt(g, CHARS[B.ch].name, 468, 37, 8, CHARS[B.ch].col, 'right');
    if (!S.cfg.training) for (let i = 0; i < S.cfg.rounds; i++) for (const [s, x] of [[0, 203 - i * 12], [1, 268 + i * 12]]) {
      const on = i < S.wins[s]; rect(g, x, 27, 9, 9, '#000'); rect(g, x + 1, 28, 7, 7, on ? '#ffd23f' : '#2a1d4a');
      if (on) { g.fillStyle = '#b8202a'; g.fillRect(x + 2, 29, 1, 3); g.fillRect(x + 6, 29, 1, 3); g.fillRect(x + 3, 32, 1, 2); g.fillRect(x + 5, 32, 1, 2); g.fillRect(x + 4, 33, 1, 1); }
    }
    this.meter(g, 12, 258, 120, A.meter, 1); this.meter(g, 348, 258, 120, B.meter, -1);
    const c = this.combo;
    if (c && c.t > 0 && c.n >= 2) {
      const x = c.side === 0 ? 14 : 466, al = c.side === 0 ? 'left' : 'right', j = c.t > 80 ? (c.t - 80) % 2 : 0;
      txt(g, c.n + ' HITS', x, 62 - j, 16, ['#ffd23f', '#ff8a1f'][(fr >> 2) & 1], al, '#000');
      txt(g, 'COMBO! ' + c.dmg, x, 82, 8, '#fff', al);
    }
    for (const m of this.msgs) { const x = m.side === 0 ? 14 : m.side === 1 ? 466 : 240, al = m.side === 0 ? 'left' : m.side === 1 ? 'right' : 'center'; txt(g, m.text, x, 96 + (60 - m.t) * 0.2, 8, m.col, al); }
    if (this.superFlash > 0 || S.freeze > 0) {
      const who = this.superWho, x = (44 - this.superFlash) * 30 - 200, mv = M(S.p[who]);
      rect(g, 0, 112, SW, 30, CHARS[S.p[who].ch].col + 'cc'); rect(g, 0, 112, SW, 2, '#fff'); rect(g, 0, 140, SW, 2, '#fff');
      big(g, clean(mv && mv.name ? mv.name : 'SUPER') + '!!', 127, 20, '#fff', '#ffd23f', Math.min(0, x));
    }
    if (S.phase === 'intro') {
      if (S.pt < 64) { const fin = S.wins[0] === S.cfg.rounds - 1 && S.wins[1] === S.cfg.rounds - 1 && S.cfg.rounds > 1; const xo = Math.max(0, (24 - S.pt)) * -24; big(g, fin ? 'FINAL ROUND' : 'ROUND ' + S.round, 120, fin ? 24 : 32, '#ffd23f', '#ff6a2b', xo); }
      else big(g, 'FIGHT!', 120, S.pt < 70 ? 48 : 40, '#ff3d6e', '#8e1f5a');
    } else if (S.phase === 'ko' || S.phase === 'over') {
      const el = S.phase === 'ko' ? S.pt : 200;
      if (S.phase === 'ko' && el < 90) { if (S.timeUp) big(g, 'TIME', 120, 48, '#ffd23f', '#ff6a2b'); else big(g, 'K.O.', 120, 64 - (el < 6 ? (6 - el) * 4 : 0), '#ff3d6e', '#8e1f5a'); }
      else {
        const w = S.phase === 'over' ? S.matchWinner : S.winner;
        const res = w === -2 ? 'DRAW' : opts.persp != null ? (w === opts.persp ? 'YOU WIN' : 'YOU LOSE') : clean(names[w]) + ' WINS';
        big(g, res, 104, res.length > 12 ? 20 : 32, '#ffd23f', '#ff6a2b');
        if (w >= 0 && S.p[w].hp >= S.p[w].hpMax) big(g, 'PERFECT!', 140, 24, '#fff', '#ff3d6e');
      }
    }
    if (opts.info) opts.info.forEach((l, i) => txt(g, l, 240, 46 + i * 11, 8, '#2de2e6', 'center'));
  }
}
function hurtboxOf(F) { return hurtbox(F); }
export { getPose };
