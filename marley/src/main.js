// Charcoal portrait — WebGL2, fully procedural, no engine.
// Units: centimetres, origin at the eye line / head centre. +x = viewer's right, +y = up, +z = toward camera.
'use strict';
const cv = document.getElementById('c');
const gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
const sq = Math.sqrt, abs = Math.abs, mn = Math.min, mx = Math.max, sin = Math.sin, cos = Math.cos;

/*DEV*/
const DBG = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
/*END*/

// ---------------------------------------------------------------- shaders
const HD = '#version 300 es\nprecision highp float;precision highp int;\n';
const NS = `
float h2(vec2 p){uvec2 q=uvec2(ivec2(floor(p)))*uvec2(1597334673u,3812015801u);uint n=(q.x^q.y)*1597334673u;n^=n>>15;n*=2246822519u;return float(n>>8)*(1./16777216.);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+19.7;a*=.5;}return s/.97;}
`;
const QR = `
uniform vec4 uQ[3];
const vec3 PV=vec3(0,-12.5,-2);
vec3 qr(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec4 lq(float l){return l<.5?mix(uQ[0],uQ[1],l*2.):mix(uQ[1],uQ[2],l*2.-1.);}
`;

// --- head / hair / body mesh
const MV = HD + QR + `
layout(location=0)in vec4 aP;layout(location=1)in vec4 aN;layout(location=2)in vec4 aB;
uniform mat4 uVP;uniform vec4 uU[4];
out vec3 vR,vN,vB,vM;
void main(){
 vec4 q=normalize(mix(vec4(0,0,0,1),lq(fract(aB.w)),aN.w));
 vec3 p=PV+qr(q,aP.xyz-PV);
 p.y+=uU[0].y*(1.-aN.w)*smoothstep(-13.,-24.,aP.y);
 vR=aP.xyz;vN=qr(q,aN.xyz);vB=qr(q,aB.xyz);vM=vec3(aP.w,floor(aB.w),aN.w);
 gl_Position=uVP*vec4(p,1);
}`;
const MF = HD + NS + QR + `
in vec3 vR,vN,vB,vM;
uniform vec4 uU[4];
out vec4 o;
void main(){
 vec3 n=normalize(vN),b=normalize(vB),r=vR;
 float ao=vM.x,ax=abs(r.x),x=r.x,y=r.y,tn,hr=0.,dm=0.;
 if(vM.y>.5){
  float bz=.6*vn(r.xy*.45+r.z*.3)+.4*vn(r.xy*1.3-r.z);
  float fo=1.-smoothstep(11.,19.,length((r.xy-vec2(-1.5,1))*vec2(x>0.?1.8:.8,y<0.?.75:1.))+(bz-.5)*7.);
  // dry-brush streaks running around the skull (object space, so they turn with the head)
  vec2 hp=r.xy-vec2(0,-2);float ro=length(hp)+3.*vn(r.xy*.3+r.z*.2),st=.6*vn(vec2(ro*1.7,atan(hp.x,hp.y)*2.6))+.4*vn(vec2(ro*4.3,atan(hp.x,hp.y)*6.+r.z));
  tn=min(mix(.3,1.,fo)*(.64+.52*st)*(.5+1.05*vn(r.xy*.21+r.z*.1+4.)),1.)*mix(1.,smoothstep(.05+.25*bz,.6+.4*bz,n.z),smoothstep(.25,.8,vM.x))*smoothstep(-.03,.12,vM.x+(bz-.5)*.2);
  hr=1.;
 }else{
  vec3 L=normalize(vec3(-.42,.62,.66));
  float sh=(.1+.9*max(dot(normalize(n+b*.8),L),0.))*smoothstep(.1,.75,ao);
  tn=1.-smoothstep(-.22,.98,sh);
  // cast shadow of the head on the neck
  tn=max(tn,.95*smoothstep(-25.,-13.,y)*(1.-smoothstep(.75,1.,vM.z))*mix(1.,.45,smoothstep(1.,5.,x)));
  tn=max(tn,(1.-smoothstep(.2,.8,vM.z))*(.3+.45*vn(r.xy*.5+r.z)));
  tn*=mix(smoothstep(1.,.25,length((r.xy-vec2(-3,-21))/vec2(12,12.5))+(vn(r.xy*.25)-.5)*.9),1.,smoothstep(.3,.9,vM.z));
  if(r.z>2.&&y>-13.5){
   float hn=.6*vn(r.xy*14.)+.4*vn(r.xy*31.);
   // far cheek falls into the shadow of the hair along a soft diagonal edge (the lit cheek becomes a wedge); it lifts as the head turns that cheek to the light
   float xb=min(-5.9-(1.8+y)*.72,-3.3);
   tn=max(tn,(.78-.2*hn)*smoothstep(xb+.9,xb-.9,x)*smoothstep(2.4,.2,y)*smoothstep(.12,-.15,uU[0].z));
   // beard: stubbled jaw and cheeks, dark beard around a small light chin patch
   tn=max(tn,(.35+.5*hn)*smoothstep(-4.8,-8.8,y)*smoothstep(.8,3.2,ax));
   tn=max(tn,(.6+.4*hn)*smoothstep(-10.3,-11.,y)*(1.-smoothstep(1.9,1.2,length((vec2(x,y)-vec2(0,-11.15))*vec2(1,1.5)))));
   // broad dark nostril / wing mass under the nose tip
   tn=max(tn,(.72+.25*hn)*smoothstep(1.,.5,length((vec2(x,y)-vec2(0,-4.3))/vec2(2.1,.6)))*step(9.,r.z));
   // brows
   float bx=clamp((ax-.7)/5.2,0.,1.),by=1.6+.55*sin(bx*2.5)-.35*bx*bx,bt=.6*pow(sin(3.14*(.1+.82*bx)),.6);
   tn=max(tn,smoothstep(bt,bt*.35,abs(y-by))*smoothstep(.45,1.,ax)*(.92-.15*hn));
   // lips: mouth line, darker upper lip, moustache band across the whole upper lip, shadow under the lower lip
   float lx=clamp(ax/3.3,0.,1.),my=-8.08-.07*cos(ax*2.2)*smoothstep(1.5,0.,ax)-.05*ax;
   float yt=my+.9*pow(1.-lx*lx,.7)-.1*smoothstep(.5,0.,ax);
   tn=max(tn,.6*smoothstep(yt+.08,yt-.12,y)*smoothstep(my-.1,my+.02,y)*smoothstep(3.3,2.9,ax));
   tn=max(tn,.97*smoothstep(.13,.03,abs(y-my))*smoothstep(3.35,2.9,ax));
   tn=max(tn,(.45+.5*hn)*smoothstep(yt-.05,yt+.2,y)*smoothstep(yt+1.,yt+.45,y)*smoothstep(4.,3.,ax));
   tn=max(tn,.8*smoothstep(.5,.12,abs(y+10.-.04*ax*ax))*smoothstep(2.7,1.2,ax));
   // eyes
   float sg=sign(x);
   vec3 ev=r-vec3(sg*3.2,0,6.3);float el=length(ev);
   if(el<2.9&&ev.z>0.){
    vec3 en=ev/el;
    float a=en.x*sg,e=en.y-a*.08+.06,k=max(1.-a*a/.9,0.),kc=pow(k,.6),cl=1.-uU[3].x,nr=smoothstep(2.6,2.,el);
    // deep hatched socket (as dark as the brow), leaving a small light patch on the upper lid
    float so=max(smoothstep(.2,.48,e)*smoothstep(1.3,1.,e),smoothstep(.5,.9,abs(a))*smoothstep(-.6,-.25,e)*smoothstep(1.3,1.,e));
    tn=max(tn,(.6-.2*hn)*so*nr*mix(1.,.7,uU[3].x)*(sg>0.?1.:1.-.45*smoothstep(-.3,.5,a)));
    tn=max(tn,.22*cl*nr*smoothstep(1.,.5,abs(a)));
    dm=nr*max(uU[3].x,.75)*smoothstep(.85,.5,abs(e-.05))*smoothstep(1.05,.85,abs(a));
    float eU=mix(-.34*k,.33*kc+.3*uU[3].z*k,uU[3].x),eL=-mix(.34,.27-.45*uU[3].z,uU[3].y)*k;
    float aw=fwidth(e)+.008;
    float ins=smoothstep(-aw,aw,eU-e)*smoothstep(-aw,aw,e-eL)*step(1e-3,k)*nr;
    vec3 rd=normalize(r-uU[1].xyz),oc=uU[1].xyz-vec3(sg*3.2,0,6.3);
    float bb=dot(oc,rd),hh=bb*bb-dot(oc,oc)+2.25,et=.9;
    if(hh>0.){
     vec3 hp=(oc+rd*(-bb-sqrt(hh)))/1.5;
     float cg=dot(hp,uU[2].xyz);
     et=mix(.1+.3*(1.-k),.8,smoothstep(.9,.915,cg));
     et=mix(et,1.,smoothstep(.975,.984,cg));
     et=max(et,.7*smoothstep(.16,0.,eU-e));
     et*=1.-smoothstep(.9975,.999,dot(hp,normalize(uU[2].xyz+vec3(-.2,.22,0))));
    }
    tn=mix(tn,et,ins);
    // lid seam: a soft tapered shadow band (heavier when the eye is closed), lower lid, crease
    float lw=(.05+.15*cl)*pow(k,.7)+.02;
    tn=max(tn,nr*.97*smoothstep(lw,lw*.35,abs(e-eU+.04*cl))*smoothstep(0.,.25,k));
    tn=max(tn,nr*.45*smoothstep(.05,0.,abs(e-eL))*smoothstep(0.,.3,k)*uU[3].y);
    tn=max(tn,nr*.6*uU[3].x*smoothstep(.05,0.,abs(e-eU-.22*kc))*smoothstep(0.,.3,k));
   }
  }
 }
 o=vec4(tn,hr,uU[3].w>.5?(.25+.75*max(dot(n,normalize(vec3(.5,.6,.62))),0.))*ao:dm,0);
}`;

