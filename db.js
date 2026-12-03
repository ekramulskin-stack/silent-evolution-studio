const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const DB_FILE = path.join(__dirname, 'studio-db.json');

function loadData() {
  if (!fs.existsSync(DB_FILE)) {
    const initial = {
      nextIds: { users: 1, portfolio: 1, orders: 1, tickets: 1 },
      users: [],
      portfolio_items: [],
      orders: [],
      support_tickets: []
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function saveData(data) {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function seedAdmin() {
  const data = loadData();
  const email = (process.env.ADMIN_EMAIL || 'admin@silentevolution.studio').toLowerCase();
  if (!data.users.find((u) => u.email === email)) {
    const hash = bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'ChangeMeNow!2026', 12);
    data.users.push({
      id: data.nextIds.users++,
      name: 'Studio Director',
      email,
      password_hash: hash,
      role: 'admin',
      created_at: new Date().toISOString()
    });
    saveData(data);
  }
}

seedAdmin();

module.exports = { loadData, saveData };
