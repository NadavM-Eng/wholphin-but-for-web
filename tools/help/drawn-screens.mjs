// The designer's drawn screens for the Help guides (a copy of the GD boards' generator: gen/guides.mjs, with the colours, icons and svg helper of gen/calendar.mjs, 2026-12-09), used by tools/help/shots.mjs for the steps no real screen can show (the TV and the phone camera of guide 3, Hebrew subtitles).
/* eslint-disable no-unused-vars -- the designer's code as it is: helpers of their boards stay unused here */
// Re-copy it from the designer's generator when the boards change (node tools/help/copy-drawings.mjs); the drawings are not edited here.

const M = {
  bg: '#15121C', s1: '#1F1B28', s3: '#25202F', on: '#E8DFF0', sub: '#CCC3D9', sv: '#4A4456', pri: '#D2BCFF', onPri: '#3D008F',
  priC: '#7A28FE', ter: '#A071F8', secC: '#48415B', inv: '#E8DFF0', invOn: '#332E3A', ring: 'rgba(116,27,248,0.75)', err: '#FFB4AB',
  green: '#93DBA4', line: '#3A3446', dim: 'rgba(232,223,240,0.6)',
};
const I = {
  tv: '<rect x="3" y="7" width="18" height="12" rx="1.5"></rect><path d="M8.5 3.5L12 7l3.5-3.5"></path>',
  ticket: '<path d="M3.5 7.5h17v3a1.8 1.8 0 0 0 0 3.6v3h-17v-3a1.8 1.8 0 0 0 0-3.6z"></path><path d="M14.5 8v1.5M14.5 11.3v1.4M14.5 14.5V16"></path>',
  digital: '<rect x="3" y="4" width="18" height="12.5" rx="1.5"></rect><path d="M12 7v6M9.3 10.6L12 13.3l2.7-2.7M8 20.5h8"></path>',
  disc: '<circle cx="12" cy="12" r="9"></circle><circle cx="12" cy="12" r="2.6"></circle><path d="M7.2 9.2a5.6 5.6 0 0 1 2.4-2.4"></path>',
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"></rect><path d="M3.5 10h17M8 3v4M16 3v4"></path><path d="M8 14h2M14 14h2M8 17h2"></path>',
  search: '<circle cx="11" cy="11" r="6.5"></circle><path d="M16 16l4.5 4.5"></path>',
  home: '<path d="M4 11l8-6.5 8 6.5v9h-5.5v-5.5h-5V20H4z"></path>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"></path>',
  film: '<rect x="3" y="5" width="18" height="14" rx="1"></rect><path d="M7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4"></path>',
  compass: '<circle cx="12" cy="12" r="9"></circle><path d="M15.5 8.5l-2 5-5 2 2-5z"></path>',
  gear: '<circle cx="12" cy="12" r="3"></circle><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"></path>',
  music: '<path d="M9 18V5l11-2v13"></path><circle cx="6.5" cy="18" r="2.5"></circle><circle cx="17.5" cy="16" r="2.5"></circle>',
  left: '<path d="M15 5l-7 7 7 7"></path>', right: '<path d="M9 5l7 7-7 7"></path>', down: '<path d="M6 9l6 6 6-6"></path>', up: '<path d="M6 15l6-6 6 6"></path>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"></path>', close: '<path d="M6 6l12 12M18 6L6 18"></path>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"></path>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"></path><circle cx="4" cy="6" r="1"></circle><circle cx="4" cy="12" r="1"></circle><circle cx="4" cy="18" r="1"></circle>',
  poster: '<rect x="3" y="3.5" width="7.5" height="11" rx="1"></rect><rect x="13.5" y="3.5" width="7.5" height="11" rx="1"></rect><path d="M3 18h7.5M13.5 18h7.5M3 21h5M13.5 21h5"></path>',
  grid: '<rect x="3" y="4" width="8" height="6" rx="1"></rect><rect x="13" y="4" width="8" height="6" rx="1"></rect><rect x="3" y="14" width="8" height="6" rx="1"></rect><rect x="13" y="14" width="8" height="6" rx="1"></rect>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"></path><path d="M10 20.5a2 2 0 0 0 4 0"></path>',
  eyeoff: '<path d="M3 3l18 18"></path><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 8.5 4.5 9.5 6-.5.8-1.6 2.2-3.2 3.5M6.6 7.6C4.6 8.9 3.1 10.8 2.5 12c1 1.5 4.5 6 9.5 6 1.5 0 2.9-.4 4.1-1"></path><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"></path>',
  more: '<circle cx="12" cy="5.5" r="1.4"></circle><circle cx="12" cy="12" r="1.4"></circle><circle cx="12" cy="18.5" r="1.4"></circle>',
  info: '<circle cx="12" cy="12" r="9"></circle><path d="M12 11v6M12 7.5v.5"></path>',
  warn: '<path d="M12 3.5l9.5 16.5h-19z"></path><path d="M12 10v4.5M12 17v.5"></path>',
  plug: '<path d="M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0z"></path><path d="M12 17v4"></path>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7"></path><path d="M20 4v5h-5"></path>',
  menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"></path>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"></path>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"></path><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"></path>',
  expand: '<path d="M7 10l5 5 5-5"></path>',
  stack: '<rect x="4" y="8" width="16" height="12" rx="1.5"></rect><path d="M6.5 5h11M9 2.5h6"></path>',
  user: '<circle cx="12" cy="8" r="4"></circle><path d="M4 21c1-4 4.2-6 8-6s7 2 8 6"></path>',
};
const svg = (p, s = 20, w = 1.8, extra = '') => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none${extra}">${p}</svg>`;

let HE = true;
const w = (h, e) => (HE ? h : e);
const F = "font-family:'Roboto',system-ui,sans-serif";

