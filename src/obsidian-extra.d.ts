import 'obsidian';
declare module 'obsidian' {
 interface Command {
  /** Extra words that find the command in the Command palette and Hotkeys search. Since Obsidian 1.16.2; the 1.16.0 type package does not have it yet. */
  aliases?:string[];
 }
}
