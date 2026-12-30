// Export the LAN presentation, renderer and audio cues as one offline file.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = (name, encoding = 'utf8') => fs.readFileSync(path.join(__dirname, 'public', name), encoding);
const webp = file => 'data:image/webp;base64,' + read(file, 'base64');
const png = file => 'data:image/png;base64,' + read(file, 'base64');
const sounds = Object.fromEntries(['field.wav', 'dispatch.wav', 'radio.wav'].map(file =>
  [file, 'data:audio/wav;base64,' + read('sfx/' + file, 'base64')]));
const models = Object.fromEntries(['assault', 'guard', 'medic', 'engineer', 'walker', 'carrier', 'fiend', 'clerk']
  .map(id => [id, read('models/' + id + '.glb', 'base64')]));
const css = read('style.css')
  .replace("url('ui/skills.webp')", () => 'url("' + webp('ui/skills.webp') + '")');
const threeLicense = fs.readFileSync(path.join(__dirname,'vendor','THREE-LICENSE.txt'),'utf8');
const html = read('index.html').replace(/\?v=\d+\.\d+\.\d+(?=")/g,'')
  .replace('href="favicon.ico"', () => 'href="data:image/x-icon;base64,' + read('favicon.ico','base64') + '"')
  .replace(/href="(ui\/favicon-\d+\.png)"/g, (_,file) => 'href="data:image/png;base64,' + read(file,'base64') + '"')
  .replace('src="ui/quay.png"', () => 'src="' + png('ui/quay.png') + '"')
  .replace('<link rel="stylesheet" href="style.css">', () =>
    '<style>' + css + '</style>')
  .replace('<title>尸潮突围 · OUTBREAK</title>', '<title>尸潮突围 · 单人行动</title>')
  .replace(/<link rel="stylesheet" href="([\w.-]+\.css)">/g, (_,file) => '<style>' + read(file).replaceAll("url('ui/crew.png')", () => 'url("' + png('ui/crew.png') + '")') + '</style>')
  .replace('</body>', () => '<!--\n' + threeLicense + '\n' + read('sfx/LICENSE.md') + '\n-->\n</body>')
  // Insert the large binary payloads in the last pass. Only scan JS source for closing tags.
  .replace(/<script src="([\w.-]+\.js)"><\/script>/g, (_, file) => {
    let init = '';
    if (file === 'skinned.js') init = 'window.DOCK_MODELS=' + JSON.stringify(models) + ';\n';
    if (file === 'audio.js') init = 'window.PRACTICE=true;window.SFX_DATA=' + JSON.stringify(sounds) + ';\n';
    return '<script>' + init + read(file).replace(/<\/script/gi,'<\\/script') + '\n</script>';
  });
fs.writeFileSync(process.argv[2] || path.join(__dirname, 'Outbreak-Solo.html'), html);
