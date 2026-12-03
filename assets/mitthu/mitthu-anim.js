/* Plays the Mitthu Lottie animation in every [data-lottie] box.
   - The box holds a still image first; it is swapped for the animation once it has loaded,
     so a slow or blocked player still shows the parrot.
   - People who ask for less motion get a still first frame.
   - The animation pauses while it is scrolled out of view. */
(function () {
  function start() {
    if (!window.lottie) return; // keep the still image
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelectorAll('[data-lottie]').forEach(function (box) {
      var holder = document.createElement('div');
      holder.className = 'lottie-holder';
      holder.setAttribute('aria-hidden', 'true');
      box.appendChild(holder);
      var anim = window.lottie.loadAnimation({
        container: holder,
        renderer: 'svg',
        loop: true,
        autoplay: false,
        path: box.getAttribute('data-lottie'),
        rendererSettings: { preserveAspectRatio: 'xMidYMid meet' }
      });
      anim.addEventListener('DOMLoaded', function () {
        box.classList.add('is-playing');
        if (reduce) { anim.goToAndStop(0, true); return; }
        if ('IntersectionObserver' in window) {
          new IntersectionObserver(function (entries) {
            entries.forEach(function (e) { e.isIntersecting ? anim.play() : anim.pause(); });
          }).observe(box);
        } else {
          anim.play();
        }
      });
    });
  }
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();