// --- ribbons: hair brush strokes, pencil scribbles, page scratches (instanced, 4 consecutive points per segment)
const RV = HD + QR + `
layout(location=0)in vec4 a0;layout(location=1)in vec4 a1;layout(location=2)in vec4 a2;layout(location=3)in vec4 a3;layout(location=4)in vec4 s1;layout(location=5)in vec4 s2;
uniform mat4 uVP;uniform vec4 uA;uniform vec2 uR;
out vec4 vC;out vec2 vK;
vec4 wp(vec4 a){
 vec3 p=a.xyz;
 if(s1.z<2.){
  p=PV+qr(normalize(lq(clamp(a.w*s1.w+(s1.z<1.?0.:.25),0.,.999))),p-PV);
  float ph=s1.y*1.7;
  p+=vec3(sin(uA.x*1.1+ph+a.w*2.),cos(uA.x*.83+ph*1.3+a.w*1.6),0)*a.w*a.w*s1.w*.9;
 }
 return uVP*vec4(p,1);
}
void main(){
 vec4 c0=wp(a0),c1=wp(a1),c2=wp(a2),c3=wp(a3);
 vec2 h=uR*.5,p0=c0.xy/c0.w*h,p1=c1.xy/c1.w*h,p2=c2.xy/c2.w*h,p3=c3.xy/c3.w*h;
 bool e=gl_VertexID>1;
 vec2 t=normalize((e?p3-p1:p2-p0)+1e-5);
 float sd=float(gl_VertexID&1)*2.-1.,tt=e?a2.w:a1.w,k=floor(s1.z);
 float hw=s1.x*uA.z*.5*(k==1.?.55+.45*sin(tt*3.14):1.),ex=hw+1.;
 vec4 c=e?c2:c1;
 c.xy=((e?p2:p1)+vec2(-t.y,t.x)*sd*ex)/h*c.w;
 c.z-=(k==1.?.016:k<1.?.004:0.)*c.w;
 if(s1.y!=s2.y)c=vec4(2,2,2,1);
 gl_Position=c;
 vC=vec4(sd*ex,hw,tt,s1.y);vK=vec2(k,fract(s1.z)/.99);
}`;
const RF = HD + NS + `
in vec4 vC;in vec2 vK;out vec4 o;
void main(){
 float x=vC.x,hw=vC.y,t=vC.z,sd=vC.w;
 float a=clamp(x+hw+.5,0.,1.)-clamp(x-hw+.5,0.,1.);
 if(vK.x<.5){
  a*=smoothstep(0.,.04,t)*smoothstep(1.,.55,t)*(.7+.3*vn(vec2(t*26.,sd*3.7)))*smoothstep(.1,.2,vn(vec2(t*9.3+sd,sd*9.1))*vn(vec2(t*23.7,sd*3.3))*4.);
  o=vec4(0,0,0,a*vK.y);
 }else if(vK.x<1.5){
  a*=smoothstep(0.,.2,t)*smoothstep(1.,.5,t)*smoothstep(.32,.68,vn(vec2(x*.7+sd*31.,t*5.+sd)));
  o=vec4(a*vK.y,a,0,0);
 }else o=vec4(a*vK.y*smoothstep(0.,.1,t)*smoothstep(1.,.9,t),0,0,0);
}`;

// --- full-screen triangle
const FV = HD + `void main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0,1);}`;

