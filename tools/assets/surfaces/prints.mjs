#!/usr/bin/env node
// Typeset the city's printed matter with its own fonts.  prints.mjs <raw dir>   Writes prints/{posters,flyers,stickers,road}.png for decals.py.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const out = join(resolve(process.argv[2]), 'prints');
mkdirSync(out, { recursive: true });
const fonts = ['bungee', 'dela-gothic-one', 'dotgothic16', 'jua', 'm-plus-rounded-1c', 'monoton', 'pacifico', 'saira-stencil-one', 'yusei-magic', 'zcool-kuaile'];
const css = fonts.map((f) => `@import url('${pathToFileURL(join(root, 'node_modules/@fontsource', f, 'index.css'))}');`).join('\n');
const DELA = "font-family:'Dela Gothic One'";
const DOT = "font-family:'DotGothic16'";
const PEN = "font-family:'Yusei Magic'";
const ROUND = "font-family:'M PLUS Rounded 1c'";
const JUA = "font-family:'Jua'";
const KUAI = "font-family:'ZCOOL KuaiLe'";

const text = (s, style) => `<div style="position:absolute;white-space:nowrap;line-height:1;${style}">${s}</div>`;
const tall = (s, style) => text(s, `writing-mode:vertical-rl;text-orientation:upright;${style}`);
const svg = (body) => `<svg viewBox="0 0 512 724" style="position:absolute;inset:0">${body}</svg>`;
const dots = (id, r, step, color) => `<pattern id="${id}" width="${step}" height="${step}" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="${step / 2}" cy="${step / 2}" r="${r}" fill="${color}"/></pattern>`;
const small = (n, style) => Array.from({ length: n }, (_, i) => text(['一階奥 / open late', 'tel 0-55-0142', '定休日 火曜', '予約不要', '詳しくは店頭まで', 'level 4, east stairs', '雨天決行', 'doors 21:00'][i % 8], `${ROUND};font-size:15px;${style};transform:translateY(${(i - n + 1) * 21}px)`)).join('');

