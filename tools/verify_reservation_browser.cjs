/* Optional local-only browser check. Requires preinstalled playwright, Chromium and openssl.
   No package install, deployment, real authentication or broker endpoint is used. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const https=require('node:https');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const web=path.resolve(__dirname,'../web');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'cp-browser-'));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  let browser,server;
  const results=[],errors=[],requests=[];
  let hold=false,release,waiting,loginNumber=0;
  const seen=()=>new Promise(resolve=>{waiting=resolve;});
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',path.join(temp,'key.pem'),'-out',path.join(temp,'cert.pem'),'-days','1','-subj','/CN=localhost'],{stdio:'ignore'});
  try {
    server=https.createServer({key:fs.readFileSync(path.join(temp,'key.pem')),cert:fs.readFileSync(path.join(temp,'cert.pem'))},async(req,res)=>{
      let body='';for await(const chunk of req)body+=chunk;
      const url=new URL(req.url,'https://localhost'), data=body?JSON.parse(body):{};
      const json=(value,status=200,cookie)=>{res.writeHead(status,{'Content-Type':'application/json',...(cookie?{'Set-Cookie':cookie}:{})});res.end(JSON.stringify(value));};
      if(url.pathname.startsWith('/api/')) {
        requests.push({path:url.pathname,method:req.method,action:data.action});
        if(url.pathname==='/api/device-pin') {
          const number=++loginNumber;
          if(hold){hold=false;waiting?.();await new Promise(resolve=>{release=resolve;});}
          return json({ticket:'fixture-ticket'},200,`__Host-cp-reservations=fixture-${number}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=900`);
        }
        if(data.action==='logout')return json({ok:true},200,'__Host-cp-reservations=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
        if(url.pathname==='/api/account')return json({},401);
        if(url.pathname==='/api/reservations')return json(url.searchParams.get('view')==='board'?{revision:0,snapshot:null}:{rows:[],scheduledPaperAvailable:true});
        return json({},404);
      }
      const relative=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));
      const file=path.resolve(web,relative);
      if(!file.startsWith(web+path.sep)){res.writeHead(403);return res.end();}
      try {res.writeHead(200,{'Content-Type':file.endsWith('.js')?'application/javascript':file.endsWith('.json')?'application/json':file.endsWith('.css')?'text/css':'text/html'});res.end(fs.readFileSync(file));}
      catch {res.writeHead(404);res.end();}
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin=`https://localhost:${server.address().port}`;
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',headless:true,args:['--no-sandbox']});
    async function setup() {
      const context=await browser.newContext({ignoreHTTPSErrors:true});
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
      await page.goto(origin+'/#orders');await page.waitForFunction(()=>typeof CherryReservations!=='undefined' && window.CherryAuth);
      await page.evaluate(()=>{document.querySelector('#watchlist iframe').loading='eager';});
      await page.waitForFunction(()=>document.querySelector('#watchlist iframe').contentWindow?.CherryPulseCloud);
      return {context,page};
    }
    const start=page=>page.evaluate(()=>{const form=document.getElementById('reservation-login');document.getElementById('reservation-pin').value='123456';window.loginDone=form.onsubmit({preventDefault(){},currentTarget:form});});
    const locked=page=>page.evaluate(()=>document.getElementById('reservation-tools').hidden && document.getElementById('reservation-list').children.length===0);
    const cookie=async context=>(await context.cookies()).find(c=>c.name==='__Host-cp-reservations')?.value;
    async function check(name,fn){await fn();results.push(name);}
    await check('late-login-then-logout-cookie-order',async()=>{
      const {context,page}=await setup();hold=true;const started=seen();await start(page);await started;
      await page.evaluate(()=>{window.logoutDone=document.getElementById('reservation-logout').onclick();});
      assert.equal(await locked(page),true);const count=requests.filter(r=>r.action==='logout').length;
      await delay(50);assert.equal(requests.filter(r=>r.action==='logout').length,count);
      release();await page.evaluate(()=>Promise.all([window.loginDone,window.logoutDone]));
      assert.equal(await cookie(context),undefined);assert.equal(await locked(page),true);await context.close();
    });
    await check('late-login-then-new-login-keeps-new-cookie',async()=>{
      const {context,page}=await setup();hold=true;const started=seen();await start(page);await started;
      const old=loginNumber;
      await page.evaluate(()=>{window.oldLogin=window.loginDone;window.dispatchEvent(new Event('unified-locked'));});await start(page);
      await delay(50);assert.equal(loginNumber,old);release();await page.evaluate(()=>Promise.all([window.oldLogin,window.loginDone]));
      assert.equal(await cookie(context),`fixture-${old+1}`);assert.equal(await locked(page),false);await context.close();
    });
    await check('unscoped-unlock-does-not-start-reservation-get',async()=>{
      const {context,page}=await setup();await page.evaluate(()=>window.dispatchEvent(new Event('unified-locked')));await delay(30);
      const before=requests.filter(r=>r.path==='/api/reservations' && r.method==='GET').length;
      await page.evaluate(()=>{window.dispatchEvent(new CustomEvent('device-unlocked',{detail:'stale'}));window.dispatchEvent(new Event('pageshow'));});await delay(50);
      assert.equal(await locked(page),true);assert.equal(requests.filter(r=>r.path==='/api/reservations' && r.method==='GET').length,before);await context.close();
    });
    await check('global-pin-late-response-cannot-restore-account-or-reservations',async()=>{
      const {context,page}=await setup();hold=true;const started=seen();
      await page.evaluate(()=>{const form=document.getElementById('global-pin-form');document.getElementById('global-pin').value='123456';window.globalDone=form.onsubmit({preventDefault(){},currentTarget:form});});await started;
      await page.evaluate(()=>{window.logoutDone=document.getElementById('reservation-logout').onclick();});release();
      await page.evaluate(()=>Promise.all([window.globalDone,window.logoutDone]));assert.equal(await locked(page),true);assert.equal(await cookie(context),undefined);await context.close();
    });
    await check('iframe-auth-shares-parent-cookie-queue',async()=>{
      const {context,page}=await setup();const iframe=page.frames().find(f=>f.url().includes('embedded=1'));
      assert.ok(iframe);assert.equal(await iframe.evaluate(()=>window.CherryAuth===parent.CherryAuth),true);
      hold=true;const started=seen();
      await iframe.evaluate(()=>{window.testClient=CherryPulseCloud.createClient(fetch,()=>crypto.randomUUID(),CherryPulseBoardBackup,true);window.iframeDone=window.testClient.auth('123456').catch(e=>e.code);});await started;
      await page.evaluate(()=>{window.logoutDone=document.getElementById('reservation-logout').onclick();});release();
      assert.equal(await iframe.evaluate(()=>window.iframeDone),'STALE_AUTH');await page.evaluate(()=>window.logoutDone);
      assert.equal(await cookie(context),undefined);assert.equal(await locked(page),true);await context.close();
    });
    await check('native-web-lock-orders-cookie-writes-across-tabs',async()=>{
      const {context,page}=await setup(),second=await context.newPage();second.on('pageerror',e=>errors.push(e.message));await second.goto(origin+'/#orders');await second.waitForFunction(()=>window.CherryAuth);
      hold=true;const started=seen();await start(page);await started;
      await second.evaluate(()=>{window.logoutDone=document.getElementById('reservation-logout').onclick();});const before=requests.filter(r=>r.action==='logout').length;
      await delay(50);assert.equal(requests.filter(r=>r.action==='logout').length,before);release();
      await Promise.all([page.evaluate(()=>window.loginDone),second.evaluate(()=>window.logoutDone)]);
      assert.equal(await cookie(context),undefined);assert.equal(await locked(page),true);assert.equal(await locked(second),true);await context.close();
    });
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({passed:results.length,checks:results,pageErrors:errors,externalRequestsAllowed:false,brokerCalls:false},null,2));
  } finally {release?.();await browser?.close();server?.closeAllConnections();await new Promise(resolve=>server?server.close(resolve):resolve());fs.rmSync(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