// --- page bake: everything that is fixed to the paper (grain, hatch fields, drips, splatter, smudges)
const BF = HD + NS + `
layout(location=0)out vec4 o0;layout(location=1)out vec4 o1;layout(location=2)out vec4 o2;
uniform vec4 uR;
float bl(vec2 p,vec2 c,float r){return smoothstep(r,r*.25,length(p-c)+(fb(p/95.)-.5)*r*.9);}
void main(){
 vec2 f=gl_FragCoord.xy,p=vec2((f.x-uR.x*.5)/uR.z+1472.,(uR.y*.5-f.y)/uR.z+824.);
 float g=clamp((.55*h2(f)+.45*vn(f*.55+3.)-.5)*1.3+.5,0.,1.);
 vec2 qa=mat2(.53,.848,-.848,.53)*p,qb=mat2(.829,-.559,.559,.829)*p;
 float sa=.7*vn(qa*vec2(.5,.021))+.3*vn(qa*vec2(1.3,.07)+9.),sb=.7*vn(qb*vec2(.5,.024)+5.)+.3*vn(qb*vec2(1.3,.08));
 float wv=.75*vn(vec2(p.x*.04,p.y*.42))+.25*vn(vec2(p.x*.3,p.y*.02));
 vec2 qc=mat2(.174,.985,-.985,.174)*p;
 float sc=.7*vn(qc*vec2(.5,.026)+3.)+.3*vn(qc*vec2(1.3,.08)+7.),se=vn(p/140.+5.);
 o0=vec4(g,mix(mix(min(sa,sb+.22),min(sb,sc+.22),smoothstep(.4,.46,se)),min(sc,sa+.22),smoothstep(.56,.62,se)),.6*vn(f*.28)+.4*vn(f*.11+5.),wv);
 o1=vec4(fb(p/85.),fb(p/11.+41.),fb(p/11.+97.),.5*fb(p/420.)+.5*fb(p/37.+7.));
 float dr=0.;
 for(int i=0;i<22;i++){
  float fi=float(i),ha=h2(vec2(fi,1.)),hb=h2(vec2(fi,2.)),h3=h2(vec2(fi,3.)),h4=h2(vec2(fi,4.));
  bool fat=i%3==0;
  vec2 q=i<10?vec2(1040.+ha*180.,640.+hb*170.):i<15?vec2(1885.+ha*190.,250.+hb*90.):vec2(1050.+ha*1050.,200.+hb*800.);
  float ln=fat?110.+h3*150.:170.+h3*230.,w=fat?6.+h4*7.:1.+h4*1.3;
  float m=smoothstep(w,w*.3,abs(p.x-q.x-(vn(vec2(p.y*.015,fi))-.5)*7.))*smoothstep(q.y,q.y+25.,p.y)*smoothstep(q.y+ln,q.y+ln-60.,p.y);
  m*=smoothstep(.25,.6,.6*vn(vec2(p.x*.5+fi*7.,p.y*.03))+.4*vn(vec2(p.x*1.5,p.y*.4+fi)));
  dr=max(dr,m*(.6+.4*h4));
 }
 float sp=0.;
 for(int i=0;i<34;i++){
  float fi=float(i),h3=h2(vec2(fi,9.3));
  vec2 c=vec2(h2(vec2(fi*1.7,7.1)),h2(vec2(fi*2.3,8.7)));
  c=i<26?vec2(1950.,1090.)+c*vec2(480.,480.):vec2(700.,300.)+c*vec2(1700.,1100.);
  float r=1.2+7.*h3*h3*h3;
  sp=max(sp,smoothstep(r,r-1.6,length(p-c)+(vn(p/2.5)-.5)*r*.7)*(.55+.45*h2(vec2(fi,5.))));
 }
 // one larger blot with a short drip tail
 vec2 bq=p-vec2(2150.,1483.);float tl=clamp(dot(bq,vec2(-.7,-.72))/85.,0.,1.);
 sp=max(sp,.8*max(smoothstep(20.,17.,length(bq)+(vn(p/6.)-.5)*10.),smoothstep(1.,-1.,length(bq-vec2(-60,-62)*tl)-mix(6.,1.,tl))));
 vec2 hc=p-vec2(1690.,800.);float rr=length(hc);
 vec2 ce=floor(p/3.5);
 float dt=smoothstep(.3+1.5*h2(ce+3.),0.,length(p-(ce+.2+.6*vec2(h2(ce),h2(ce+9.)))*3.5)-.4)*step(1.-.03*smoothstep(1100.,400.,rr)-.05*smoothstep(380.,120.,length(p-vec2(800.,640.))),h2(ce+71.));
 sp=max(sp,dt*(.4+.6*h2(ce+5.)));
 float cl=fb(p/330.+3.);
 // smoky wash rising from the right of the head to the top-right corner, pale blots lower right, smudges on the left
 float sm=smoothstep(1.,.1,length((p-vec2(2420.,380.))/vec2(520.,760.))+(fb(p/260.)-.5)*.9)*(.32+.34*cl)*(.65+.55*vn(vec2(p.x*.03+p.y*.012+fb(p/200.)*3.,p.y*.006)));
 sm+=bl(p,vec2(2110.,1260.),230.)*.22+bl(p,vec2(860.,500.),340.)*.2+bl(p,vec2(620.,960.),300.)*.1+bl(p,vec2(1280.,230.),200.)*.2;
 o2=vec4(dr,sp,min(sm,.6),0);
}`;

// --- composite: tone -> charcoal on paper
const CF = HD + `
uniform sampler2D uT,u0,u1,u2;uniform vec4 uR;out vec4 o;
void main(){
 ivec2 ip=ivec2(gl_FragCoord.xy);
 vec4 a=texelFetch(u0,ip,0),b=texelFetch(u1,ip,0),c=texelFetch(u2,ip,0);
 vec2 uv=gl_FragCoord.xy/uR.xy,w=(b.gb-.5)*uR.z/uR.xy;
 vec4 t=textureLod(uT,uv+w*3.,0.),s=textureLod(uT,uv+w*26.,2.7);
 t=mix(textureLod(uT,uv+w*6.,0.),t,t.b);
 float ln=textureLod(uT,uv+w*3.,0.).a,py=(uR.y*.5-gl_FragCoord.y)/uR.z+824.;
 float hr=s.g;
 float T=mix(t.r,s.r,mix(.3,.55,hr)*(1.-.7*t.b))*smoothstep(1900.,1450.,py+(b.r-.5)*300.);
 float mot=mix(.75+.5*b.r,(.5+b.r)*(.8+.4*a.b),hr);
 // darks are never flat: dry-brush blotches lift patches out of the dark masses
 T*=1.-.3*smoothstep(.6,1.,T)*smoothstep(.6,.3,b.r);
 // smudged charcoal layer: continuous tone with the paper tooth and a canvas weave showing through
 float wash=mix(T,smoothstep(0.,1.,T),.7)*.95*mix(mot,1.,T*T*T)*(.72+.56*a.r)*(.85+.3*a.b)*(1.-.3*(a.a-.5)*smoothstep(.3,.8,T));
 // stroke layer: cross-hatch biting where the tone is dark enough (ragged, hatched edges)
 float th=clamp((.75*a.g+.25*a.b-.5)*2.+.55,.1,1.2);
 float ink=1.-(1.-wash)*(1.-mix(.7,.3,hr)*smoothstep(th-.1,th+.1,T*mix(1.15,.8,hr)*mot)*smoothstep(0.,.1,T));
 // deepest accents go to near-black, powdery smudges
 ink=max(ink,smoothstep(.7,.95,T)*.97*(.78+.22*a.r));
 float sg=(.55*a.r+.45*a.b-.5)*2.+.5;
 ink=1.-(1.-ink)*(1.-c.b*(.45+.5*smoothstep(sg-.3,sg+.3,c.b*1.4)));
 ink*=1.-c.r*.9;
 ink=max(ink,min(ln*1.5,1.)*(.75+.25*a.r));
 ink=max(ink,c.g);
 vec3 col=mix(vec3(.929,.847,.722)*(1.+(b.a-.5)*.07),vec3(.106,.09,.075),ink*.96);
 if(uR.w>1.5)col=vec3(texture(uT,uv).b);else if(uR.w>.5)col=vec3(1.-texture(uT,uv).r);
 o=vec4(col,1);
}`;

const prog = (v, f, names) => {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
    const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
    /*DEV*/ if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh), s); /*END*/
    gl.attachShader(p, sh);
  }
  gl.linkProgram(p);
  /*DEV*/ if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(p)); /*END*/
  const u = { p };
  for (const n of names) u[n] = gl.getUniformLocation(p, n);
  return u;
};
const pM = prog(MV, MF, ['uVP', 'uQ', 'uU']);
const pR = prog(RV, RF, ['uVP', 'uQ', 'uA', 'uR']);
const pB = prog(FV, BF, ['uR']);
const pC = prog(FV, CF, ['uT', 'u0', 'u1', 'u2', 'uR']);

