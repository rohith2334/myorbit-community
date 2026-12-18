const trusted = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)rohith2334\/myorbit-community(?:\.git)?$/;

export function checkClone(git) {
  if (!trusted.test(git('remote', 'get-url', 'origin'))) throw new Error('Expected the official myorbit-community origin.');
  if (git('branch', '--show-current') !== 'main' || git('rev-parse', '--abbrev-ref', '@{upstream}') !== 'origin/main') {
    throw new Error('Use the main branch tracking origin/main.');
  }
  if (git('status', '--porcelain')) throw new Error('Local changes found. Start from a clean clone to protect your work.');
}

export async function update(state, io) {
  const { git } = io;
  checkClone(git);
  if (!state.deployed) throw new Error('Complete npm run setup first.');
  const current = git('rev-parse', 'HEAD');
  const next = io.fetch();
  if (git('merge-base', current, next) !== current) throw new Error('Your branch is ahead or diverged. No changes made.');
  if (current === next && state.deployed === next) {
    console.log('Your installation is up to date.');
    return;
  }
  if (git('merge-base', state.deployed, next) !== state.deployed) throw new Error('Unknown release history.');
  const format = git('show', next + ':package.json');
  if (JSON.parse(format).myorbit?.installer !== 1) throw new Error('Incompatible update. See the community README.');
  console.log('Deployed ' + state.deployed.slice(0, 8) + ' → ' + next.slice(0, 8));
  console.log(git('diff', state.deployed, next, '--', 'UPGRADE.md'));
  if (!await io.confirm('Update ' + state.projectId + ' and replace rules and Hosting at ' + state.site + '.web.app?')) return;
  checkClone(git);
  if (current !== next) git('merge', '--ff-only', next);
  io.install();
  io.restart();
}
