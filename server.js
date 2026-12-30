'use strict';
const http = require('node:http');
const os = require('node:os');
const dns = require('node:dns/promises');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomBytes, randomInt } = require('node:crypto');
const { WebSocketServer } = require('./vendor/ws');
const makeQR = require('./vendor/qrcode-generator');
const Game = require('./public/game.js');
const campaignStore = require('./campaign-store.js');
const careerStore = require('./career-store.js');
const { version } = require('./package.json');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg'
};
const publicDir = path.join(__dirname, 'public');
// Node caches the simulation for the life of this process. Keep the browser
// code from the same release even if an update replaces files mid-session.
const clientBundle = new Map();
for (const entry of fs.readdirSync(publicDir, { withFileTypes: true })) {
  if (entry.isFile() && /\.(js|css|html)$/.test(entry.name)) {
    clientBundle.set(entry.name, fs.readFileSync(path.join(publicDir, entry.name)));
  }
}

function isLAN(ip) {
  return net.isIPv4(ip) && /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|169\.254\.)/.test(ip);
}
function localRequest(req) {
  const { remoteAddress, localAddress, localPort } = req.socket;
  const allowed = ip => ip === '127.0.0.1' || isLAN(ip);
  if (!allowed(remoteAddress) || !allowed(localAddress)) return false;
  const suffix = localPort === 80 ? '' : ':' + localPort;
  const host = req.headers.host;
  return host === localAddress + suffix || (localAddress === '127.0.0.1' && host === 'localhost' + suffix);
}
async function lanAddresses() {
  try {
    const rank = name => /^(en0$|wifi|wi-fi|wlan|wlp|无线)/i.test(name) ? 0
      : /docker|virtual|bridge|^br-|^utun|^tun|vpn|vbox|vmnet|vEthernet/i.test(name) ? 2 : 1;
    const addresses = Object.entries(os.networkInterfaces())
      .sort(([a], [b]) => rank(a) - rank(b))
      .flatMap(([, entries]) => entries.map(x => x.address).filter(isLAN));
    return [...new Set(addresses)];
  } catch {
    // Some restricted runtimes block interface enumeration.
    const records = await dns.lookup(os.hostname(), { family: 4, all: true }).catch(() => []);
    return [...new Set(records.map(x => x.address).filter(isLAN))];
  }
}
function httpHandler(urls) {
  const codes = new Map();
  return (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Cache-Control', 'no-store');
    const send = (code, body = '', type = 'text/plain') => {
      res.writeHead(code, { 'Content-Type': type });
      res.end(body);
    };
    if (!localRequest(req)) return send(403);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405);
    let url, file;
    try {
      url = new URL(req.url, 'http://localhost');
      file = decodeURIComponent(url.pathname).slice(1) || 'index.html';
    } catch { return send(400); }
    if (file === 'lan.json') return send(200, JSON.stringify({ urls }), MIME['.json']);
    if (file === 'qr.svg') {
      const addr = url.searchParams.get('url');
      const code = url.searchParams.get('team') || '';
      if (!urls.includes(addr) || (code && !/^\d{4}$/.test(code))) return send(400);
      const target = code ? addr + '/?team=' + code : addr;
      if (!codes.has(target)) {
        const qr = makeQR(0, 'M');
        qr.addData(target);
        qr.make();
        if (codes.size > 64) codes.clear();
        codes.set(target, qr.createSvgTag(8).replace('<svg ', '<svg shape-rendering="crispEdges" '));
      }
      return send(200, codes.get(target), MIME['.svg']);
    }
    // Only regular web assets beneath public/ can be requested.
    const mime = MIME[path.extname(file).toLowerCase()];
    if (!mime || file.split('/').some(p => !p || p.startsWith('.') || /[\\:\x00]/.test(p)))
      return send(404);
    if (/\.(js|css|html)$/i.test(file)) {
      if(!clientBundle.has(file))return send(404);
      if(!file.endsWith('.html')&&url.searchParams.get('v')===version)
        res.setHeader('Cache-Control','public, max-age=31536000, immutable');
      return send(200,clientBundle.get(file),mime);
    }
    const asset=path.join(publicDir,file);
    fs.stat(asset,(err,info)=>{
      if(err||!info.isFile())return send(404);
      const tag='W/"'+version+'-'+info.size+'-'+Math.trunc(info.mtimeMs)+'"';
      res.setHeader('ETag',tag);
      res.setHeader('Cache-Control',url.searchParams.get('v')===version?
        'public, max-age=31536000, immutable':'public, no-cache');
      if(req.headers['if-none-match']===tag)return send(304);
      if(req.method==='HEAD'){res.setHeader('Content-Length',info.size);return send(200,'',mime)}
      fs.readFile(asset,(error,data)=>error?send(404):send(200,data,mime));
    });
  };
}

function attachRoom(server, firstGame, graceMs, archiveDir) {
  const storage = campaignStore(archiveDir);
  const profiles = careerStore(archiveDir);
  const room = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
  server.on('upgrade', (req, socket, head) => {
    if (!localRequest(req) || req.url !== '/ws' || room.clients.size >= 32 ||
        req.headers.origin !== 'http://' + req.headers.host) return socket.destroy();
    room.handleUpgrade(req, socket, head, ws => room.emit('connection', ws, req));
  });
  return require('./public/room.js')(server,room,{firstGame,graceMs,storage,profiles,version,randomBytes,randomInt});
}

async function host({ port = 8080, game = new Game(), graceMs = 12000, archiveDir=path.join(__dirname,'saves') } = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('PORT 必须是 0 到 65535 的整数');
  const addresses = await lanAddresses();
  const urls = [];
  const server = http.createServer(httpHandler(urls));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => {
      server.off('error', reject);
      resolve();
    });
  });
  const room = attachRoom(server, game, graceMs, archiveDir);
  const bound = server.address().port;
  for (const address of addresses) urls.push('http://' + address + (bound === 80 ? '' : ':' + bound));
  return { server, room, urls, local: 'http://127.0.0.1:' + bound };
}
function launchBrowser(url) {
  const [program, ...args] = process.platform === 'darwin' ? ['open', url] :
    process.platform === 'win32' ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url] : ['xdg-open', url];
  const child = spawn(program, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => console.log('请在浏览器打开 ' + url));
  child.unref();
}
if (require.main === module) {
  host({ port: Number(process.env.PORT || 8080) }).then(({ local, urls }) => {
    console.log('\n  尸潮突围 v' + version + '　 本机打开  ' + local);
    console.log('  手机连接同一个 Wi-Fi，用 Safari 或 Chrome 打开');
    if (!urls.length) console.log('  未找到局域网 IPv4 地址，请连接 Wi-Fi 后重启。');
    for (const url of urls) console.log('  ' + url);
    console.log('\n  请保持窗口开启。按 Ctrl+C 停止。\n');
    if (process.argv.includes('--open')) launchBrowser(local);
  }).catch(err => {
    console.error(err.code === 'EADDRINUSE' ? '端口已占用，请先关闭旧进程，或设置其他 PORT。' : err.message);
    process.exit(1);
  });
}
module.exports = { host, isLAN, localRequest };
