// Dźwięki syntetyzowane (Web Audio).
let AC=null,NOISE=null;
export const audio={muted:localStorage.getItem('sb_mute')==='1'};
export function setMuted(m){audio.muted=m;localStorage.setItem('sb_mute',m?'1':'0')}
export function ac(){if(!AC){AC=new(window.AudioContext||window.webkitAudioContext)();const b=AC.createBuffer(1,AC.sampleRate*.6|0,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;NOISE=b}if(AC.state==='suspended')AC.resume();return AC}
function tone(type,f0,f1,dur,vol,delay){const a=ac(),t=a.currentTime+(delay||0),o=a.createOscillator(),g=a.createGain();o.type=type;o.frequency.setValueAtTime(f0,t);if(f1)o.frequency.exponentialRampToValueAtTime(f1,t+dur);g.gain.setValueAtTime(vol||.05,t);g.gain.exponentialRampToValueAtTime(.0005,t+dur);o.connect(g).connect(a.destination);o.start(t);o.stop(t+dur+.02)}
function noise(dur,vol,freq,delay){const a=ac(),t=a.currentTime+(delay||0),s=a.createBufferSource(),fl=a.createBiquadFilter(),g=a.createGain();s.buffer=NOISE;fl.type='lowpass';fl.frequency.value=freq;g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0005,t+dur);s.connect(fl).connect(g).connect(a.destination);s.start(t);s.stop(t+dur+.02)}
export function sfx(n){if(audio.muted)return;try{switch(n){
 case 'swing':noise(.06,.03,3000);break;
 case 'swing2':noise(.1,.05,2000);break;
 case 'hit':noise(.08,.16,1800);tone('square',220,90,.08,.05);break;
 case 'hhit':noise(.18,.22,900);tone('square',150,45,.18,.07);break;
 case 'block':tone('square',900,500,.05,.04);noise(.04,.07,4000);break;
 case 'jump':tone('square',300,600,.07,.02);break;
 case 'dash':noise(.12,.06,1500);break;
 case 'fireball':tone('sawtooth',520,110,.32,.05);noise(.25,.05,2500);break;
 case 'super':[0,1,2,3,4,5].forEach(i=>tone('square',260*Math.pow(1.26,i),0,.1,.05,i*.05));break;
 case 'ko':tone('sawtooth',420,40,1,.08);noise(.7,.16,600);break;
 case 'round':tone('square',440,0,.12,.05);tone('square',660,0,.2,.05,.13);break;
 case 'fight':[523,659,784,1046].forEach((f,i)=>tone('square',f,0,.12,.05,i*.07));break;
 case 'select':tone('square',880,0,.06,.04);tone('square',1320,0,.08,.04,.05);break;
 case 'coin':tone('square',988,0,.08,.05);tone('square',1318,0,.3,.05,.08);break;
 case 'thud':noise(.14,.14,380);break;
 case 'land':noise(.05,.04,800);break;
 case 'throw':noise(.22,.14,700);tone('square',200,60,.2,.05);break;
 case 'counter':tone('square',1200,600,.12,.05);noise(.1,.1,3000);break;
 case 'tech':tone('square',700,1400,.08,.05);noise(.06,.08,5000);break;
 case 'ex':tone('square',600,1200,.15,.05);break;
 case 'cursor':tone('square',660,0,.04,.03);break;
 case 'challenger':[0,1,0,1,0,1].forEach((v,i)=>tone('square',v?880:660,0,.09,.05,i*.1));break;
}}catch(e){}}