// ---------------------------------------------------------------- signed distance model (load time only)
const sm = (a, b, k) => { const h = mx(k - abs(a - b), 0) / k; return mn(a, b) - h * h * k * .25; };
const sx = (a, b, k) => -sm(-a, -b, k);
const el = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  x -= cx; y -= cy; z -= cz;
  const a = x / rx, b = y / ry, c = z / rz, k0 = sq(a * a + b * b + c * c), u = a / rx, v = b / ry, w = c / rz, k1 = sq(u * u + v * v + w * w);
  return k1 < 1e-6 ? -mn(rx, mn(ry, rz)) : k0 * (k0 - 1) / k1;
};
const cp = (x, y, z, ax, ay, az, bx, by, bz, ra, rb) => {
  const ux = bx - ax, uy = by - ay, uz = bz - az, px = x - ax, py = y - ay, pz = z - az;
  let h = (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz); h = h < 0 ? 0 : h > 1 ? 1 : h;
  const dx = px - ux * h, dy = py - uy * h, dz = pz - uz * h;
  return sq(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h);
};
const hs = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const n3 = (x, y, z) => {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); x -= i; y -= j; z -= k;
  x = x * x * (3 - 2 * x); y = y * y * (3 - 2 * y); z = z * z * (3 - 2 * z);
  const a = hs(i, j, k), b = hs(i + 1, j, k), c = hs(i, j + 1, k), d = hs(i + 1, j + 1, k), e = hs(i, j, k + 1), f = hs(i + 1, j, k + 1), g = hs(i, j + 1, k + 1), h = hs(i + 1, j + 1, k + 1);
  const p = a + (b - a) * x, q = c + (d - c) * x, r = e + (f - e) * x, s = g + (h - g) * x, t = p + (q - p) * y;
  return t + (r + (s - r) * y - t) * z;
};

const skin = (x, y, z) => {
  const ax = sq(x * x + .03);
  // neck, trapezius, chest
  let b = cp(x, y, z, 0, -6, -1.2, 0, -23, -3.4, 5.5, 6.4);
  b = sm(b, cp(ax, y, z, 3, -17.5, -4, 20, -26, -4, 4.2, 5.4), 3.5);
  b = sm(b, el(x, y, z, 0, -35, -3, 23, 11, 11.5), 4);
  if (y < -17) return b;
  let d = el(x, y, z, 0, 3, -.5, 7.7, 8.8, 10.1);                       // cranium
  d = sm(d, el(x, y, z, 0, -4, 2.4, 6.4, 8.3, 6.9), 2);                 // face mass
  d = sm(d, el(ax, y, z, 4.55, -2.1, 6.1, 2.3, 1.7, 2.3), 1.6);         // cheekbone
  d = sm(d, el(ax, y, z, 3.7, -5.2, 5.6, 2.2, 2.9, 2.7), 2);          // cheek
  d = sm(d, cp(ax, y, z, 5.7, -7.4, .6, 1.8, -11, 7.6, 1.8, 1.6), 2);   // jaw
  d = sm(d, el(x, y, z, 0, -10.75, 8, 3, 1.7, 2), 1.4);                 // chin
  d = sm(d, cp(ax, y, z, .6, 1.8, 8.85, 5.4, 1.6, 6.7, 1.1, .8), 1.2);  // brow ridge
  d = sm(d, el(x, y, z, 0, -7.5, 7.6, 3.7, 3, 2.9), 1.5);               // muzzle
  d = sx(d, -el(ax, y, z, 3.15, .05, 8.9, 2.6, 1.6, 1.7), 1);           // eye socket
  d = sm(d, sq((ax - 3.2) * (ax - 3.2) + y * y + (z - 6.3) * (z - 6.3)) - 1.65, .3); // closed lid over the eyeball
  let n = cp(x, y, z, 0, .4, 8.6, 0, -3, 10.8, .8, 1);                  // nose
  n = sm(n, sq(x * x + (y + 3.2) * (y + 3.2) + (z - 10.9) * (z - 10.9)) - 1.15, .6);
  n = sm(n, el(ax, y, z, 1.6, -3.75, 10, 1, .8, 1), .6);
  d = sm(d, n, 1.1);
  d = sx(d, -el(ax, y, z, 1, -4.5, 10.3, .55, .4, .75), .2);            // nostril
  d = sm(d, el(x, y, z, 0, -7.5, 9.75, 3.1, .72, .82), .55);            // lips
  d = sm(d, el(x, y, z, 0, -8.85, 9.62, 2.5, .92, .92), .6);
  d = sx(d, -el(x, y + .05 * ax, z + .15 * x * x, 0, -8.08, 10.6, 3.5, .1, .55), .12);
  return sm(d, b, 2.2);
};
const cvF = (x, y, z) => mn(el(x, y, z, .9, -4.6, 12.5, 7.2, 12.1, 8), el(x, y, z, .4, 3.4, 12.5, 5.3, 4.3, 8)); // face opening
const hairS = (x, y, z) => {
  let d = el(x, y, z, -2.2, 5, -1.5, 12.8, 10.4, 11.5);
  d = sm(d, el(x, y, z, -10.3, -6, -1.2, 7, 11.5, 5.8), 3.5);
  d = sm(d, el(x, y, z, -8.5, -16, -1.5, 6, 8.5, 5.5), 3.5);
  d = sm(d, el(x, y, z, 8.8, -3, -1.5, 4.2, 8, 5.5), 3.5);
  d = sm(d, el(x, y, z, 0, -5, -6, 11, 11, 6.5), 3.5);
  // tufts breaking the outline
  d = sm(d, mn(mn(el(x, y, z, -7, 13.2, 0, 3.5, 3, 4), el(x, y, z, -12.8, 8, 0, 3, 3.6, 4)), mn(el(x, y, z, 2.5, 14.8, -1, 3, 2.3, 4), el(x, y, z, 8, 11.8, -1, 2.8, 2.6, 4))), 2);
  d = sm(d, mn(el(x, y, z, -15, -2, 0, 2.6, 4, 4), el(x, y, z, -13.5, -13, 1, 3, 4, 4)), 2);
  return sx(d, -cvF(x, y, z), 2.5);
};
const hairN = (x, y, z) => hairS(x, y, z) - (n3(x * .17, y * .17, z * .17) - .5) * 1.6 - (n3(x * .5 + 9, y * .5, z * .5) - .5) * .9;
const scS = (x, y, z) => mn(skin(x, y, z), hairS(x, y, z) + 1.2);   // hair only casts a weak occlusion on the face
const scN = (x, y, z) => mn(skin(x, y, z), hairN(x, y, z));

let g0 = 0, g1 = 0, g2 = 1, gm = 1;
const grad = (f, x, y, z, e) => {
  const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
  g0 = a - b - c + d; g1 = -a - b + c + d; g2 = -a + b - c + d;
  const l = sq(g0 * g0 + g1 * g1 + g2 * g2) + 1e-9; gm = mx(.4, l / (4 * e)); g0 /= l; g1 /= l; g2 /= l;
};

