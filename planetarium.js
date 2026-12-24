{
const A = Astronomy, S = SKY, $ = id => document.getElementById(id);
const D = Math.PI/180, MIN = 6e4, HOUR = 36e5, DAY = 864e5;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x,a,b) => Math.max(a,Math.min(b,x)), mix = (a,b,p) => a+(b-a)*p;
const vec = (ra,de) => [Math.cos(de*D)*Math.cos(ra*D), Math.cos(de*D)*Math.sin(ra*D), Math.sin(de*D)];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const esc = s => String(s).replace(/[&<>"']/g, c => '&#'+c.charCodeAt(0)+';');
const store = { get(k,d){ try{ return JSON.parse(localStorage.getItem('sky.'+k)) ?? d }catch{ return d } }, set(k,v){ try{ localStorage.setItem('sky.'+k,JSON.stringify(v)) }catch{} } };

/* ---------- place and time ---------- */
const placeOf = a => ({name:a[0],lat:a[1],lon:a[2],tz:a[3]});
function guessPlace(){
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const city = (tz||'').split('/').pop().replace(/_/g,' ');
  const alias = {Calcutta:'Kolkata',Saigon:'Ho Chi Minh',Kiev:'Kyiv',Katmandu:'Kathmandu',Rangoon:'Yangon','Buenos Aires':'Buenos Aires'};
  const hit = S.places.find(p => p[0]===(alias[city]||city)) || S.places.find(p => p[3]===tz);
  if (hit) return placeOf(hit);
  const lon = -new Date().getTimezoneOffset()/4;
  return placeOf(S.places.filter(p => Math.abs(p[1])<55).sort((a,b)=>Math.abs(a[2]-lon)-Math.abs(b[2]-lon))[0]);
}
let place = store.get('place',null) || guessPlace(), obs;
const zoned = (t,o) => new Intl.DateTimeFormat(undefined,{timeZone:place.tz,...o}).format(t);
const fmtT = t => zoned(t,{hour:'numeric',minute:'2-digit'});
const fmtD = t => zoned(t,{weekday:'short',day:'numeric',month:'short'});
function parts(t){ const o={}; for(const p of new Intl.DateTimeFormat('en-US',{timeZone:place.tz,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric'}).formatToParts(t)) o[p.type]=+p.value; return o }
function fromLocal(y,m,d,h){ // local wall time -> timestamp
  const want = Date.UTC(y,m-1,d,h); let t = want;
  for (let i=0;i<3;i++){ const p=parts(t); t += want-Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute) }
  return t;
}

let simT = Date.now(), live = true, lapse = false;
let night; // {noon, alts[], sunset, dusk, dark, dawn, sunrise}
const horM = t => { const r = A.Rotation_EQJ_HOR(A.MakeTime(new Date(t)),obs).rot; // rows: east, north, up
  return [[-r[0][1],-r[1][1],-r[2][1]],[r[0][0],r[1][0],r[2][0]],[r[0][2],r[1][2],r[2][2]]] };
const ap = (m,v) => [dot(m[0],v),dot(m[1],v),dot(m[2],v)];
const altOf = (m,v) => Math.asin(clamp(dot(m[2],v),-1,1))/D;
const azOf = h => (Math.atan2(h[0],h[1])/D+360)%360;
function bodyVec(b,t){ const e = A.Equator(b,A.MakeTime(new Date(t)),obs,false,true); return Object.assign(vec(e.ra*15,e.dec),{dist:e.dist,ra:e.ra*15,dec:e.dec}) }
const sunAlt = t => altOf(horM(t),bodyVec('Sun',t));

function setNight(t){
  let p = parts(t), n = fromLocal(p.year,p.month,p.day,12);
  if (t<n){ const y=parts(n-DAY); const prev=fromLocal(y.year,y.month,y.day,12);
    // before noon: still last night if the sky is dark, otherwise look ahead to tonight
    if (sunAlt(t)<-6 || !live) n = prev; }
  if (night && night.noon===n && night.place===place) return false;
  const alts=[]; for(let i=0;i<=288;i++) alts.push(sunAlt(n+i*5*MIN));
  const cross=(lim,down)=>{ const r=[]; for(let i=0;i<288;i++){ const a=alts[i]-lim,b=alts[i+1]-lim; if(down?(a>=0&&b<0):(a<0&&b>=0)) r.push(n+(i+a/(a-b))*5*MIN) } return down?r[0]:r[r.length-1] };
  const low = Math.min(...alts), lowT = n+alts.indexOf(low)*5*MIN;
  night = {noon:n,place,alts,low,lowT,sunset:cross(-.833,1),sunrise:cross(-.833,0),civil:cross(-6,1),dark:cross(-12,1),dawn:cross(-12,0),civilEnd:cross(-6,0)};
  if (low>-12){ night.dark=night.dawn=undefined }
  // darkest usable window, also valid for polar day and polar night
  night.from = night.dark ?? (low<-12 ? n : (night.civil ?? lowT));
  night.to = night.dawn ?? (low<-12 ? n+DAY : (night.civilEnd ?? lowT));
  if (night.to<=night.from) night.to = night.from+HOUR;
  drawRibbon(); return true;
}

/* ---------- catalogue ---------- */
const N = S.stars.length;
const sv = S.stars.map(s => vec(s[0],s[1]));
function starRGB(bv){ const st=[[-.35,155,178,255],[0,202,216,255],[.4,248,247,255],[.8,255,236,208],[1.2,255,208,158],[1.8,255,170,112]]; let i=0; while(i<4&&bv>st[i+1][0])i++; const a=st[i],b=st[i+1],p=clamp((bv-a[0])/(b[0]-a[0]),0,1); return [1,2,3].map(j=>Math.round(mix(a[j],b[j],p))) }
const bodies = [
  {n:'Sun',c:'#fff4d6',r:695700},{n:'Moon',c:'#f4f1e6',r:1737.4},{n:'Mercury',c:'#e8d6c2',r:2439.7},{n:'Venus',c:'#fff7e2',r:6051.8},{n:'Mars',c:'#ffa06e',r:3389.5},
  {n:'Jupiter',c:'#ffeccb',r:69911},{n:'Saturn',c:'#f5dfae',r:58232},{n:'Uranus',c:'#c3ebf0',r:25362},{n:'Neptune',c:'#9dbbff',r:24622}];
const B = Object.fromEntries(bodies.map(b=>[b.n,b]));
const dsoType = {pn:'Planetary nebula',rn:'Reflection nebula',e:'Elliptical galaxy',gc:'Globular cluster',snr:'Supernova remnant',i:'Irregular galaxy',sfr:'Star-forming nebula',s:'Spiral galaxy',pos:'Group of stars',oc:'Open star cluster'};
const dsos = S.messier.map(m=>({id:m[0],n:m[1]==='Andromeda'?'Andromeda Galaxy':m[1],type:m[2],mag:m[3],size:m[4],v:vec(m[5],m[6]),ra:m[5],dec:m[6]}));
dsos.push({id:'LMC',n:'Large Magellanic Cloud',type:'i',mag:.9,size:[400],ra:80.9,dec:-69.8},{id:'SMC',n:'Small Magellanic Cloud',type:'i',mag:2.7,size:[200],ra:13.2,dec:-72.8},
  {id:'NGC 5139',n:'Omega Centauri',type:'gc',mag:3.9,size:[36],ra:201.7,dec:-47.48},{id:'NGC 869',n:'Double Cluster',type:'oc',mag:3.7,size:[60],ra:34.9,dec:57.14},{id:'NGC 3372',n:'Carina Nebula',type:'sfr',mag:1,size:[120],ra:161.3,dec:-59.9});
dsos.forEach(d=>d.v=d.v||vec(d.ra,d.dec));
const cons = S.cons.map(c=>({id:c[0],n:c[1],en:c[2],gen:c[3],rank:c[4],v:vec(c[5],c[6])}));
const conBy = {}; cons.forEach(c=>conBy[c.id]=conBy[c.id]||c);
const figures = Object.entries(S.lines).map(([id,ls])=>({id,ls:ls.map(l=>{const o=[];for(let i=0;i<l.length;i+=2)o.push(vec(l[i],l[i+1]));return o})}));
const nameOf = i => { const m=S.names[i]; if(!m) return 'Unnamed star'; const g=conBy[m[2]]?.gen||''; return m[0] || (m[1]+' '+g).trim() };

/* ---------- view ---------- */
const gc = $('gl'), oc = $('over'), c2 = oc.getContext('2d');
let W=1,H=1,dpr=1,k=1, cx=0,cy=0, tx=0,ty=0;
let az=180, alt=25, fov=80;
let cam=[[1,0,0],[0,0,1],[0,1,0]], M, sunH, moonH, moonIllum=0, moonL=0, lim=6, sunA=-30;
let sel=null, track=null, hiCon=[], fly=null;
const opt = Object.assign({lines:true,names:true,mw:true,ground:true,grid:false,day:true,red:false,voice:false,sky:0},store.get('opt',{}));

function setCam(){
  alt = clamp(alt,opt.ground?-15:-89,89.5); az=(az+360)%360; fov=clamp(fov,.01,150);
  const a=az*D,b=alt*D,sa=Math.sin(a),ca=Math.cos(a),sb=Math.sin(b),cb=Math.cos(b);
  cam=[[ca,-sa,0],[-sb*sa,-sb*ca,cb],[cb*sa,cb*ca,sb]];
  k=Math.min(freeW(),freeH())/2/Math.tan(fov*D/4);
}
const proj = h => { const z=dot(cam[2],h), q=k/(1+z); return z<-.8?null:[cx+dot(cam[0],h)*q, cy-dot(cam[1],h)*q, z] };
const pe = v => proj(ap(M,v));
function unproj(x,y){ const X=(x-cx)/k,Y=(cy-y)/k,r=X*X+Y*Y,f=[2*X/(1+r),2*Y/(1+r),(1-r)/(1+r)]; return [0,1,2].map(i=>cam[0][i]*f[0]+cam[1][i]*f[1]+cam[2][i]*f[2]) }
const wide = () => W>760;
let boxW=0, boxH=0;
const freeW = () => wide()? W-boxW : W, freeH = () => Math.max(120,(wide()? H-90 : H-110-boxH));
function aim(){ const c=$('card'), on=!c.hidden; boxW=on&&wide()?Math.min(400,W*.45):0; boxH=on&&!wide()?c.offsetHeight:0; tx=boxW+(W-boxW)/2; const rc=c.getBoundingClientRect(); cardR=[rc.left,rc.top,rc.right,rc.bottom]; topL=$('place').getBoundingClientRect().right; topR=$('find').getBoundingClientRect().left; ty=wide()? (H-90)/2+18 : 60+(H-110-boxH-60)/2; }
const hill = a => { a*=D; return Math.max(2.2+1.1*Math.sin(a*3+1)+.7*Math.sin(a*7+2.2)+.35*Math.sin(a*17)+.6, 3.4+1.3*Math.sin(a*2+4)+.8*Math.sin(a*5+.7)+.25*Math.sin(a*23)) };
const upH = h => !opt.ground || Math.asin(clamp(h[2],-1,1))/D > hill(azOf(h));

/* ---------- WebGL sky ---------- */
const gl = gc.getContext('webgl',{antialias:false,alpha:false,preserveDrawingBuffer:false});
let P1,P2,quad,starBuf;
const skyFS = `precision highp float;
uniform vec2 ctr;uniform float zoom,k,moonL,pol,mwOn,pass,sunA,seed;uniform mat3 cam,toEq;uniform vec3 sun,moon;uniform sampler2D mw;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h3(vec3 p){p=fract(p*.3183+vec3(.1,.17,.13));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return .5*ns(p)+.27*ns(p*2.1+3.)+.15*ns(p*4.3+7.)+.08*ns(p*9.+1.);}
float trees(float azd,float n,float s){float c=azd/360.*n,i=floor(c),f=fract(c);float h=.35+.65*h1(i+s);h*=smoothstep(.25,.6,h1(floor(i/9.)+s*3.));return h*max(0.,1.-abs(f-.5)*2.1);}
vec3 sky(vec3 d){
 float a=max(d.z,0.),h=pow(1.-a,3.);
 vec3 c=mix(vec3(.012,.024,.052),vec3(.035,.078,.118),h);
 float tw=smoothstep(-17.,-2.,sunA),day=smoothstep(-6.,9.,sunA);
 vec2 sd=normalize(sun.xy+1e-5),dd=normalize(d.xy+1e-5);float near=.5+.5*dot(sd,dd);
 vec3 hz=mix(vec3(.16,.27,.40),vec3(.98,.50,.30),near*near*near*exp(-a*4.));
 vec3 twc=mix(vec3(.05,.13,.27),hz,exp(-a*3.2)*(.35+.65*near));
 c=mix(c,twc,tw*(.25+.75*near*mix(1.,exp(-a*1.5),1.-tw)+.0));
 c=mix(c,mix(vec3(.15,.36,.66),vec3(.62,.77,.88),h),day);
 float md=max(dot(d,moon),0.);
 c+=moonL*(1.-day)*(vec3(.012,.026,.046)*(1.+h)+zoom*(vec3(.05,.06,.07)*pow(md,60.)+vec3(.2,.22,.24)*pow(md,900.)));
 float sdn=max(dot(d,sun),0.);c+=smoothstep(-3.,2.,sunA)*(vec3(1.,.85,.6)*pow(sdn,700.)*.6+vec3(.3,.22,.12)*pow(sdn,18.));
 c+=pol*(1.-day)*(vec3(.17,.135,.11)*exp(-a*4.5)+vec3(.022,.024,.028));
 float f=mwOn*(1.-smoothstep(-15.,-7.,sunA))*(1.-.72*moonL)*max(0.,1.-1.15*pol);
 if(f>.01){vec3 e=normalize(toEq*d);vec2 uv=vec2(atan(e.y,e.x)/6.2831853,.5-asin(clamp(e.z,-1.,1.))/3.14159265);
  float m=texture2D(mw,uv).r,n=fbm(e*13.),n2=fbm(e*34.+5.);
  float g=pow(m,1.15)*(.35+1.15*n)*(.72+.6*n2);g*=1.-.55*smoothstep(.5,.72,fbm(e*9.+11.))*smoothstep(.12,.5,m);
  c+=f*g*mix(vec3(.36,.45,.62),vec3(.88,.72,.60),smoothstep(.15,.9,m))*smoothstep(0.,.35,a)*.95;}
 return c;}
void main(){
 vec2 q=(gl_FragCoord.xy-ctr)/k;float r2=dot(q,q);vec3 d=cam*(vec3(2.*q,1.-r2)/(1.+r2));
 float dz=(h1(dot(gl_FragCoord.xy,vec2(.129,.782))+seed)-.5)/180.;
 if(pass<.5){gl_FragColor=vec4(sky(d)+dz,1.);return;}
 float a=degrees(asin(clamp(d.z,-1.,1.))),z=atan(d.x,d.y),zd=degrees(z);if(zd<0.)zd+=360.;z=radians(zd);
 float far=3.4+1.3*sin(z*2.+4.)+.8*sin(z*5.+.7)+.25*sin(z*23.),nr=2.2+1.1*sin(z*3.+1.)+.7*sin(z*7.+2.2)+.35*sin(z*17.);
 float px=degrees(2./k)*1.2;nr+=max(trees(zd,560.,1.)*1.15,trees(zd,960.,5.)*.75);
 float af=smoothstep(far+px,far-px,a),an=smoothstep(nr+px,nr-px,a);
 vec3 base=sky(normalize(vec3(d.xy,.05)));float lit=.10*moonL+smoothstep(-8.,10.,sunA)*.5;
 vec3 cf=base*.62+vec3(.006,.014,.02)+lit*vec3(.08,.14,.13);
 vec3 cn=base*.16+vec3(.004,.010,.014)+lit*vec3(.14,.22,.16)*(.5+.5*smoothstep(-25.,3.,a));
 gl_FragColor=vec4(mix(cf,cn,an)+dz,max(af,an));}`;
const starVS = `precision highp float;attribute vec3 p;attribute vec4 c;uniform mat3 toHor,camT;uniform vec2 ctr,res;uniform float k,lim,dpr,tm,tw;varying vec4 col;varying float sz;
void main(){vec3 h=toHor*p,v=camT*h;float ex=.16/(max(h.z,0.)+.045);float b=lim-(c.a+ex);
 if(v.z<-.75||b<=0.){gl_Position=vec4(9.,9.,9.,1.);gl_PointSize=0.;return;}
 vec2 q=v.xy/(1.+v.z)*k+ctr;gl_Position=vec4(q/res*2.-1.,0.,1.);
 float t=1.+tw*(.05+.4*min(ex,.8))*sin(tm*(3.+4.*fract(c.a*37.+p.x*91.))+p.y*700.);
 sz=(1.7+pow(b,1.22)*.92)*2.2*dpr*mix(1.,t,.5);gl_PointSize=sz;col=vec4(c.rgb,clamp(.22+b*.24,0.,1.)*t);}`;
const starFS = `precision highp float;varying vec4 col;varying float sz;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;
 float core=exp(-r*r*11.),halo=pow(1.-r,3.)*.30;gl_FragColor=vec4(mix(col.rgb,vec3(1.),core*.55)*col.a*(core+halo),1.);}`;
function prog(vs,fs){ const p=gl.createProgram(); for(const [t,s] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){ const o=gl.createShader(t); gl.shaderSource(o,s); gl.compileShader(o); if(!gl.getShaderParameter(o,gl.COMPILE_STATUS)&&!gl.isContextLost()) throw Error(gl.getShaderInfoLog(o)); gl.attachShader(p,o) } gl.linkProgram(p);
  const u={}; for(let i=0,n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i<n;i++){ const q=gl.getActiveUniform(p,i).name; u[q]=gl.getUniformLocation(p,q) } return {p,u} }
let glOK=false;
function initGL(){
  P1=prog('attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}',skyFS); P2=prog(starVS,starFS);
  quad=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,quad); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const f=new Float32Array(N*7); S.stars.forEach((s,i)=>f.set([...sv[i],...starRGB(s[3]).map(c=>c/255),s[2]],i*7));
  starBuf=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,starBuf); gl.bufferData(gl.ARRAY_BUFFER,f,gl.STATIC_DRAW);
  const tex=gl.createTexture(), im=new Image(); gl.bindTexture(gl.TEXTURE_2D,tex); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,1,1,0,gl.RGB,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0]));
  im.onload=()=>{ gl.bindTexture(gl.TEXTURE_2D,tex); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,im); for(const [a,b] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.REPEAT],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D,a,b) };
  im.src=S.milkyWay; glOK=true;
}
if(gl){ try{ initGL() }catch(e){ console.error(e) } gc.addEventListener('webglcontextlost',e=>{e.preventDefault();glOK=false}); gc.addEventListener('webglcontextrestored',()=>initGL()) }
const colMajor = r => [r[0][0],r[1][0],r[2][0],r[0][1],r[1][1],r[2][1],r[0][2],r[1][2],r[2][2]];
const tr = r => [0,1,2].map(i=>[r[0][i],r[1][i],r[2][i]]);
function drawGL(now){
  const {p,u}=P1, pol=[0,.5,.9][opt.sky], ctr=[cx*dpr,(H-cy)*dpr];
  gl.viewport(0,0,gc.width,gc.height); gl.disable(gl.BLEND); gl.useProgram(p);
  const box=()=>{ gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER,quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(gl.getAttribLocation(p,'a'),2,gl.FLOAT,false,0,0); gl.disableVertexAttribArray(1); gl.drawArrays(gl.TRIANGLES,0,3) };
  gl.uniform2fv(u.ctr,ctr); gl.uniform1f(u.k,k*dpr); gl.uniform1f(u.moonL,moonL); gl.uniform1f(u.pol,pol); gl.uniform1f(u.mwOn,opt.mw?1:0); gl.uniform1f(u.sunA,sunA); gl.uniform1f(u.seed,0); gl.uniform1f(u.zoom,clamp(fov/30,.12,1));
  gl.uniformMatrix3fv(u.cam,false,colMajor(tr(cam))); gl.uniformMatrix3fv(u.toEq,false,colMajor(tr(M))); gl.uniform3fv(u.sun,sunH); gl.uniform3fv(u.moon,moonH);
  gl.uniform1f(u.pass,0); box();
  const q=P2; gl.useProgram(q.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE); gl.bindBuffer(gl.ARRAY_BUFFER,starBuf);
  const lp=gl.getAttribLocation(q.p,'p'), lc=gl.getAttribLocation(q.p,'c'); gl.enableVertexAttribArray(lp); gl.enableVertexAttribArray(lc);
  gl.vertexAttribPointer(lp,3,gl.FLOAT,false,28,0); gl.vertexAttribPointer(lc,4,gl.FLOAT,false,28,12);
  gl.uniformMatrix3fv(q.u.toHor,false,colMajor(M)); gl.uniformMatrix3fv(q.u.camT,false,colMajor(cam)); gl.uniform2fv(q.u.ctr,ctr); gl.uniform2f(q.u.res,gc.width,gc.height);
  gl.uniform1f(q.u.k,k*dpr); gl.uniform1f(q.u.lim,lim); gl.uniform1f(q.u.dpr,dpr); gl.uniform1f(q.u.tm,(now/1000)%1000); gl.uniform1f(q.u.tw,calm?0:1);
  gl.drawArrays(gl.POINTS,0,N);
  if(opt.ground){ gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(p); gl.uniform1f(u.pass,1); box() }
}
function draw2Dsky(){ // plain fallback when WebGL is missing
  const g=c2.createLinearGradient(0,0,0,H); g.addColorStop(0,sunA>0?'#2f66a8':'#050c18'); g.addColorStop(1,sunA>0?'#a8cbe0':'#16283a'); c2.fillStyle=g; c2.fillRect(0,0,W,H);
  for(let i=0;i<N&&S.stars[i][2]<lim;i++){ const h=ap(M,sv[i]); if(!upH(h)) continue; const p=proj(h); if(!p) continue; c2.fillStyle=`rgb(${starRGB(S.stars[i][3])})`; c2.beginPath(); c2.arc(p[0],p[1],.5+(lim-S.stars[i][2])*.42,0,7); c2.fill() }
}

