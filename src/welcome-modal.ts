import {Modal,Notice,Setting} from 'obsidian';
import type Butler from './main';
import {HERMES_LEGACY_WARNING} from './provider';
import {WHATS_NEW_5} from './welcome';

const pages=['How OWLA works','Usage limits','Data and privacy','Smart Assist',"What's new in 5.0"] as const;

export class WelcomeModal extends Modal {
 private page:number;
 private resize?:ResizeObserver;
 constructor(private butler:Butler,update:boolean){
  super(butler.app);
  this.page=update?pages.length-1:0;
  butler.ownModal(this);
 }
 onOpen(){
  this.setTitle('Welcome to OWLA Butler');
  this.modalEl.addClass('owla-welcome');
  const body=this.contentEl.createDiv({cls:'owla-welcome-page',attr:{tabindex:'0',role:'region'}});
  const updateFade=()=>body.toggleClass('owla-more-below',body.scrollHeight-body.scrollTop-body.clientHeight>1);
  body.onscroll=updateFade;
  this.resize=new ResizeObserver(updateFade);
  this.resize.observe(body);
  const render=()=>{
   const title=pages[this.page];
   progress.setText(`${this.page+1} of ${pages.length}`);
   const last=this.page===pages.length-1;
   back.toggleClass('owla-hidden',this.page===0);
   next.setText(last?'Get started':'Next');
   body.empty();
   body.setAttr('aria-labelledby','owla-welcome-heading');
   body.createEl('h3',{text:title,attr:{id:'owla-welcome-heading'}});
   this.renderPage(body,title);
   body.scrollTop=0;
   updateFade();
  };
  const footer=this.contentEl.createDiv('owla-welcome-footer');
  const label=footer.createEl('label');
  const checkbox=label.createEl('input',{type:'checkbox'});
  checkbox.checked=!this.butler.prefs.showWelcomeOnUpdate;
  checkbox.onchange=()=>{
   this.butler.prefs.showWelcomeOnUpdate=!checkbox.checked;
   this.save();
  };
  label.createSpan({text:"Don't show again for updates"});
  // One row of navigation: Back and Next, which becomes Get started on the last page.
  const nav=footer.createDiv('owla-welcome-nav');
  const progress=nav.createSpan({cls:'owla-welcome-progress',attr:{'aria-live':'polite'}});
  const back=nav.createEl('button',{text:'Back'});
  const next=nav.createEl('button',{text:'Next',cls:'mod-cta'});
  back.onclick=()=>{this.page--;render();if(this.page===0)next.focus();};
  next.onclick=()=>{if(this.page===pages.length-1){this.close();return;}this.page++;render();};
  render();
 }
 private save(){
  void this.butler.save().catch(()=>new Notice('Could not save your welcome preferences.'));
 }
 private renderPage(body:HTMLElement,title:typeof pages[number]){
  switch(title){
   case 'How OWLA works':{
    const list=body.createEl('ul');
    for(const text of [
     'Use your installed assistant CLI — Codex, Claude Code, Gemini via Antigravity, OpenCode or Hermes (legacy). Siri AI is also available on macOS 27.',
     'Your open note and selection are included. Choose × on the note’s card above the composer to leave it out. Beyond that, OWLA reads what you attach or its tools request, respecting excluded folders.',
     'Every suggested note change has a review card. Accept the edit or decline it to revert the change.',
     'Chat content stays local until you press Send. Smart Assist can send separate requests. You can turn it off on the Smart Assist page of this guide.'
    ])list.createEl('li',{text});
    break;
   }
   case 'Usage limits':
    for(const text of [
     'You use your own provider accounts. Each plan sets its own limits and charges.',
     'Smart Assist and Automatic selection can make extra requests. On supported Macs, automatic chat model selection runs locally.',
     'Open Settings → OWLA Butler and select a provider’s tab. Choose Refresh usage to see the limits and reset times that provider reports.',
    ])body.createEl('p',{text});
    break;
   case 'Data and privacy':
    for(const text of [
     'OWLA has no server or telemetry. Your provider can receive your message, recent chat, active note including unsaved edits, attachments and content requested through tools.',
     'Web search is on by default. Queries can include note context. You can turn it off in General, but Gemini can still search independently.',
     'Image search is off by default. If you turn it on, Openverse and Wikimedia Commons receive your search terms and your IP address.',
     'By default, Smart Assist uses only the Apple on-device model where available, including for tag suggestions and Quick Actions. If you choose a Smart Assist provider, it handles all Smart Assist model requests, even on supported Macs.',
    ])body.createEl('p',{text});
    body.createEl('a',{text:'Read the privacy notice on GitHub',href:'https://github.com/pilafdob/owla-butler/blob/main/PRIVACY.md',cls:'external-link',attr:{target:'_blank',rel:'noopener noreferrer'}});
    break;
   case 'Smart Assist':{
    const prefs=this.butler.prefs;
    const provider=prefs.smartAssistProvider;
    const model=!provider?'Not set':provider==='automatic'?'Automatic':this.butler.providerName(provider);
    new Setting(body).setName(title+' model').setDesc(model).addButton(button=>{
     button.setButtonText('Choose in settings').onClick(()=>{
      this.close();
      this.butler.settingsTab?.openSmartAssist();
     });
    });
    for(const [key,name] of [['smartAssist','Enable Smart Assist'],['tldr','TL;DR'],['editSummaries','Edit summaries']] as const){
     new Setting(body).setName(name).addToggle(toggle=>{
      toggle.toggleEl.setAttr('aria-label',name);
      toggle.setValue(prefs[key]).onChange(value=>{
       prefs[key]=value;
       if(!value)this.butler.view?.resetAssist();
       this.save();
      });
     });
    }
    break;
   }
   case "What's new in 5.0":
    if(this.butler.isProviderConnected('hermes')){
     const warning=body.createEl('p',{cls:'owla-setting-note',attr:{role:'note'}});
     warning.createEl('strong',{text:'You use Hermes, which is now a legacy provider. '});
     warning.createSpan({text:HERMES_LEGACY_WARNING});
    }
    for(const entry of WHATS_NEW_5){
     const paragraph=body.createEl('p');
     paragraph.createEl('strong',{text:entry.title+'. '});
     paragraph.createSpan({text:entry.description});
    }
  }
 }
 onClose(){this.resize?.disconnect();this.contentEl.empty();}
}
