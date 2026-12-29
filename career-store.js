'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, createHash } = require('node:crypto');
const Career = require('./public/career.js');

// The account token is a private login credential. Keep it out of filenames,
// shared expedition saves, and the public client bundle.
module.exports = function careerStore(archiveDir) {
  const dir = path.join(archiveDir, 'profiles');
  const cache = new Map();
  const valid = key => typeof key === 'string' && /^[0-9a-f]{48}$/.test(key);
  const filename = key => path.join(dir, createHash('sha256').update(key).digest('hex') + '.json');

  function open(key) {
    let profile;
    if (valid(key)) {
      if (cache.has(key)) return cache.get(key);
      try {
        const data = JSON.parse(fs.readFileSync(filename(key), 'utf8'));
        if (data?.format !== 1 || !data.profile || typeof data.profile !== 'object') {
          throw Error('invalid career profile');
        }
        profile = Career.normalize(data.profile);
      } catch (err) {
        // A damaged or unreadable profile must never be reset on a login.
        if (err.code !== 'ENOENT') throw err;
      }
    }
    if (!profile) {
      // A client cannot choose a new account's token. New accounts stay
      // memory-only until the first reward or loadout change.
      do { key = randomBytes(24).toString('hex'); }
      while (cache.has(key) || fs.existsSync(filename(key)));
      profile = Career.fresh();
    }
    const account = { key, profile };
    cache.set(key, account);
    return account;
  }

  function write(account) {
    if (!valid(account?.key) || cache.get(account.key) !== account) throw Error('invalid account');
    const dest = filename(account.key);
    const temp = dest + '.' + process.pid + '.tmp';
    const data = { format: 1, profile: Career.normalize(account.profile) };
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(temp, JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(temp, dest);
  }
  return { open, write };
};
