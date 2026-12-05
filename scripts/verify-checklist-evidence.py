"""Check baseline/evidence integrity. This does not replace feature acceptance."""
import hashlib,json
from pathlib import Path
root=Path(__file__).resolve().parent.parent
baseline=root/'ClipForge功能对照.md'
digest=hashlib.sha256(baseline.read_bytes()).hexdigest()
expected='df87330ba1b4015e5390ba36eeb3c2cb4ef500682b8a5a562e14dfd5814eb8ba'
assert digest==expected,'Original checklist changed'
document=json.loads((root/'ClipForge功能验收.json').read_text('utf-8-sig'))
lines=baseline.read_text('utf-8-sig').splitlines()
original=[(n,line.removeprefix('- [ ] ')) for n,line in enumerate(lines,1) if line.startswith('- [ ] ')]
assert len(original)==len(document['items'])==198
assert document['checklistSha256']==expected
counts={key:0 for key in document['statusDefinitions']}
checked=set()
for identity,(item,(line,text)) in enumerate(zip(document['items'],original),1):
    assert item['id']==identity and item['line']==line and item['requirement']==text,(identity,'baseline mismatch')
    assert item['status'] in counts
    counts[item['status']]+=1
    for evidence in item.get('evidence',[]):
        file=root/evidence
        assert file.is_file(),(identity,'missing evidence',evidence)
        if file.suffix=='.json' and file not in checked:
            report=json.loads(file.read_text('utf-8-sig'))
            assert report.get('passed') is True,(identity,'evidence did not pass',evidence)
            checked.add(file)
result={'passed':True,'checklistSha256':digest,'itemCount':198,'counts':counts,'jsonEvidenceFiles':len(checked),
        'scope':'Original IDs, exact requirements, original line numbers, existing evidence links and passed reports only. Feature semantics require the listed runtime checks.'}
(root/'实片验收/功能对齐验收/清单原文与验收证据完整性核对.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n','utf-8')
print(json.dumps(result,ensure_ascii=False))
