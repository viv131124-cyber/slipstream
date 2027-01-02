// The speech model: models.json says what has to be in models/ear. What is packed, and what the test machines take out of GitHub's store, is compared with it: nobody can exchange a model on the way.
// Run: node native/models.js [folder]
const fs = require('fs'), path = require('path'), crypto = require('crypto'), LIST = require('./models.json');
const wrong = (dir) => { const bad = []; let has = []; try { has = fs.readdirSync(dir).filter((f) => !f.startsWith('.')); } catch {} for (const f of has) if (!LIST[f]) bad.push(`${f} does not belong there`); for (const [f, sum] of Object.entries(LIST)) { let is = ''; try { is = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex'); } catch {} if (is !== sum) bad.push(is ? `${f} is not the one that was checked` : `${f} is missing`); } return bad; };
if (require.main === module) { const bad = wrong(path.resolve(process.argv[2] || path.join(__dirname, '../models/ear'))); console.log(bad.length ? 'the speech model is not right: ' + bad.join(', ') : 'the speech model is the right one'); process.exit(bad.length ? 1 : 0); }
module.exports = { wrong };
