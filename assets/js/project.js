/* Project page: opens the cinematic walkthrough as an enhancement over the normal page. */
(function () {
  var slug = document.querySelector('.project').dataset.slug;
  function open() { WalkPlayer.open(slug, {}); }
  document.getElementById('play').addEventListener('click', open);
  if (/[?&]play=1/.test(location.search)) open();
})();
