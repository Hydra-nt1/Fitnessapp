// Erzeugt public/icon.svg + PNG-Icons (Favicon, PWA, Apple Touch, Maskable).
// Design „Mono Pro“: weißer Fortschrittsring + Blitz auf reinem Schwarz.
// Aufruf: node scripts/icons.mjs
import { Resvg } from '@resvg/resvg-js'
import { writeFileSync } from 'node:fs'

const art = (scale) => `
  <g transform="translate(512 512) scale(${scale}) translate(-512 -512)">
    <circle cx="512" cy="512" r="314" fill="none" stroke="#ffffff" stroke-opacity=".12" stroke-width="72"/>
    <circle cx="512" cy="512" r="314" fill="none" stroke="#ffffff" stroke-width="72" stroke-linecap="round"
      stroke-dasharray="1480 2000" transform="rotate(-90 512 512)"/>
    <g transform="translate(512 512) scale(.74) translate(-512 -512)">
      <path d="M566 236 L360 548 L494 548 L452 788 L664 468 L528 468 L590 236 Z" fill="#ffffff" stroke="#ffffff" stroke-width="22" stroke-linejoin="round"/>
    </g>
  </g>`
const svg = ({ rounded }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  ${rounded ? '<rect width="1024" height="1024" rx="232" fill="#000000"/>' : '<rect width="1024" height="1024" fill="#000000"/>'}
  ${'$ART'}
</svg>`
const make = (rounded, scale) => svg({ rounded }).replace('$ART', art(scale))

const icon = make(true, 1)
writeFileSync('public/icon.svg', icon)
const png = (src, size, file) => writeFileSync(`public/${file}`, new Resvg(src, { fitTo: { mode: 'width', value: size } }).render().asPng())
png(icon, 192, 'icon-192.png')
png(icon, 512, 'icon-512.png')
png(make(false, 1), 180, 'apple-touch-icon.png')
png(make(false, 0.78), 512, 'icon-maskable-512.png')
console.log('Icons erzeugt')