// ---------------------------------------------------------------- surface-nets mesher
const VT = [], IX = [], HV = [];
const ED = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7], AH = [.25, .6, 1.2, 2.2, 3.6], AW = [1, .85, .7, .5, .35];
const mesh = (f, fa, mat, x0, y0, z0, nx, ny, nz, h) => {
  const X = nx + 1, XY = X * (ny + 1), v = new Float32Array(XY * (nz + 1)), dn = new Uint8Array(XY * (nz + 1)), nxy = nx * ny, cm = new Int32Array(nxy * nz), cv8 = new Float32Array(8), B = 8, act = [];
  const rad = h * B * .87 * 1.5 + .4;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const d = f(x0 + (i + B / 2) * h, y0 + (j + B / 2) * h, z0 + (k + B / 2) * h);
    if (abs(d) < rad) act.push(i, j, k);
    else for (let c = k; c <= k + B && c <= nz; c++) for (let b = j; b <= j + B && b <= ny; b++) for (let a = i; a <= i + B && a <= nx; a++) v[a + b * X + c * XY] = d;
  }
  for (let q = 0; q < act.length; q += 3) {
    const i = act[q], j = act[q + 1], k = act[q + 2];
    for (let c = k; c <= k + B && c <= nz; c++) for (let b = j; b <= j + B && b <= ny; b++) for (let a = i; a <= i + B && a <= nx; a++) {
      const n = a + b * X + c * XY;
      if (!dn[n]) { dn[n] = 1; v[n] = f(x0 + a * h, y0 + b * h, z0 + c * h); }
    }
  }
  let cnt = VT.length / 12;
  for (let q = 0; q < act.length; q += 3) {
    const i = act[q], j = act[q + 1], k = act[q + 2];
    for (let c = k; c < k + B && c < nz; c++) for (let b = j; b < j + B && b < ny; b++) for (let a = i; a < i + B && a < nx; a++) {
      const n = a + b * X + c * XY;
      cv8[0] = v[n]; cv8[1] = v[n + 1]; cv8[2] = v[n + X]; cv8[3] = v[n + X + 1]; cv8[4] = v[n + XY]; cv8[5] = v[n + XY + 1]; cv8[6] = v[n + XY + X]; cv8[7] = v[n + XY + X + 1];
      let m = 0; for (let e = 0; e < 8; e++) m += cv8[e] < 0;
      if (!m || m == 8) continue;
      let px = 0, py = 0, pz = 0, cn = 0;
      for (let e = 0; e < 24; e += 2) {
        const p = ED[e], r = ED[e + 1], va = cv8[p], vb = cv8[r];
        if ((va < 0) != (vb < 0)) {
          const t = va / (va - vb), p0 = p & 1, p1 = p >> 1 & 1, p2 = p >> 2;
          px += p0 + ((r & 1) - p0) * t; py += p1 + ((r >> 1 & 1) - p1) * t; pz += p2 + ((r >> 2) - p2) * t; cn++;
        }
      }
      let x = x0 + (a + px / cn) * h, y = y0 + (b + py / cn) * h, z = z0 + (c + pz / cn) * h;
      // snap to the surface, analytic normal
      for (let it = 0; it < 3; it++) { grad(f, x, y, z, .03); const d = f(x, y, z) / gm; x -= g0 * d; y -= g1 * d; z -= g2 * d; }
      grad(f, x, y, z, .03);
      const n0 = g0, n1 = g1, n2 = g2;
      // multi-scale occlusion + bent normal from the distance field
      let oc = 0;
      for (let e = 0; e < 5; e++) { const s = AH[e]; oc += AW[e] * mx(0, mn(1, (s - fa(x + n0 * s, y + n1 * s, z + n2 * s)) / s)); }
      grad(fa, x + n0 * 1.1, y + n1 * 1.1, z + n2 * 1.1, .9);
      let b0 = n0 * .6 + g0, b1 = n1 * .6 + g1, b2 = n2 * .6 + g2; const bl = 1 / (sq(b0 * b0 + b1 * b1 + b2 * b2) + 1e-9);
      let w = 1, lg = 0;
      if (mat) {
        lg = mn(1, mx(0, (sq(x * x + (y - 2) * (y - 2) + (z + 1) * (z + 1)) - 9) / 10)) * .5 + mn(1, mx(0, (-y - 2) / 20)) * .45;
        HV.push(x, y, z, n0, n1, n2);
      } else { w = mn(1, mx(0, (y + 13 + .45 * (z - 2)) / 4.5 + .5)); w = w * w * (3 - 2 * w); }
      VT.push(x, y, z, mat ? mn(1, mx(0, cvF(x, y, z) / 3.5)) : 1 - oc / 3.4, n0, n1, n2, w, b0 * bl, b1 * bl, b2 * bl, mat + lg * .98);
      cm[a + b * nx + c * nxy] = ++cnt;
    }
  }
  const quad = (a, b, c, d) => { if (a && b && c && d) IX.push(a - 1, b - 1, c - 1, a - 1, c - 1, d - 1); };
  for (let q = 0; q < act.length; q += 3) {
    const i = act[q], j = act[q + 1], k = act[q + 2];
    for (let c = k; c < k + B && c < nz; c++) for (let b = j; b < j + B && b < ny; b++) for (let a = i; a < i + B && a < nx; a++) {
      const C = a + b * nx + c * nxy;
      if (!cm[C]) continue;
      const n = a + b * X + c * XY, s = v[n] < 0;
      if (b && c && s != (v[n + 1] < 0)) quad(cm[C], cm[C - nx], cm[C - nx - nxy], cm[C - nxy]);
      if (a && c && s != (v[n + X] < 0)) quad(cm[C], cm[C - nxy], cm[C - 1 - nxy], cm[C - 1]);
      if (a && b && s != (v[n + XY] < 0)) quad(cm[C], cm[C - 1], cm[C - 1 - nx], cm[C - nx]);
    }
  }
};
/*DEV*/ const T0 = performance.now(); /*END*/
mesh(skin, scS, 0, -8.6, -14.2, -4, 80, 112, 76, .22);   // face (fine)
mesh(skin, scS, 0, -27, -40, -15, 90, 46, 42, .6);       // neck + shoulders (coarse)
mesh(hairN, scN, 1, -20, -26, -15, 72, 90, 58, .5);    // hair mass
/*DEV*/ console.log('mesh ms', performance.now() - T0, 'verts', VT.length / 12, 'tris', IX.length / 3); /*END*/

