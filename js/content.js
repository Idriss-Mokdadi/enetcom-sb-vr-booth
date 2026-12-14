import { LIBRARY } from './library.generated.js';

export const BRAND = {
  navy: '#0f2c52',
  navyDeep: '#071a33',
  blue: '#006ca9',
  blueBright: '#0a8fd0',
  orange: '#ff6a00',
  orangeHot: '#ff9500',
  orangeDeep: '#ff3a00',
  white: '#f2f6fb',
};

export const EVENTS = [
  { id: 'open', kicker: "IEEE ENET'COM SB  ·  01", title: 'Opening Ceremony', text: 'The season opens with the whole branch on stage, the new team and the recognition awards.', cover: 0, ampy: { mood: 'proud', line: 'Our new season starts here!' } },
  { id: 'ieeeday', kicker: "IEEE ENET'COM SB  ·  02", title: 'IEEE Day', text: 'A giant group photo, outdoor games and a whole day of team spirit to celebrate IEEE.', cover: 0, ampy: { mood: 'cheer', line: 'Happy IEEE Day!' } },
  { id: 'xtreme', kicker: "IEEE ENET'COM SB  ·  03", title: 'IEEEXtreme 20.0', text: '24 hours of non-stop competitive programming, with our teams coding through the night.', cover: 1, ampy: { mood: 'think', line: "24 hours of code... I'd need a recharge!" } },
  { id: 'cstam', kicker: "IEEE ENET'COM SB  ·  04", title: 'CSTAM', text: 'CSTAM with the Computer Society chapter.', cover: 0, ampy: { mood: 'point', line: 'Look at this one!' } },
  { id: 'syphize', kicker: "IEEE ENET'COM SB  ·  05", title: 'CS SYPHIZE', text: 'The Computer Society gathering: chess battles, challenges and the whole chapter together.', cover: 2, ampy: { mood: 'laugh', line: 'Checkmate!' } },
  { id: 'camp', kicker: "IEEE ENET'COM SB  ·  06", title: 'Summer Camp', text: 'Summer camp in Bekalta: workshops, games and beach volleyball at sunset.', cover: 0, ampy: { mood: 'hello', line: 'Beach time!' } },
  { id: 'eduweek', kicker: "IEEE ENET'COM SB  ·  07", title: 'Education Week', text: 'Hands-on tech workshops with school pupils, for the next generation of engineers.', cover: 1, ampy: { mood: 'cheer', line: 'Future engineers!' } },
  { id: 'crescent', kicker: "IEEE ENET'COM SB  ·  08", title: 'Crescent', text: 'An evening of team games and puzzles, the branch together under the lights.', cover: 3, ampy: { mood: 'proud', line: 'Nights like this keep us together.' } },
];

const BOARD = (c) => [
  { name: 'Name to add', role: 'Chair' },
  { name: 'Name to add', role: 'Vice-chair' },
  { name: 'Name to add', role: 'Secretary' },
  { name: 'Name to add', role: 'Treasurer' },
].map((m) => ({ ...m, color: c }));
const CATS = (ids) => ids.map((id, i) => ({ title: `Category ${i + 1}`, photos: id }));
const LIB = (id, fallback) => (LIBRARY[id] && LIBRARY[id].length ? LIBRARY[id].filter((c) => c.items.length) : CATS(fallback));

export const SB = {
  id: 'sb', short: 'ENET\u2019Com SB', kicker: "IEEE ENET'COM", title: 'Student Branch',
  text: 'Teams Build Dreams.',
  logo: 'assets/logo/circular/SB.jpg', color: 0xff6a00, hex: '#ff6a00', theme: ['#1f74f0', '#e8561c'], planet: { ring: { a: 1.3, b: 1.7, tilt: 0.35 }, moons: [{ d: 1.95, s: 0.16, v: 0.5, tilt: 0.25 }, { d: 2.2, s: 0.11, v: -0.35, tilt: -0.4 }] },
  ampy: { mood: 'proud', line: 'This is our branch!' },
  categories: LIB('sb', [['open', 'ieeeday'], ['xtreme', 'syphize', 'cstam'], ['camp', 'eduweek', 'crescent']]),
  board: BOARD('#ff6a00'),
};

export const SLOGANS = {
  cass: '',
  cs: 'we are just getting started.',
  embs: 'Engineering Today, Healing Tomorrow.',
  ias: 'Beyond Industry. Beyond Limits.',
  iespes: 'Where Vision Meets Execution.',
  ras: 'Build what moves tomorrow.',
  wie: 'Empowering Women, Engineering Tomorrow.',
};

