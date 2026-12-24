import {FileSystemAdapter,Modal,Notice,Setting,requestUrl,requireApiVersion} from 'obsidian';
import type {App,Plugin,SettingDefinitionItem} from 'obsidian';
import {join} from 'node:path';
import {realpathSync} from 'node:fs';
import type Butler from './main';
import {devTag} from './dev-build';
import {compareTags,download,isOffered,isStable,replaceBundle,type Release} from './dev-install';

const repo='pilafdob/owla-butler';
const releases='https://github.com/'+repo+'/releases';
const id='owla-butler';

// Internal desktop API. Do not persist a disabled state during a restart.
interface Manager{
 getPlugin(id:string):Plugin|undefined;
 disablePlugin(id:string):Promise<void>;
 enablePlugin(id:string):Promise<void>;
 loadManifests():Promise<void>;
}
function manager(app:App){
 const p=(app as App & {plugins?:Manager}).plugins;
 if(!p||typeof p.getPlugin!=='function'||typeof p.disablePlugin!=='function'||
    typeof p.enablePlugin!=='function'||typeof p.loadManifests!=='function')
  throw Error('This Obsidian version cannot reload OWLA. Install the release manually.');
 return p;
}
// The Smart Assist queue settles after provider cleanup, even after cancellation.
// Observe its state without waiting for an active task to finish.
async function checkActivity(plugin:Butler,p:Manager){
 const tail=plugin.assist['tail'];
 const idle=await Promise.race([tail.then(()=>true,()=>false),Promise.resolve().then(()=>false)]);
 if(!idle||tail!==plugin.assist['tail'])throw Error('Smart Assist is running. Retry after it finishes.');
 ready(plugin,p);
}
function ready(plugin:Butler,p:Manager){
 if(p.getPlugin(id)!==plugin)throw Error('OWLA has reloaded. Reopen settings.');
 if(plugin['minis'].size)throw Error('Close quick action windows before installing.');
 if(plugin.view?.isBusy()||plugin.view?.['selectingRoute'])throw Error('A reply is running. Retry after it finishes.');
 if(plugin.upkeep?.running)throw Error('Vault upkeep is running. Retry after it finishes.');
 if(plugin.resolvingEdits.size||plugin.view?.awaitingReview||plugin.reviewBlocked)throw Error('Resolve pending edits before installing.');
}
async function install(plugin:Butler,r:Release){
 const p=manager(plugin.app);
 await checkActivity(plugin,p);
 const adapter=plugin.app.vault.adapter;
 if(!(adapter instanceof FileSystemAdapter))throw Error('Updates require a local vault.');
 const bundle=await download(r,async file=>Buffer.from((await requestUrl({
  url:releases+'/download/'+r.tag_name+'/'+file
 })).arrayBuffer),requireApiVersion);
 await checkActivity(plugin,p);
 const dir=join(adapter.getBasePath(),plugin.app.vault.configDir,'plugins',id);
 const actual=plugin.manifest.dir;
 if(!actual||realpathSync(adapter.getFullPath(actual))!==realpathSync(dir)||
    realpathSync(dir)!==join(realpathSync(adapter.getBasePath()),plugin.app.vault.configDir,'plugins',id))
  throw Error('Use a regular OWLA plugin directory inside the vault.');
 const backup=replaceBundle(dir,bundle);
 async function reload(version:string,expectedTag:string){
  const before=p.getPlugin(id);
  if(before)await p.disablePlugin(id);
  await p.loadManifests();
  await p.enablePlugin(id);
  const loaded=p.getPlugin(id);
  const tag=(loaded as Butler|undefined)?.settingsTab?.['updates']?.installedTag;
  if(!loaded||loaded===before||loaded.manifest.version!==version||(tag!==undefined&&tag!==expectedTag))throw Error('Reload failed.');
 }
 try{
  await reload(r.tag_name.split('-')[0],r.tag_name);
 }catch{
  try{backup.restore();}catch{throw Error('Restore the .bak files in '+backup.stage+' and restart Obsidian.');}
  try{await reload(plugin.manifest.version,devTag);}catch{throw Error('Previous files restored. Restart Obsidian and enable OWLA.');}
  throw Error('Could not load the new build. Restored the previous build.');
 }
 try{backup.clean();}catch{new Notice('Installed successfully. Remove the leftover backup at '+backup.stage);}
 new Notice('OWLA Butler '+r.tag_name+' loaded.');
}