// ---------- icons ----------
const IC = {
  qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"></path><path d="M14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2M16 16h2v2"></path>',
  userPlus: '<circle cx="10" cy="8" r="4"></circle><path d="M2.5 20.5c.9-3.8 3.8-5.8 7.5-5.8 1.6 0 3 .4 4.2 1.1"></path><path d="M18.5 14v6M15.5 17h6"></path>',
  key: '<circle cx="7.5" cy="15.5" r="4"></circle><path d="M10.5 12.5L20 3M16.5 6.5l2.5 2.5M14 9l2 2"></path>',
  tv: '<rect x="3" y="5" width="18" height="12" rx="1.5"></rect><path d="M8 21h8M12 17v4"></path>',
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.2"></rect><path d="M10.5 18.5h3"></path>',
  plusBox: '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"></rect><path d="M12 8v8M8 12h8"></path>',
  play: '<path d="M8 5.5v13l10.5-6.5z"></path>',
  lang: '<path d="M3.5 5.5h9M8 3.5v2M10.8 5.5c-.8 3.6-3.4 6.6-6.8 8"></path><path d="M6 9.5c1.2 1.6 2.7 2.8 4.5 3.6"></path><path d="M12.5 20.5l4-9.5 4 9.5M14 17h5"></path>',
  cc: '<rect x="3" y="5.5" width="18" height="13" rx="2"></rect><path d="M10.5 10.2a2.2 2.2 0 1 0 0 3.6M17 10.2a2.2 2.2 0 1 0 0 3.6"></path>',
  share: '<circle cx="18" cy="5.5" r="2.5"></circle><circle cx="6" cy="12" r="2.5"></circle><circle cx="18" cy="18.5" r="2.5"></circle><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"></path>',
  help: '<circle cx="12" cy="12" r="9"></circle><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.7.3-1 .8-1 1.5v.7"></path><path d="M12 17v.4"></path>',
  pointer: '<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11"></path><path d="M12 10.5V9a1.5 1.5 0 0 1 3 0v2"></path><path d="M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.5a6 6 0 0 1-4.9-2.6L4 14.6a1.5 1.5 0 0 1 2.4-1.8L9 15.5"></path>',
  eye: '<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"></path><circle cx="12" cy="12" r="2.8"></circle>',
  camera: '<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"></path><circle cx="12" cy="13" r="3.5"></circle>',
  heart: I.heart, gear: I.gear, home: I.home, search: I.search, film: I.film, menu: I.menu, check: I.check, close: I.close, clock: '<circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path>',
  back: '<path d="M15 5l-7 7 7 7"></path>', fwd: '<path d="M9 5l7 7-7 7"></path>',
  rew: '<path d="M11 7l-6 5 6 5zM19 7l-6 5 6 5z"></path>', ff: '<path d="M13 7l6 5-6 5zM5 7l6 5-6 5z"></path>', pause: '<path d="M8 5.5v13M16 5.5v13"></path>',
  audio: '<path d="M9 18V6l10-2v12"></path><circle cx="6.5" cy="18" r="2.5"></circle><circle cx="16.5" cy="16" r="2.5"></circle>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path>',
  vol: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"></path><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"></path>',
  prev: '<path d="M6 6v12M18 6l-9 6 9 6z"></path>', next: '<path d="M18 6v12M6 6l9 6-9 6z"></path>',
  more: '<circle cx="12" cy="5.5" r="1.3"></circle><circle cx="12" cy="12" r="1.3"></circle><circle cx="12" cy="18.5" r="1.3"></circle>',
  pip: '<rect x="3" y="5" width="18" height="14" rx="1.5"></rect><rect x="12" y="11.5" width="7" height="5.5" rx="1"></rect>',
};
const ic = (k, s = 20, sw = 1.9) => svg(IC[k], s, sw);
// arrows that point the reading way: "next" points left in Hebrew
const nextIc = (s = 22) => ic(HE ? 'back' : 'fwd', s, 2.2);
const prevIc = (s = 22) => ic(HE ? 'fwd' : 'back', s, 2.2);

// ---------- the highlight: a dimmed screen with one spot lit, a ring and a tap dot ----------
let TGT = '';
const hl = (k) => (k === TGT ? ` data-hl="1" style-hl="1"` : '');
// applied as extra style; every target element calls st(k, baseStyle)
const st = (k, base, r = 12) => {
  if (!k || k !== TGT) return `style="${base}"`;
  return `style="${base};${/position:/.test(base) ? "" : "position:relative;"}z-index:5;border-radius:${r}px;box-shadow:0 0 0 3px ${M.bg},0 0 0 7px #F5D76E,0 0 0 2400px rgba(6,4,10,0.66)"`;
};
const dot = (k) => (k && k === TGT ? `<span aria-hidden="true" style="position:absolute;z-index:6;inset-inline-end:-22px;bottom:-22px;width:34px;height:34px;border-radius:50%;background:rgba(245,215,110,0.35);border:3px solid #F5D76E;display:flex;align-items:center;justify-content:center"><span style="width:10px;height:10px;border-radius:50%;background:#F5D76E"></span></span>` : '');

// ---------- small pieces of the app's screens ----------
const clock = () => `<span style="font-size:16px;line-height:24px;font-weight:500">${w('20:00', '8:00 PM')}</span>`;
const langSw = (k = 'lang') => `<div dir="ltr" style="display:inline-flex;border:1px solid ${M.line};border-radius:8px"><span ${st(HE ? k : '', `height:34px;display:flex;align-items:center;padding:0 12px;font-size:13px;${HE ? '' : `background:${M.secC};border-radius:7px 0 0 7px`}`, 7)}>English${dot(HE ? k : '')}</span><span ${st(HE ? '' : k, `height:34px;display:flex;align-items:center;padding:0 12px;font-size:13px;${HE ? `background:${M.secC};border-radius:0 7px 7px 0` : ''}`, 7)}>עברית${dot(HE ? '' : k)}</span></div>`;
const wordTop = (right = '') => `<div style="display:flex;align-items:center;justify-content:space-between;height:60px;padding:0 16px"><b style="font-size:18px">Wholphin Web</b>${right || langSw()}</div>`;
const appTop = (title, o = {}) => `<div style="display:flex;align-items:center;gap:12px;height:60px;padding:0 12px"><span ${st('menu', `width:44px;height:44px;display:flex;align-items:center;justify-content:center;border-radius:50%`, 22)}>${ic(o.backBtn ? (HE ? 'fwd' : 'back') : 'menu', 24)}${dot('menu')}</span><span style="font-size:20px;line-height:28px">${title}</span><span style="margin-inline-start:auto">${clock()}</span></div>`;
const av = (letter, name, c, k = '', big = 64) => `<div style="display:flex;flex-direction:column;align-items:center;gap:6px;width:96px"><span ${st(k, `width:${big}px;height:${big}px;border-radius:50%;background:${c};display:flex;align-items:center;justify-content:center;font-size:${big * 0.42}px;font-weight:500;color:#fff`, big)}>${letter}${dot(k)}</span><span style="font-size:14px">${name}</span></div>`;
const field = (label, value, k = '', o = {}) => `<div style="display:flex;flex-direction:column;gap:6px"><span style="font-size:13px;color:${M.sub};font-weight:500">${label}</span><div ${st(k, `min-height:${o.h || 48}px;border:1px solid ${o.focus ? M.pri : M.line};border-radius:8px;padding:12px 14px;font-size:15px;display:flex;align-items:${o.h ? 'flex-start' : 'center'};gap:10px;background:${M.bg}`, 8)}>${o.pw ? `<span style="color:${M.sub}">${ic('eye', 18)}</span><span style="letter-spacing:3px">••••••••</span>` : value}${dot(k)}</div>${o.hint ? `<span style="font-size:12px;color:${M.sub}">${o.hint}</span>` : ''}</div>`;
const fill = (label, k = '', icon = '') => `<div ${st(k, `height:48px;border-radius:24px;background:${M.pri};color:${M.onPri};display:flex;align-items:center;justify-content:center;gap:8px;font-size:15px;font-weight:500`, 24)}>${icon}${label}${dot(k)}</div>`;
const outl = (label, k = '', icon = '') => `<div ${st(k, `height:44px;border-radius:22px;border:1px solid ${M.line};display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:0 16px;font-size:14px;font-weight:500`, 22)}>${icon}${label}${dot(k)}</div>`;
const link = (label, k = '') => `<span ${st(k, `display:inline-flex;align-items:center;min-height:36px;padding:0 6px;color:${M.pri};font-size:14px;font-weight:500`, 8)}>${label}${dot(k)}</span>`;
const scr = (h, body) => `<div dir="${HE ? 'rtl' : 'ltr'}" style="width:360px;height:${h}px;background:${M.bg};color:${M.on};${F};font-size:14px;line-height:20px;position:relative;overflow:visible;background:radial-gradient(ellipse 80% 40% at 80% 0%, rgba(122,40,254,0.18), transparent 70%),${M.bg}">${body}</div>`;
const poster = (c1, c2, ww, hh, label = '') => `<div style="width:${ww}px;height:${hh}px;border-radius:8px;background:linear-gradient(160deg,${c1},${c2});flex:none;display:flex;align-items:flex-end;padding:6px;font-size:11px;font-weight:700;color:rgba(255,255,255,0.85)">${label}</div>`;

// a button of the phone player strip (42dp at 360px wide, flat, touch areas meeting; Controller.module.css .phone)
const pbtn = (i, k = '', sw = 2, d = '') => `<span ${d ? `dir="${d}" ` : ''}${st(k, 'width:42px;height:42px;display:flex;align-items:center;justify-content:center', 21)}>${ic(i, 24, sw)}${dot(k)}</span>`;

