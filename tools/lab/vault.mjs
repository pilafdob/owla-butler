// The invented notes a lab starts with, and the generator for large vaults.
import {mkdirSync, utimesSync, writeFileSync} from 'node:fs';
import {basename, dirname, join} from 'node:path';
import {deflateSync, crc32} from 'node:zlib';

function png(width, height) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.concat(Array.from({length: height}, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from([48, 128, 192]))])));
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** A small vault with the names, line endings and empty notes that have caused faults before. */
export function writeVault(dir) {
  const files = {
    'Alpha.md': '# Alpha\n\nThe plant opens on Monday. The budget is 400 euros.\n\nSee [[Beta]] and [[Missing note]].\n\n## Tasks\n\nCall Anna before Friday.\n\n## List\n\n- apples 3\n- pears 5\n\n| Item | Value |\n| --- | --- |\n| One | 1 |\n| Two | 2 |\n',
    'Beta.md': '# Beta\n\nBeta is about pumps and [[Alpha]].\n',
    'Empty.md': '',
    'Blank first line.md': '\nText after an empty first line.\n',
    'Crlf.md': 'line one\r\nline two teh typo\r\n',
    'Dup.md': '# Dup\n\na\n',
    'Projects/Dup.md': '# Dup\n\nb\n',
    'Projects/Gamma.md': '---\ntags: [demo]\n---\n# Gamma\n\nThe old line stays.\n',
    'Projects/Größe & Maß (v2) – It\'s 100% #ok; äöü 日本 🦉.md': '# Special\n\nA line with **bold** and `code`.\n',
    'Projects/Lonely.md': '# Lonely\n\nNo links here at all.\n',
    'Private/Secret.md': '# Secret\n\nhidden content\n',
    'Long note.md': '# Long note\n\n' + Array.from({length: 150}, (_, i) => `## Section ${i}\n\n` + 'Lorem ipsum dolor sit amet. '.repeat(60)).join('\n\n') + '\n',
    'pic.png': png(300, 200),
  };
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), {recursive: true}); writeFileSync(join(dir, path), text); }
}

/** The same `count` notes on every run, with links, tags, tasks, attachments and nested folders. */
export function writeLargeVault(dir, count) {
  let seed = 42;
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32, int = n => Math.floor(random() * n), pick = list => list[int(list.length)];
  const stems = 'invoice garden energy project meeting budget Rechnung Haus Garten Schule Physik chemistry history language server network backup recipe travel market design research planet river forest music theory integral function graph derivative matrix vector climate Wasser Licht Strom Brücke Straße protocol review deadline release problem solution example result question answer summary reference archive summer paper method sample signal layer model system process record schedule ticket customer supplier contract payment account'.split(' ');
  const vocabulary = [...stems, ...Array.from({length: 4000}, () => Array.from({length: 2 + int(3)}, () => pick(['ba', 'ke', 'lor', 'mi', 'ter', 'sun', 'ra', 'vo', 'den', 'pli', 'stra', 'ung', 'tig', 'qua']) + pick(['', '', 'n', 's', 'r'])).join(''))];
  const word = () => random() < .35 ? pick(stems) : vocabulary[Math.floor(vocabulary.length * random() * random())], words = n => Array.from({length: n}, word).join(' ');
  const folders = [];
  for (let i = 0; i < Math.max(20, Math.round(count / 40)); i++) folders.push(i < 10 ? 'Area ' + i : (random() < .6 ? pick(folders.slice(0, 40)) : 'Area ' + int(10)) + '/' + pick(stems) + ' ' + i);
  const notes = Array.from({length: count}, (_, i) => (random() < .05 ? '' : pick(folders) + '/') + pick(stems) + ' ' + pick(stems) + ' ' + i + '.md');
  const attachments = Array.from({length: Math.floor(count / 5)}, (_, i) => 'Attachments/file ' + i + pick(['.png', '.pdf', '.jpg']));
  const write = (path, text) => { const file = join(dir, path); mkdirSync(dirname(file), {recursive: true}); writeFileSync(file, text); return file; };
  // Search weighs how old a note is, so the ages are the same in every vault too.
  const now = Date.now(), link = path => basename(path, '.md');
  notes.forEach((path, i) => {
    let left = i % 500 === 7 ? 30000 : i % 50 === 3 ? 3 : Math.min(60000, Math.round(Math.exp(4.6 + 1.9 * (random() + random() + random() + random() - 2))));
    let text = random() < .6 ? `---\ntags: [${pick(stems)}, area/${pick(stems)}]\nstatus: ${pick(['open', 'done'])}\n---\n` : '';
    while (left > 0) {
      const size = Math.min(left, 20 + int(100)), kind = random();
      text += `\n## ${words(3)}\n\n${words(size)} ` + (kind < .1 ? `[[Missing ${word()} ${int(500)}]]` : kind < .25 ? `![[${basename(pick(attachments))}]]` : `[[${link(pick(notes))}]]`) + ` #${pick(stems)}\n`;
      if (random() < .25) for (let k = 0; k < 4; k++) text += `- [${pick([' ', 'x'])}] ${words(5)}\n`;
      left -= size;
    }
    const file = write(path, text);
    const time = new Date(now - (i % 2 ? 400 * 864e5 : 864e5) - i * 6e4);
    utimesSync(file, time, time);
  });
  for (const path of attachments) write(path, 'x'.repeat(200));
  write('Home.md', `# Home\n\nStart here with [[${link(notes[0])}]].\n`);
}
