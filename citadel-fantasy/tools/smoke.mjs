import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless:true,
  args:['--enable-unsafe-webgpu','--enable-features=WebGPU','--use-angle=metal','--ignore-gpu-blocklist','--enable-gpu','--window-size=800,600']});
const p = await b.newPage();
await p.goto(new URL('../PROMPT.md', import.meta.url).href);
const r = await p.evaluate(async()=>{ if(!navigator.gpu) return 'no gpu '+isSecureContext; const a=await navigator.gpu.requestAdapter({powerPreference:'high-performance'}); if(!a) return 'no adapter'; const i=a.info; return JSON.stringify({v:i.vendor,a:i.architecture,d:i.description,f:[...a.features],lim:{sb:a.limits.maxStorageBuffersPerShaderStage,tex:a.limits.maxTextureDimension2D,buf:a.limits.maxBufferSize,sbb:a.limits.maxStorageBufferBindingSize}}); });
console.log(r); await b.close();