// ---------------------------------------------------------------- strands (hair brush strokes + pencil scribbles) and page scratches
let sd = 20241;
const rnd = () => { sd = sd + 0x6D2B79F5 | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const PT = [], SC = [];
let sid = 0;
const emit = (o, q, wd, ki, lg, fq) => {
  const n = q.length / 3, k = Math.floor(ki), it = ki - k; sid++;
  for (let i = -1; i <= n; i++) { const j = i < 0 ? 0 : i >= n ? n - 1 : i; o.push(q[j * 3], q[j * 3 + 1], q[j * 3 + 2], j / (n - 1), wd, sid, k + it * (fq ? fq[j] : 1), lg); }
};
const nhv = HV.length / 6;
const pick = (f, w) => { for (; ;) { const i = (rnd() * nhv | 0) * 6, x = HV[i] + 1, y = HV[i + 1], l = sq(x * x + y * y) + 1e-6; if (f(HV[i], HV[i + 1], HV[i + 2], HV[i + 3], HV[i + 4], HV[i + 5]) && (!w || rnd() < .12 + .88 * mn(1, mx(0, ((-.87 * x + .5 * y) / l + .3) / .9)))) return i; } };
// brush strokes laid along the hair flow: away from the face and swept up-left
for (let s = 0; s < 1000; s++) {
  const v = pick((x, y, z, a, b, c) => c > -.25 && y > -16 && cvF(x, y, z) > .3);
  let x = HV[v], y = HV[v + 1], z = HV[v + 2];
  const q = [], fq = [], len = 9 + rnd() * 15 | 0, lift = rnd() < .25 ? len * (.45 + rnd() * .45) : 99, ox = rnd() - .5, oy = rnd() - .5;
  for (let i = 0; i < len && cvF(x, y, z) > -.3; i++) {
    q.push(x, y, z);
    grad(hairN, x, y, z, .15);
    fq.push(i < lift ? mn(1, mx(0, (g2 - .08) / .45)) : fq[i - 1]);   // strokes seen edge-on at the silhouette fade out (no dark rim)
    const rl = 1 / (sq(x * x + (y + 2) * (y + 2)) + 1e-6);
    // flow: around the skull (up the near side, over the top, down the far side), drifting outwards and to the left
    let fx = -(y + 2) * rl * .9 + x * rl * .35 - .4 + (n3(x * .15 + 5, y * .15, z * .15) - .5) * 1.2 + ox * .5, fy = x * rl * .9 + (y + 2) * rl * .35 + .15 + (n3(x * .15, y * .15 + 7, z * .15) - .5) * 1.2 + oy * .5, fz = (n3(x * .15, y * .15, z * .15 + 3) - .5) * .6;
    const dn = fx * g0 + fy * g1 + fz * g2;
    if (i < lift) { fx -= dn * g0; fy -= dn * g1; fz -= dn * g2; } else { fx += g0 * .45; fy += g1 * .45; fz += g2 * .45; }
    const l = .9 / (sq(fx * fx + fy * fy + fz * fz) + 1e-6);
    x += fx * l; y += fy * l; z += fz * l;
    if (i < lift) { const d = (hairN(x, y, z) - .12) / gm; x -= g0 * d; y -= g1 * d; z -= g2 * d; }
  }
  if (q.length > 9) emit(PT, q, 6 + rnd() * rnd() * 20, 1 + (.3 + rnd() * .65) * .99, .3 + rnd() * .3, fq);
}
// dry-brush wisps breaking the silhouette
for (let s = 0; s < 260; s++) {
  const v = pick((x, y, z, a, b, c) => abs(c) < .5 && y > -13 && cvF(x, y, z) > 2.5, 1);
  let x = HV[v], y = HV[v + 1], z = HV[v + 2], th = Math.atan2(HV[v + 4], HV[v + 3]) + (rnd() - .5) * 1.8, kp = (rnd() - .5) * 1.1;
  const q = [], ds = .35 + rnd() * .5;
  x -= cos(th) * 1.5; y -= sin(th) * 1.5;
  for (let i = 0; i < 14; i++) { q.push(x, y, z); x += cos(th) * ds; y += sin(th) * ds; th += kp * ds + (rnd() - .5) * .2; }
  emit(PT, q, 6 + rnd() * rnd() * 18, 1 + (.3 + rnd() * .4) * .99, .5 + rnd() * .4);
}
// short curls hugging the silhouette
for (let s = 0; s < 550; s++) {
  const v = pick((x, y, z, a, b, c) => abs(c) < .7 && cvF(x, y, z) > 2.5, 1);
  let x = HV[v], y = HV[v + 1], z = HV[v + 2], th = Math.atan2(HV[v + 4], HV[v + 3]) + (rnd() - .5) * 2.4;
  const q = [], len = 12 + rnd() * 14 | 0, ds = .3 + rnd() * .35, dz = (rnd() - .5) * .15;
  let kp = (rnd() < .5 ? -1 : 1) * mn(1 / (1.5 + rnd() * 7), 2.6 / (len * ds));   // open arcs, never closed loops
  for (let i = 0; i < len; i++) { q.push(x, y, z); x += cos(th) * ds; y += sin(th) * ds; z += dz; th += kp * ds + (rnd() - .5) * .2; }
  emit(PT, q, .9 + rnd() * .8, (.5 + rnd() * .5) * .99, .5 + rnd() * .5);
}
// straight needles radiating in every direction
for (let s = 0; s < 320; s++) {
  const v = pick((x, y, z, a, b, c) => abs(c) < .8 && cvF(x, y, z) > 2.5, 1);
  let x = HV[v], y = HV[v + 1], z = HV[v + 2], th = Math.atan2(HV[v + 4], HV[v + 3]) + (rnd() - .5) * 2.8, kp = (rnd() - .5) * .05;
  const q = [], ds = (3 + rnd() * rnd() * 13) / 5;
  x -= cos(th) * ds; y -= sin(th) * ds;
  for (let i = 0; i < 7; i++) { q.push(x, y, z); x += cos(th) * ds; y += sin(th) * ds; th += kp; }
  emit(PT, q, .8 + rnd() * .7, (.45 + rnd() * .55) * .99, .5 + rnd() * .5);
}
// long flyaways streaming to the left, plus loose lines crossing them
for (let s = 0; s < 130; s++) {
  const lf = s < 60, cr = s > 95, v = pick((x, y, z, a, b, c) => lf || cr ? x < -5 && a < -.1 : abs(c) < .6, 1);
  let x = HV[v], y = HV[v + 1], z = HV[v + 2], th = lf ? 3.14 + (rnd() - .5) * .7 : cr ? rnd() * 6.28 : Math.atan2(HV[v + 4], HV[v + 3]) + (rnd() - .5) * 1.2, kp = (rnd() - .5) * .05;
  const q = [], ds = (lf && s < 24 ? 12 + rnd() * 26 : 5 + rnd() * rnd() * (lf ? 36 : 22)) / 23, bold = rnd() < .14;
  if (cr) { x -= 3 + rnd() * 13; y += (rnd() - .5) * 16; th = (rnd() < .5 ? 0 : 3.14) + (rnd() - .5) * 1.5; x -= cos(th) * ds * 12; y -= sin(th) * ds * 12; }
  else { x -= cos(th) * 2; y -= sin(th) * 2; }
  for (let i = 0; i < 24; i++) { q.push(x, y, z); x += cos(th) * ds; y += sin(th) * ds; th += kp + (rnd() - .5) * .04; }
  emit(PT, q, bold ? 1.8 + rnd() : .9 + rnd() * .7, (bold ? .99 : .5 + rnd() * .45) * .99, 1);
}
// a few crisp near-black strands sweeping far left and down-left, slightly wavy
for (let s = 0; s < 11; s++) {
  const fx = s < 3, v = pick((x, y, z, a, b, c) => x < -8 && a < -.2 && y > -15 && y < 8);
  let x = fx ? -11 : HV[v] + 2, y = fx ? [1.6, -3.3, -7.5][s] : HV[v + 1], z = fx ? 0 : HV[v + 2], th = fx ? 3.14 + (s - 1) * .04 : 3.14 + (rnd() - .3) * .7, kp = (rnd() - .5) * .02;
  const q = [], ds = (fx ? 25.5 : 18 + rnd() * 16) / 31, ph = rnd() * 6;
  for (let i = 0; i < 32; i++) { q.push(x, y, z); x += cos(th) * ds; y += sin(th) * ds; th += kp + sin(i * .55 + ph) * .022; }
  emit(PT, q, 1.4 + rnd() * .8, .98, 1);
}
// large sweeping arcs over the top
for (let s = 0; s < 26; s++) {
  const cx = -1 + (rnd() - .5) * 6, cy = 1 + (rnd() - .5) * 6, r = 13 + rnd() * 11, a0 = 3.4 - rnd() * 1.2, a1 = a0 - .8 - rnd() * 2.2, q = [], z = (rnd() - .5) * 5;
  for (let i = 0; i < 48; i++) { const a = a0 + (a1 - a0) * i / 47; q.push(cx + cos(a) * r, cy + sin(a) * r * (.9 + rnd() * .01), z); }
  emit(PT, q, .9 + rnd() * .8, (.65 + rnd() * .33) * .99, .9);
}
// white scratches fixed to the page (reference pixel space, y down): fine, clustered, of varied length and curvature
for (let c = 0; c < 60; c++) {
  const cx = 1650 + (rnd() + rnd() + rnd() - 1.5) * 1100, cy = 800 + (rnd() + rnd() + rnd() - 1.5) * 900, n = 8 + rnd() * 50 | 0, sp = 40 + rnd() * 160, ta = rnd() * 6.283;
  for (let s = 0; s < n; s++) {
    let x = cx + (rnd() + rnd() - 1) * sp, y = cy + (rnd() + rnd() - 1) * sp, th = rnd() < .6 ? ta + (rnd() - .5) * 1.2 : rnd() * 6.283, kp = (rnd() - .5) * .3;
    const q = [], ds = (12 + rnd() * rnd() * 300) / 6;
    for (let i = 0; i < 7; i++) { q.push(x, y, 0); x += cos(th) * ds; y += sin(th) * ds; th += kp; }
    emit(SC, q, .4 + rnd() * rnd() * 1.2, 2 + (.3 + rnd() * .6) * .99, 0);
  }
}

// ---------------------------------------------------------------- GPU buffers
const vaM = gl.createVertexArray();
gl.bindVertexArray(vaM);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(VT), gl.STATIC_DRAW);
for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); }
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(IX), gl.STATIC_DRAW);
const nIx = IX.length;
const ribbon = (a) => {
  const va = gl.createVertexArray();
  gl.bindVertexArray(va);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  for (let i = 0; i < 24; i++) a.push(0);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
  for (let i = 0; i < 6; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i < 4 ? i * 32 : (i - 3) * 32 + 16); gl.vertexAttribDivisor(i, 1); }
  return va;
};
const nPT = PT.length / 8, nSC = SC.length / 8, vaR = ribbon(PT), vaS = ribbon(SC);
gl.bindVertexArray(null);

