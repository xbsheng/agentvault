"""Prepare visual-only copies in a disposable lab. Never edit the release."""
from pathlib import Path
import sys,shutil
src=Path(__file__).resolve().parents[1]
lab=Path(sys.argv[1]).resolve()
assert lab!=src and lab.name=='lab'
for stage in ['history','diff','conflict']:
    folder=lab/stage
    folder.mkdir(parents=True)
    shutil.copytree(src/'src',folder/'src')
    for name in ['orca-plugin.json','tsconfig.json']:
        shutil.copy2(src/name,folder/name)
    p=folder/'src/panel.tsx'
    setup="""
  const root='/lab/home/.orca/bots/小舟'
  const v='1797130800000-manual-'+'a'.repeat(64)+'.json'
  set(home,{message:'',roots:[root],candidates:[],device:'0123456789abcdef'})
  set(bot,root)
  set(mode,'history')
  set(list,['1797130900000-before-'+'b'.repeat(64)+'.json',v])
"""
    if stage!='history':
        setup+="""
  set(version,v)
  set(mode,'preview')
  set(plan,{message:'本机独有 0 项，全部保留',token:'fixture',items:[{path:'SOUL.md',memory:false,kind:'覆盖'}]})
  set(index,0)
  set(seen,['0-0'])
  set(detail,{message:'',pages:1,lines:compare('你是小舟。\\n请先整理今天的会议。\\n','你是小舟。\\n请先核对今天的日程。\\n')})
"""
    if stage=='conflict':
        setup+="""
  invalidate()
  set(note,{message:'文件已变化，外部修改已保留。请重新预览。',error:true,invalid:true})
"""
    p.write_text("import {compare} from './diff'\n"+p.read_text().replace("  void run('home')",setup))
