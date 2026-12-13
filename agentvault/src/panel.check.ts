import { defineCheck } from 'orca/testing'
export default defineCheck({
  fresh: {},
  registered: {
    storage: {
      'local-v1': {
        roots: ['/demo/小舟', '/demo/阿澈'],
        device: '0123456789abcdef',
        key: 'fixture',
      },
    },
  },
})