// ---------------------------------------------------------------- render targets (re-created on resize only)
let W = 0, H = 0, NW = 2, NH = 2, sc = 1, dirty = 1, pend = 0, fbMS, fbT, fbP, fbS, rbC, rbD, txT, tx0, tx1, tx2;
const VP = new Float32Array(16), VP2 = new Float32Array(16), QA = new Float32Array(12), UM = new Float32Array(16), UR = new Float32Array(4), QI = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
const INV = [gl.DEPTH_ATTACHMENT], DB3 = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2];
const tex = (f, l) => {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, l, gl.RGBA8, W, H);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, l > 1 ? gl.LINEAR_MIPMAP_LINEAR : f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
};
// camera: static, framed so the reference composition (2944x1648 px, 44.6 px/cm) is always contained
const CZ = 100, TV0 = 824 / 44.6 / 95, NR = 40, FR = 190;
let RY = -.22, RP = .2, RR = -.08;   // rest pose: yaw (toward +x), pitch (chin up), roll (ccw)
/*DEV*/ if (DBG.y) RY = +DBG.y; if (DBG.p) RP = +DBG.p; if (DBG.r) RR = +DBG.r; /*END*/
const S = new Float64Array(40);
const TX = 0, TY = 1, ACT = 2, YAW = 3, PIT = 4, ROL = 5, VY = 6, VP_ = 7, VR = 8, EY = 9, EP = 10, OP = 11, BL = 12, NB = 13, TM = 14, RN = 15, WA = 16, CX = 17, CY = 18, INI = 19, AY = 20, AP = 21, AR = 22;
// head quaternion from yaw/pitch/roll held in S[AY..AR] (no number arguments: a non-inlined call would box them)
const quat = () => {
  const y = S[AY], p = S[AP], r = S[AR];
  const cy = cos(y * .5), sy = sin(y * .5), cx = cos(-p * .5), sx_ = sin(-p * .5), cz = cos(r * .5), sz = sin(r * .5);
  const ax = cy * sx_, ay = sy * cx, az = -sy * sx_, aw = cy * cx;
  QA[0] = cz * ax + ay * sz; QA[1] = cz * ay - ax * sz; QA[2] = aw * sz + cz * az; QA[3] = aw * cz - az * sz;
};
{ // place the camera so that, at rest, the point between the eyes lands on the reference position
  S[AY] = RY; S[AP] = RP; S[AR] = RR; quat();
  const x = QA[0], y = QA[1], z = QA[2], w = QA[3], vx = 0, vy = 12.5, vz = 10.3;
  const tx = y * vz - z * vy + w * vx, ty = z * vx - x * vz + w * vy, tz = x * vy - y * vx + w * vz;
  const ex = vx + 2 * (y * tz - z * ty), ey = vy + 2 * (z * tx - x * tz) - 12.5, ez = vz + 2 * (x * ty - y * tx) - 2;
  S[CX] = ex - (1710 - 1472) / 44.6 * (CZ - ez) / 95; S[CY] = ey - (824 - 680) / 44.6 * (CZ - ez) / 95;
}
S[YAW] = RY; S[PIT] = RP; S[ROL] = RR; S[ACT] = -99; S[RN] = 4711; S[EP] = -.3;

const resize = () => {
  dirty = 0; W = cv.width = NW; H = cv.height = NH;
  sc = mn(W / 2944, H / 1648);
  for (const t of [txT, tx0, tx1, tx2]) gl.deleteTexture(t);
  for (const f of [fbMS, fbT, fbP, fbS]) gl.deleteFramebuffer(f);
  gl.deleteRenderbuffer(rbC); gl.deleteRenderbuffer(rbD);
  rbC = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rbC); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA8, W, H);
  rbD = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rbD); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.DEPTH_COMPONENT24, W, H);
  fbMS = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbMS);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rbC);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbD);
  txT = tex(gl.LINEAR, 4); tx0 = tex(gl.NEAREST, 1); tx1 = tex(gl.NEAREST, 1); tx2 = tex(gl.NEAREST, 1);
  fbT = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbT);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, txT, 0);
  fbS = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbS);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx2, 0);
  fbP = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbP);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx0, 0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, tx1, 0);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, tx2, 0);
  gl.drawBuffers(DB3);
  // matrices
  const tv = TV0 * H / (2 * sc) / 824, m0 = 1 / (tv * W / H), m5 = 1 / tv, m10 = (FR + NR) / (NR - FR);
  VP.fill(0); VP[0] = m0; VP[5] = m5; VP[10] = m10; VP[11] = -1; VP[12] = -S[CX] * m0; VP[13] = -S[CY] * m5; VP[14] = -CZ * m10 + 2 * FR * NR / (NR - FR); VP[15] = CZ;
  VP2.fill(0); VP2[0] = 2 * sc / W; VP2[5] = -2 * sc / H; VP2[12] = -1472 * VP2[0]; VP2[13] = -824 * VP2[5]; VP2[15] = 1;
  // bake the page
  gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  gl.useProgram(pB.p); gl.uniform4f(pB.uR, W, H, sc, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbS); gl.enable(gl.BLEND);
  gl.useProgram(pR.p); gl.uniformMatrix4fv(pR.uVP, false, VP2); gl.uniform4fv(pR.uQ, QI); gl.uniform4f(pR.uA, 0, 0, sc * 1.144, 0); UR[2] = sc * 1.144; gl.uniform2f(pR.uR, W, H);
  gl.bindVertexArray(vaS); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nSC);
  gl.uniformMatrix4fv(pR.uVP, false, VP);
  gl.useProgram(pM.p); gl.uniformMatrix4fv(pM.uVP, false, VP);
  let dbg = 0;
  /*DEV*/ dbg = +DBG.v || 0; /*END*/
  gl.useProgram(pC.p); gl.uniform4f(pC.uR, W, H, sc, dbg); gl.uniform1i(pC.uT, 0); gl.uniform1i(pC.u0, 1); gl.uniform1i(pC.u1, 2); gl.uniform1i(pC.u2, 3);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tx0);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tx1);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tx2);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, txT);
};
gl.blendEquationSeparate(gl.MAX, gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0, 0, 0, 0); gl.depthFunc(gl.LEQUAL);

