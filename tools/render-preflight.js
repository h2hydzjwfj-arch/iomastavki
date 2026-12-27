'use strict';
// Render currently invokes yarn install. Resolve the actual runtime tree from package-lock.json.
const {spawnSync}=require('node:child_process');
if (process.env.RENDER==='true' && process.env.RENDER_SERVICE_ID) {
  const sha=process.env.RENDER_GIT_COMMIT;
  if (process.env.RENDER_GIT_BRANCH!=='v138-clean'||!/^[0-9a-f]{40}$/i.test(sha||''))
    throw Error('Проверьте ветку и ревизию Render');
  const env={PATH:process.env.PATH, HOME:process.env.HOME, LANG:'C.UTF-8', NODE_ENV:'test'};
  function run(program,args,env){
    const child=spawnSync(program,args,{stdio:'inherit',env,timeout:180000});
    if(child.status!==0)throw Error('Проверка сборки не пройдена');
  }
  run('npm',['ci','--omit=dev','--no-audit','--no-fund','--ignore-scripts'],process.env);
  run(process.execPath,['--test','--test-concurrency=1','test/release.test.js','test/shipment.test.js',
      'test/portal.test.js','test/audit-fixes.test.js','test/estimate-v2.test.js','test/free-only-policy.test.js'],env);
  console.log('Release checks passed',sha);
}
