const fs = require('fs');
const page = fs.readFileSync(__dirname + '/page.html', 'utf8');
const engine = fs.readFileSync(__dirname + '/engine.js', 'utf8');
const book = fs.existsSync(__dirname + '/book.txt') ? fs.readFileSync(__dirname + '/book.txt', 'utf8').trim().split('\n').join(';') : '';
fs.mkdirSync(__dirname + '/dist', { recursive: true });
fs.writeFileSync(__dirname + '/dist/index.html', page.replace('/*ENGINE*/', () => engine).replace('/*BOOK*/', () => book));
console.log('built', (fs.statSync(__dirname + '/dist/index.html').size / 1024).toFixed(0) + ' KB', book ? book.split(';').length + ' book lines' : 'no book');