/* ---------- sky state ---------- */
let bodyT=-1;
function update(){
  M=horM(simT);
  if(Math.abs(simT-bodyT)>20*1000){
    bodyT=simT; const tm=A.MakeTime(new Date(simT));
    for(const b of bodies){ b.v=bodyVec(b.n,simT); const il=A.Illumination(b.n,tm); b.mag=il.mag; b.lit=il.phase_fraction; b.km=b.v.dist*A.KM_PER_AU }
    moonIllum=B.Moon.lit;
  }
  sunH=ap(M,B.Sun.v); moonH=ap(M,B.Moon.v); sunA=Math.asin(sunH[2])/D;
  if(!opt.day||night.low>-6&&!$('card').hidden&&(tour.i>=0||!sel)) sunA=Math.min(sunA,-18); // midsummer tours look behind the daylight
  moonL=Math.pow(moonIllum,1.6)*clamp((moonH[2]+.03)/.35,0,1);
  const s=clamp((sunA+16)/17,0,1);
  lim=[6.6,5.1,3.9][opt.sky]-moonL*[1.3,.7,.3][opt.sky]-s*s*8.5;
  if(fov<60) lim=Math.min(6.9,lim+Math.log2(60/fov)*.45*(1-s)); else lim-=Math.log2(fov/60)*.5;
}
const conAt = v => { const ra=(Math.atan2(v[1],v[0])/D+360)%360; return A.Constellation(ra/15,Math.asin(v[2])/D) };
function posOf(o){ // equatorial J2000 unit vector
  if(!o) return null; if(o.kind==='body') return B[o.id].v; if(o.kind==='star') return sv[o.id]; if(o.kind==='dso') return dsos[o.id].v; if(o.kind==='con') return conBy[o.id].v; return o.v;
}

