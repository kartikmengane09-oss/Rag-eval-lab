const fs = require('node:fs');
const path = require('node:path');
const source = path.join(__dirname, 'src', 'database', 'migrations');
const destination = path.join(__dirname, 'dist', 'database', 'migrations');
fs.mkdirSync(destination, { recursive: true });
for (const file of fs.readdirSync(source).filter((name) => name.endsWith('.sql'))) {
  fs.copyFileSync(path.join(source, file), path.join(destination, file));
}
