import random,datetime,csv
random.seed(83)
rows=[]
def add(t,a,b,m,age=200):
 rows.append(['S%06d'%(len(rows)+1),t,'ACC%04d'%a,'ACC%04d'%b,m,random.choice(['mobile','web','card','atm']),random.choice(['Актобе','Алматы','Астана']),age])
for i in range(980):
 a,b=random.sample(range(1,221),2)
 add(datetime.datetime(2026,11,1)+datetime.timedelta(minutes=random.randrange(29*1440)),a,b,random.randrange(1500,48000),a+40)
for i,(a,b,m) in enumerate([(31,302,420000),(302,303,414000),(303,31,409000),(54,304,250000),(304,305,246000),(305,12,242000)]):
 add('2026-11-30 14:%02d:00'%(i*4),a,b,m)
for i in range(7):
 add('2026-11-30 16:0%d:00'%i,60+i,307,20000+i*230)
 add('2026-11-30 03:02:%02d'%i,309,90+i,49900,2)
with open('synthetic.csv','w') as f:
 w=csv.writer(f);w.writerow('transaction_id timestamp sender_account receiver_account amount channel city sender_account_age_days'.split());w.writerows(rows)