/* ---------- 2D overlay ---------- */
let taken=[], hits=[], topL=0, topR=0, cardR=[0,0,0,0];
const SANS='"Alegreya Sans","Gill Sans",sans-serif', SERIF='Alegreya,Georgia,serif';
function label(txt,x,y,font,color,o={}){
  c2.font=font; const w=c2.measureText(txt).width, h=o.h||16, L=o.center?x-w/2:x;
  const r=[L-3,y-h/2-1,L+w+3,y+h/2+1];
  if(!o.force&&(taken.some(t=>r[0]<t[2]&&r[2]>t[0]&&r[1]<t[3]&&r[3]>t[1]))) return false;
  taken.push(r); c2.textAlign='left'; c2.textBaseline='middle'; c2.lineWidth=3; c2.strokeStyle='#08121ccc'; c2.lineJoin='round'; c2.strokeText(txt,L,y); c2.fillStyle=color; c2.fillText(txt,L,y); return r;
}
const inView=(p,m=40)=>p&&p[0]>-m&&p[0]<W+m&&p[1]>-m&&p[1]<H+m;
function lines(fig,color,w){
  c2.strokeStyle=color; c2.lineWidth=w; c2.beginPath();
  for(const l of fig.ls){ let a=ap(M,l[0]); for(let i=1;i<l.length;i++){ const b=ap(M,l[i]); seg(a,b); a=b } } c2.stroke();
}
function seg(a,b){
  const ua=upH(a),ub=upH(b); if(!ua&&!ub) return;
  if(ua!==ub){ let lo=ua?a:b,hi=ua?b:a; for(let i=0;i<8;i++){ const m=[0,1,2].map(j=>(lo[j]+hi[j])/2),n=Math.hypot(...m); m.forEach((x,j)=>m[j]=x/n); if(upH(m)) lo=m; else hi=m } if(ua) b=lo; else a=lo }
  const p=proj(a),q=proj(b); if(!p||!q||p[2]<-.4||q[2]<-.4) return; const d=Math.hypot(q[0]-p[0],q[1]-p[1]); if(d<14||d>9000) return; const g=6/d;
  c2.moveTo(mix(p[0],q[0],g),mix(p[1],q[1],g)); c2.lineTo(mix(q[0],p[0],g),mix(q[1],p[1],g));
}
function glow(x,y,r,color,a=1){ const g=c2.createRadialGradient(x,y,0,x,y,r); g.addColorStop(0,'#fff'); g.addColorStop(.18,color); g.addColorStop(.34,color+'66'); g.addColorStop(1,color+'00'); c2.globalAlpha=a; c2.fillStyle=g; c2.beginPath(); c2.arc(x,y,r,0,7); c2.fill(); c2.globalAlpha=1 }
const shift=(v,d)=>{ const o=v.map((x,i)=>x+d[i]),n=Math.hypot(...o); return o.map(x=>x/n) };
function northAngle(v,p){ const e=1e-4,z=[-v[0]*v[2]*e,-v[1]*v[2]*e,(1-v[2]*v[2])*e], q=pe(shift(v,z)); return Math.atan2(q[1]-p[1],q[0]-p[0]) } // screen angle of celestial north
function limbAngle(b,p){ // screen angle of the sunlit side
  const v=b.v,s=B.Sun.v,d=dot(v,s),t=[0,1,2].map(i=>(s[i]-v[i]*d)*1e-4), q=pe(shift(v,t)); return Math.atan2(q[1]-p[1],q[0]-p[0]) }
