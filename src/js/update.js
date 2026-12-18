// Desktop app only: shows a banner when the native side has downloaded an update
// (see src-tauri/src/updater.rs). Does nothing in a normal browser.
(function () {
  'use strict';
  const tauri = window.__TAURI__;
  if (!tauri || !tauri.core || !tauri.event) return;

  const banner = document.getElementById('updateBanner');
  const text = document.getElementById('updateBannerText');
  const restartBtn = document.getElementById('updateRestartBtn');
  const laterBtn = document.getElementById('updateLaterBtn');

  function show(info) {
    if (!info) return;
    text.textContent = `DitherScape ${info.version} is ready (you have ${info.current_version}).`;
    restartBtn.disabled = false;
    restartBtn.textContent = 'Restart to Update';
    banner.classList.remove('hidden');
  }

  restartBtn.addEventListener('click', () => {
    restartBtn.disabled = true;
    restartBtn.textContent = 'Installing…';
    tauri.core.invoke('install_update').catch(err => {
      console.error('[DitherScape] update failed:', err);
      text.textContent = `Update failed: ${err}`;
      restartBtn.disabled = false;
      restartBtn.textContent = 'Try Again';
    });
  });
  laterBtn.addEventListener('click', () => banner.classList.add('hidden'));

  tauri.event.listen('update-ready', e => show(e.payload));
  tauri.core.invoke('pending_update').then(show).catch(() => {});
})();
