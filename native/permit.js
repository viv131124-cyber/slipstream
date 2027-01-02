// A letter that lets our own tests into the finished program: see app/doors.js. It is signed with the key for new versions, so it can only be made where that key is.
//   node native/permit.js dist/permit.json            for the test machines on GitHub, 24 hours
//   node native/permit.js <file> --here               for the account that runs this, two hours, and only with a folder of its own for the settings
const os = require('os'), fs = require('fs'), path = require('path'); const { letter } = require('./sign'), { open } = require('../app/update'), { permit } = require('../app/doors');
// The accounts there: of the machine, and the two that a test makes (test/win/everyone.js, test/win/update.js).
const NAMES = ['runner', 'runneradmin', 'slipsecond', 'slipparent'], V = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8')).version, before = (v) => { const n = v.split('.').map(Number); return n[2] ? `${n[0]}.${n[1]}.${n[2] - 1}` : '1.0.9'; }, after = (v) => v.replace(/\d+$/, (n) => +n + 1);
const make = ({ here = false, hours = here ? 2 : 24, versions = [before(V), V, after(V)], names = here ? [os.userInfo().username] : NAMES } = {}) => letter({ app: 'slipstream tests', versions, names, own: !here, until: Date.now() + hours * 3600000 });
module.exports = { make, before, after, NAMES };
if (require.main === module) {
  const file = process.argv[2], here = process.argv.includes('--here'); if (!file || file.startsWith('--')) { console.error('where to?'); process.exit(1); } const text = make({ here }); fs.writeFileSync(file, text, { mode: 0o600 });
  const cert = fs.readFileSync(path.join(__dirname, '../app/release.crt')), m = permit(file, { cert, version: V, name: here ? os.userInfo().username : NAMES[0] }); if (!m) throw new Error('the program would not take it'); let taken = true; try { open(text, cert); } catch { taken = false; } if (taken) throw new Error('it could be taken for a new version'); console.log(`${file}: for ${m.versions.join(' and ')}, until ${new Date(m.until).toISOString().slice(0, 16)} UTC`);
}
