import zstandard,io,csv,collections,random,json,sys
random.seed(7)
src=sys.argv[1]; out=sys.argv[2]
r=io.TextIOWrapper(zstandard.ZstdDecompressor().stream_reader(open(src,'rb')))
def cap(rt):
    if rt<400: return 10**9
    if rt<1000: return 3500
    if rt<1400: return 3500
    if rt<1800: return 1800
    if rt<2200: return 900
    return 250
bands=collections.defaultdict(list); bytheme=collections.defaultdict(list)
for row in csv.DictReader(r):
    rt=int(row['Rating']); pop=int(row['Popularity']); n=int(row['NbPlays']); rd=int(row['RatingDeviation'])
    ok = (pop>=70 and n>=100 and rd<=110) if rt<1000 else (pop>=82 and n>=300 and rd<=90)
    if not ok: continue
    rec=(row['PuzzleId'],row['FEN'],row['Moves'],rt,row['Themes'],pop)
    bands[rt//100].append(rec)
    for t in row['Themes'].split(): 
        if len(bytheme[t])<4000: bytheme[t].append(rec)
sel={}
for b,l in bands.items():
    random.shuffle(l)
    for rec in l[:cap(b*100)]: sel[rec[0]]=rec
cnt=collections.Counter(t for rec in sel.values() for t in rec[4].split())
for t,l in bytheme.items():
    need=400-cnt[t]
    if need>0:
        l.sort(key=lambda x:abs(x[3]-900))
        for rec in l:
            if need<=0: break
            if rec[0] not in sel: sel[rec[0]]=rec; need-=1
recs=sorted(sel.values(),key=lambda x:x[3])
with open(out,'w') as f:
    f.write('[\n'+',\n'.join(json.dumps([a,b,c,d,e]) for a,b,c,d,e,_ in recs)+'\n]\n')
print(len(recs))
print(sorted(collections.Counter(x[3]//200*200 for x in recs).items()))