const posters = [
  ['#e6dcc4', svg(`<defs>${dots('a', 5, 14, '#b3261e')}</defs><circle cx="256" cy="300" r="190" fill="#b3261e"/><rect y="300" width="512" height="190" fill="#e6dcc4"/><circle cx="256" cy="300" r="190" fill="url(#a)"/>`) + tall('深夜の海', `${DELA};font-size:112px;right:24px;top:36px;color:#161310`) + text('MIDNIGHT TIDE', `${DELA};font-size:36px;left:26px;bottom:64px;color:#161310`) + small(2, 'left:28px;bottom:20px;color:#161310')],
  ['#161616', svg('<g fill="none" stroke="#d8d2c4" stroke-width="7"><circle cx="256" cy="270" r="60"/><circle cx="256" cy="270" r="96"/><circle cx="256" cy="270" r="132"/><circle cx="256" cy="270" r="168"/><circle cx="256" cy="270" r="204"/></g><rect x="246" y="0" width="20" height="540" fill="#d9481c"/>') + text('LOW SIGNAL', `font-family:Bungee;font-size:64px;left:26px;bottom:140px;color:#d8d2c4`) + text('three nights of quiet noise', `${ROUND};font-size:24px;left:30px;bottom:104px;color:#d9481c`) + small(3, 'left:30px;bottom:66px;color:#d8d2c4')],
  ['#e0b53c', text('らーめん', `${DELA};font-size:112px;left:20px;top:40px;color:#a01d12`) + svg('<g><path d="M76 380h360c0 120-70 190-180 190S76 500 76 380z" fill="#a01d12"/><path d="M96 380c40-60 90 0 130-30s80 40 190 30" fill="none" stroke="#f4ead0" stroke-width="22"/><circle cx="330" cy="352" r="42" fill="#f4ead0"/><circle cx="330" cy="352" r="20" fill="#d9791c"/><path d="M160 290c-20-30 20-40 0-80M256 280c-20-30 20-40 0-80" stroke="#a01d12" stroke-width="12" fill="none"/></g>') + text('五〇〇円', `${DELA};font-size:92px;left:30px;bottom:40px;color:#1a1410`)],
  ['#ece9e0', text('LOST', `${DELA};font-size:120px;left:30px;top:34px;color:#111`) + svg('<g fill="#2a2a2a"><rect x="56" y="180" width="400" height="300" fill="#b9b4a8"/><path d="M180 440c-30-90 0-150 30-160l10-50 40 34h40l40-34 10 50c40 20 60 90 30 160z"/><circle cx="238" cy="330" r="12" fill="#cfd38a"/><circle cx="300" cy="330" r="12" fill="#cfd38a"/></g>') + text('answers to “Bento”', `${PEN};font-size:44px;left:52px;top:500px;color:#111`) + text('迷い猫 みかけた方は', `${ROUND};font-size:34px;left:52px;top:566px;color:#111`) + small(2, 'left:54px;bottom:40px;color:#111')],
  ['#24564f', svg(`<defs>${dots('b', 4, 11, '#e4d8b8')}</defs><path d="M0 560L200 200l120 180 70-90 122 170v264H0z" fill="#173833"/><circle cx="370" cy="150" r="74" fill="#e4d8b8"/><path d="M0 560L200 200l120 180-60 180z" fill="url(#b)" opacity=".5"/>`) + tall('空中庭園', `${DELA};font-size:104px;left:28px;top:30px;color:#e4d8b8`) + text('CANOPY WALKS, SUNDAYS', `font-family:'Saira Stencil One';font-size:36px;left:28px;bottom:42px;color:#e4d8b8`)],
  ['#d7d0c0', svg('<rect width="512" height="250" fill="#2b4a78"/><g fill="#d7d0c0"><rect x="70" y="80" width="150" height="120" rx="14"/><circle cx="115" cy="135" r="16" fill="#2b4a78"/><circle cx="175" cy="135" r="16" fill="#2b4a78"/><rect x="138" y="44" width="12" height="40"/></g>') + text('修理', `${DELA};font-size:150px;right:20px;top:40px;color:#d7d0c0`) + text('WE FIX', `font-family:Bungee;font-size:84px;left:28px;top:290px;color:#2b4a78`) + text('MACHINES', `font-family:Bungee;font-size:74px;left:28px;top:376px;color:#2b4a78`) + text('AND HEARTS*', `font-family:Bungee;font-size:56px;left:28px;top:456px;color:#b3372a`) + small(4, 'left:30px;bottom:96px;color:#222')],
  ['#b9372a', svg('<g stroke="#eadfc6" stroke-width="3" opacity=".9">' + Array.from({ length: 36 }, (_, i) => `<path d="M256 330L${(256 + 700 * Math.cos((i * Math.PI) / 18)).toFixed(0)} ${(330 + 700 * Math.sin((i * Math.PI) / 18)).toFixed(0)}"/>`).join('') + '</g><circle cx="256" cy="330" r="120" fill="#eadfc6"/>') + text('祭', `${DELA};font-size:170px;left:171px;top:240px;color:#b9372a`) + text('屋上夏祭り', `${DELA};font-size:84px;left:46px;top:40px;color:#eadfc6;background:#b9372a`) + text('rooftop summer fair', `font-family:Pacifico;font-size:46px;left:60px;bottom:50px;color:#eadfc6;background:#b9372a;padding:6px`)],
  ['#101a2c', svg('<g fill="none" stroke="#c9508a" stroke-width="4">' + Array.from({ length: 12 }, (_, i) => `<path d="M0 ${380 + i * i * 2.6}H512"/>`).join('') + Array.from({ length: 13 }, (_, i) => `<path d="M256 380L${-700 + i * 160} 724"/>`).join('') + '</g><circle cx="256" cy="280" r="110" fill="#d98a3a"/><g fill="#101a2c"><rect y="300" width="512" height="8"/><rect y="324" width="512" height="12"/><rect y="352" width="512" height="28"/></g>') + text('SYNTH', `font-family:Monoton;font-size:104px;left:32px;top:28px;color:#d8c9dc`) + text('入門講座', `${DOT};font-size:92px;left:70px;bottom:36px;color:#d8c9dc;background:#101a2c`)],
  ['#efe6d2', text('노래방', `${JUA};font-size:160px;left:30px;top:26px;color:#1f4f8a`) + svg('<g transform="translate(256 390) rotate(24)"><rect x="-26" y="-20" width="52" height="220" rx="20" fill="#26221e"/><circle r="70" cy="-60" fill="#8a8478"/><g stroke="#26221e" stroke-width="5"><path d="M-62-90L62-30M-70-60L50-10M-50-110L68-60M-30-126L-66-34M10-130L-40 0M44-114L-8 8M66-84L30 0"/></g></g>') + text('SING BADLY', `font-family:Bungee;font-size:62px;left:36px;bottom:76px;color:#b3372a`) + small(2, 'left:40px;bottom:30px;color:#26221e')],
  ['#cfc9bb', svg('<rect x="0" y="0" width="512" height="724" fill="none" stroke="#1b1b1b" stroke-width="26"/><path d="M256 130l150 260H106z" fill="none" stroke="#1b1b1b" stroke-width="24" stroke-linejoin="round"/><rect x="244" y="210" width="24" height="100" fill="#1b1b1b"/><circle cx="256" cy="344" r="15" fill="#1b1b1b"/>') + text('足元注意', `${DELA};font-size:96px;left:62px;top:440px;color:#1b1b1b`) + text('MIND THE DROP', `font-family:'Saira Stencil One';font-size:52px;left:74px;top:570px;color:#1b1b1b`)],
  ['#dfd6c3', svg('<g fill="#6b7f52"><ellipse cx="180" cy="350" rx="70" ry="160" transform="rotate(-24 180 350)"/><ellipse cx="330" cy="340" rx="70" ry="170" transform="rotate(22 330 340)"/><ellipse cx="256" cy="300" rx="60" ry="190"/></g><path d="M180 480h152l-22 120H202z" fill="#a4553a"/>') + text('植物銀行', `${KUAI};font-size:104px;left:44px;top:30px;color:#2c3524`) + text('leave a cutting, take a cutting', `${ROUND};font-size:30px;left:42px;bottom:46px;color:#2c3524`)],
  ['#3a2350', svg(`<defs>${dots('c', 6, 16, '#d8b24a')}</defs><rect y="180" width="512" height="360" fill="url(#c)"/><path d="M256 160c90 60 120 150 90 250l-90 90-90-90c-30-100 0-190 90-250z" fill="#d8b24a"/><circle cx="256" cy="330" r="50" fill="#3a2350"/><circle cx="256" cy="330" r="20" fill="#d8b24a"/>`) + text('占い', `${DELA};font-size:128px;left:122px;top:24px;color:#d8b24a`) + text('MADAME STATIC', `font-family:'Saira Stencil One';font-size:54px;left:42px;bottom:94px;color:#e8ddc8`) + text('knows what you did', `font-family:Pacifico;font-size:36px;left:100px;bottom:36px;color:#e8ddc8`)],
];