async function listReleases(installedVersion:string){
 const builds:Release[]=[];
 for(let page=1;;page++){
  const response=await requestUrl({url:'https://api.github.com/repos/'+repo+'/releases?per_page=100&page='+page});
  const rows:unknown=response.json;
  if(!Array.isArray(rows))throw Error('Unexpected GitHub response.');
  builds.push(...(rows as unknown[]).filter(row=>isOffered(row,installedVersion)));
  if(rows.length<100)return builds.sort((a,b)=>compareTags(b.tag_name,a.tag_name));
 }
}

export class DevUpdates{
 readonly installedTag=devTag;
 private host?:HTMLElement;
 private plugin?:Butler;
 private builds:Release[]=[];
 private checking=false;
 private installing=false;
 private status='';
 section(plugin:Butler,visible:()=>boolean):SettingDefinitionItem{
  return {name:'Developer updates',visible,render:setting=>{
   this.plugin=plugin;
   setting.setName('Installed build').setDesc(devTag||plugin.manifest.version+' (local build)');
   this.host=setting.infoEl.createDiv();
   this.draw();
  }};
 }
 open(){
  if(this.checking||this.installing)return;
  this.checking=true;
  this.status='Checking GitHub for builds…';
  this.builds=[];
  this.draw();
  void listReleases(devTag.split('-')[0]||this.plugin?.manifest.version||'').then(builds=>{
   this.builds=builds;
   this.status=builds.length?'':'No published builds found.';
  }).catch(()=>{this.status='Could not check GitHub. Reopen Updates to retry.';})
   .finally(()=>{this.checking=false;this.draw();});
 }
 private draw(){
  const host=this.host;
  if(!host)return;
  host.empty();
  if(this.status)host.createEl('p',{text:this.status,attr:{role:'status'}});
  for(const build of this.builds){
   const tag=build.tag_name;
   const action=!devTag?'Install':compareTags(tag,devTag)>0?'Update':'Roll back';
   const row=new Setting(host).setName(tag);
   row.descEl.createEl('a',{text:'Release notes',href:releases+'/tag/'+tag,cls:'external-link'});
   if(tag===devTag)row.nameEl.appendText(' · Installed');
   else row.addButton(button=>button.setButtonText(action).setDisabled(this.installing)
    .onClick(()=>this.confirm(build,action)));
  }
 }
 private confirm(build:Release,action:string){
  const plugin=this.plugin;
  if(!plugin||this.installing)return;
  const dialog=new Modal(plugin.app);
  dialog.setTitle(action+' · '+build.tag_name);
  dialog.contentEl.createEl('p',{text:'OWLA will replace its plugin files and reload immediately. Settings and saved chats stay in place.'});
  if(isStable(build))dialog.contentEl.createEl('p',{text:'This is the public release. It has no Updates tab and no developer mode. Later versions come through Community plugins in Obsidian.'});
  else if(action!=='Update')dialog.contentEl.createEl('p',{text:'Older builds may handle saved data differently or lack the updates tab. You may need to reinstall manually to return.'});
  new Setting(dialog.contentEl)
   .addButton(button=>button.setButtonText('Cancel').onClick(()=>dialog.close()))
   .addButton(button=>button.setButtonText(action).setCta().onClick(()=>{
    dialog.close();
    if(this.installing)return;
    this.installing=true;
    this.status='Verifying and installing '+build.tag_name+'…';
    this.draw();
    void install(plugin,build).then(()=>{this.status='';}).catch((error:unknown)=>{
     this.status=error instanceof Error?error.message:'Installation failed.';
     new Notice(this.status,10000);
    }).finally(()=>{this.installing=false;this.draw();});
   }));
  dialog.open();
 }
}