function litPath(R,f){ c2.beginPath(); c2.arc(0,0,R,-Math.PI/2,Math.PI/2); const e=(1-2*f)*R; c2.ellipse(0,0,Math.abs(e),R,0,Math.PI/2,-Math.PI/2,e>0) }
const maria=[[.76,-.29,.12,.16],[.28,-.45,.19,.17],[.46,-.14,.24,.18],[.72,.1,.12,.2],[.52,.26,.1,.1],[-.26,-.53,.31,.27],[-.66,-.12,.2,.42],[-.6,.41,.12,.12],[-.24,.33,.22,.18],[-.36,.1,.24,.16],[.03,-.83,.42,.06]];
function disc(b,p,R){
  const lim=limbAngle(b,p), moon=b.n==='Moon', no=moon||b.n==='Mercury'||b.n==='Venus'?northAngle(b.v,p):axis(b,p);
  c2.save(); c2.translate(p[0],p[1]);
  let ring=null;
  if(b.n==='Saturn'){ const tilt=Math.asin(clamp(-dot(b.pole,b.v),-1,1)); ring=half=>{ c2.save(); c2.rotate(no+Math.PI/2); for(const [r,w,c] of [[1.38,.24,'#8d7a5b'],[1.75,.4,'#ead6a6'],[2.15,.2,'#bfa87c']]){ c2.strokeStyle=c; c2.save(); c2.scale(1,Math.max(.012,Math.abs(Math.sin(tilt)))); c2.lineWidth=w*R; c2.beginPath(); c2.arc(0,0,r*R,half?0:Math.PI,half?Math.PI:2*Math.PI); c2.stroke(); c2.restore() } c2.restore() }; ring(tilt<0) }
  c2.save(); c2.rotate(lim);
  if(sunA<-4){ c2.fillStyle=moon?'#1d2a38':'#141c26'; c2.beginPath(); c2.arc(0,0,R,0,7); c2.fill() }
  litPath(R,b.lit); c2.clip(); c2.rotate(no+Math.PI/2-lim);
  c2.fillStyle=moon?'#ece8dc':b.c; c2.fillRect(-R,-R,2*R,2*R);
  if(moon){
    if(R>9) maria.forEach(([x,y,w,h],m)=>{ for(let i=0;i<7;i++){ const a=i*2.4+m*1.7, l=i?.55:0, z=i?.45+.25*((i*5+m*3)%4)/3:.8; c2.save(); c2.translate((x+Math.cos(a)*w*l)*R,(y+Math.sin(a)*h*l)*R); c2.scale(w*R*z*1.1,h*R*z*1.1); const g=c2.createRadialGradient(0,0,0,0,0,1); g.addColorStop(0,'#74797f70'); g.addColorStop(.6,'#7b80865c'); g.addColorStop(1,'#80858a00'); c2.fillStyle=g; c2.beginPath(); c2.arc(0,0,1,0,7); c2.fill(); c2.restore() } });
      if(R>40){ c2.strokeStyle='#ffffff30'; c2.lineWidth=R*.014; for(let i=0;i<11;i++){ const a=i*.57+.2,l=(.25+.4*((i*7)%5)/5)*R; c2.beginPath(); c2.moveTo(-.13*R,.68*R); c2.lineTo(-.13*R+Math.cos(a)*l,.68*R+Math.sin(a)*l); c2.stroke() } }
      c2.fillStyle='#fff'; c2.beginPath(); c2.arc(-.13*R,.68*R,R*.035,0,7); c2.arc(-.34*R,-.17*R,R*.025,0,7); c2.fill()
  } else if(b.n==='Jupiter'||b.n==='Saturn'){ const bands=b.n==='Jupiter'?[[-.42,.17,'#b98560'],[.2,.2,'#b07a58'],[-.72,.1,'#c9a582'],[.62,.09,'#c9a582']]:[[-.45,.2,'#d9bd86'],[.3,.16,'#d9bd86']]; for(const [y,h,c] of bands){ c2.fillStyle=c; c2.fillRect(-R,y*R,2*R,h*R) } }
  else if(b.n==='Mars'){ c2.fillStyle='#e0764a'; c2.fillRect(-R,-R,2*R,2*R) }
  const s=c2.createRadialGradient(0,0,R*.3,0,0,R); s.addColorStop(0,'#0000'); s.addColorStop(1,moon?'#0002':'#0007'); c2.fillStyle=s; c2.fillRect(-R,-R,2*R,2*R);
  c2.restore(); if(ring){ const tilt=dot(b.pole,b.v); ring(!(tilt>0)) } c2.restore();
}
function axis(b,p){ const n=A.RotationAxis(b.n,A.MakeTime(new Date(simT))).north; b.pole=[n.x,n.y,n.z]; const d=dot(b.pole,b.v), q=pe(shift(b.v,[0,1,2].map(i=>(b.pole[i]-b.v[i]*d)*1e-4))); return Math.atan2(q[1]-p[1],q[0]-p[0]) }

function draw(now){
  c2.setTransform(dpr,0,0,dpr,0,0); c2.clearRect(0,0,W,H); taken=[[0,H-(wide()?84:114),W,H],[0,8,topL,64],[topR,8,W,64]]; hits=[]; if(!$('card').hidden) taken.push(cardR);
  if(glOK) drawGL(now); else draw2Dsky();
  const dark=clamp((-sunA+1)/8,0,1);
  if(opt.grid){ c2.strokeStyle='#8fb3c23d'; c2.lineWidth=1; c2.beginPath();
    for(let a=opt.ground?10:-80;a<90;a+=10) for(let z=0;z<360;z+=4) gline(z,a,z+4,a);
    for(let z=0;z<360;z+=30) for(let a=opt.ground?5:-80;a<85;a+=5) gline(z,a,z,a+5); c2.stroke();
    for(let a=20;a<90;a+=20){ const p=proj(hv(az,a)); if(inView(p,0)) label(a+'°',p[0]+4,p[1],'14px '+SANS,'#a9c3cd') } }
  if(opt.lines&&fov>4){ c2.globalAlpha=dark; for(const f of figures) if(!hiCon.includes(f.id)) lines(f,'#8db4c640',1.1); c2.globalAlpha=1 }
  if(fov>3) for(const f of figures) if(hiCon.includes(f.id)) lines(f,'#ff9d8ad0',1.8);
  // deep-sky objects
  dsos.forEach((d,i)=>{ const h=ap(M,d.v); if(!upH(h)) return; const p=proj(h); if(!inView(p)) return;
    const pick=sel?.kind==='dso'&&sel.id===i, r=Math.max(d.size[0]/60*D/2*k/1.0*.5,3); if(!pick&&(fov>75&&d.mag>4||fov>30&&d.mag>5||dark<.4)) return;
    if(d.type!=='oc'&&d.type!=='pos'){ const c=d.type==='sfr'?'#d58ba0':d.type==='pn'||d.type==='snr'?'#86c9bd':'#c3cde0', q=d.size[1]?d.size[1]/d.size[0]:1;
      c2.save(); c2.translate(p[0],p[1]); if(q<.9) c2.rotate(northAngle(d.v,p)-(d.id==='M31'?35:0)*D);
      const R=Math.min(r,2000); c2.scale(1,q); const g=c2.createRadialGradient(0,0,0,0,0,R); const a=dark*clamp((9-d.mag)/7+.1,.18,.75)*(d.id[1]==='M'&&d.id.length===3&&d.size[0]>150?.5:1); g.addColorStop(0,c); g.addColorStop(.25,c+'88'); g.addColorStop(1,c+'00'); c2.globalAlpha=a; c2.fillStyle=g; c2.beginPath(); c2.arc(0,0,R,0,7); c2.fill(); c2.restore(); c2.globalAlpha=1 }
    else if(fov<30&&fov>1){ c2.setLineDash([3,4]); c2.strokeStyle='#a9c3cd88'; c2.lineWidth=1; c2.beginPath(); c2.arc(p[0],p[1],Math.max(r,7),0,7); c2.stroke(); c2.setLineDash([]) }
    hits.push({kind:'dso',id:i,x:p[0],y:p[1],w:2}); d.p=p; d.pr=Math.min(r,60) });
  // planets, Sun and Moon
  const drawn=[...bodies].sort((a,b)=>b.km-a.km);
  for(const b of drawn){ b.p=null; const h=ap(M,b.v); if(!upH(h)) continue; const p=proj(h); if(!inView(p,W)) continue;
    const true_=Math.asin(b.r/b.km)*k/2; let R=true_;
    if(b.n==='Moon') R=Math.max(R,clamp(700/fov,9,15)); if(b.n==='Sun') R=Math.max(R,12);
    if(b.n!=='Sun'&&b.n!=='Moon'&&b.mag+.16/(h[2]+.045)>lim+1&&R<4) continue;
    if(b.n==='Sun'){ glow(p[0],p[1],R*2.6,'#ffeeb8') }
    else if(b.n==='Moon'){ if(sunA<0){ const g=c2.createRadialGradient(p[0],p[1],R*.9,p[0],p[1],R*3.2); g.addColorStop(0,'#dbe6ee'+Math.round(20+60*moonIllum).toString(16)); g.addColorStop(1,'#dbe6ee00'); c2.fillStyle=g; c2.beginPath(); c2.arc(p[0],p[1],R*3.2,0,7); c2.fill() } disc(b,p,R) }
    else if(R>3.5){ disc(b,p,R); if(b.n==='Jupiter') moons(b,p,R) }
    else glow(p[0],p[1],clamp(5+(4-b.mag)*1.7,4,18),b.c,clamp((lim-b.mag)/2+.3,.3,1));
    b.p=p; b.R=R; hits.push({kind:'body',id:b.n,x:p[0],y:p[1],w:6,r:R}) }
  // names
  if(opt.names){
    for(const b of drawn) if(b.p) label(b.n,b.p[0]+Math.max(b.n==='Saturn'&&b.R>3.5?b.R*2.3:b.R,9)+7,b.p[1],'500 17px '+SANS,'#fff3d8',{h:18,force:b.n!=='Sun'});
    const star=(i)=>{ const nm=S.names[i]; if(!nm||!nm[0]&&fov>12) return; const h=ap(M,sv[i]); if(!upH(h)) return; const p=proj(h); if(inView(p,0)) label(nm[0]||nameOf(i),p[0]+10,p[1]-1,'15px '+SANS,'#dfe7e6') };
    for(let i=0;S.stars[i][2]<1.3&&S.stars[i][2]<lim-1.2;i++) star(i);
    // constellations of the current stop first
    for(const c of [...cons].sort((a,b)=>hiCon.includes(b.id)-hiCon.includes(a.id)||a.rank-b.rank)){ const hi=hiCon.includes(c.id); if((!opt.lines&&!hi)||fov>110&&c.rank>1&&!hi||fov>60&&c.rank>2&&!hi||fov<8) continue; const h=ap(M,c.v); if(!upH(h)) continue; const p=proj(h); if(!inView(p,0)||dark<.3) continue; const r=label(c.n,p[0],p[1],'italic 500 '+(hi?21:17)+'px '+SERIF,hi?'#ffc0b2':'#9dbccb',{center:1,h:20}); if(r) hits.push({kind:'con',id:c.id,x:p[0],y:p[1],w:0,box:r}) }
    if(dark>.3) dsos.forEach((d,i)=>{ if(d.p&&(fov<55&&d.mag<4.5||fov<25&&d.n||fov<14||sel?.kind==='dso'&&sel.id===i)&&fov>.3) label(d.n||d.id,d.p[0]+Math.min(d.pr*.7,40)+9,d.p[1]+9,'500 15px '+SANS,'#b9d2da'); });
    const mm=Math.min(lim-1.2,fov>100?1.1:fov>70?1.7:fov>40?2.4:fov>20?3.6:7);
    for(let i=0;i<N;i++){ const m=S.stars[i][2]; if(m>mm) break; if(m>=1.3) star(i) }
  }
  dsos.forEach(d=>d.p=null);
  if(sel?.kind==='shower'){ const h=ap(M,sel.v),p=proj(h); if(p&&upH(h)){ c2.strokeStyle='#ff9d8a'; c2.lineWidth=2; for(let i=0;i<9;i++){ const a=i/9*6.283+.3,r=60+(i*37)%70; const g=c2.createLinearGradient(p[0]+Math.cos(a)*r,p[1]+Math.sin(a)*r,p[0]+Math.cos(a)*(r+60),p[1]+Math.sin(a)*(r+60)); g.addColorStop(0,'#ffd9cf00'); g.addColorStop(1,'#ffd9cf'); c2.strokeStyle=g; c2.beginPath(); c2.moveTo(p[0]+Math.cos(a)*r,p[1]+Math.sin(a)*r); c2.lineTo(p[0]+Math.cos(a)*(r+60),p[1]+Math.sin(a)*(r+60)); c2.stroke() } label(sel.name+' appear from here',p[0],p[1],'500 16px '+SANS,'#ffc0b2',{center:1,force:1}) } }
  if(sel&&sel.kind!=='shower'&&sel.kind!=='con'&&!sel.quiet){ const h=ap(M,posOf(sel)),p=proj(h); if(p&&inView(p)&&upH(h)){ const r=Math.max(sel.kind==='body'?(B[sel.id].R||0)*(sel.id==='Saturn'&&B.Saturn.R>3.5?2.4:1)+8:16,16); if(r<34){ c2.strokeStyle='#ff9d8a'; c2.lineWidth=2; for(let i=0;i<4;i++){ c2.beginPath(); c2.arc(p[0],p[1],r,i*Math.PI/2+.45,i*Math.PI/2+1.12); c2.stroke() } } } }
  // compass
  const names=['North','North-east','East','South-east','South','South-west','West','North-west'];
  names.forEach((n,i)=>{ const p=proj(hv(i*45,opt.ground?-1.5:0)); if(inView(p,0)&&p[1]<H-80&&fov>12) label(n,p[0],p[1]+10,(i%2?'':'700 ')+(i%2?15:18)+'px '+SANS,i%2?'#b3c3cb':'#f1f3ec',{center:1}) });
}
const hv=(z,a)=>[Math.cos(a*D)*Math.sin(z*D),Math.cos(a*D)*Math.cos(z*D),Math.sin(a*D)];
function gline(z1,a1,z2,a2){ const p=proj(hv(z1,a1)),q=proj(hv(z2,a2)); if(p&&q&&p[2]>-.3&&q[2]>-.3){ c2.moveTo(p[0],p[1]); c2.lineTo(q[0],q[1]) } }
function moons(b,p,R){ // Galilean moons, allowing for light travel time
  const j=A.JupiterMoons(A.MakeTime(new Date(simT-b.v.dist*499.005*1000)));
  for(const [n,m] of [['Io',j.io],['Europa',j.europa],['Ganymede',j.ganymede],['Callisto',j.callisto]]){
    const s=[m.x,m.y,m.z], q=pe(shift(b.v,s.map(x=>x/b.v.dist))), d=Math.hypot(q[0]-p[0],q[1]-p[1]);
    if(d<R&&dot(s,b.v)>0) continue; glow(q[0],q[1],6,'#fff2dc'); label(n,q[0],q[1]+16,'15px '+SANS,'#dfe7e6',{center:1})||label(n,q[0]+12,q[1],'15px '+SANS,'#dfe7e6')||label(n,q[0],q[1]-15,'15px '+SANS,'#dfe7e6',{center:1}) } }

