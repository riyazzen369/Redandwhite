// one-off patch: "Watch Layla's welcome film" button in the tablet pop-up + a full-screen player. Run from the project root.
const fs = require('fs');
let b = fs.readFileSync('build.mjs', 'utf8');
const repB = (a, c) => { if (!b.includes(a)) throw new Error('build.mjs missing: ' + a.slice(0, 60)); b = b.replace(a, () => c); };
repB(`<button class="pop-look" id="pop-look" type="button">I will look around myself</button></div></div></div>`,
     `<button class="pop-film" id="pop-film" type="button">&#9654; Watch Layla&rsquo;s welcome film</button><button class="pop-look" id="pop-look" type="button">I will look around myself</button></div></div></div>
  <div class="film" id="film" hidden role="dialog" aria-modal="true" aria-label="Layla's welcome film"><button class="film-x" id="film-x" type="button" aria-label="Close the film">&times;</button><video id="filmv" playsinline controls preload="none" poster="assets/img/layla-film-poster.jpg"></video></div>`);
fs.writeFileSync('build.mjs', b);

let j = fs.readFileSync('assets/js/lobby3d.js', 'utf8');
const repJ = (a, c) => { if (!j.includes(a)) throw new Error('lobby3d.js missing: ' + a.slice(0, 60)); j = j.replace(a, () => c); };
repJ(`  popReview.addEventListener('click', startReview);`, `  popReview.addEventListener('click', startReview);
  // Layla's welcome film (the studio's own clip): a full-screen player that loads only when asked for
  const film = $('film'), filmv = $('filmv'), filmBtn = $('pop-film');
  function openFilm() { if (!film) return; hidePop(); film.hidden = false; if (!filmv.src) filmv.src = base + 'assets/media/layla-welcome.mp4?v=1'; filmv.currentTime = 0; const p = filmv.play(); if (p && p.catch) p.catch(() => {}); }
  function closeFilm() { if (!film || film.hidden) return; filmv.pause(); film.hidden = true; showPop(pop.dataset.mode || 'start'); }
  if (filmBtn) filmBtn.addEventListener('click', openFilm);
  if ($('film-x')) $('film-x').addEventListener('click', closeFilm);
  if (filmv) filmv.addEventListener('ended', closeFilm);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeFilm(); });`);
fs.writeFileSync('assets/js/lobby3d.js', j);

let c = fs.readFileSync('assets/css/style.css', 'utf8');
c += `
/* =====================================================================
   LAYLA'S WELCOME FILM: full-screen player opened from the tablet pop-up
   ===================================================================== */
.pop-film{margin:6px auto 0;display:block;background:none;border:0;color:var(--accent);font:600 13px/1 var(--display);letter-spacing:.04em;cursor:pointer;min-height:40px;text-decoration:none}
.film{position:fixed;inset:0;z-index:60;background:rgba(14,3,6,.94);display:flex;align-items:center;justify-content:center;padding:16px}
.film[hidden]{display:none}
.film video{max-height:92vh;max-width:min(94vw,520px);width:auto;height:auto;border-radius:14px;background:#000;box-shadow:0 20px 60px rgba(0,0,0,.6)}
.film-x{position:absolute;top:max(12px,env(safe-area-inset-top));right:14px;width:48px;height:48px;border-radius:50%;border:1px solid rgba(255,246,228,.5);background:rgba(20,5,9,.7);color:#FFF6E4;font-size:30px;line-height:1;cursor:pointer;z-index:2}
@media(orientation:portrait){
  .pop-film{font-size:max(13px,3.5vw);min-height:max(40px,9vw)}
  .film-x{width:max(48px,11vw);height:max(48px,11vw)}
}
`;
fs.writeFileSync('assets/css/style.css', c);
console.log('patched');