const size = (w, h) => { const k = mn(1, 2560 / mx(w, h), 1440 / mn(w, h)); w = mx(2, Math.round(w * k)); h = mx(2, Math.round(h * k)); if (w != NW || h != NH) { NW = w; NH = h; dirty = 1; } };
const ro = new ResizeObserver((es) => {
  const e = es[0], d = e.devicePixelContentBoxSize;
  d ? size(d[0].inlineSize, d[0].blockSize) : size(e.contentRect.width * devicePixelRatio, e.contentRect.height * devicePixelRatio);
});
try { ro.observe(cv, { box: 'device-pixel-content-box' }); } catch (e) { ro.observe(cv); }
size(cv.clientWidth * devicePixelRatio, cv.clientHeight * devicePixelRatio);
const ptr = (e) => { S[TX] = e.clientX / innerWidth; S[TY] = e.clientY / innerHeight; pend = 1; };
addEventListener('pointermove', ptr, { passive: true }); addEventListener('pointerdown', ptr, { passive: true });

// ---------------------------------------------------------------- frame (allocation-free)
const frame = (ms) => {
  requestAnimationFrame(frame);
  const t = ms * .001; let dt = t - S[TM]; S[TM] = t; dt = dt > .05 ? .05 : dt < 0 ? 0 : dt;
  if (pend) { pend = 0; S[ACT] = t; }
  if (dirty) resize();
  const act = t - S[ACT] < 3.5;
  let ty = RY, tp = RP, tr = RR, ey = 0, ep = -.3, op = 0;
  /*DEV*/ if (DBG.o) op = +DBG.o; /*END*/
  if (act) {
    const dx = ((S[TX] - .5) * W / sc - 228) / 44.6, dy = (-44 - (S[TY] - .5) * H / sc) / 44.6;
    ty = .44 * Math.tanh(Math.atan2(dx, 40) * 1.3); tp = .27 * Math.tanh(Math.atan2(dy, 40) * 1.6); tp = tp < 0 ? tp * .65 : tp; tr = -ty * .13;
    ey = Math.atan2(dx, 24) - S[YAW]; ep = Math.atan2(dy, 24) - S[PIT];
    ey = ey > .42 ? .42 : ey < -.42 ? -.42 : ey; ep = ep > .3 ? .3 : ep < -.25 ? -.25 : ep;
    op = 1;
    if (!S[WA]) S[NB] = t + 2.2;
  }
  S[WA] = act ? 1 : 0;
  const w = act ? 8.5 : 2.6, w2 = w * w, d2 = 2 * w;
  S[VY] += (w2 * (ty - S[YAW]) - d2 * S[VY]) * dt; S[YAW] += S[VY] * dt;
  S[VP_] += (w2 * (tp - S[PIT]) - d2 * S[VP_]) * dt; S[PIT] += S[VP_] * dt;
  S[VR] += (w2 * (tr - S[ROL]) - d2 * S[VR]) * dt; S[ROL] += S[VR] * dt;
  const ke = 1 - Math.exp(-dt * (act ? 26 : 4));
  S[EY] += (ey - S[EY]) * ke; S[EP] += (ep - S[EP]) * ke;
  if (act && t > S[NB]) { S[BL] = t; S[RN] = S[RN] * 16807 % 2147483647; S[NB] = t + 2.4 + S[RN] / 2147483647 * 4.2; }
  let bk = (t - S[BL]) / .24; bk = bk < 0 || bk > 1 ? 0 : bk < .35 ? bk / .35 : (1 - bk) / .65; bk = bk * bk * (3 - 2 * bk);
  S[OP] += (op - S[OP]) * (1 - Math.exp(-dt * (op ? 9 : 2.2)));
  const lid = S[OP] * (1 - bk), br = sin(t * 1.35);
  S[AY] = S[YAW] + .008 * sin(t * .53); S[AP] = S[PIT] + .006 * br + .004 * sin(t * .41 + 1); S[AR] = S[ROL] + .005 * sin(t * .37 + 2);
  quat();
  if (!S[INI]) { S[INI] = 1; for (let i = 0; i < 4; i++) QA[4 + i] = QA[8 + i] = QA[i]; }
  const k1 = 1 - Math.exp(-dt * 9), k2 = 1 - Math.exp(-dt * 4.5);
  for (let o = 4; o < 12; o += 4) {
    const k = o == 4 ? k1 : k2;
    let l = 0;
    for (let i = 0; i < 4; i++) { const v = QA[o + i] += (QA[o + i - 4] - QA[o + i]) * k; l += v * v; }
    l = 1 / sq(l);
    for (let i = 0; i < 4; i++) QA[o + i] *= l;
  }
  // camera in head-local space (inverse head rotation about the neck pivot)
  const qx = -QA[0], qy = -QA[1], qz = -QA[2], qw = QA[3], vx = S[CX], vy = S[CY] + 12.5, vz = CZ + 2;
  const ux = qy * vz - qz * vy + qw * vx, uy = qz * vx - qx * vz + qw * vy, uz = qx * vy - qy * vx + qw * vz;

  gl.bindFramebuffer(gl.FRAMEBUFFER, fbMS);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
  gl.useProgram(pM.p);
  // per-frame uniforms go through preallocated typed arrays (scalar uniform calls would box doubles)
  UM[0] = UR[0] = t; UM[1] = UR[1] = br; UM[2] = S[YAW];
  UM[4] = vx + 2 * (qy * uz - qz * uy); UM[5] = vy + 2 * (qz * ux - qx * uz) - 12.5; UM[6] = vz + 2 * (qx * uy - qy * ux) - 2;
  UM[8] = sin(S[EY]) * cos(S[EP]); UM[9] = sin(S[EP]); UM[10] = cos(S[EY]) * cos(S[EP]);
  UM[12] = UM[13] = lid; UM[14] = S[EP];
  /*DEV*/ UM[15] = DBG.v == 2 ? 1 : 0; /*END*/
  gl.uniform4fv(pM.uQ, QA); gl.uniform4fv(pM.uU, UM);
  gl.bindVertexArray(vaM); gl.drawElements(gl.TRIANGLES, nIx, gl.UNSIGNED_INT, 0);
  gl.enable(gl.BLEND); gl.depthMask(false);
  gl.useProgram(pR.p);
  gl.uniform4fv(pR.uQ, QA); gl.uniform4fv(pR.uA, UR);
  gl.bindVertexArray(vaR); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nPT);
  gl.depthMask(true);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbT);
  gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, INV);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  gl.useProgram(pC.p); gl.drawArrays(gl.TRIANGLES, 0, 3);
};
requestAnimationFrame(frame);