/* ---------- moving the view ---------- */
function flyTo(o,f,t=null,ms=2600){
  track=o; const h=v=>ap(horM(v),posAt(o,v)); if(t!=null){ live=false; lapse=false; syncLapse() }
  if(t==null) t=simT; aim();
  fly={o,f0:Math.log(fov),f1:Math.log(f),az0:az,alt0:alt,t0:simT,t1:t,s:performance.now(),ms:calm?1:ms,end:h(t)};
}
function posAt(o,t){ return o.kind==='body'?bodyVec(o.id,t):posOf(o) }
function stepFly(now){
  const p=clamp((now-fly.s)/fly.ms,0,1), e=p<.5?4*p**3:1-(2-2*p)**3/2;
  if(fly.t1!==fly.t0||!live) simT=mix(fly.t0,fly.t1,e);
  const h=fly.end, a1=azOf(h), l1=lead(Math.asin(clamp(h[2],-1,1))/D,Math.exp(fly.f1)), dz=((a1-fly.az0+540)%360)-180;
  az=fly.az0+dz*e; alt=mix(fly.alt0,l1,e);
  const far=Math.hypot(dz,l1-fly.alt0)/90, bump=Math.max(0,Math.log(70)-Math.max(fly.f0,fly.f1))*Math.min(1,far*1.5);
  fov=Math.exp(mix(fly.f0,fly.f1,e)+bump*Math.sin(Math.PI*p));
  if(p>=1){ fly=null; tour.arrived() }
}
const lead=(a,f)=>f>25?Math.max(a-f*.08,f*.2):a; // keep a little horizon in wide shots
function follow(){ if(!track) return; const v=posOf(track); if(!v) return; const h=ap(M,v); az=azOf(h); alt=lead(Math.asin(h[2])/D,fov) }

/* ---------- tonight's tour ---------- */
const dirName = a => ['north','north-east','east','south-east','south','south-west','west','north-west'][Math.round(a/45)%8];
const fists = a => { const n=Math.round(a/10); return a>75?'almost straight overhead':a<8?'just above the horizon':`${n===1?'one fist':['','','two','three','four','five','six','seven'][n]+' fists'} above the horizon` };
function lookLine(v,t){ const h=ap(horM(t),v), a=Math.asin(h[2])/D; return a<0?'Below the horizon at '+fmtT(t):a>75?`Look almost straight up, slightly ${dirName(azOf(h))}`:`Look ${dirName(azOf(h))}, ${fists(a)}` }
const num=(x,d=0)=>x.toLocaleString(undefined,{maximumFractionDigits:d});
const phaseName = t => { const a=A.MoonPhase(new Date(t)); return a<7||a>353?'New Moon':a<83?'Waxing crescent':a<97?'First quarter':a<169?'Waxing gibbous':a<191?'Full Moon':a<263?'Waning gibbous':a<277?'Last quarter':'Waning crescent' };
function nextQuarter(q,t){ let m=A.SearchMoonQuarter(new Date(t)); while(m.quarter!==q) m=A.NextMoonQuarter(m); return m.time.date }
function riseSet(b,dir,from,days=1){ const r=A.SearchRiseSet(b,obs,dir,new Date(from),days); return r&&r.date.getTime() }
const inRange=(d,a,b)=>a<=b?d>=a&&d<=b:d>=a||d<=b;
let stops=[];
function buildTour(){
  const when=isTonight()?'Tonight':'On this night', real=Date.now(), start=(real>night.from&&real<night.to-20*MIN)?real:night.from, end=night.to, out=[];
  const ev = real>night.from&&real<night.to ? start : Math.max(night.noon,(night.civil??night.from)), mo=Math.min(night.noon+DAY,Math.max(night.civilEnd??end,end));
  const T=[]; for(let t=ev;t<=mo;t+=10*MIN) T.push({t,m:horM(t),s:sunAlt(t)});
  const find=(f,a,b,min,want=22)=>{ const s=T.filter(x=>x.t>=a-1&&x.t<=b).map(x=>({t:x.t,a:altOf(x.m,f(x.t))})); if(!s.length) return null; const mx=Math.max(...s.map(x=>x.a)); if(mx<min) return null; const g=s.find(x=>x.a>=Math.min(want,mx*.8)); return {t:g.t,a:g.a,mx,trend:s[Math.min(s.length-1,s.indexOf(g)+6)].a-g.a} };
  const mid=(start+end)/2;
  // the Moon
  const ph=phaseName(start+2*HOUR), mv=x=>bodyVec('Moon',x), mf=ph==='New Moon'?null:find(mv,ev,mo,8);
  const illum=t=>A.Illumination('Moon',new Date(t)).phase_fraction;
  const moonUp=t=>altOf(horM(t),mv(t))>2&&illum(t)>.45;
  if(mf){ const v=mv(mf.t), km=Math.round(v.dist*A.KM_PER_AU/100)*100, pc=Math.round(illum(mf.t)*100);
    out.push({...mf,target:{kind:'body',id:'Moon'},title:ph==='Full Moon'?'The full Moon':'The Moon: '+ph.toLowerCase(),fov:42,close:[1.1,'Look through a telescope'],need:'Your eyes',
      text:`${TOUR.moon[ph]} ${when} it is ${pc}% lit and about ${num(km)} km away${km<362000?', close to the nearest it ever comes':km>403000?', near the far end of its orbit':''}.`}) }
  // planets
  for(const [n,p] of Object.entries(TOUR.planets)){ const s=find(t=>bodyVec(n,t),n==='Venus'||n==='Mercury'?ev:start,n==='Venus'||n==='Mercury'?mo:end,n==='Mercury'?6:9,20); if(!s) continue;
    const il=A.Illumination(n,new Date(s.t)); if(n==='Mercury'&&il.mag>1) continue; const v=bodyVec(n,s.t), c=conAt(v), mins=v.dist*8.3168;
    out.push({...s,...p,target:{kind:'body',id:n},title:n,text:`${p.text} ${when} it is in ${c.name}, and its light takes ${mins>90?num(mins/60,1)+' hours':num(mins)+' minutes'} to reach us.`}) }
  // meteors
  for(const s of TOUR.showers){ const p=parts(mid), y=p.year; const pk=Math.min(...[y-1,y,y+1].map(Y=>Math.abs(Date.UTC(Y,Math.floor(s[3]/100)-1,s[3]%100)-Date.UTC(p.year,p.month-1,p.day)))) /DAY; if(pk>2.5||!inRange(p.month*100+p.day,s[1],s[2])) continue;
    const v=vec(s[4],s[5]), f=find(()=>v,start,end,15,30); if(!f) continue;
    out.push({...f,target:{kind:'shower',v,name:s[0]},con:[conAt(v).symbol],title:'The '+s[0],fov:70,need:'Your eyes and 20 minutes of patience',text:`This meteor shower is ${pk<1?'at its peak':'within '+Math.round(pk)+(Math.round(pk)===1?' day':' days')+' of its peak'}. The streaks are crumbs from ${s[7]} burning up high overhead. A perfect sky would show ${s[6]<30?'around':'up to'} ${s[6]} an hour at the peak, so expect fewer. Lie back and take in as much sky as you can.${moonUp(f.t)?' Moonlight will hide the faint ones, so keep the Moon behind you.':''}`}) }
  // seasonal sights
  const lateLimit=Math.min(end,start+3.5*HOUR);
  const seas=TOUR.sights.map(s=>{ const v=vec(s.ra,s.dec), f=find(()=>v,start,lateLimit,20,28); return f&&{...s,...f,v,score:s.w*(.55+Math.min(f.mx,60)/110)*(s.dim&&moonUp(f.t)?.8:1)} }).filter(Boolean).sort((a,b)=>b.score-a.score).slice(0,Math.max(4,Math.min(7,10-out.length)));
  for(const s of seas) out.push({...s,target:{kind:'point',v:s.v},text:s.text+(s.dim&&moonUp(s.t)?' Moonlight washes it out '+when.toLowerCase()+', so try a moonless evening as well.':'')});
  // earliest first; among those already up, whatever is sinking goes first
  const slot=x=>Math.round((x.t-ev)/(30*MIN)); out.sort((a,b)=>slot(a)-slot(b)||a.trend-b.trend);
  let last=0; for(const s of out){ s.t=Math.max(s.t,last?last+5*MIN:s.t); last=s.t }
  stops=out.filter(s=>altOf(horM(s.t),s.target.kind==='body'?bodyVec(s.target.id,s.t):s.target.v)>4);
  drawDots();
}
function summary(){
  const n=night, L=[];
  if(n.sunset&&n.dark) L.push(`The Sun sets at ${fmtT(n.sunset)} and the sky is properly dark from ${fmtT(n.dark)}.`);
  else if(n.sunset) L.push(`The Sun sets at ${fmtT(n.sunset)}, but at this latitude the sky never gets fully dark.${n.low>-6?' The tour shows the stars behind the twilight.':''}`);
  else if(n.low>-.8) L.push('The Sun does not set at all on this date. The tour shows the stars hidden behind the daylight.');
  else L.push('The Sun does not rise today, so there is darkness for most of the day.');
  const t=n.from+2*HOUR, ph=phaseName(t), pc=Math.round(A.Illumination('Moon',new Date(t)).phase_fraction*100);
  L.push(ph==='New Moon'?'There is no Moon tonight, so faint things will show well.':pc>60?`A bright Moon, ${pc}% lit, will hide the faintest stars.`:`The Moon is ${pc}% lit.`);
  return L.join(' ');
}
const isTonight = () => { const r=Date.now(); return r>=night.noon-12*HOUR&&r<night.noon+DAY };