const flyers = [
  ['#e9e2cf', '部屋貸します', '3.4 m ceilings, some rain'], ['#d9c84a', 'SALE', '最終日'], ['#d3dde0', '求人', 'night shift, tea included'], ['#e3b9a2', 'YARD SALE', 'level 2 bridge'], ['#efeae0', '英会話', 'speak like the radio'],
  ['#bfd0b0', '求む！猫', 'any cat considered'], ['#e8e4da', '無料', 'free piano, you carry'], ['#c8b8d4', '占い', 'half price Tuesdays'], ['#e6e0d0', '引越し', 'small vans, long arms'], ['#dcd6c6', 'NOTICE', 'water off 02:00–04:00'],
];
const flyer = ([bg, a, b], i) => `<div class="cell" style="width:256px;height:362px;background:${bg};color:#1c1a18">${text(a, `${[DELA, PEN, ROUND][i % 3]};font-size:${a.length > 7 ? 34 : a.length > 3 ? 46 : 66}px;left:18px;top:24px`)}${text(b, `${ROUND};font-size:18px;left:18px;top:112px`)}${Array.from({ length: 6 }, (_, k) => `<div style="position:absolute;left:18px;top:${150 + k * 20}px;width:${150 + ((k * 53 + i * 31) % 70)}px;height:7px;background:#1c1a18;opacity:.55"></div>`).join('')}${Array.from({ length: 9 }, (_, k) => `<div style="position:absolute;left:${k * 28.4}px;bottom:0;width:27px;height:74px;border-left:1px dashed #5554">${tall('0-55-0142', `${ROUND};font-size:9px;left:8px;top:6px`)}</div>`).join('')}</div>`;

