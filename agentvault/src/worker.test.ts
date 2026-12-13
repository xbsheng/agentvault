import { assert, mountWorker, test } from 'orca/testing'
import * as main from './worker'
test('未登记时阻止访问', async () => {
  const worker = await mountWorker(main)
  assert.deepEqual(
    (await worker.request('vault', { action: 'home' })).roots,
    [],
  )
  assert.equal(
    (await worker.request('vault', { action: 'backup', roots: ['/demo'] }))
      .error,
    true,
  )
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})