/* ---------- guide card ---------- */
const tour={ i:-1, playing:false, left:0, total:1, waiting:false, zoomed:false, speaking:false,
  arrived(){ if(this.waiting){ this.waiting=false; this.speak() } },
  go(i){ if(i>=stops.length) return this.finish(); stopTalk(); this.i=i; this.zoomed=false; const s=stops[i]; this.total=this.left=Math.max(10,s.text.split(' ').length*.36+4)*1000; $('bar').firstChild.style.width=0; $('card').hidden=false;
    sel=s.target.kind==='point'?{...s.target,quiet:1}:s.target; hiCon=s.con||[conAt(posAt(s.target,s.t)).symbol]; stopCard(); this.waiting=true; flyTo(sel,s.fov,s.t,3200); mark() },
  zoom(){ const s=stops[this.i]; this.zoomed=!this.zoomed; const c=s.close; if(this.zoomed) this.left=Math.max(this.left,9000);
    const tgt=this.zoomed&&c[2]!=null?{kind:'point',v:vec(c[2],c[3]),quiet:1}:sel; flyTo(tgt,this.zoomed?c[0]:s.fov,null,2600); stopCard() },
  play(on){ this.playing=on; if(on&&this.i<0) this.go(0); else { stopCard(); on&&!this.waiting?this.speak():on||stopTalk() } },
  speak(){ if(!opt.voice||!this.playing||!('speechSynthesis' in window)) return; const s=stops[this.i]; stopTalk(); const u=new SpeechSynthesisUtterance(s.title+'. '+lookLine(posAt(s.target,s.t),s.t)+'. '+s.text); u.lang='en'; u.rate=.95; this.speaking=true; const id=this.i; u.onend=()=>{ this.speaking=false; if(this.playing&&this.i===id) this.left=Math.min(this.left,1500) }; u.onerror=()=>this.speaking=false; speechSynthesis.speak(u) },
  tick(dt){ if(!this.playing||this.i<0||fly) return; if(this.speaking){ if(this.left>1500) this.left-=dt*.6 } else this.left-=dt; $('bar').firstChild.style.width=clamp(100-this.left/this.total*100,0,100)+'%'; if(this.left<=0&&!this.speaking) this.go(this.i+1) },
  finish(){ stopTalk(); this.playing=false; this.i=-1; sel=track=null; hiCon=[]; $('bar').firstChild.style.width=0; mark(); endCard(); fly=null; flyTo({kind:'point',v:posOfHor(az,35),quiet:1},95,null,2500); track=null },
  leave(){ stopTalk(); this.playing=false; this.i=-1; this.waiting=false; $('bar').firstChild.style.width=0; mark() }
};
const posOfHor=(z,a)=>{ const h=hv(z,a), t=tr(M); return ap(t,h) };
const stopTalk=()=>{ tour.speaking=false; try{ speechSynthesis.cancel() }catch{} };
const btn=(id,txt,cls='')=>`<button id="${id}" class="${cls}">${txt}</button>`;
const icon=(id,l,d)=>`<button id="${id}" class="ic" aria-label="${l}"><svg viewBox="0 0 24 24"><path d="${d}"/></svg></button>`;
function card(html,foot,act){ $('card').hidden=false; $('body').innerHTML=html; $('body').scrollTop=0; $('foot').innerHTML=foot; for(const [id,f] of Object.entries(act)) if($(id)) $(id).onclick=f; aim() }
function planList(){ return `<div class="list" id="plan">${stops.map((s,i)=>`<button data-i="${i}"><time>${fmtT(s.t)}</time>${esc(s.title)}</button>`).join('')}</div>` }
const wirePlan=()=>$('body').querySelectorAll('#plan button').forEach(b=>b.onclick=()=>tour.go(+b.dataset.i));
const heading=()=>isTonight()?'Tonight over '+esc(place.name):`${esc(zoned(night.noon,{day:'numeric',month:'long',year:'numeric'}))} over ${esc(place.name)}`;
function introCard(){ $('x').hidden=false; card(`<h1>${heading()}</h1><p>${summary()}</p>${stops.length?planList():'<p class="soft">Nothing bright climbs high enough for a tour on this night. You can still look around.</p>'}`,(stops.length?btn('b1','Start the tour','go'):'')+btn('b2','Explore on my own'),{b1:()=>{tour.playing=true;tour.go(0)},b2:closeCard}); wirePlan() }
function stopCard(){ const s=stops[tour.i]; if(!s) return; const v=posAt(s.target,s.t);
  card(`<h2>${esc(s.title)}</h2><p class="look">${fmtT(s.t)}. ${lookLine(v,s.t)}.</p><p>${esc(s.text)}</p><p class="soft">You need: ${esc(s.need[0].toLowerCase()+s.need.slice(1))}.</p>${s.close?`<div>${btn('bz',tour.zoomed?'Back to the wide view':esc(s.close[1]))}</div>`:''}`,
   icon('bp','Previous stop','m15 5-7 7 7 7')+btn('bg',tour.playing?'Pause':'Play','go')+icon('bn','Next stop','m9 5 7 7-7 7')+`<span class="push soft">${tour.i+1} of ${stops.length}</span>`+btn('ba','All stops'),
   {bp:()=>tour.i?tour.go(tour.i-1):home(),bn:()=>tour.go(tour.i+1),bg:()=>tour.play(!tour.playing),ba:home,bz:()=>tour.zoom()}) }
function endCard(){ const t=simT, f=nextQuarter(2,t+DAY), nw=nextQuarter(0,t), p=parts(t);
  const nx=TOUR.showers.map(s=>{ let d=fromLocal(p.year,Math.floor(s[3]/100),s[3]%100,21); if(d<t+2*DAY) d=fromLocal(p.year+1,Math.floor(s[3]/100),s[3]%100,21); return {s,d} }).sort((a,b)=>a.d-b.d)[0];
  const D2=x=>zoned(x,{day:'numeric',month:'long'});
  card(`<h2>${isTonight()?'That’s tonight’s sky':'That’s the whole tour'}</h2><p>Give your eyes 20 minutes in the dark before you judge what you can see, and keep your phone dim. Red light mode helps.</p><dl><dt>Darkest nights</dt><dd>around ${D2(nw)}, new Moon</dd><dt>Next full Moon</dt><dd>${D2(f)}</dd><dt>Next meteor shower</dt><dd>${nx.s[0]}, peak around ${D2(nx.d)}</dd></dl>`,btn('b2','Explore on my own','go')+btn('b1','All stops'),{b1:home,b2:closeCard}) }
function home(){ tour.leave(); sel=track=null; hiCon=[]; introCard() }
function closeCard(){ tour.leave(); sel=null; hiCon=[]; $('card').hidden=true; aim() }

