// Build a portable offline file from the exact same assets as the static site.
const fs = require('node:fs')
const path = require('node:path')
const web = (file) => fs.readFileSync(path.join(__dirname, 'web', file), 'utf8')
const source = web('index.html')
const scripts = []
const result = source
  .replace(
    /<link rel="icon" href="mark.svg"[^>]*>/,
    () =>
      '<link rel="icon" href="data:image/svg+xml;base64,' +
      Buffer.from(web('mark.svg')).toString('base64') +
      '">',
  )
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, name) => '<style>' + web(name) + '</style>')
  .replace(/<script defer src="([^"]+)"><\/script>/g, (_, name) => {
    scripts.push('<script>' + web(name).replace(/<\/script/gi, '<\\/script') + '</script>')
    return ''
  })
  .replace('</body>', () => scripts.join('\n') + '</body>')
if (scripts.length < 2 || /<script defer src=|<link rel="stylesheet"/.test(result))
  throw Error('Unexpected index markup')
const dir = path.join(__dirname, 'dist')
fs.mkdirSync(dir, { recursive: true })
fs.writeFileSync(path.join(dir, 'AgentSplice.html'), result)
console.log('Built dist/AgentSplice.html')
