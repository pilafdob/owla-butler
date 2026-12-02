// OWLA Butler site: the staged headline and demo playback. No tracking, no network requests.
(function () {
  // The headline is a staged edit. Accept and Decline do what they do in the plugin:
  // keep the new line, or restore the old one. Without JavaScript the diff stays as it is.
  var stage = document.querySelector('.stage');
  if (stage) {
    var actions = stage.querySelector('.stage-actions');
    var status = stage.querySelector('.stage-status');
    var count = stage.querySelector('.count');
    var buttons = {};
    stage.querySelectorAll('[data-act]').forEach(function (b) { buttons[b.dataset.act] = b; });
    var set = function (state) {
      stage.dataset.state = state;
      var staged = state === 'staged';
      buttons.accept.hidden = !staged;
      buttons.decline.hidden = !staged;
      buttons.again.hidden = staged;
      stage.querySelectorAll('.diff-label').forEach(function (l) { l.hidden = !staged; });
      count.textContent = staged ? '1 change staged' : state === 'accepted' ? 'Accepted' : 'Declined';
      status.textContent = state === 'accepted' ? 'The new line is in the note.'
        : state === 'declined' ? 'The note is back to its snapshot.' : '';
    };
    buttons.accept.addEventListener('click', function () { set('accepted'); buttons.again.focus(); });
    buttons.decline.addEventListener('click', function () { set('declined'); buttons.again.focus(); });
    buttons.again.addEventListener('click', function () { set('staged'); buttons.accept.focus(); });
    actions.hidden = false;
  }

  // The demo autoplays muted unless the visitor prefers reduced motion; the button always works.
  var video = document.querySelector('video.demo');
  var button = document.querySelector('.play-toggle');
  if (video && button) {
    // Native controls are the no-JavaScript fallback; the custom button replaces them.
    video.removeAttribute('controls');
    var sync = function () {
      var playing = !video.paused;
      button.textContent = playing ? 'Pause demo' : 'Play demo';
      button.setAttribute('aria-pressed', String(playing));
    };
    video.addEventListener('play', sync);
    video.addEventListener('pause', sync);
    button.addEventListener('click', function () { if (video.paused) { video.play().catch(function () {}); } else { video.pause(); } });
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      video.play().catch(function () {});
    }
    sync();
  }
})();