const sticker = (w, h, bg, body, radius = 10) => `<div class="cell" style="width:${w}px;height:${h}px;"><div style="position:absolute;inset:6px;border-radius:${radius}px;background:${bg};border:5px solid #e6e1d6;overflow:hidden">${body}</div></div>`;
const stickers = [
  sticker(256, 128, '#b3372a', text('毎日残業', `${DELA};font-size:50px;left:14px;top:30px;color:#f0e8d8`)),
  sticker(192, 192, '#1d1d1d', text('NO', `font-family:Bungee;font-size:78px;left:16px;top:18px;color:#e2b23a`) + text('SIGNAL', `font-family:Bungee;font-size:36px;left:8px;top:104px;color:#e2b23a`), 96),
  sticker(256, 128, '#e2b23a', text('HOT NOODLES', `font-family:'Saira Stencil One';font-size:33px;left:12px;top:36px;color:#1d1d1d`)),
  sticker(192, 192, '#2b6f73', `<svg viewBox="0 0 180 180"><path d="M20 110q35-60 70 0t70 0v70H20z" fill="#e6dcc4"/><circle cx="126" cy="54" r="22" fill="#e6dcc4"/></svg>`, 96),
  sticker(256, 128, '#e9e4d8', text('staff only-ish', `font-family:Pacifico;font-size:34px;left:14px;top:26px;color:#2b4a78`)),
  sticker(192, 128, '#c9508a', text('가자!', `${JUA};font-size:72px;left:12px;top:20px;color:#f0e8d8`)),
  sticker(256, 160, '#f0ead8', text('HELLO', `${DELA};font-size:44px;left:36px;top:8px;color:#b3372a`) + text('my unit is 4407', `${PEN};font-size:28px;left:14px;top:80px;color:#1d1d1d`)),
  sticker(160, 160, '#6b7f52', text('猫', `${DELA};font-size:104px;left:18px;top:12px;color:#1d1d1d`), 80),
];

const cells = (items) => `<div style="display:flex;flex-wrap:wrap;align-content:flex-start;width:2048px">${items.join('')}</div>`;
const sheets = {
  posters: cells(posters.map(([bg, body]) => `<div class="cell" style="width:512px;height:724px;background:${bg}">${body}</div>`)),
  flyers: cells(flyers.map(flyer)),
  stickers: cells(stickers),
  // Squashed: seen along the road from low down, stretched to 1.5 × 4 m.
  road: cells([`<div class="cell" style="width:1024px;height:1024px">${['止', 'ま', 'れ'].map((c, i) => text(c, `${ROUND};font-weight:800;font-size:330px;left:347px;top:${-8 + i * 341}px;color:#fff;transform:scaleX(2.8)`)).join('')}</div>`]),
};

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 2048, height: 2172 } });
const file = join(out, 'prints.html');
for (const [name, body] of Object.entries(sheets)) {
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>${css}\nbody{margin:0}.cell{position:relative;overflow:hidden}</style>${body}`);
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `${name}.png`), omitBackground: true, clip: { x: 0, y: 0, width: 2048, height: name === 'posters' ? 2172 : 1024 } });
}
await browser.close();
rmSync(file);
