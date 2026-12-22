'use strict';
// Do not expose a dead link if the first public data build has not succeeded.
fetch('catalog/branches.json', {credentials:'omit', cache:'no-cache', signal:AbortSignal.timeout(8000)})
  .then(r => r.ok ? r.json() : null)
  .then(m => {
    if (m?.version === 1 && m.scope === 'jerusalem-efrat' && m.branches?.length) document.getElementById('branchPilotEntry').hidden = false;
  })
  .catch(() => {});