// ---------- the screens (phone width 360, TV 640×360) ----------
const S = {
  people: () => scr(720, `${wordTop()}<div style="padding:8px 16px;display:flex;flex-direction:column;gap:6px;align-items:center"><span style="font-size:28px;line-height:36px">${w('מי צופה?', 'Who\'s watching?')}</span><span style="color:${M.sub};font-size:13px">Home media · ${w('28 אנשים', '28 people')}</span></div>
<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:18px 8px;padding:18px 12px">${av('S', 'Sam', '#7A28FE')}${av('D', 'Dana', '#2E7D6B')}${av('A', 'Alex', '#B3364A')}${av(w('נ', 'N'), w('נועה', 'Noa'), '#9A5B1E')}${av(w('מ', 'M'), w('מיכל', 'Michal'), '#2C5D8A', 'me')}${av('+', w('חשבון אחר', 'Someone else'), M.s3)}</div>
<div style="display:flex;justify-content:center;gap:10px;padding:26px 12px 0">${outl(w('יצירת חשבון', 'Create account'), 'create', ic('userPlus', 18))}${outl(w('התחברות מהירה', 'Quick Connect'), 'qc', ic('qr', 18))}</div>`),
  password: (help = false) => scr(720, `${wordTop()}<div style="padding:8px 16px;display:flex;flex-direction:column;gap:6px;align-items:center"><span style="font-size:28px;line-height:36px">${w('מי צופה?', 'Who\'s watching?')}</span></div>
<div style="display:flex;justify-content:center;padding:14px">${av(w('מ', 'M'), w('מיכל', 'Michal'), '#2C5D8A', '', 84)}</div>
<div style="margin:0 20px;padding:18px;border-radius:16px;background:${M.s1};display:flex;flex-direction:column;gap:14px">${field(w('הסיסמה של מיכל', 'Michal\'s password'), '', 'pw', { pw: true, focus: true })}
<div style="display:flex;align-items:center;gap:10px;font-size:14px"><span style="width:20px;height:20px;border-radius:4px;background:${M.pri};color:${M.onPri};display:flex;align-items:center;justify-content:center">${ic('check', 14, 3)}</span>${w('להישאר מחובר במכשיר הזה', 'Stay signed in on this device')}</div>
<div style="display:flex;gap:10px"><div style="flex:1">${fill(w('התחברות', 'Sign in'), 'signin')}</div>${outl(w('חזרה', 'Back'))}</div>
<div style="display:flex;justify-content:space-between;align-items:center">${link(w('שכחת סיסמה?', 'Forgot password?'), 'forgot')}${help ? link(w('צריכים עזרה?', 'Need help?'), 'help') : ''}</div></div>`),
  signup: () => scr(720, `${wordTop()}<div style="padding:4px 20px;display:flex;flex-direction:column;gap:14px"><span style="font-size:26px;line-height:34px">${w('בקשת חשבון', 'Ask for an account')}</span><span style="color:${M.sub};font-size:13px">${w('מי שמנהל את Home media קורא כל בקשה. אחרי האישור בוחרים סיסמה.', 'Whoever runs Home media reads every request. Once they say yes, you choose a password.')}</span>
${field(w('שם להתחברות', 'Name to sign in with'), w('מיכל', 'Michal'), 'name', { hint: w('2 עד 32 תווים. אחרים בשרת יראו אותו.', '2 to 32 characters. Others on this server will see it.') })}
${field(w('מי את/ה?', 'Who are you?'), w('מיכל, החברה של נועה מהעבודה', 'Michal, Noa\'s friend from work'), 'who', { h: 84, hint: w('לדוגמה "דנה, האחות של אבי".', 'For example "Dana, Avi\'s sister".') })}
<div style="margin-top:6px">${fill(w('שליחת הבקשה', 'Send request'), 'send')}</div><div style="text-align:center">${link(w('חזרה להתחברות', 'Back to sign in'))}</div></div>`),
  sent: (reset = false) => scr(720, `${wordTop(clock())}<div style="padding:24px 20px;display:flex;flex-direction:column;gap:14px"><span style="color:${M.pri}">${ic('clock', 34)}</span><span style="font-size:26px;line-height:34px">${w('הבקשה נשלחה', 'Request sent')}</span><span style="color:${M.sub}">${reset ? w('הבקשה תיבדק, אולי בשיחת טלפון. התשובה תופיע כאן, במכשיר הזה.', 'Your request will be checked, maybe with a phone call. The answer appears here, on this device.') : w('מיכל, הבקשה ממתינה לאישור. התשובה תופיע בעמוד הזה, במכשיר הזה.', 'Michal, your request is waiting for approval. The answer appears on this page, on this device.')}</span>
<div ${st('wait', `margin-top:8px;padding:16px;border-radius:12px;background:${M.s1};display:flex;flex-direction:column;gap:6px`)}><span style="color:${M.sub};font-size:13px">${reset ? w('בקשת הסיסמה שלך', 'Your password request') : w('בקשת החשבון שלך', 'Your account request')}</span><span style="display:flex;align-items:center;gap:8px;font-size:16px;font-weight:500;color:#F2C46D">${ic('clock', 18)}${w('ממתין לאישור', 'Waiting for approval')}</span><span style="color:${M.sub};font-size:13px">${w('נשלחה לפני 5 דקות', 'Sent 5 minutes ago')}</span>${dot('wait')}</div>
<div style="display:flex;gap:10px;flex-wrap:wrap">${outl(w('ביטול הבקשה', 'Withdraw the request'))}</div></div>`),
  approved: (reset = false) => scr(720, `${wordTop(clock())}<div style="padding:24px 20px;display:flex;flex-direction:column;gap:14px"><span style="color:${M.green}">${ic('check', 34, 2.4)}</span><span style="font-size:26px;line-height:34px">${reset ? w('בחירת סיסמה חדשה', 'Choose a new password') : w('אושרת!', 'You are in!')}</span><span style="color:${M.sub}">${reset ? w('אושר. הסיסמה הישנה כבר לא עובדת.', 'Approved. Your old password no longer works.') : w('בחירת סיסמה עבור מיכל.', 'Choose a password for Michal.')}</span>
<div ${st('pw', 'display:flex;flex-direction:column;gap:14px;padding:4px')}>${field(reset ? w('סיסמה חדשה', 'New password') : w('סיסמה חדשה', 'New password'), '', '', { pw: true })}${field(w('שוב, לאימות', 'Type it again'), '', '', { pw: true })}${dot('pw')}</div>
<span style="color:${M.sub};font-size:12px">${w('כל אורך. אפשר גם להשאיר ריק.', 'Any length. You may also leave it empty.')}</span>
<div>${fill(reset ? w('שמירה והתחברות', 'Save and sign in') : w('שמירה ומתחילים לצפות', 'Save and start watching'), 'save')}</div></div>`),
  resetFirst: () => scr(720, `${wordTop(clock())}<div style="padding:8px 20px;display:flex;flex-direction:column;gap:14px"><span style="font-size:26px;line-height:34px">${w('שכחת את הסיסמה?', 'Forgot your password?')}</span>
<div style="padding:16px;border-radius:12px;background:${M.s1};display:flex;flex-direction:column;gap:10px;opacity:.8"><b style="font-size:15px">${w('התחברות עם הטלפון', 'Sign in with your phone')}</b><span style="color:${M.sub};font-size:13px">${w('אם הטלפון עדיין מחובר, הוא יכול להכניס את המסך הזה.', 'If your phone is still signed in, it can let this screen in.')}</span><div dir="ltr" style="display:flex;gap:6px;justify-content:center">${'482913'.split('').map((d) => `<span style="width:34px;height:42px;border-radius:6px;background:${M.bg};display:flex;align-items:center;justify-content:center;font-size:20px">${d}</span>`).join('')}</div></div>
<span style="color:${M.sub};font-size:14px;margin-top:6px">${w('אין טלפון מחובר?', 'No phone signed in?')}</span><div>${fill(w('בקשת סיסמה חדשה', 'Ask for a new password'), 'ask')}</div><div style="text-align:center">${link(w('חזרה להתחברות', 'Back to sign in'))}</div></div>`),
  resetAsk: () => scr(720, `${wordTop(clock())}<div style="padding:8px 20px;display:flex;flex-direction:column;gap:14px"><span style="font-size:26px;line-height:34px">${w('בקשת סיסמה חדשה', 'Ask for a new password')}</span><span style="color:${M.sub};font-size:13px">${w('מי שמנהל את Home media בודק שזה באמת את/ה. אחר כך בוחרים כאן סיסמה חדשה.', 'Whoever runs Home media checks it is really you. Then you choose a new password here.')}</span>
${field(w('השם שלך', 'Your name'), w('מיכל', 'Michal'))}
${field(w('מי את/ה, ואיך אפשר להשיג אותך?', 'Who are you, and how can they reach you?'), w('מיכל, החברה של נועה. אפשר בוואטסאפ למספר הרגיל', 'Michal, Noa\'s friend. WhatsApp on my usual number'), 'who', { h: 84 })}
<div style="margin-top:6px">${fill(w('שליחה', 'Send'), 'send')}</div></div>`),
  home: () => scr(720, `<div style="height:250px;position:relative;background:linear-gradient(180deg,rgba(21,18,28,0) 40%,${M.bg}),linear-gradient(120deg,#3A2A6E,#14324A 60%,#1C1626)">${appTop('')}<div style="position:absolute;bottom:14px;inset-inline:16px;display:flex;flex-direction:column;gap:4px"><b style="font-size:22px">${w('אורות הנמל', 'Harbor Lights')}</b><span style="color:${M.sub};font-size:13px">${w('עונה 1, פרק 3 · 2026', 'Season 1, episode 3 · 2026')}</span></div></div>
<div style="padding:10px 16px 0;display:flex;flex-direction:column;gap:10px"><span ${st('cwrow', 'font-size:18px;line-height:24px;font-weight:500;padding:2px 4px', 6)}>${w('המשך צפייה', 'Continue watching')}${dot('cwrow')}</span>
<div style="display:flex;gap:10px"><div ${st('cw', 'width:200px;flex:none', 10)}>${poster('#2C5D8A', '#14324A', 200, 112, '')}<div style="height:4px;border-radius:2px;background:${M.sv};margin-top:-4px;position:relative"><div style="width:62%;height:4px;border-radius:2px;background:${M.pri}"></div></div><div style="font-size:13px;margin-top:6px">${w('הנמל בלילה', 'The Harbor at Night')}</div>${dot('cw')}</div><div style="width:200px;flex:none">${poster('#6A3A7A', '#2A1636', 200, 112)}<div style="font-size:13px;margin-top:10px">${w('עמק הנחושת', 'Copper Valley')}</div></div></div>
<span style="font-size:18px;line-height:24px;font-weight:500;margin-top:10px">${w('נוסף לאחרונה בסרטים', 'Recently added in Films')}</span>
<div style="display:flex;gap:10px"><div ${st('film', 'flex:none', 8)}>${poster('#2E7D6B', '#12302A', 104, 156, '')}${dot('film')}</div>${poster('#9A5B1E', '#3A2210', 104, 156)}${poster('#B3364A', '#3A1020', 104, 156)}</div></div>`),
  drawer: () => scr(720, `<div style="position:absolute;inset:0;background:rgba(0,0,0,0.5)"></div><div style="position:absolute;top:0;bottom:0;inset-inline-start:0;width:290px;background:${M.s1};display:flex;flex-direction:column;padding:12px 10px">
<div style="display:flex;align-items:center;gap:12px;padding:8px 10px 14px"><span style="width:40px;height:40px;border-radius:50%;background:#2C5D8A;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:500">${w('מ', 'M')}</span><span style="font-size:16px;font-weight:500">${w('מיכל', 'Michal')}</span></div>
${[['home', w('בית', 'Home')], ['search', w('חיפוש', 'Search')], ['heart', w('מועדפים', 'Favorites')], ['film', w('סרטים', 'Films')], ['tv', w('סדרות', 'Shows')], ['plusBox', w('בקשת תוכן', 'Request content'), 'request']].map(([i, t, k]) => `<div ${st(k || '', 'display:flex;align-items:center;gap:16px;height:52px;padding:0 14px;font-size:16px;border-radius:26px', 26)}>${ic(i, 22)}${t}${dot(k || '')}</div>`).join('')}
<div style="margin-top:auto;display:flex;flex-direction:column">${[['qr', w('התחברות מהירה', 'Quick Connect'), ''], ['help', w('עזרה', 'Help'), 'helpItem'], ['gear', w('הגדרות', 'Settings'), 'settings']].map(([i, t, k]) => `<div ${st(k, 'display:flex;align-items:center;gap:16px;height:52px;padding:0 14px;font-size:16px;border-radius:26px', 26)}>${ic(i, 22)}${t}${dot(k)}</div>`).join('')}</div></div>`),
  detail: () => scr(720, `<div style="height:300px;position:relative;background:linear-gradient(180deg,rgba(21,18,28,0) 45%,${M.bg}),linear-gradient(140deg,#2E7D6B,#12302A 70%)">${appTop('', { backBtn: true })}</div>
<div style="padding:0 16px;margin-top:-60px;position:relative;display:flex;flex-direction:column;gap:8px"><b style="font-size:26px;line-height:32px">${w('אורות הנמל', 'Harbor Lights')}</b><span style="color:${M.sub};font-size:13px">2026 · ${w('שעה 52 דק׳', '1 h 52 min')} · ★ 7.4</span><span style="color:${M.sub};font-size:13px">${w('שומרת מגדלור יוצאת לחפש את אחיה שנעלם בסערה.', 'A lighthouse keeper goes looking for her brother, lost in a storm.')}</span>
<div style="display:flex;gap:10px;align-items:center;margin-top:10px"><span ${st('play', `height:48px;padding:0 22px;border-radius:24px;background:${M.on};color:${M.invOn};display:inline-flex;align-items:center;gap:8px;font-size:16px;font-weight:500`, 24)}>${svg(IC.play, 20, 0).replace('fill="none"', 'fill="currentColor"')}${w('נגן', 'Play')}${dot('play')}</span>${['heart', 'eye', 'film'].map((i) => `<span style="width:44px;height:44px;border-radius:50%;background:${M.sv};display:flex;align-items:center;justify-content:center">${ic(i, 20)}</span>`).join('')}</div></div>`),
  player: (controls = true) => scr(720, `<div style="position:absolute;inset:0;background:#000"></div><div ${st('video', 'position:absolute;top:240px;height:204px;inset-inline:0;background:linear-gradient(120deg,#2E7D6B,#1B3E5A 60%,#0F1A24);display:flex;align-items:flex-end;justify-content:center;padding-bottom:16px', 0)}><span style="font-size:15px;color:#fff;text-shadow:0 1px 3px #000">${w('— מישהו ראה את האור?', '— Did anyone see the light?')}</span>${dot('video')}</div>
${controls ? `<div style="position:absolute;top:0;inset-inline:0;height:64px;display:flex;align-items:center;gap:12px;padding:0 14px;color:#fff">${ic(HE ? 'fwd' : 'back', 24)}<b style="font-size:16px">${w('אורות הנמל', 'Harbor Lights')}</b></div>
<div style="position:absolute;bottom:0;inset-inline:0;padding:48px 8px 12px;background:linear-gradient(rgba(0,0,0,0),rgba(0,0,0,0.78) 45%);display:flex;flex-direction:column;gap:4px;color:#fff"><div dir="ltr" style="display:flex;align-items:center;gap:10px;font-size:12px;padding:0 4px"><span>0:41:08</span><div style="flex:1;height:5px;border-radius:3px;background:rgba(255,255,255,0.3)"><div style="width:36%;height:5px;background:${M.pri};border-radius:3px"></div></div><span>-1:10:52</span></div>
<span style="font-size:12px;line-height:28px;color:rgba(255,255,255,0.75);padding:0 4px">${w('מסתיים ב־21:51', 'Ends at 9:51 PM')}</span>
<div dir="ltr" style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center">${pbtn('vol')}<div style="display:flex">${pbtn('prev')}${pbtn('rew')}${pbtn('pause', '', 2.6)}${pbtn('ff')}${pbtn('next')}</div><div style="display:flex;justify-self:end">${pbtn('full')}${pbtn('more', 'more', 2.6, 'rtl')}</div></div></div>` :`<div style="position:absolute;bottom:40px;inset-inline:0;text-align:center;color:rgba(255,255,255,0.5);font-size:12px">${w('(הכפתורים מוסתרים)', '(buttons hidden)')}</div>`}`),
  // the phone strip's "More" sheet (MoreSheet.tsx): opens at the bottom right, above the strip
  more: () => scr(720, `${S.player(true).replace(/^<div dir="[a-z]+" style="width:360px[^>]*>/, '').replace(/<\/div>$/, '').replace(/data-hl="1"/g, '')}<div style="position:absolute;inset:0;background:rgba(0,0,0,0.35)"></div><div style="position:absolute;right:8px;bottom:64px;width:236px;background:${M.s1};border-radius:16px;padding:8px 0;display:flex;flex-direction:column;box-shadow:0 6px 24px rgba(0,0,0,0.5)">
${[['cc', w('כתוביות', 'Subtitles'), 'moreSubs'], ['audio', w('שמע', 'Audio')], ['gear', w('הגדרות', 'Settings')], ['heart', w('הוספה למועדפים', 'Add to favorites')], ['pip', w('תמונה בתוך תמונה', 'Picture in picture')]].map(([i, t, k]) => `<div ${st(k || '', 'display:flex;align-items:center;gap:16px;height:48px;padding:0 16px;font-size:15px', 10)}>${ic(i, 22)}${t}${dot(k || '')}</div>`).join('')}</div>`),
  subs: () => scr(720,`${S.player(true).replace(/^<div dir="[a-z]+" style="width:360px[^>]*>/, '').replace(/<\/div>$/, '').replace(/data-hl="1"/g, '')}<div style="position:absolute;inset:0;background:rgba(0,0,0,0.45)"></div><div style="position:absolute;bottom:0;inset-inline:0;background:${M.s3};border-radius:20px 20px 0 0;padding:14px 8px 26px;display:flex;flex-direction:column">
<b style="font-size:18px;padding:6px 16px 10px">${w('כתוביות', 'Subtitles')}</b>${[['none', w('ללא', 'None')], ['heb', 'עברית', '', !HE], ['eng', 'English', '', HE], ['forced', w('רק כתוביות מאולצות', 'Only forced subtitles')]].map(([k, t, , on]) => `<div ${st(k, 'display:flex;align-items:center;gap:14px;height:52px;padding:0 16px;font-size:16px;border-radius:12px', 12)}><span style="width:20px;color:${M.pri}">${on ? ic('check', 20, 2.6) : ''}</span>${t}${dot(k)}</div>`).join('')}</div>`),
  settings: () => scr(720, `${appTop(w('הגדרות', 'Settings'), { backBtn: true })}<div style="padding:4px 16px;display:flex;flex-direction:column">
<span style="color:${M.pri};font-size:14px;font-weight:500;padding:12px 4px 6px">${w('ממשק', 'Interface')}</span>
<div ${st('langRow', 'display:flex;flex-direction:column;gap:2px;padding:12px', 12)}><span style="font-size:16px">${w('שפת ממשק המשתמש', 'User interface language')}</span><span style="color:${M.sub};font-size:13px">${HE ? 'עברית' : 'English (United States)'}</span>${dot('langRow')}</div>
${[[w('ערכת נושא', 'Theme'), w('סגול', 'Purple')], [w('גודל הממשק', 'Interface size'), '100%'], [w('שעון', 'Clock'), w('תמיד', 'Always')]].map(([a, b]) => `<div style="display:flex;flex-direction:column;gap:2px;padding:12px"><span style="font-size:16px">${a}</span><span style="color:${M.sub};font-size:13px">${b}</span></div>`).join('')}
<span style="color:${M.pri};font-size:14px;font-weight:500;padding:16px 4px 6px">${w('כתוביות', 'Subtitles')}</span>${[[w('שפה מועדפת לכתוביות', 'Preferred subtitle language'), w('כל שפה', 'Any language')], [w('מצב כתוביות', 'Subtitle mode'), w('ברירת מחדל', 'Default')]].map(([a, b]) => `<div style="display:flex;flex-direction:column;gap:2px;padding:12px"><span style="font-size:16px">${a}</span><span style="color:${M.sub};font-size:13px">${b}</span></div>`).join('')}</div>`),
  langDlg: () => scr(720, `${S.settings().replace(/^<div dir="[a-z]+" style="width:360px[^>]*>/, '').replace(/<\/div>$/, '')}<div style="position:absolute;inset:0;background:rgba(0,0,0,0.55)"></div><div style="position:absolute;top:110px;inset-inline:24px;background:${M.s3};border-radius:24px;padding:18px 10px;display:flex;flex-direction:column">
<b style="font-size:20px;padding:4px 14px 12px">${w('שפת ממשק המשתמש', 'User interface language')}</b>${[['English (United States)', 'English (United States)', 'en'], ['العربية', 'Arabic'], ['Deutsch', 'German'], ['español', 'Spanish'], ['עברית', 'Hebrew', 'he'], ['русский', 'Russian']].map(([a, b, k]) => `<div ${st(k === (HE ? 'en' : 'he') ? 'pick' : '', `display:flex;flex-direction:column;align-items:center;padding:9px 12px;border-radius:12px;${(HE ? k === 'he' : k === 'en') ? `background:${M.secC}` : ''}`, 12)}><span style="font-size:16px">${a}</span><span style="color:${M.sub};font-size:12px">${b}</span>${dot(k === (HE ? 'en' : 'he') ? 'pick' : '')}</div>`).join('')}</div>`),
  request: (o = {}) => scr(720, `${appTop(w('בקשת תוכן', 'Request content'))}<div style="padding:0 16px;display:flex;flex-direction:column;gap:12px">
<div ${st('search', `height:52px;border:2px solid ${o.typed ? M.pri : M.line};border-radius:10px;display:flex;align-items:center;gap:10px;padding:0 14px;font-size:16px`, 10)}>${ic('search', 20)}${o.typed ? w('נמל', 'harbor') : `<span style="color:${M.sub}">${w('חיפוש סרט או סדרה', 'Search for a film or a show')}</span>`}${dot('search')}</div>
${o.typed ? [[w('הנמל בלילה', 'The Harbor at Night'), w('סרט · 2025', 'Film · 2025'), '#3A2A6E', o.done ? 'wait' : 'req'], [w('אורות הנמל', 'Harbor Lights'), w('סדרה · 2026', 'Show · 2026'), '#2E7D6B', 'lib'], [w('מלכי הנמל', 'Harbor Kings'), w('סרט · 2024', 'Film · 2024'), '#9A5B1E', 'req2']].map(([t, m, c, s], i) => `<div style="display:flex;align-items:center;gap:12px;padding:8px 0;border-top:1px solid ${M.line}">${poster(c, '#15121C', 52, 76)}<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><b style="font-size:15px">${t}</b><span style="color:${M.sub};font-size:13px">${m}</span>${s === 'lib' ? `<span style="color:${M.green};font-size:13px">${w('בספרייה שלך', 'In your library')}</span>` : ''}${s === 'wait' ? `<span ${st('waitRow', 'align-self:flex-start;color:#F2C46D;font-size:13px;display:flex;align-items:center;gap:6px;padding:2px 4px', 6)}>${ic('clock', 14)}${w('ממתין לאישור', 'Waiting for approval')}${dot('waitRow')}</span>` : ''}</div>
${s === 'req' || s === 'req2' ? (o.noAccess ? `<span ${st(i === 0 ? 'askAccess' : '', `height:40px;border:1px solid ${M.line};border-radius:20px;display:flex;align-items:center;gap:6px;padding:0 12px;font-size:13px;font-weight:500`, 20)}>${ic('key', 16)}${w('בקשת הרשאה', 'Ask for access')}${dot(i === 0 ? 'askAccess' : '')}</span>` : `<span ${st(i === 0 ? 'req' : '', `height:40px;border:1px solid ${M.line};border-radius:20px;display:flex;align-items:center;padding:0 16px;font-size:14px;font-weight:500`, 20)}>${w('בקשה', 'Request')}${dot(i === 0 ? 'req' : '')}</span>`) : s === 'lib' ? `<span style="height:40px;border:1px solid ${M.line};border-radius:20px;display:flex;align-items:center;padding:0 14px;font-size:14px">${w('ניגון', 'Play')}</span>` : ''}</div>`).join('') : ''}</div>`),
  qcPhone: () => scr(720, `${wordTop(clock())}<div style="padding:16px 20px;display:flex;flex-direction:column;gap:14px"><span style="font-size:24px;line-height:32px">${w('התחברות מהירה', 'Quick Connect')}</span><span style="font-size:17px;line-height:26px">${w('לחבר את "דפדפן Chrome בטלוויזיה" בשמך?', 'Sign in "Chrome on a TV" as you?')}</span>
<span style="color:${M.green};display:flex;align-items:center;gap:6px;font-size:14px">${ic('check', 16, 2.4)}${w('ברשת הביתית שלך', 'On your home network')}</span><span style="color:${M.sub};font-size:13px">${w('כדאי לוודא שהקוד הזה מופיע על המסך ההוא:', 'Check that this code is on that screen:')}</span>
<div dir="ltr" style="display:flex;gap:6px;justify-content:center">${'673285'.split('').map((d, i) => `<span style="width:38px;height:46px;border-radius:6px;background:${M.s1};display:flex;align-items:center;justify-content:center;font-size:22px;${i === 3 ? 'margin-left:10px' : ''}">${d}</span>`).join('')}</div>
<div style="margin-top:8px">${fill(w('אישור', 'Approve'), 'connect')}</div><div style="text-align:center">${link(w('לא עכשיו', 'Not now'))}</div></div>`),
  camera: () => scr(720, `<div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 40%,#3a3640,#0c0b0e 75%)"></div><div style="position:absolute;top:150px;left:60px;width:240px;height:240px;border-radius:12px;background:#f4f4f4;padding:18px">${qrArt(204)}</div>
<div ${st('aim', 'position:absolute;top:138px;left:48px;width:264px;height:264px;border:3px solid rgba(255,255,255,0.5);border-radius:18px', 18)}>${dot('aim')}</div>
<div style="position:absolute;top:440px;left:0;right:0;display:flex;justify-content:center"><span ${st('chip', 'height:44px;border-radius:22px;background:#F5D76E;color:#1d1a10;display:inline-flex;align-items:center;gap:8px;padding:0 18px;font-size:15px;font-weight:500', 22)}>${ic('qr', 18)}media.example.com${dot('chip')}</span></div>
<div style="position:absolute;bottom:40px;left:0;right:0;display:flex;justify-content:center"><span style="width:70px;height:70px;border-radius:50%;border:4px solid #fff"></span></div>`),
};
// a QR-like pattern (not a real code)
function qrArt(sz) {
  const n = 21; const c = sz / n; let r = '';
  const fin = (x, y) => `<rect x="${x * c}" y="${y * c}" width="${7 * c}" height="${7 * c}" fill="#111"/><rect x="${(x + 1) * c}" y="${(y + 1) * c}" width="${5 * c}" height="${5 * c}" fill="#f4f4f4"/><rect x="${(x + 2) * c}" y="${(y + 2) * c}" width="${3 * c}" height="${3 * c}" fill="#111"/>`;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if ((x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)) continue; if (((x * 7 + y * 13 + x * y) % 5) < 2) r += `<rect x="${x * c}" y="${y * c}" width="${c}" height="${c}" fill="#111"/>`; }
  return `<svg width="${sz}" height="${sz}" viewBox="0 0 ${sz} ${sz}" aria-hidden="true">${r}${fin(0, 0)}${fin(14, 0)}${fin(0, 14)}</svg>`;
}
// TV screens, 640×360
const tv = (body) => `<div dir="${HE ? 'rtl' : 'ltr'}" style="width:640px;height:360px;background:radial-gradient(ellipse 70% 50% at 80% 0%, rgba(122,40,254,0.2), transparent 70%),${M.bg};color:${M.on};${F};position:relative;overflow:visible">${body}</div>`;
const TV = {
  people: () => tv(`<div style="display:flex;justify-content:space-between;align-items:center;padding:16px 24px"><b style="font-size:16px">Wholphin Web</b>${clock()}</div><div style="text-align:center;font-size:26px;margin-top:6px">${w('מי צופה?', 'Who\'s watching?')}</div>
<div style="display:flex;justify-content:center;gap:4px;margin-top:22px">${av('S', 'Sam', '#7A28FE')}${av('D', 'Dana', '#2E7D6B')}${av('A', 'Alex', '#B3364A')}${av(w('מ', 'M'), w('מיכל', 'Michal'), '#2C5D8A')}${av('+', w('חשבון אחר', 'Someone else'), M.s3)}</div>
<div style="display:flex;justify-content:center;gap:12px;margin-top:30px">${outl(w('יצירת חשבון', 'Create account'), '', ic('userPlus', 18))}${outl(w('התחברות מהירה', 'Quick Connect'), 'tvqc', ic('qr', 18))}</div>`),
  qc: () => tv(`<div style="position:absolute;inset:0;background:rgba(0,0,0,0.5)"></div><div style="position:absolute;top:18px;left:190px;width:260px;height:324px;border-radius:16px;background:${M.s3};display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px"><b style="font-size:16px">${w('התחברות מהירה', 'Quick Connect')}</b>
<div ${st('qr', 'background:#f4f4f4;border-radius:8px;padding:10px', 10)}>${qrArt(150)}${dot('qr')}</div><span style="font-size:12px;text-align:center">${w('סורקים בטלפון שכבר מחובר.', 'Scan with a phone that\'s signed in.')}</span><span style="font-size:11px;color:${M.sub}">${w('או מקלידים קוד', 'or type a code')}</span><div dir="ltr" style="display:flex;gap:4px">${'673285'.split('').map((d, i) => `<span style="width:24px;height:30px;border-radius:4px;background:${M.s1};display:flex;align-items:center;justify-content:center;font-size:15px;${i === 3 ? 'margin-left:6px' : ''}">${d}</span>`).join('')}</div></div>`),
  home: () => tv(`<div style="height:170px;background:linear-gradient(180deg,rgba(21,18,28,0) 40%,${M.bg}),linear-gradient(120deg,#3A2A6E,#14324A 60%,#1C1626);padding:18px 26px;display:flex;flex-direction:column;justify-content:flex-end"><b style="font-size:22px">${w('אורות הנמל', 'Harbor Lights')}</b></div>
<div style="padding:8px 26px;display:flex;flex-direction:column;gap:8px"><span style="font-size:15px;font-weight:500">${w('המשך צפייה', 'Continue watching')}</span><div style="display:flex;gap:10px">${poster('#2C5D8A', '#14324A', 140, 80)}${poster('#6A3A7A', '#2A1636', 140, 80)}${poster('#2E7D6B', '#12302A', 140, 80)}${poster('#9A5B1E', '#3A2210', 140, 80)}</div></div>
<div ${st('signedin', `position:absolute;top:18px;inset-inline-end:24px;display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:20px;background:#22352A;color:${M.green};font-size:14px`, 20)}>${ic('check', 16, 2.4)}${w('מחובר/ת בתור מיכל', 'Signed in as Michal')}</div>`),
};

// ---------- the guides: one action per step ----------
const flip = (fn) => () => { HE = !HE; try { return fn(); } finally { HE = !HE; } };
// each step: [screen(), target key, Hebrew sentence, English sentence, scroll y, device ('phone'|'tv'), show-me possible]
const GUIDES = [
  { id: 1, icon: 'userPlus', t: ['יצירת חשבון', 'Create an account'], steps: [
    [() => S.people(), 'create', 'לוחצים על "יצירת חשבון".', 'Tap "Create account".', 260, 'phone', true],
    [() => S.signup(), 'name', 'כותבים שם. בשם הזה תיכנסו.', 'Type a name. You will sign in with it.', 80, 'phone', true],
    [() => S.signup(), 'who', 'כותבים מי אתם, כדי שידעו שזה אתם.', 'Say who you are, so they know it is you.', 180, 'phone', true],
    [() => S.signup(), 'send', 'לוחצים על "שליחת הבקשה".', 'Tap "Send request".', 260, 'phone', true],
    [() => S.sent(), 'wait', 'מחכים לאישור. התשובה תופיע כאן.', 'Wait for a yes. The answer shows up here.', 60, 'phone', false],
    [() => S.approved(), 'pw', 'אושר! כותבים סיסמה פעמיים.', 'Approved! Type a password twice.', 60, 'phone', false],
    [() => S.approved(), 'save', 'לוחצים על "שמירה ומתחילים לצפות".', 'Tap "Save and start watching".', 160, 'phone', false],
  ] },
  { id: 2, icon: 'key', t: ['שכחתי את הסיסמה', 'I forgot my password'], steps: [
    [() => S.people(), 'me', 'לוחצים על השם שלכם.', 'Tap your name.', 150, 'phone', true],
    [() => S.password(), 'forgot', 'לוחצים על "שכחת סיסמה?".', 'Tap "Forgot password?".', 230, 'phone', true],
    [() => S.resetFirst(), 'ask', 'לוחצים על "בקשת סיסמה חדשה".', 'Tap "Ask for a new password".', 190, 'phone', true],
    [() => S.resetAsk(), 'who', 'כותבים מי אתם ואיך להשיג אתכם.', 'Say who you are and how to reach you.', 160, 'phone', true],
    [() => S.resetAsk(), 'send', 'לוחצים על "שליחה".', 'Tap "Send".', 260, 'phone', true],
    [() => S.sent(true), 'wait', 'מחכים. אולי יתקשרו אליכם לבדוק.', 'Wait. They may call you to check.', 60, 'phone', false],
    [() => S.approved(true), 'pw', 'אושר! כותבים סיסמה חדשה פעמיים.', 'Approved! Type a new password twice.', 60, 'phone', false],
    [() => S.approved(true), 'save', 'לוחצים על "שמירה והתחברות".', 'Tap "Save and sign in".', 160, 'phone', false],
  ] },
  { id: 3, icon: 'tv', t: ['כניסה בטלוויזיה עם הטלפון', 'Sign in on the TV with your phone'], steps: [
    [() => TV.people(), 'tvqc', 'בוחרים "התחברות מהירה".', 'Choose "Quick Connect".', 0, 'tv', false, [260, 290, 1]],
    [() => TV.qc(), 'qr', 'מופיע ריבוע מנוקד. משאירים אותו פתוח.', 'A dotted square appears. Leave it open.', 0, 'tv', false, [320, 120]],
    [() => S.camera(), 'aim', 'פותחים את המצלמה ומכוונים לריבוע.', 'Open the camera and point it at the square.', 100, 'phone', false],
    [() => S.camera(), 'chip', 'לוחצים על הקישור שמופיע.', 'Tap the link that appears.', 160, 'phone', false],
    [() => S.qcPhone(), 'connect', 'לוחצים על "אישור".', 'Tap "Approve".', 70, 'phone', false],
    [() => TV.home(), 'signedin', 'זהו. הטלוויזיה נכנסת לבד.', 'That\'s it. The TV signs in by itself.', 0, 'tv', false, [150, 80, 1]],
  ] },
  { id: 4, icon: 'plusBox', t: ['בקשת סרט או סדרה', 'Ask for a film or a show'], steps: [
    [() => S.home(), 'menu', 'לוחצים על שלושת הקווים.', 'Tap the three lines.', 0, 'phone', true],
    [() => S.drawer(), 'request', 'לוחצים על "בקשת תוכן".', 'Tap "Request content".', 150, 'phone', true],
    [() => S.request({ typed: true }), 'search', 'כותבים את השם של הסרט או הסדרה.', 'Type the name of the film or show.', 0, 'phone', true],
    [() => S.request({ typed: true }), 'req', 'לוחצים על "בקשה".', 'Tap "Request".', 0, 'phone', true],
    [() => S.request({ typed: true, done: true }), 'waitRow', 'זהו. כשהוא יגיע, הוא יופיע בדף הבית.', 'That\'s it. When it arrives, it shows up on Home.', 0, 'phone', false],
  ], alt: { after: 4, label: ['4 · רק בפעם הראשונה', '4 · only the first time'], step: [() => S.request({ typed: true, noAccess: true }), 'askAccess', 'רואים "בקשת הרשאה"? לוחצים פעם אחת ומחכים לאישור.', 'See "Ask for access"? Tap it once and wait for a yes.', 0, 'phone', true] } },
  { id: 5, icon: 'play', t: ['צפייה וכתוביות', 'Watching and subtitles'], steps: [
    [() => S.home(), 'film', 'לוחצים על סרט.', 'Tap a film.', 260, 'phone', true],
    [() => S.detail(), 'play', 'לוחצים על "נגן".', 'Tap "Play".', 160, 'phone', true],
    [() => S.player(false), 'video', 'נוגעים פעם אחת בסרט. מופיעים כפתורים.', 'Touch the video once. Buttons appear.', 180, 'phone', true],
    [() => S.player(true), 'more', 'לוחצים על שלוש הנקודות, למטה בצד ימין.', 'Tap the three dots at the bottom right.', 320, 'phone', true],
    [() => S.more(), 'moreSubs', 'לוחצים על "כתוביות".', 'Tap "Subtitles".', 320, 'phone', true],
    [() => S.subs(), 'heb', 'בוחרים "עברית".', 'Choose "English".', 320, 'phone', true],
    [() => S.subs(), 'none', 'לכבות כתוביות? בוחרים "ללא".', 'Subtitles off? Choose "None".', 320, 'phone', true],
    [() => S.home(), 'cw', 'בפעם הבאה: הסרט מחכה ב"המשך צפייה".', 'Next time: the film waits in "Continue watching".', 120, 'phone', true],
  ] },
  // the person still sees the app in the other language, so the pictures show it and the sentences quote its labels
  { id: 6, icon: 'lang', t: ['החלפת שפה', 'Change the language'], steps: [
    [flip(() => S.home()), 'menu', 'לוחצים על שלושת הקווים.', 'Tap the three lines.', 0, 'phone', true],
    [flip(() => S.drawer()), 'settings', 'לוחצים על <bdi>"Settings"</bdi> (הגדרות).', 'Tap <bdi>"הגדרות"</bdi> (Settings).', 320, 'phone', true],
    [flip(() => S.settings()), 'langRow', 'לוחצים על <bdi>"User interface language"</bdi> (שפה).', 'Tap <bdi>"שפת ממשק המשתמש"</bdi> (language).', 0, 'phone', true],
    [flip(() => S.langDlg()), 'pick', 'בוחרים "עברית".', 'Choose "English".', 120, 'phone', true],
  ], alt: { after: 0, label: ['לפני הכניסה', 'Before you sign in'], step: [flip(() => S.people()), 'lang', 'עוד לא נכנסתם? לוחצים על "עברית" למעלה.', 'Not signed in yet? Tap "English" at the top.', 0, 'phone', true] } },
];
// English guides pick English where the Hebrew ones pick Hebrew
const pickTarget = (g, k) => (!HE && k === 'heb' ? 'eng' : k);

// ---------- the step card (phone: the whole screen) ----------
const PIC_W = 328; const PIC_H = 392;
function picture(step) {
  const [fn, k, , , y, dev] = step;
  TGT = k; const html = fn(); TGT = '';
  if (dev === 'tv') {
    // the whole TV small (where), then a large crop of the spot (what)
    const tw = PIC_W - 8; const sc = tw / 640; const th = Math.round(360 * sc);
    const [cx0, cy, mir] = step[7] || [320, 180]; const cx = mir && !HE ? 640 - cx0 : cx0; const zh = PIC_H - th - 8 - 16; const zs = 1.05;
    const zx = Math.max(0, Math.min(640 - PIC_W / zs, cx - PIC_W / zs / 2)); const zy = Math.max(0, Math.min(360 - zh / zs, cy - zh / zs / 2));
    return `<div style="width:${PIC_W}px;height:${PIC_H}px;display:flex;flex-direction:column;gap:8px"><div style="display:flex;flex-direction:column;align-items:center"><div style="width:${tw}px;height:${th}px;position:relative;overflow:hidden;border:4px solid #000;border-radius:6px;box-sizing:content-box"><div dir="${HE ? 'rtl' : 'ltr'}" style="position:absolute;top:0;left:0;transform-origin:0 0;transform:scale(${sc.toFixed(4)})">${html}</div><div style="position:absolute;z-index:9;left:${(zx * sc).toFixed(1)}px;top:${(zy * sc).toFixed(1)}px;width:${((PIC_W / zs) * sc).toFixed(1)}px;height:${((zh / zs) * sc).toFixed(1)}px;border:2px dashed rgba(255,255,255,0.7);border-radius:4px"></div></div><div style="width:70px;height:8px;background:#000;border-radius:0 0 5px 5px"></div></div>
<div style="width:${PIC_W}px;height:${zh}px;border-radius:14px;border:1px solid ${M.line};position:relative;overflow:hidden;background:${M.bg}"><div dir="${HE ? 'rtl' : 'ltr'}" style="position:absolute;top:0;left:0;transform-origin:0 0;transform:scale(${zs}) translate(-${zx.toFixed(1)}px,-${zy.toFixed(1)}px)">${html}</div></div></div>`;
  }
  const sc = PIC_W / 360;
  return `<div style="width:${PIC_W}px;height:${PIC_H}px;border-radius:16px;border:1px solid ${M.line};position:relative;overflow:hidden;background:${M.bg}"><div dir="${HE ? 'rtl' : 'ltr'}" style="position:absolute;top:0;left:0;transform-origin:0 0;transform:scale(${sc.toFixed(4)}) translateY(-${y}px)">${html}</div></div>`;
}
const devChip = (dev) => `<span style="align-self:flex-start;display:inline-flex;align-items:center;gap:8px;height:34px;padding:0 14px;border-radius:17px;background:${dev === 'tv' ? 'rgba(116,185,255,0.16)' : 'rgba(210,188,255,0.14)'};color:${dev === 'tv' ? '#9CCBFF' : M.pri};font-size:16px;font-weight:500">${ic(dev, 18)}${dev === 'tv' ? w('בטלוויזיה', 'On the TV') : w('בטלפון', 'On your phone')}</span>`;
const bigBtn = (label, kind, icon = '', icAfter = '') => `<button type="button" style="flex:${kind === 'main' ? 2 : 1};height:60px;border-radius:30px;${kind === 'main' ? `background:${M.pri};color:${M.onPri}` : `border:2px solid ${M.line};color:${M.on}`};display:flex;align-items:center;justify-content:center;gap:8px;font-size:20px;font-weight:500;${F}">${icon}${label}${icAfter}</button>`;
function card(g, i, n, step, o = {}) {
  const dev = step[5]; const last = i === n; const showTv = g.id === 3;
  const sentence = HE ? step[2] : step[3];
  const segs = Array.from({ length: n }, (_, j) => `<span style="flex:1;height:6px;border-radius:3px;background:${j < i ? M.pri : M.sv}"></span>`).join('');
  return `<div dir="${HE ? 'rtl' : 'ltr'}" style="width:360px;height:${o.h || 780}px;background:${M.bg};color:${M.on};${F};display:flex;flex-direction:column;padding:0 16px 20px;gap:12px;position:relative;border-radius:${o.r ?? 0}px;overflow:hidden">
<div style="display:flex;align-items:center;gap:8px;height:60px"><b style="font-size:18px;line-height:24px;flex:1;min-width:0">${HE ? g.t[0] : g.t[1]}</b><span style="width:48px;height:48px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:${M.s1}" aria-label="${w('סגירה', 'Close')}">${ic('close', 24, 2.2)}</span></div>
<div style="display:flex;flex-direction:column;gap:8px"><span style="font-size:17px;font-weight:500">${o.altLabel || w(`שלב ${i} מתוך ${n}`, `Step ${i} of ${n}`)}</span><div style="display:flex;gap:4px">${segs}</div></div>
${showTv ? devChip(dev) : ''}
${picture(step)}
<p style="margin:2px 0 0;font-size:24px;line-height:32px;font-weight:500;min-height:64px">${sentence}</p>
<div style="margin-top:auto;display:flex;flex-direction:column;gap:10px">${step[6] ? `<button type="button" style="align-self:center;display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 16px;border-radius:22px;color:${M.pri};font-size:17px;font-weight:500;${F}">${ic('pointer', 22)}${w('להראות לי איפה', 'Show me where')}</button>` : ''}
<div style="display:flex;gap:10px">${i > 1 ? bigBtn(w('הקודם', 'Back'), 'sec', prevIc()) : ''}${last ? bigBtn(w('סיום', 'Done'), 'main', ic('check', 24, 2.6)) : bigBtn(w('הבא', 'Next'), 'main', '', nextIc())}</div></div></div>`;
}


/** The step picture of guide n (1-based), step i (0-based, or "alt" for the extra card), drawn in Hebrew or English: 328 x 392 HTML with the spot lit. */
export function drawnPicture(n, i, he) {
  HE = he
  const g = GUIDES.find((x) => x.id === n)
  const s = i === 'alt' ? g.alt.step : g.steps[i]
  const step = he ? s : [s[0], pickTarget(g, s[1]), ...s.slice(2)]
  return picture(step)
}

export { M as DRAWN_COLOURS, PIC_W, PIC_H }