function describe(o){
  const v=posOf(o), t=simT, rows=[]; let title,kind;
  if(o.kind==='body'){ const b=B[o.id]; title=o.id==='Sun'||o.id==='Moon'?'The '+o.id:o.id; kind=o.id==='Sun'?'Our star':o.id==='Moon'?phaseName(t)+', '+Math.round(b.lit*100)+'% lit':'Planet';
    if(o.id!=='Moon'&&o.id!=='Sun') rows.push(['Brightness','magnitude '+num(b.mag,1)]); rows.push(['Distance',b.km<1e6?num(Math.round(b.km/100)*100)+' km':num(b.km/1e6)+' million km']); if(o.id!=='Moon'&&o.id!=='Sun') rows.push(['Lit side',Math.round(b.lit*100)+'%']) }
  else if(o.kind==='star'){ title=nameOf(o.id); const m=S.names[o.id],s=S.stars[o.id]; kind=(s[3]<0?'Blue-white':s[3]<.3?'White':s[3]<.6?'Yellow-white':s[3]<1?'Yellow':s[3]<1.4?'Orange':'Red-orange')+' star'+(m&&m[0]&&m[1]?', '+m[1]+' '+(conBy[m[2]]?.gen||''):''); rows.push(['Brightness','magnitude '+num(s[2],1)]); const ly=TOUR.starFacts[title]; if(ly) rows.push(['Distance','about '+num(ly,1)+' light-years']) }
  else if(o.kind==='dso'){ const d=dsos[o.id]; title=d.n||d.id; kind=dsoType[d.type]+(d.n?', '+d.id:''); rows.push(['Brightness','magnitude '+num(d.mag,1)],['Best seen with',d.mag<4.6?'your eyes, in a dark sky':d.mag<7?'binoculars':'a telescope']) }
  else { const c=conBy[o.id]; title=c.n; kind='Constellation, the '+c.en.toLowerCase() }
  if(o.kind!=='con') rows.push(['Constellation',conAt(v).name]);
  let b=o.id; if(o.kind!=='body'){ const ra=(Math.atan2(v[1],v[0])/D+360)%360; A.DefineStar('Star1',ra/15,Math.asin(v[2])/D,1000); b='Star1' }
  let up,dn; try{ up=riseSet(b,1,t),dn=riseSet(b,-1,t) }catch{}
  const above=altOf(horM(t),v)>0; if(up||dn){ if(above){ if(dn) rows.push(['Sets',fmtT(dn)]); if(up) rows.push(['Rises next',fmtT(up)]) } else { if(up) rows.push(['Rises',fmtT(up)]); if(dn) rows.push(['Sets',fmtT(dn)]) } } else rows.push(['Rises and sets',above?'never sets from here':'never rises from here']);
  return {title,kind,rows,above};
}
const zoomFor=o=>o.kind==='body'?({Moon:1.1,Sun:1.5,Jupiter:.32,Saturn:.03,Venus:.03,Mars:.012,Mercury:.012,Uranus:.01,Neptune:.01})[o.id]:o.kind==='dso'?clamp(dsos[o.id].size[0]/60*2.4,.6,18):o.kind==='con'?0:8;
function select(o,go){ tour.leave(); sel=o; hiCon=o.kind==='con'?[o.id]:[conAt(posOf(o)).symbol]; const near=zoomFor(o); objCard(o,near); if(go){ if(!describe(o).above&&opt.ground){ $('body').insertAdjacentHTML('beforeend','<p class="soft">It is below the horizon now. Move the time slider to when it rises.</p>') } flyTo(o,o.kind==='con'?55:Math.min(fov,60)<8?45:Math.min(fov,60)) } }
function objCard(o,near){ const d=describe(o); card(`<h2>${esc(d.title)}</h2><p class="soft">${esc(d.kind)}</p><p class="look">${lookLine(posOf(o),simT)}.</p><dl>${d.rows.map(r=>`<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>`,(near?btn('bz',fov<=near*1.6?'Zoom out':'Zoom in','go'):'')+btn('bc','Centre')+btn('ba','Tour'),
  {bz:()=>{ const inn=fov>near*1.6; flyTo(o,inn?near:50); $('bz').textContent=inn?'Zoom out':'Zoom in' },bc:()=>flyTo(o,fov),ba:home}) }

/* ---------- time bar ---------- */
const altCol=a=>{ const s=[[-18,9,20,33],[-12,20,43,66],[-6,58,82,116],[-2,196,122,112],[1,240,184,140],[8,146,190,214],[60,120,174,208]]; if(a<=-18) return 'rgb(9,20,33)'; let i=0; while(i<5&&a>s[i+1][0])i++; const p=clamp((a-s[i][0])/(s[i+1][0]-s[i][0]),0,1); return `rgb(${[1,2,3].map(j=>Math.round(mix(s[i][j],s[i+1][j],p)))})` };
function drawRibbon(){ $('ribbon').style.background=`linear-gradient(90deg,${night.alts.filter((_,i)=>i%6===0).map((a,i,l)=>altCol(a)+' '+(i/(l.length-1)*100).toFixed(1)+'%')})`; $('ribbon').style.boxShadow='inset 0 0 0 1px #2c4559';
  const step=W<520?6:3; let h=''; for(let i=step;i<24;i+=step) h+=`<span style="left:${i/24*100}%">${zoned(night.noon+i*HOUR,{hour:'numeric'})}</span>`; $('ticks').innerHTML=h }
function drawDots(){ $('dots').innerHTML=stops.map(s=>`<i style="left:${(s.t-night.noon)/DAY*100}%"></i>`).join('') }
function mark(){ [...$('dots').children].forEach((d,i)=>d.style.background=i===tour.i?'#fff':'') }
let shown='';
function clock(){ const key=Math.floor(simT/MIN)+place.tz; if(key===shown) return; shown=key; $('hh').textContent=fmtT(simT); $('dd').textContent=fmtD(simT); const m=(simT-night.noon)/MIN; if(document.activeElement!==$('t')||!dragT) $('t').value=clamp(m,0,1440); $('t').setAttribute('aria-valuetext',fmtT(simT)) }
let dragT=false;
const syncLapse=()=>$('lapse').setAttribute('aria-pressed',lapse);
$('t').addEventListener('input',()=>{ dragT=true; live=lapse=false; syncLapse(); fly=null; if(tour.i>=0){ tour.playing=false; stopTalk(); stopCard() } simT=night.noon+ +$('t').value*MIN });
$('t').addEventListener('change',()=>{ dragT=false; if(sel&&tour.i<0&&sel.kind!=='shower'&&!$('card').hidden) objCard(sel,zoomFor(sel)) });
$('lapse').onclick=()=>{ lapse=!lapse; live=false; if(lapse&&tour.playing) tour.play(false); syncLapse() };
$('now').onclick=()=>{ lapse=false; live=true; fly=null; simT=Date.now(); const c=setNight(simT); if(c) buildTour(); syncLapse(); home() };
function rebuild(t){ // place or date changed: open at the first dark moment
  obs=new A.Observer(place.lat,place.lon,0); $('placeName').textContent=place.name; night=null; bodyT=-1; const r=t??Date.now(); live=t==null; setNight(r); buildTour();
  if(t!=null||!(sunAlt(r)<-9)){ live=false; simT=stops[0]?.t??night.from } else simT=r;
  shown=''; update(); tour.i=-1; tour.playing=false; sel=track=null; hiCon=[];
}

/* ---------- pointer, wheel and keys ---------- */
const ptr=new Map(); let moved=0, vel=[0,0], pinch=0;
const free=()=>{ fly=null; track=null; if(tour.waiting) tour.arrived() };
const pan=(dx,dy)=>{ const g=2/k/D; az-=dx*g/Math.max(.2,Math.cos(alt*D)); alt+=dy*g };
function zoomAt(f,x,y){ if(fly) free(); const a=unproj(x,y); fov=clamp(fov*f,.01,150); setCam(); if(!track){ const b=unproj(x,y); az+=((azOf(a)-azOf(b)+540)%360)-180; alt+=(Math.asin(a[2])-Math.asin(b[2]))/D } }
oc.addEventListener('pointerdown',e=>{ oc.setPointerCapture(e.pointerId); ptr.set(e.pointerId,[e.clientX,e.clientY]); if(ptr.size===1) moved=0; vel=[0,0]; pinch=0; $('opts').hidden=true; $('gear').setAttribute('aria-expanded',false) });
oc.addEventListener('pointermove',e=>{ const p=ptr.get(e.pointerId); if(!p){ return } const dx=e.clientX-p[0],dy=e.clientY-p[1]; moved+=Math.abs(dx)+Math.abs(dy); ptr.set(e.pointerId,[e.clientX,e.clientY]);
  if(ptr.size===2){ const [a,b]=[...ptr.values()], d=Math.hypot(a[0]-b[0],a[1]-b[1]); if(pinch) zoomAt(pinch/d,(a[0]+b[0])/2,(a[1]+b[1])/2); pinch=d }
  else if(moved>5){ if(track||fly){ free() } oc.classList.add('drag'); pan(dx,dy); vel=[mix(vel[0],dx,.5),mix(vel[1],dy,.5)] } });
const up=e=>{ if(!ptr.delete(e.pointerId)) return; pinch=0; oc.classList.remove('drag'); if(e.type==='pointerup'&&moved<=5&&!ptr.size) tap(e.clientX,e.clientY); if(calm||moved<=5) vel=[0,0] };
oc.addEventListener('pointerup',up); oc.addEventListener('pointercancel',up);
oc.addEventListener('wheel',e=>{ e.preventDefault(); zoomAt(Math.exp(clamp(e.deltaY*(e.deltaMode?18:1),-120,120)*.0022),e.clientX,e.clientY) },{passive:false});
function tap(x,y){
  let best=null,bs=1e9; for(const h of hits){ if(h.box){ if(x>h.box[0]&&x<h.box[2]&&y>h.box[1]&&y<h.box[3]&&bs>14){ best=h; bs=14 } continue } const d=Math.max(0,Math.hypot(h.x-x,h.y-y)-(h.r||0))-h.w; if(d<20&&d<bs){ best=h; bs=d } }
  for(let i=0;i<N&&S.stars[i][2]<lim;i++){ const p=pe(sv[i]); if(!p) continue; const d=Math.hypot(p[0]-x,p[1]-y); if(d>20) continue; const s=d+S.stars[i][2]*2; if(s<bs&&upH(ap(M,sv[i]))){ best={kind:'star',id:i}; bs=s } }
  if(best) select({kind:best.kind,id:best.id},false); else if(tour.i<0&&sel) closeCard();
}
addEventListener('keydown',e=>{ if(e.target.matches('input,select')||document.querySelector('dialog[open]')) return;
  const K=e.key; if(K==='Escape'){ $('opts').hidden?closeCard():$('opts').hidden=true; return }
  if(tour.i>=0&&(K==='ArrowRight'||K==='ArrowLeft')){ e.preventDefault(); if(K==='ArrowRight') tour.go(tour.i+1); else if(tour.i) tour.go(tour.i-1); return }
  if(K==='+'||K==='='||K==='-'){ zoomAt(K==='-'?1.25:.8,cx,cy); return }
  if(e.target!==oc) return; const s={ArrowLeft:[60,0],ArrowRight:[-60,0],ArrowUp:[0,60],ArrowDown:[0,-60]}[K]; if(s){ e.preventDefault(); free(); pan(...s) } });
$('x').onclick=closeCard;

/* ---------- search, places, options ---------- */
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const index=[...bodies.map(b=>({t:b.n,s:b.n==='Sun'?'Star':b.n==='Moon'?'Moon':'Planet',o:{kind:'body',id:b.n}})),
 ...S.stars.flatMap((_,i)=>S.names[i]?.[0]?[{t:S.names[i][0],s:'Star in '+(conBy[S.names[i][2]]?.n||''),o:{kind:'star',id:i}}]:[]),
 ...Object.values(conBy).map(c=>({t:c.n,s:'Constellation',a:c.en,o:{kind:'con',id:c.id}})),
 ...dsos.map((d,i)=>({t:d.n||d.id,s:d.n?d.id:dsoType[d.type],a:d.id,o:{kind:'dso',id:i}}))].map(x=>({...x,f:fold(x.t),g:fold((x.a||''))}));
let found=[],pickI=0;
function rank(list,q){ q=fold(q.trim()); return list.map(x=>({x,r:x.f===q||x.g===q?0:x.f.startsWith(q)?1:x.g?.startsWith(q)?2:x.f.includes(q)?3:9})).filter(y=>y.r<9).sort((a,b)=>a.r-b.r).map(y=>y.x) }
function showHits(){ const q=$('q').value; $('find').classList.toggle('open',!!q); if(!q.trim()){ found=['Moon','Jupiter','Saturn','Mars','Venus'].map(n=>index.find(x=>x.t===n)) } else found=rank(index,q).slice(0,8); pickI=0; paintHits() }
function paintHits(){ $('hits').hidden=false; $('hits').innerHTML=found.map((f,i)=>`<button data-i="${i}" class="${i===pickI?'on':''}"><span>${esc(f.t)}</span><small>${esc(f.s)}</small></button>`).join('')||'<p style="padding:8px 12px">No match. Try a planet, a bright star or a number such as M13.</p>' }
function choose(i){ const f=found[i]; if(!f) return; $('q').value=''; $('hits').hidden=true; $('find').classList.remove('open'); $('q').blur(); select(f.o,true) }
$('q').onfocus=showHits; $('q').oninput=showHits;
$('q').onkeydown=e=>{ if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); pickI=(pickI+(e.key==='ArrowDown'?1:-1)+found.length)%(found.length||1); paintHits() } else if(e.key==='Enter') choose(pickI); else if(e.key==='Escape'){ $('hits').hidden=true; $('q').blur() } };
$('hits').onpointerdown=e=>e.preventDefault(); $('hits').onclick=e=>{ const b=e.target.closest('button'); if(b) choose(+b.dataset.i) };
$('q').onblur=()=>setTimeout(()=>{ $('hits').hidden=true },120);

const cities=S.places.map(p=>({t:p[0],s:p[3].split('/')[0].replace('_',' '),f:fold(p[0]),g:'',p}));
function showPlaces(){ const q=$('pq').value, l=(q.trim()?rank(cities,q):[]).slice(0,30); $('phits').innerHTML=l.map(c=>`<button type="button" data-i="${cities.indexOf(c)}"><span>${esc(c.t)}</span><small>${esc(c.s)}</small></button>`).join('')||(q.trim()?'<p style="padding:8px 12px">Not in the list. A big city nearby gives almost the same sky, or enter coordinates.</p>':'') }
const dist=(p,la,lo)=>-dot(vec(p[2],p[1]),vec(lo,la));
function setPlace(p){ const keep=isTonight()?null:parts(night.noon); place=p; store.set('place',p); $('dlgPlace').close(); rebuild(keep&&fromLocal(keep.year,keep.month,keep.day,13)); introCard(); opening() }
$('place').onclick=()=>{ $('lat').value=place.lat; $('lon').value=place.lon; $('pq').value=''; $('err').hidden=true; showPlaces(); $('dlgPlace').showModal(); $('pq').focus() };
$('pq').oninput=showPlaces; $('pq').onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); $('phits').querySelector('button')?.click() } };
$('phits').onclick=e=>{ const b=e.target.closest('button'); if(b) setPlace(placeOf(cities[+b.dataset.i].p)) };
$('useLL').onclick=()=>{ const la=parseFloat($('lat').value.replace(',','.')), lo=parseFloat($('lon').value.replace(',','.')); if(!(Math.abs(la)<=90&&Math.abs(lo)<=180)){ $('err').textContent='Latitude runs from −90 to 90 and longitude from −180 to 180.'; $('err').hidden=false; return }
  const n=[...S.places].sort((a,b)=>dist(a,la,lo)-dist(b,la,lo))[0]; setPlace({name:`${Math.abs(la).toFixed(1)}° ${la<0?'S':'N'}, ${Math.abs(lo).toFixed(1)}° ${lo<0?'W':'E'}`,lat:la,lon:lo,tz:n[3]}) };
$('dd').onclick=()=>{ const p=parts(night.noon); $('date').value=`${p.year}-${String(p.month).padStart(2,'0')}-${String(p.day).padStart(2,'0')}`; $('dlgDate').showModal() };
$('useDate').onclick=()=>{ const [y,m,d]=$('date').value.split('-').map(Number); if(!y||y<1900||y>2100) return; $('dlgDate').close(); const t=fromLocal(y,m,d,13); const p=parts(Date.now()); rebuild(p.year===y&&p.month===m&&p.day===d?null:t); introCard(); opening() };
$('gear').onclick=()=>{ const h=$('opts').hidden=!$('opts').hidden; $('gear').setAttribute('aria-expanded',!h) };
if(!('speechSynthesis' in window)) $('voiceRow').hidden=true;
for(const n of ['lines','names','mw','ground','grid','day','red','voice']){ const e=$('o-'+n); e.checked=opt[n]; e.onchange=()=>{ opt[n]=e.checked; store.set('opt',opt); $('red').hidden=!opt.red; if(n==='voice'){ e.checked?tour.speak():stopTalk() } } }
$('o-sky').value=opt.sky; $('o-sky').onchange=e=>{ opt.sky=+e.target.value; store.set('opt',opt) }; $('red').hidden=!opt.red;

/* ---------- run ---------- */
function size(){ W=innerWidth; H=innerHeight; dpr=Math.min(devicePixelRatio||1,2); for(const c of [gc,oc]){ c.width=Math.round(W*dpr); c.height=Math.round(H*dpr) } if(night) drawRibbon(); aim(); cx=tx; cy=ty }
let prev=performance.now();
function frame(now){
  requestAnimationFrame(frame); const dt=Math.min(100,now-prev); prev=now; if(!W||!H) return;
  if(fly) stepFly(now); else { if(live) simT=Date.now(); else if(lapse) simT+=dt*600; tour.tick(dt) }
  if(lapse&&simT>night.noon+DAY){ lapse=false; syncLapse(); simT=night.noon+DAY }
  if(!ptr.size&&(Math.abs(vel[0])+Math.abs(vel[1])>.1)){ pan(vel[0],vel[1]); vel=vel.map(v=>v*.92) }
  const e=calm?1:1-Math.exp(-dt/160); cx=mix(cx,tx,e); cy=mix(cy,ty,e);
  update(); if(!fly) follow(); setCam(); draw(now); clock();
}
function opening(){ // face the first stop, wide, with the horizon in frame
  const s=stops[0]; M=horM(simT); az=s?azOf(ap(M,posAt(s.target,simT))):180; alt=28; fov=wide()?82:88; fly=null }
new ResizeObserver(size).observe(document.body);
new ResizeObserver(aim).observe($('card'));
document.addEventListener('visibilitychange',()=>{ if(document.hidden&&tour.playing) tour.play(false) });
function start(d){ size(); rebuild(d?.t??null); introCard(); opening(); size(); if(d?.sim) { simT=d.sim; live=false; az=d.az; alt=d.alt; fov=d.fov } requestAnimationFrame(frame) }
const hot=window.claude?.hot; hot?.snapshot?.(()=>live||isTonight()?{}:{t:night.noon+HOUR,sim:simT,az,alt,fov});
hot?.ready?hot.ready(start):start(hot?.data??{});
window.planetarium={tour,get stops(){return stops},get night(){return night},state:()=>({az,alt,fov,simT,sunA,lim,moonL,glOK}),select,setPlace,rebuild,B,flyTo,index};
}
