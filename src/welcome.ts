// Only the release line matters. Validate the rest before ignoring it.
function releaseLine(version:string){
 const match=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([a-zA-Z0-9.-]+))?(?:\+([a-zA-Z0-9.-]+))?$/.exec(version);
 if(!match)return null;
 const [,major,minor,pre,build]=match;
 if(pre?.split('.').some(id=>!id||/^0\d+$/.test(id))||build?.split('.').includes(''))return null;
 return {major:BigInt(major),minor:BigInt(minor)};
}

export function shouldShowWelcome(previousVersion:string,currentVersion:string,freshInstall:boolean,showOnUpdate:boolean):boolean{
 if(freshInstall)return true;
 const current=releaseLine(currentVersion);
 if(!showOnUpdate||!current)return false;
 // Settings from before the welcome dialog have no version marker.
 if(previousVersion==='')return true;
 const previous=releaseLine(previousVersion);
 return !!previous&&(current.major>previous.major||
  (current.major===previous.major&&current.minor>previous.minor));
}

export const WHATS_NEW_5 = [
 {title:'Chat composer',description:'The composer grows as you type, Enter sends, and you can watch the live timer or press Stop. Press Enter during a reply to queue one message.'},
 {title:'Message actions',description:'Hover over a message to copy it, edit and resend a prompt or retry a reply.'},
 {title:'Chat history',description:'The history panel lets you search, rename and delete chats, with automatic saving when Keep chat history is on.'},
 {title:'Mentions',description:'Type @ to attach notes and folders without leaving your draft.'},
 {title:'Tools and thinking',description:'Collapse tool calls and thinking blocks to keep the conversation in view.'},
 {title:'Edit cards',description:'Review colour-coded states and inline word differences, choose Accept all or Decline all, or use Undo on a single edit, also after a restart.'},
 {title:'Smart Assist',description:'Get a TL;DR above long replies, edit summaries, chat titles and suggestions for the open note.'},
 {title:'OWLA Quick Actions',description:'Right-click in a note to explain, summarize, rewrite, translate or organize it. Each action opens in its own small window, and changes wait for your review.'},
 {title:'Smart Assist model',description:'Choose one model for Smart Assist across features, even on Macs with Apple Intelligence.'},
 {title:'Vault upkeep',description:'Turn it on in Smart Assist Features to check for broken links, orphan notes and more. Nothing changes until you review a fix.'},
 {title:'Image search',description:'Turn on image search in General settings to let the assistant add openly licensed images from Openverse and Wikimedia Commons, with attribution, after your review.'},
] as const;
