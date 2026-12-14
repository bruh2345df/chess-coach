import chess,csv,json,sys,glob
out=[]
for fn in sorted(glob.glob(sys.argv[1]+'/[a-e].tsv')):
    for row in csv.DictReader(open(fn),delimiter='\t'):
        b=chess.Board(); u=[]
        for tok in row['pgn'].split():
            if tok.endswith('.'): continue
            m=b.push_san(tok); u.append(m.uci())
        out.append([row['eco'],row['name'],' '.join(u),b.epd()])
json.dump(out,open(sys.argv[2],'w'),separators=(',',':'))
print(len(out))
