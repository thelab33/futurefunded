const {test,beforeEach,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const root=path.resolve(__dirname,'../..'),load=require('../../scripts/ff-payment-loader.cjs')(root),ts=require('typescript');
require.extensions['.tsx']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{fileName:f,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,f);
require.extensions['.css']=m=>m.exports={__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
let identity={actor:{subject:'fixture:owner'},role:'owner'},requestHeaders=new Headers({host:'127.0.0.1:3355'}),principalCalls=0,headerCalls=0,readCalls=0,unavailable=false;
const rows=new Map(),audits=[];
const db={executor:{async query(sql,args){
 if(/SELECT role/.test(sql))return {rows:[{role:identity.role}],rowCount:1};
 if(/INSERT INTO ff_campaign_dispatch_updates/.test(sql)){const [slug,id,title,summary,category,subject]=args;const row={campaign_slug:slug,id,title,summary,category,status:'draft',version:1,updated_at:new Date().toISOString(),published_at:null,created_by:subject,updated_by:subject};rows.set(id,row);return {rows:[{...row}],rowCount:1};}
 if(/INSERT INTO ff_campaign_dispatch_audit/.test(sql)){audits.push(args);return {rows:[],rowCount:1};}
 if(/UPDATE ff_campaign_dispatch_updates/.test(sql)){
  const row=rows.get(args[1]);if(!row||row.campaign_slug!==args[0]||row.version!==args[2])return {rows:[],rowCount:0};
  if(/SET title/.test(sql)){if(row.status!=='draft')return {rows:[],rowCount:0};Object.assign(row,{title:args[3],summary:args[4],category:args[5]});}
  else {if(row.status===args[3])return {rows:[],rowCount:0};row.status=args[3];row.published_at=row.status==='published'?new Date().toISOString():null;}
  row.version++;return {rows:[{...row}],rowCount:1};
 }
 if(/SELECT id,title,summary,category,published_at/.test(sql)){
  readCalls++;assert.match(sql,/campaign_slug=\$1 AND status='published' AND published_at <= \$2/);assert.match(sql,/LIMIT 50/);
  if(unavailable)throw Error('PRIVATE DATABASE DETAIL');
  return {rows:[...rows.values()].filter(r=>r.campaign_slug===args[0]&&r.status==='published'&&r.published_at<=args[1]).map(r=>({...r,private_email:'secret@fixture.invalid',audit:'private-audit'})),rowCount:0};
 }
 throw Error('Unexpected SQL');
}},async transaction(work){return work(this.executor);}};
const previousLoad=Module._load;
Module._load=function(name,...rest){
 if(name==='next/headers')return {headers:async()=>{headerCalls++;return requestHeaders;}};
 if(name==='@/server/organizer/studio-session')return {requireOrganizerPrincipal:async()=>{principalCalls++;return identity;}};
 if(name==='@/server/organizer/dispatch-database')return {getOrganizerDispatchDatabase:()=>db};
 if(name==='better-auth/react')return {createAuthClient:()=>({signOut:async()=>({})})};
 return previousLoad.call(this,name,...rest);
};
const {localJournalConfigured,localJournalPreview}=load('src/server/campaigns/local-journal.ts');
const {OrganizerDispatchStore}=load('src/server/organizer/dispatch-store.ts');
const {CampaignUpdateCard}=load('src/components/campaign/CampaignUpdateCard.tsx');
const {OrganizerStudio}=load('src/components/organizer/OrganizerStudio.tsx');
const React=require('react'),{renderToStaticMarkup:render}=require('react-dom/server');
const original={...process.env},source={slug:'connect-atx-elite',organization:'Fixture Program',community:{support:[],updates:[]}};
const settings={NODE_ENV:'development',FF_DEVELOPMENT_STUDIO:'1',FF_DEV_JOURNAL_PREVIEW:'1',BETTER_AUTH_URL:'http://127.0.0.1:3355'};
beforeEach(()=>{for(const key of ['VERCEL','VERCEL_ENV',...Object.keys(settings)])delete process.env[key];Object.assign(process.env,settings);identity={actor:{subject:'fixture:owner'},role:'owner'};rows.clear();audits.length=0;headerCalls=principalCalls=readCalls=0;unavailable=false;requestHeaders=new Headers({host:'127.0.0.1:3355'});});
after(()=>{for(const key of ['VERCEL','VERCEL_ENV',...Object.keys(settings)]){if(original[key]===undefined)delete process.env[key];else process.env[key]=original[key];}});
test('explicit local configuration is required; production, hosted, wrong port and disabled flag are refused',()=>{assert.equal(localJournalConfigured(settings),true);for(const change of [{NODE_ENV:'production'},{NODE_ENV:'test'},{VERCEL:'1'},{VERCEL_ENV:'preview'},{FF_DEV_JOURNAL_PREVIEW:'0'},{FF_DEVELOPMENT_STUDIO:'0'},{BETTER_AUTH_URL:'http://localhost:3355'},{BETTER_AUTH_URL:'http://127.0.0.1:3370'}])assert.equal(localJournalConfigured({...settings,...change}),false,JSON.stringify(change));});
test('production returns before reading headers, identity or database',async()=>{process.env.NODE_ENV='production';assert.equal((await localJournalPreview(source,'journal')).state,'off');assert.deepEqual([headerCalls,principalCalls,readCalls],[0,0,0]);});
test('ordinary campaign loads and ambiguous query values never inspect private records',async()=>{for(const requested of [undefined,'', ['journal'],'other'])assert.equal((await localJournalPreview(source,requested)).state,'off');assert.deepEqual([headerCalls,principalCalls,readCalls],[0,0,0]);});
test('a different campaign never reads private records',async()=>{assert.equal((await localJournalPreview({...source,slug:'another-program'},'journal')).state,'off');assert.deepEqual([headerCalls,principalCalls,readCalls],[0,0,0]);});
test('foreign or forwarded hosts cannot enable preview',async()=>{for(const h of [{host:'getfuturefunded.com'},{host:'127.0.0.1:3355','x-forwarded-host':'foreign.invalid'},{host:'127.0.0.1:3355','x-forwarded-proto':'https'}]){requestHeaders=new Headers(h);assert.equal((await localJournalPreview(source,'journal')).state,'off');}assert.deepEqual([principalCalls,readCalls],[0,0]);});
test('anonymous visitors receive no organizer projection',async()=>{identity=null;assert.equal((await localJournalPreview(source,'journal')).state,'off');assert.equal(readCalls,0);});
test('draft -> publish -> local projection -> unpublish uses existing versioned store and audit',async()=>{const store=new OrganizerDispatchStore(db);const actor=identity.actor;const id=await store.createDraft(source.slug,actor,{title:'A factual program note',summary:'Consistent gym access supports preparation.',category:'practice'});assert.equal((await localJournalPreview(source,'journal')).campaign.community.updates.length,0);assert.equal(await store.setPublication(source.slug,id,actor,1,true),2);const published=await localJournalPreview(source,'journal');assert.equal(published.state,'ready');assert.equal(published.campaign.community.updates.length,1);assert.equal(published.campaign.community.updates[0].id,id);assert.doesNotMatch(JSON.stringify(published),/private_email|secret@|private-audit|created_by|updated_by|fixture:owner/);await assert.rejects(store.editDraft(source.slug,id,actor,2,{title:'Changed',summary:'No direct edits of published content.',category:'practice'}),/conflict/);assert.equal(await store.setPublication(source.slug,id,actor,2,false),3);assert.equal((await localJournalPreview(source,'journal')).campaign.community.updates.length,0);assert.equal(audits.length,3);});
test('an editor cannot publish through the existing store',async()=>{identity.role='editor';const store=new OrganizerDispatchStore(db);const id=await store.createDraft(source.slug,identity.actor,{title:'Draft',summary:'Private',category:'practice'});await assert.rejects(store.setPublication(source.slug,id,identity.actor,1,true),/forbidden/);assert.equal(rows.get(id).status,'draft');});
test('read failure shows unavailable with no stale or private content fallback',async()=>{unavailable=true;const result=await localJournalPreview(source,'journal');assert.equal(result.state,'unavailable');assert.deepEqual(result.campaign.community.updates,[]);assert.doesNotMatch(JSON.stringify(result),/PRIVATE DATABASE DETAIL/);});
test('shared draft card labels itself unpublished and cannot render organizer HTML',()=>{const html=render(React.createElement(CampaignUpdateCard,{organization:'Fixture Program',title:'<script>bad</script>',summary:'A clear note',publishedAt:'2026-10-01T12:00:00Z',preview:true}));assert.match(html,/Draft preview · Not published/);assert.doesNotMatch(html,/Published Oct|<script>/);assert.match(html,/&lt;script&gt;/);});
test('Studio identifies the local connection without claiming public publication',()=>{const html=render(React.createElement(OrganizerStudio,{slug:source.slug,organization:source.organization,role:'owner',publicEnabled:false,journalPreviewUrl:'/c/connect-atx-elite?studio=journal'}));assert.match(html,/Local preview updates/);assert.match(html,/href="\/c\/connect-atx-elite\?studio=journal"/);assert.match(html,/public campaign is unchanged/);assert.doesNotMatch(html,/Public connection enabled/);});