export const SBCS = [
  { id: 'cass', theme: ['#7cc20a', '#026e34'], unit: 'SBC', short: 'CASS', full: 'Circuits and Systems', logo: 'assets/logo/circular/CASS.jpg', color: 0x3b82f6, planet: { ring: { a: 1.3, b: 1.7, tilt: 0.45 }, moons: [{ d: 1.95, s: 0.2, v: 0.6, tilt: 0.3 }] }, cats: [['open'], ['ieeeday'], ['camp']] },
  { id: 'cs', theme: ['#fbd839', '#f8561e'], unit: 'SBC', short: 'CS', full: 'Computer Society', logo: 'assets/logo/circular/CS.jpg', color: 0x22c1c3, planet: { ring: { a: 1.3, b: 1.75, tilt: 0.5 }, moons: [{ d: 2.0, s: 0.17, v: -0.55, tilt: -0.35 }] }, cats: [['syphize'], ['cstam'], ['xtreme']] },
  { id: 'embs', theme: ['#9a2cf0', '#0e3092'], unit: 'SBC', short: 'EMBS', full: 'Engineering in Medicine and Biology', logo: 'assets/logo/circular/EMBS.jpg', color: 0xe5484d, planet: { ring: { a: 1.3, b: 1.65, tilt: -0.35 }, moons: [{ d: 1.9, s: 0.18, v: 0.7, tilt: 0.2 }, { d: 2.15, s: 0.12, v: -0.5, tilt: -0.3 }] }, cats: [['eduweek'], ['open'], ['crescent']] },
  { id: 'ias', theme: ['#1fb34f', '#0b4a07'], unit: 'SBC', short: 'IAS', full: 'Industry Applications', logo: 'assets/logo/circular/IAS.jpg', color: 0xf5a524, planet: { ring: { a: 1.3, b: 1.7, tilt: 0.3 }, moons: [{ d: 1.95, s: 0.15, v: 0.45, tilt: 0.5 }] }, cats: [['indus'], ['xtreme'], ['camp']] },
  { id: 'iespes', theme: ['#fb6704', '#1a5fd8'], unit: 'SBJC', short: 'IES-PES', full: 'Industrial Electronics and Power & Energy', logo: 'assets/logo/circular/IES-PES.jpg', color: 0x7dd34f, planet: { ring: { a: 1.3, b: 1.7, tilt: -0.45 }, moons: [{ d: 1.95, s: 0.17, v: 0.55, tilt: 0.35, c: ['#ffa040', '#e04a00'] }, { d: 1.95, s: 0.17, v: 0.55, tilt: -0.35, phase: 3.14, c: ['#5fd35a', '#1b7a2a'] }] }, cats: [['iesD'], ['indus'], ['ieeeday']] },
  { id: 'ras', theme: ['#d01030', '#19349e'], unit: 'SBC', short: 'RAS', full: 'Robotics and Automation', logo: 'assets/logo/circular/RAS.jpg', color: 0xa970ff, planet: { ring: { a: 1.3, b: 1.8, tilt: 0.7 }, moons: [{ d: 2.05, s: 0.16, v: -0.6, tilt: 0.25 }] }, cats: [['arvr'], ['school'], ['open']] },
  { id: 'wie', theme: ['#e22bcc', '#740f8c'], unit: 'SAG', short: 'WIE', full: 'Women in Engineering', logo: 'assets/logo/circular/WIE.jpg', color: 0xff5fa2, planet: { ring: { a: 1.3, b: 1.65, tilt: 0.25 }, moons: [{ d: 1.9, s: 0.17, v: 0.6, tilt: -0.4 }] }, cats: [['eduweek'], ['school'], ['ieeeday']] },
].map((c) => {
  const hex = '#' + c.color.toString(16).padStart(6, '0');
  return {
    id: c.id, short: c.short, kicker: 'IEEE', title: `${c.short} ${c.unit}`, text: SLOGANS[c.id] || `${c.full}. Our chapter's work, projects and team.`,
    logo: c.logo, color: c.color, hex, theme: c.theme, planet: c.planet,
    ampy: { mood: 'cheer', line: `${c.short} chapter!` },
    categories: LIB(c.id, c.cats), board: BOARD(hex),
  };
});
