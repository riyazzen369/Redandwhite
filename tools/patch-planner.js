// one-off patch: end-of-tour buttons + design planner wiring. Run from the project root.
const fs = require('fs');

// ---- build.mjs: pop actions + planner script
let b = fs.readFileSync('build.mjs', 'utf8');
const repB = (a, c) => { if (!b.includes(a)) throw new Error('build.mjs missing: ' + a.slice(0, 70)); b = b.replace(a, () => c); };
repB(`<a class="btn btn-ghost" id="pop-build" href="contact.html#book">Create your own interior design with us</a></div>`,
     `<a class="btn btn-ghost" id="pop-book" href="contact.html#book" hidden>Book a free consultation</a><button class="btn btn-ghost" id="pop-build" type="button">Create your own interior design with us</button></div>`);
repB(`extraScripts: ['player.js', 'module:lobby3d.js']`, `extraScripts: ['player.js', 'planner.js', 'module:lobby3d.js']`);
fs.writeFileSync('build.mjs', b);

// ---- lobby3d.js: show/hide the buttons per mode, open the planner, come back to the pop-up afterwards
let j = fs.readFileSync('assets/js/lobby3d.js', 'utf8');
const repJ = (a, c) => { if (!j.includes(a)) throw new Error('lobby3d.js missing: ' + a.slice(0, 70)); j = j.replace(a, () => c); };
repJ(`    popReview.textContent = mode === 'end' ? '↺ Explore the vault again' : '▶ Explore the design vault (6 designs)';`,
     `    popReview.textContent = mode === 'end' ? '↺ Explore the vault again' : '▶ Explore the design vault (6 designs)';
    const pBook = $('pop-book'), pBuild = $('pop-build');
    if (pBook) pBook.hidden = mode !== 'end';
    if (pBuild) pBuild.textContent = mode === 'end' ? 'Create your own interior design now' : 'Create your own interior design with us';`);
repJ(`  popReview.addEventListener('click', startReview);`, `  popReview.addEventListener('click', startReview);
  const popBuildBtn = $('pop-build');
  if (popBuildBtn) popBuildBtn.addEventListener('click', () => { const m = pop.dataset.mode || 'start'; hidePop(); if (window.RWPlanner) window.RWPlanner.open({ onClose: () => showPop(m) }); else location.href = 'contact.html#book'; });`);
fs.writeFileSync('assets/js/lobby3d.js', j);

