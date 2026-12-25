if (location.hostname === 'gabecodez.github.io') {
  const beacon = document.createElement('script');
  beacon.type = 'module';
  beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  beacon.dataset.cfBeacon = JSON.stringify({ token: '36ef973e33aa4863bb3443e5e3e0b329' });
  document.head.append(beacon);
}
