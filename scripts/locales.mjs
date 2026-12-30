import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Converter } from 'opencc-js'

const base = new URL('../src/locales/', import.meta.url)
const write = process.argv.includes('--write')
const traditional = Converter({ from: 'cn', to: 'twp' })
const read = (locale, file) => JSON.parse(readFileSync(new URL(locale + '/' + file, base), 'utf8'))
const placeholders = (value) => (value.match(/{{[^{}]+}}/g) ?? []).sort().join(',')
const filenames = (locale) =>
  readdirSync(new URL(locale + '/', base))
    .filter((file) => file.endsWith('.json'))
    .sort()

function translate(text) {
  // Use the same spelling for guitar terms across the fretboard, lessons and tuner.
  return traditional(text)
    .replaceAll('絃', '弦')
    .replaceAll('迴圈', '循環')
    .replaceAll('吉它', '吉他')
    .replaceAll('識別', '辨識')
    .replaceAll('本地模型', '本機模型')
    .replaceAll('網路響應', '網路回應')
    .replaceAll('每輪迴到', '每輪回到')
    .replaceAll('扒譜工作臺', '扒譜工作台')
}

if (write) mkdirSync(new URL('zh-TW/', base), { recursive: true })
const files = filenames('zh-CN')
let total = 0
for (const file of files) {
  const source = read('zh-CN', file)
  const generated = Object.fromEntries(Object.entries(source).map(([key, value]) => [key, translate(value)]))
  const target = new URL('zh-TW/' + file, base)
  if (write) writeFileSync(target, JSON.stringify(generated, null, 2) + '\n')
  else if (JSON.stringify(read('zh-TW', file)) !== JSON.stringify(generated))
    throw Error('Regenerate ' + file + ' with npm run i18n:tw')
  for (const locale of ['en', 'zh-TW']) {
    const other = read(locale, file)
    for (const key of new Set([...Object.keys(source), ...Object.keys(other)])) {
      if (
        typeof source[key] !== 'string' ||
        typeof other[key] !== 'string' ||
        !other[key].trim() ||
        placeholders(other[key]) !== placeholders(source[key])
      )
        throw Error('Missing string or mismatched variables in ' + locale + '/' + file + ' at ' + key)
    }
  }
  total += Object.keys(source).length
}
for (const locale of ['en', 'zh-TW']) {
  if (filenames(locale).join() !== files.join()) throw Error('Namespace mismatch in ' + locale)
}
console.log(total + ' keys in ' + files.length + ' namespaces verified across zh-CN, en and zh-TW.')