// ---- css
let c = fs.readFileSync('assets/css/style.css', 'utf8');
c += `
/* =====================================================================
   DESIGN PLANNER (the "create your own interior design" questionnaire)
   ===================================================================== */
.btn[hidden]{display:none}
.planner{position:fixed;inset:0;z-index:70;background:radial-gradient(120% 90% at 50% 0%,#5b0f1b 0%,#2a0810 60%,#12040a 100%);display:flex;align-items:stretch;justify-content:center;padding:0}
.planner[hidden]{display:none}
html.pl-open,html.pl-open body{overflow:hidden}
.pl-card{width:min(100%,600px);height:100%;display:flex;flex-direction:column;background:linear-gradient(#fffaf0,#f6ead6);color:#2B2926;box-shadow:0 0 60px rgba(0,0,0,.5)}
.pl-top{display:flex;align-items:center;gap:10px;padding:max(10px,env(safe-area-inset-top)) 12px 10px;border-bottom:1px solid rgba(142,27,36,.18);background:#fffaf0}
.pl-back,.pl-x{width:48px;height:48px;flex:0 0 48px;border-radius:50%;border:1px solid rgba(142,27,36,.35);background:#fff;color:#8e1b24;font-size:24px;line-height:1;cursor:pointer}
.pl-prog{flex:1;min-width:0}
.pl-step{display:block;font:700 12px/1 var(--display);letter-spacing:.14em;text-transform:uppercase;color:#8e1b24;margin-bottom:7px}
.pl-bar{height:6px;border-radius:6px;background:rgba(142,27,36,.14);overflow:hidden}
.pl-bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#8e1b24,#d4a23a);transition:width .35s}
.pl-body{flex:1;overflow:auto;padding:18px 16px 12px;outline:none;-webkit-overflow-scrolling:touch}
.pl-q{font:600 26px/1.2 var(--display);margin:4px 0 8px;color:#2B2926}
.pl-hint{margin:0 0 14px;font:400 15px/1.45 var(--display);color:#5a4b46}
.pl-opts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px;margin-top:12px}
.pl-opts.has-sub{grid-template-columns:1fr}
.pl-opt{display:flex;flex-direction:column;align-items:flex-start;gap:3px;text-align:left;min-height:56px;padding:12px 16px;border-radius:16px;border:1.5px solid rgba(142,27,36,.28);background:#fff;color:#2B2926;font:inherit;cursor:pointer;transition:border-color .15s,background .15s,transform .15s}
.pl-opt b{font:600 17px/1.25 var(--display)}
.pl-opt small{font:400 14px/1.3 var(--display);color:#6a5a54}
.pl-opt.on{border-color:#8e1b24;background:#fdeaea;box-shadow:0 0 0 2px rgba(142,27,36,.25) inset}
.pl-opt:active{transform:scale(.985)}
.pl-gl{margin:18px 0 0;font:700 13px/1 var(--display);letter-spacing:.12em;text-transform:uppercase;color:#8e1b24}
.pl-f{display:block;margin-top:14px;font:600 14px/1.3 var(--display);color:#3a2f2b}
.pl-f.req::after{content:" *";color:#8e1b24}
.pl-f input,.pl-f textarea{display:block;width:100%;margin-top:6px;min-height:52px;padding:12px 14px;border-radius:14px;border:1.5px solid rgba(142,27,36,.3);background:#fff;color:#2B2926;font:500 17px/1.3 var(--display)}
.pl-f textarea{min-height:92px;resize:vertical}
.pl-f input:focus,.pl-f textarea:focus{outline:none;border-color:#8e1b24;box-shadow:0 0 0 3px rgba(142,27,36,.2)}
.pl-size{display:flex;align-items:flex-end;gap:10px}.pl-size .pl-f{flex:1;margin-top:6px}.pl-times{font:600 24px/52px var(--display);color:#8e1b24;padding-bottom:0}
.pl-total{margin:14px 0 0;font:500 16px/1.3 var(--display);padding:12px 14px;border-radius:14px;background:#fff3d8;border:1px solid rgba(212,162,58,.55)}
.pl-total strong{font-size:20px;color:#8e1b24}
.pl-skip{display:block;margin:16px auto 6px;background:none;border:0;color:#8e1b24;font:600 15px/1 var(--display);text-decoration:underline;min-height:44px;cursor:pointer}
.pl-fine{margin:12px 0 0;font:400 13px/1.4 var(--display);color:#6a5a54}
.pl-foot{padding:10px 16px max(14px,env(safe-area-inset-bottom));border-top:1px solid rgba(142,27,36,.14);background:#fffaf0}
.pl-foot:empty{display:none}
.pl-foot .btn{width:100%;min-height:54px;font-size:17px}
.pl-foot .btn:disabled{opacity:.45;cursor:not-allowed}
.pl-sum{white-space:pre-wrap;font:500 14.5px/1.55 var(--display);background:#fff;border:1px solid rgba(142,27,36,.22);border-radius:14px;padding:14px;margin:8px 0 14px}
.pl-send{display:flex;flex-direction:column;gap:10px}.pl-send .btn{width:100%;min-height:54px;font-size:16px;text-align:center}
@media(orientation:portrait){
  .pl-card{width:100%}
  .pl-q{font-size:max(24px,6.4vw)}
  .pl-hint{font-size:max(15px,3.9vw)}
  .pl-opt{min-height:max(56px,14vw);padding:3vw 4vw;border-radius:4vw}
  .pl-opt b{font-size:max(17px,4.6vw)}.pl-opt small{font-size:max(14px,3.6vw)}
  .pl-f{font-size:max(14px,3.6vw)}.pl-f input,.pl-f textarea{min-height:max(52px,13vw);font-size:max(17px,4.4vw);border-radius:3.6vw}
  .pl-total{font-size:max(16px,4vw)}.pl-total strong{font-size:max(20px,5vw)}
  .pl-step{font-size:max(12px,3vw)}
  .pl-foot .btn,.pl-send .btn{min-height:max(54px,13.5vw);font-size:max(16px,4.2vw)}
  .pl-sum{font-size:max(14px,3.6vw)}
  .pl-back,.pl-x{width:max(48px,11.5vw);height:max(48px,11.5vw);flex-basis:max(48px,11.5vw)}
}
`;
fs.writeFileSync('assets/css/style.css', c);
console.log('patched');
