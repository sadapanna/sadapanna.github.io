/* Sadapanna · Google AdSense display units.
 *
 * Every page that shows ads has, in <head>:
 *   <meta name="google-adsense-account" content="ca-pub-4418409691211102">
 *   <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4418409691211102" crossorigin="anonymous"></script>
 *   <script src="/assets/js/ads.js" defer></script>
 *
 * An ad spot is an empty element:  <div class="sp-ad" data-ad="ekka-lobby"></div>
 *
 * Rules this file keeps:
 *  • A spot stays invisible (zero height) until Google actually fills it, so
 *    pages look unchanged before the site is approved or when there's no ad.
 *  • A spot is only filled once it is on screen with a real width — screens in
 *    single-page apps (Ekka lobby, ChartFlow export tab…) start hidden, and
 *    AdSense errors on zero-width slots.
 *  • Display units only. No pop-ups, interstitials or video from this file.
 *
 * SLOTS: create ONE "Display ad" (responsive) unit in AdSense and paste its
 * data-ad-slot number into DEFAULT_SLOT. Give a spot its own unit by adding
 * its name to SLOT_OVERRIDES. While DEFAULT_SLOT is empty, no manual ads load.
 */
(function () {
  "use strict";

  var CLIENT = "ca-pub-4418409691211102";
  var DEFAULT_SLOT = ""; // ← paste the AdSense ad unit id (digits) here after approval
  var SLOT_OVERRIDES = {
    // "ekka-lobby": "1234567890",
  };

  var css =
    ".sp-ad{display:block;width:100%;max-width:100%;overflow:hidden;text-align:center;}" +
    ".sp-ad:not(.sp-ad--filled){margin:0;padding:0;border:0;}" +
    ".sp-ad ins.adsbygoogle[data-ad-status='unfilled']{display:none!important;}" +
    ".sp-ad--filled{margin:18px auto;}" +
    ".sp-ad--filled::before{content:'Advertisement';display:block;font:500 10px/1.4 system-ui,sans-serif;" +
    "letter-spacing:.08em;text-transform:uppercase;opacity:.5;margin-bottom:4px;}" +
    ".sp-ad ins.adsbygoogle{display:block;}";
  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  function slotFor(el) {
    return SLOT_OVERRIDES[el.getAttribute("data-ad")] || DEFAULT_SLOT;
  }

  function markWhenFilled(el, ins) {
    var check = function () {
      var s = ins.getAttribute("data-ad-status");
      if (s === "filled") el.classList.add("sp-ad--filled");
      else if (s === "unfilled") el.classList.remove("sp-ad--filled");
    };
    new MutationObserver(check).observe(ins, { attributes: true, attributeFilter: ["data-ad-status"] });
    check();
  }

  function fill(el) {
    if (el.getAttribute("data-ad-loaded")) return;
    var slot = slotFor(el);
    if (!slot) return;
    el.setAttribute("data-ad-loaded", "1");
    var ins = document.createElement("ins");
    ins.className = "adsbygoogle";
    ins.setAttribute("data-ad-client", CLIENT);
    ins.setAttribute("data-ad-slot", slot);
    ins.setAttribute("data-ad-format", el.getAttribute("data-ad-format") || "auto");
    ins.setAttribute("data-full-width-responsive", "true");
    el.appendChild(ins);
    markWhenFilled(el, ins);
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (e) {
      /* ad blocker or not approved yet — the spot just stays invisible */
    }
  }

  function watch(el) {
    if (el.getAttribute("data-ad-watched")) return;
    el.setAttribute("data-ad-watched", "1");
    if (!("IntersectionObserver" in window)) {
      if (el.offsetWidth > 0) fill(el);
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && en.boundingClientRect.width > 0) {
          io.disconnect();
          fill(el);
        }
      });
    }, { rootMargin: "200px" });
    io.observe(el);
  }

  function scan() {
    var spots = document.querySelectorAll(".sp-ad[data-ad]");
    for (var i = 0; i < spots.length; i++) watch(spots[i]);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan);
  else scan();
  // Pages that build screens with JS can call this after adding a spot.
  window.sadapannaAds = { scan: scan };
})();
